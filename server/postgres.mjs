import pg from 'pg'
import { summarize } from '../src/defense/metrics.ts'
import { availableAt, castles, limits, midnight, refreshCastle } from './provider.mjs'

// Use the Neon pooler URL. Each request owns its client for the whole transaction.
export async function withDatabase(url,work) {
  const address=new URL(url)
  if (!['postgresql:','postgres:'].includes(address.protocol)) throw new Error('Invalid database URL.')
  if (address.hostname.endsWith('.neon.tech')) address.searchParams.set('sslmode','verify-full')
  const db=new pg.Client({connectionString:address.href,connectionTimeoutMillis:5000,query_timeout:7000})
  db.on('error',()=>{}) // Never log a connection error containing credentials.
  try {
    await db.connect()
    return await work(db)
  } finally { await db.end() }
}

async function transaction(db,work) {
  await db.query('BEGIN')
  try {
    const value=await work()
    await db.query('COMMIT')
    return value
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  }
}

// The same transaction lock protects first use, imports and quota reservations
// across function instances. Never hold it during a provider request.
export function writeLocked(db,work) {
  return transaction(db,async()=>{
    await db.query('SELECT pg_advisory_xact_lock(15902241)')
    await db.query(`CREATE TABLE IF NOT EXISTS tactics_attempts (
      handle text NOT NULL, utc_day bigint NOT NULL, at bigint NOT NULL,
      status text NOT NULL CHECK(status IN ('pending','ok','failed')),
      PRIMARY KEY(handle,utc_day)
    )`)
    await db.query(`CREATE TABLE IF NOT EXISTS tactics_snapshots (
      handle text NOT NULL, at bigint NOT NULL, posts jsonb NOT NULL,
      PRIMARY KEY(handle,at)
    )`)
    await db.query(`CREATE TABLE IF NOT EXISTS tactics_avatars (
      handle text PRIMARY KEY, url text NOT NULL, image text NOT NULL
    )`)
    return work()
  })
}

async function budget(db,now) {
  const {rows}=await db.query(`SELECT h.handle,
    (SELECT count(*) FROM tactics_attempts WHERE utc_day=$1) AS used,
    (SELECT max(at) FROM tactics_attempts WHERE handle=h.handle) AS attempted,
    (SELECT max(at) FROM tactics_snapshots WHERE handle=h.handle) AS captured
    FROM unnest($2::text[]) h(handle)`,[midnight(now),Object.values(castles)])
  const remaining=Math.max(0,limits.perDay-Number(rows[0].used))
  const next=Object.fromEntries(rows.map(row=>[row.handle,
    availableAt(now,remaining,Number(row.attempted),Number(row.captured))]))
  return {remaining,next}
}

// Public page loads run only this SELECT. There is no schema creation or
// provider fallback on this path, including when the database is empty.
export async function readCache(db,{dev=false,enabled=false,liveCastle,now=Date.now()}={}) {
  let rows=[],remaining=0,next={}
  try {
    const result=await db.query(`SELECT h.handle,a.image,
      (SELECT jsonb_agg(s ORDER BY s.at DESC) FROM (
        SELECT at,posts FROM tactics_snapshots WHERE handle=h.handle ORDER BY at DESC LIMIT 4
      ) s) AS history
      FROM unnest($1::text[]) h(handle)
      LEFT JOIN tactics_avatars a ON a.handle=h.handle`,[Object.values(castles)])
    rows=result.rows
    if (dev) ({remaining,next}=await budget(db,now))
  } catch (error) {
    if (error.code!=='42P01') throw error // no tables before first refresh or import
    if (dev) remaining=limits.perDay
  }
  const accounts={}
  for (const [home,handle] of Object.entries(castles)) {
    const row=rows.find(r=>r.handle===handle)
    const [latest,...prior]=(row?.history??[]).map(s=>({...s,id:handle+'-'+s.at}))
    accounts[home]={handle,nextAt:next[handle]??0,avatar:row?.image??undefined,
      snapshot:latest ? summarize(latest,prior,home===liveCastle?'Live':'Cached') : null}
  }
  return {enabled:dev && enabled,remaining,limit:limits.perDay,accounts}
}

export function refreshPostgres(db,home,options) {
  return refreshCastle(home,{
    reserve(handle,at) {
      return writeLocked(db,async()=>{
        const {next}=await budget(db,at)
        if (at<next[handle]) return null
        const utc=midnight(at)
        const result=await db.query(`INSERT INTO tactics_attempts(handle,utc_day,at,status)
          VALUES($1,$2,$3,'pending') ON CONFLICT DO NOTHING RETURNING handle`,[handle,utc,at])
        return result.rows.length ? [handle,utc] : null
      })
    },
    save(id,handle,at,posts) {
      return transaction(db,async()=>{
        await db.query('INSERT INTO tactics_snapshots(handle,at,posts) VALUES($1,$2,$3::jsonb)',
          [handle,at,JSON.stringify(posts)])
        await db.query("UPDATE tactics_attempts SET status='ok' WHERE handle=$1 AND utc_day=$2",id)
      })
    },
    fail:id=>db.query("UPDATE tactics_attempts SET status='failed' WHERE handle=$1 AND utc_day=$2",id),
    async avatarUrl(handle) {
      return (await db.query('SELECT url FROM tactics_avatars WHERE handle=$1',[handle])).rows[0]?.url
    },
    saveAvatar:(handle,{url,image})=>db.query(`INSERT INTO tactics_avatars(handle,url,image)
      VALUES($1,$2,$3) ON CONFLICT(handle) DO UPDATE SET url=excluded.url,image=excluded.image`,[handle,url,image]),
  },options)
}
