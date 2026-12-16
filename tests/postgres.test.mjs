import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PGlite } from '@electric-sql/pglite'
import { collector } from '../server/collector.mjs'
import { gamePage, dailyJob } from '../server/hosted.mjs'
import { importHistory } from '../server/import.mjs'
import { readCache, refreshPostgres } from '../server/postgres.mjs'
import { day, hour } from '../src/defense/metrics.ts'

const at=Date.UTC(2026,11,16,17)
const env={DATABASE_URL:'fixture-db-only',CRON_SECRET:'fixture-cron-secret-only',
  TWITTERAPI_IO_KEY:'fixture-test-key-only',VERCEL_ENV:'production'}
const auth='Bearer '+env.CRON_SECRET
const page=(views,handle)=>new Response(JSON.stringify({status:'success',data:{tweets:[{
  id:'1989999999999999999',createdAt:new Date(at-hour).toISOString(),viewCount:views,
  quoteCount:3,replyCount:null,retweetCount:12,
  author:{userName:handle,profilePicture:'https://pbs.twimg.com/profile_images/123/profile_normal.jpg'},
}]}}))
const image=()=>new Response(readFileSync('public/avatars/fabriziodegeno.jpg'))

async function invoke(handler,authorization,method='GET') {
  const result={}
  await handler({method,headers:{authorization}},{
    writeHead(status,headers) { Object.assign(result,{status,headers}) },
    end(body) { result.body=body },
  })
  for (const secret of [env.TWITTERAPI_IO_KEY,env.DATABASE_URL,env.CRON_SECRET]) {
    assert.equal(JSON.stringify(result).includes(secret),false)
  }
  return result
}

test('cron requires a configured production secret and never contacts the provider on a storage error',async()=>{
  let dbCalls=0,paid=0
  const job=overrides=>dailyJob({env:{...env,...overrides},
    connect:()=>{dbCalls++;throw new Error(env.DATABASE_URL)},send:()=>{paid++}})
  assert.equal((await invoke(job(),undefined)).status,401)
  assert.equal((await invoke(job(),'Bearer '+'x'.repeat(env.CRON_SECRET.length))).status,401)
  assert.equal((await invoke(job({CRON_SECRET:''}),'Bearer ')).status,401)
  assert.equal((await invoke(job({VERCEL_ENV:'preview'}),auth)).status,401)
  assert.equal((await invoke(job(),auth,'POST')).status,405)
  assert.equal((await invoke(job({TWITTERAPI_IO_KEY:''}),auth)).status,503)
  assert.equal((await invoke(job({DATABASE_URL:''}),auth)).status,503)
  assert.equal(dbCalls,0)
  assert.equal((await invoke(job(),auth)).status,503)
  assert.equal(dbCalls,1)
  assert.equal(paid,0)
  const page=gamePage('<head></head>',{env:{},connect:()=>assert.fail()})
  assert.equal((await invoke(page)).body,'<head></head>')
})

test('PostgreSQL cache, import, paid quota and matching snapshots',async t=>{
  const db=await PGlite.create()
  const dir=mkdtempSync(join(tmpdir(),'tactics-pg-'))
  const filename=join(dir,'demo.sqlite')
  const connect=async (url,work)=>work(db)
  t.after(async()=>{await db.close();rmSync(dir,{recursive:true,force:true})})

  await t.test('a new public visit is read-only, even before schema creation',async()=>{
    const before=await readCache(db)
    assert.equal(before.accounts.E6.snapshot,null)
    assert.equal((await db.query("SELECT to_regclass('tactics_attempts') AS name")).rows[0].name,null)
  })

  await t.test('SQLite import preserves images and quota, including a failed call, and is repeatable',async()=>{
    const store=collector({filename,key:()=>env.TWITTERAPI_IO_KEY,clock:()=>at,
      send:async url=>url.searchParams.get('userName')==='fabriziodegeno' ? page(500,'fabriziodegeno') : new Response(null,{status:500}),
      download:image})
    try {
      assert.equal((await store.refresh('E6')).status,200)
      assert.equal((await store.refresh('J6')).status,502)
    } finally {store.close()}
    assert.deepEqual(await importHistory(db,filename),{snapshots:1,attempts:2,avatars:1})
    assert.deepEqual(await importHistory(db,filename),{snapshots:0,attempts:0,avatars:0})
    const cache=await readCache(db,{dev:true,now:at})
    assert.equal(cache.remaining,0)
    assert.match(cache.accounts.E6.avatar,/^data:image\/jpeg;base64,/)
    assert.equal(cache.accounts.E6.snapshot.baselineAt,null)
    assert.equal(cache.accounts.E6.snapshot.values.viewCount,500)
    assert.equal(cache.accounts.J6.snapshot,null)
  })

  let now=at,calls=0,duplicates=[],fail=false
  const options={key:()=>env.TWITTERAPI_IO_KEY,clock:()=>now,download:image}
  const job=dailyJob({env,connect,...options,send:async(url,request)=>{
    calls++
    const handle=url.searchParams.get('userName')
    assert.equal(request.headers['X-API-Key'],env.TWITTERAPI_IO_KEY)
    if (fail) throw new Error(env.TWITTERAPI_IO_KEY)
    // Simulate a second worker arriving while the paid response is still pending.
    const second=await refreshPostgres(db,handle==='CrypoTerri'?'J6':'E6',{
      ...options,send:()=>{calls++;throw new Error('Duplicate')}
    })
    duplicates.push(second.status)
    return page(811,handle)
  }})
  await t.test('the next UTC day still respects the cooldown and only eligible requests run once',async()=>{
    assert.equal((await refreshPostgres(db,'D2',options)).status,404)
    for (now of [at+hour,at+day-3*hour]) {
      assert.deepEqual(JSON.parse((await invoke(job,auth)).body),{E6:'limited',J6:'limited'})
    }
    assert.equal(calls,0)
    now=at+day
    assert.deepEqual(JSON.parse((await invoke(job,auth)).body),{E6:'saved',J6:'saved'})
    assert.deepEqual(duplicates,[429,429])
    assert.deepEqual(JSON.parse((await invoke(job,auth)).body),{E6:'limited',J6:'limited'})
    assert.equal(calls,2)
  })

  await t.test('hosted game contains cached summary and coverage, never raw posts or live controls',async()=>{
    const handler=gamePage('<head></head>',{env,connect})
    const {body,status}=await invoke(handler)
    assert.equal(status,200)
    assert.ok(!body.includes('1989999999999999999'))
    const cache=JSON.parse(body.split('application/json">')[1].split('</script>')[0])
    assert.equal(cache.dev,false)
    assert.equal(cache.enabled,false)
    const s=cache.accounts.E6.snapshot
    assert.equal(s.source,'Cached')
    assert.equal(s.baselineAt,at)
    assert.equal(s.values.viewCount,311)
    assert.equal(s.values.replyCount,null)
    assert.equal(s.counts.replyCount,0)
    assert.equal(cache.accounts.J6.snapshot.baselineAt,null)
    assert.equal((await invoke(handler,auth,'POST')).status,405)
    assert.equal((await invoke(handler,undefined,'HEAD')).body,undefined)
    assert.equal(calls,2)
  })

  await t.test('failures keep the last good snapshot, retain budget usage and never retry',async()=>{
    now+=2*day
    fail=true
    assert.equal((await invoke(job,auth)).status,502)
    assert.deepEqual(JSON.parse((await invoke(job,auth)).body),{E6:'limited',J6:'limited'})
    const s=(await readCache(db)).accounts.E6.snapshot
    assert.equal(s.values.viewCount,311)
    assert.ok(now-s.at>26*hour)
    assert.equal(calls,4)
  })
})
