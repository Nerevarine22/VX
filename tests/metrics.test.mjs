import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { collector, originals } from '../server/collector.mjs'
import { embedCache } from '../server/embed.mjs'
import { middleware } from '../server/local.mjs'
import { fixture, summarize, day, hour, pendingLabel } from '../src/defense/metrics.ts'

const t=Date.UTC(2026,10,18,12)
const post=(id,at,v=100)=>({id:String(id), createdAt:at,viewCount:v,replyCount:20,quoteCount:0,retweetCount:6})
const snap=(at,posts)=>({id:String(at),at,posts})
const page=rows=>({status:'success',data:{tweets:rows},has_next_page:true,next_cursor:'ignored'})
const row=(id=1,at=t-hour,v=100)=>({...post(id,at,v),createdAt:new Date(at).toUTCString(),text:'never keep',isReply:false,isRetweet:false})
const ok=body=>({ok:true,json:async()=>body})

test('one page, original posts only, sparse counts and unrounded IDs',()=>{
  const items=[row('1989999999999999999'),{...row(2),isReply:true},{...row(3),isRetweet:true},
    {...row(4),retweeted_tweet:{id:'77'}},{...row(5),text:'RT @example: message'},
    {...row(6),viewCount:undefined,quoteCount:'0'}, {...row(7),inReplyToId:'37'},
    {...row(8),author:{userName:'someoneelse'}},row(6)]
  items.pop()
  const result=originals(page(items),'fabriziodegeno',t)
  assert.equal(result.length,2)
  assert.equal(result[0].id,'1989999999999999999')
  assert.equal(result[1].viewCount,null)
  assert.equal(result[1].quoteCount,0)
  assert.ok(!('text' in result[0]))
  assert.equal(originals(page(Array.from({length:25},(_,i)=>row(i))),'CrypoTerri',t).length,20)
  assert.throws(()=>originals({status:'error'},'CrypoTerri',t))
})

test('fallback uses publication window, 24h delta uses overlap, new posts and field coverage',()=>{
  const early=snap(t,[post(1,t-2*day),post(2,t-hour),{...post(3,t-hour),replyCount:null}])
  const first=summarize(early,[],'Live')
  assert.equal(first.baselineAt,null)
  assert.equal(first.values.viewCount,200)
  assert.equal(first.counts.replyCount,1)
  assert.equal(pendingLabel,'Totals on posts published in the last 24h · baseline pending')
  const later=snap(t+day,[post(1,t-2*day,150),{...post(3,t-hour,130),quoteCount:null},
    post(4,t+1,200),post(5,t-8000,10000)])
  const next=summarize(later,[early],'Cached')
  assert.deepEqual([next.matched,next.fresh,next.dropped,next.unpaired,next.coverage],[2,1,1,1,5])
  assert.equal(next.values.viewCount,280)
  assert.equal(next.values.replyCount,20)
  assert.equal(next.counts.replyCount,2)
  assert.equal(next.counts.quoteCount,2)
  assert.equal(summarize({...later,at:t+26*hour},[early],'Cached').baselineAt,t)
  assert.equal(summarize({...later,at:t+26*hour+1},[early],'Cached').baselineAt,null)
  const missing=summarize(snap(t,[{...post(5,t-hour),quoteCount:null}]),[],'Live')
  assert.equal(missing.values.quoteCount,null)
  assert.equal(missing.values.retweetCount,6)
  assert.equal(fixture(1,t).source,'Mock')
})

test('paid calls need a key and approved castle, serialized per day, failures keep SQLite cache',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'tactics-test-'))
  const filename=join(dir,'test.sqlite')
  let now=t, calls=0, fake='', fail=false
  const opts={filename,key:()=>fake,clock:()=>now,send:async(url,request)=>{
    calls++
    assert.equal(url.hostname,'api.twitterapi.io')
    assert.equal(url.pathname,'/twitter/user/last_tweets')
    assert.equal(url.searchParams.get('includeReplies'),'false')
    assert.equal(request.headers['X-API-Key'],fake)
    if(fail) throw new Error(fake)
    return ok(page([row(1,t-hour,now>t?180:100)]))
  }}
  let s=collector(opts)
  try {
    assert.equal(s.read().accounts.J6.snapshot,null)
    assert.equal((await s.refresh('J6')).status,503)
    fake='private-test-only'
    assert.equal((await s.refresh('D2')).status,404)
    assert.equal(calls,0)
    const results=await Promise.all([s.refresh('J6'),s.refresh('J6')])
    assert.deepEqual(results.map(r=>r.status),[200,429])
    assert.equal(s.read('J6').accounts.J6.snapshot.source,'Live')
    assert.equal((await s.refresh('E6')).status,200)
    assert.equal(s.read().remaining,0)
    assert.equal(calls,2)
    s.close()
    s=collector(opts)
    assert.equal(s.read().accounts.J6.snapshot.source,'Cached')
    assert.ok(!embedCache('</head>',s.read(),true).includes(fake))
    now+=16*hour
    assert.equal((await s.refresh('J6')).status,429)
    now=t+day
    assert.equal((await s.refresh('J6')).status,200)
    assert.equal(s.read().accounts.J6.snapshot.values.viewCount,80)
    const previous=s.read().accounts.J6.snapshot
    now+=2*day
    fail=true
    const error=await s.refresh('J6')
    assert.equal(error.status,502)
    assert.ok(!JSON.stringify(error).includes(fake))
    assert.equal((await s.refresh('J6')).status,429)
    assert.equal(calls,4)
    fake=''
    assert.deepEqual(s.read().accounts.J6.snapshot,previous)
    assert.ok(now-previous.at>26*hour)
  } finally {s.close();rmSync(dir,{recursive:true,force:true})}
})

test('only a changed image on the public X media host is downloaded, without credentials', async()=>{
  let now=t, downloads=0
  let picture='https://pbs.twimg.com/profile_images/123/icon_normal.jpg'
  const store=collector({filename:':memory:',clock:()=>now,key:()=>'fixture-only',
    send:async()=>ok(page([{...row(),author:{userName:'fabriziodegeno',profilePicture:picture}}])),
    download:async(url,request)=>{
      assert.equal(url.href,'https://pbs.twimg.com/profile_images/123/icon_bigger.jpg')
      assert.equal(request.headers,undefined)
      assert.equal(request.redirect,'error')
      downloads++
      return new Response(readFileSync('public/avatars/fabriziodegeno.jpg'))
    }})
  try {
    assert.equal((await store.refresh('E6')).status,200)
    const image=store.read().accounts.E6.avatar
    assert.match(image,/^data:image\/jpeg;base64,/)
    now+=day
    await store.refresh('E6')
    picture='https://example.invalid/profile_images/123/other.jpg'
    now+=day
    await store.refresh('E6')
    assert.equal(store.read().accounts.E6.avatar,image)
    assert.equal(downloads,1)
  } finally {store.close()}
})

test('no collector access from preview, navigation, cross-site or missing-header refresh',async()=>{
  let n=0
  const store={refresh:async()=>{n++;return {status:200}}, read:()=>({})}
  const req={url:'/api/defense/refresh/J6',method:'POST',headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173','x-castle-action':'refresh'}}
  const res={writeHead(){},end(){}}
  await middleware(store,false)(req,res)
  for(const change of [{method:'GET'},{headers:{...req.headers,origin:'http://other.test'}},{headers:{host:req.headers.host,origin:req.headers.origin}},{url:'/'}]) {
    await middleware(store,true)({...req,...change},res,()=>{})
  }
  assert.equal(n,0)
  await middleware(store,true)(req,res)
  assert.equal(n,1)
})
