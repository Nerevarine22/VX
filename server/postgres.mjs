import pg from 'pg'
import { summarize } from '../src/defense/metrics.ts'
import { castles, limits } from './provider.mjs'
import { budget } from './metrics-sql.mjs'
export { writeLocked, refreshPostgres } from './metrics-sql.mjs'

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
