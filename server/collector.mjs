import { DatabaseSync } from 'node:sqlite'
import { parseEnv } from 'node:util'
import { existsSync, readFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { day, hour, summarize, fields } from '../src/defense/metrics.ts'
import { cacheAvatar } from './avatar.mjs'

// This is the only allowlist. HTTP requests identify a castle, never a URL or username.
export const castles = Object.freeze({ E6:'fabriziodegeno', J6:'CrypoTerri' })
export const limits = Object.freeze({ perDay:2, cooldown:22*hour })

function localKey() {
  const path=resolve('.env.local')
  if (!existsSync(path)) return ''
  return parseEnv(readFileSync(path,'utf8')).TWITTERAPI_IO_KEY?.trim() ?? ''
}

function count(v) {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v
  return Number.isSafeInteger(n) && n >= 0 ? n : null
}

export function originals(body, handle, at) {
  const rows = body?.data?.tweets
  if (body?.status !== 'success' || !Array.isArray(rows)) throw new Error('Invalid page')
  const posts = new Map()
  for (const row of rows) {
    if (!row || row.isReply || row.inReplyToId || row.isRetweet || row.isRepost ||
      row.retweeted_tweet?.id || row.retweetedTweet?.id || /^RT @/.test(row.text ?? '')) continue
    if (row.author?.userName && row.author.userName.toLowerCase() !== handle.toLowerCase()) continue
    if (typeof row.id !== 'string' || !/^\d+$/.test(row.id)) continue
    const createdAt=Date.parse(row.createdAt)
    if (!Number.isFinite(createdAt) || createdAt>at) continue
    const post = {id:row.id, createdAt}
    for (const key of fields) post[key] = count(row[key])
    posts.set(row.id,post)
  }
  const result = [...posts.values()].sort((a,b)=>b.createdAt-a.createdAt).slice(0,20)
  if (!result.length || !result.some(p=>fields.some(k=>p[k]!==null))) throw new Error('Empty page')
  return result
}

const midnight = ms => Math.floor(ms/day)*day
export function collector({filename=resolve('data/tactics.sqlite'), key=localKey, send=fetch, download=fetch, clock=Date.now}={}) {
  if (filename !== ':memory:') mkdirSync(dirname(filename),{recursive:true})
  const db = new DatabaseSync(filename)
  db.exec(`
    PRAGMA busy_timeout = 4000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS accounts (castle TEXT PRIMARY KEY, handle TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS avatar_cache (handle TEXT PRIMARY KEY, url TEXT NOT NULL, image TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY, handle TEXT NOT NULL, at INTEGER NOT NULL, posts TEXT NOT NULL CHECK(json_valid(posts))
    );
    CREATE INDEX IF NOT EXISTS snapshots_by_time ON snapshots(handle,at DESC);
    CREATE TABLE IF NOT EXISTS attempts (
      id INTEGER PRIMARY KEY, handle TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS attempts_by_time ON attempts(at);
  `)
  const register = db.prepare('INSERT INTO accounts VALUES(?,?) ON CONFLICT(castle) DO UPDATE SET handle=excluded.handle')
  for (const mapping of Object.entries(castles)) register.run(...mapping)

  function latest(handle, source='Cached') {
    const read = row=>({ id:String(row.id), at:row.at, posts:JSON.parse(row.posts) })
    const rows=db.prepare('SELECT id,at,posts FROM snapshots WHERE handle=? ORDER BY at DESC,id DESC LIMIT 4').all(handle)
    if (!rows.length) return null
    return summarize(read(rows[0]),rows.slice(1).map(read),source)
  }
  function remaining(now) {
    return Math.max(0,limits.perDay-db.prepare('SELECT COUNT(*) n FROM attempts WHERE at>=?').get(midnight(now)).n)
  }
  function nextAt(handle,now) {
    const last=db.prepare('SELECT MAX(at) t FROM attempts WHERE handle=?').get(handle).t
    const capture=db.prepare('SELECT MAX(at) t FROM snapshots WHERE handle=?').get(handle).t
    return Math.max(!remaining(now) || (last!==null && last>=midnight(now)) ? midnight(now)+day : 0,
      last===null ? 0 : Math.max(last,capture ?? last)+limits.cooldown)
  }
  function read(liveCastle) {
    const now=clock()
    return { enabled:Boolean(key()), remaining:remaining(now), limit:limits.perDay,
      accounts:Object.fromEntries(Object.entries(castles).map(([home,handle])=>[home,{
        handle, nextAt:nextAt(handle,now), snapshot:latest(handle,home===liveCastle ? 'Live' : 'Cached'),
        avatar:db.prepare('SELECT image FROM avatar_cache WHERE handle=?').get(handle)?.image
      }])) }
  }

  function reserve(handle,now) {
    // Reserve before the network call, including failures and process exits.
    // BEGIN IMMEDIATE also serializes the CLI and the local dev server.
    db.exec('BEGIN IMMEDIATE')
    try {
      if (now < nextAt(handle,now)) { db.exec('ROLLBACK'); return null }
      const id=db.prepare("INSERT INTO attempts(handle,at,status) VALUES(?,?,'pending')").run(handle,now).lastInsertRowid
      db.exec('COMMIT')
      return id
    } catch (error) { db.exec('ROLLBACK'); throw error }
  }
  async function refresh(home) {
    if (!Object.hasOwn(castles,home)) return { status:404, error:'Unknown castle.' }
    const handle=castles[home]
    const secret=key()
    if (!secret) return { status:503, error:'No key configured. Using saved data.' }
    const id=reserve(handle,clock())
    if (id===null) return { status:429, error:'Daily limit or cooldown active.' }
    const finish=db.prepare('UPDATE attempts SET status=? WHERE id=?')
    try {
      const url=new URL('https://api.twitterapi.io/twitter/user/last_tweets')
      url.searchParams.set('userName',handle)
      url.searchParams.set('includeReplies','false')
      const response=await send(url,{method:'GET',redirect:'error',headers:{'X-API-Key':secret},signal:AbortSignal.timeout(15000)})
      if (!response.ok) throw new Error('Provider unavailable')
      const body=await response.json()
      const at=clock()
      const posts=originals(body,handle,at)
      db.prepare('INSERT INTO snapshots(handle,at,posts) VALUES(?,?,?)').run(handle,at,JSON.stringify(posts))
      finish.run('ok',id)
      // Picture errors must never invalidate good metrics.
      await cacheAvatar(db,handle,body.data.tweets,download).catch(()=>{})
      return { status:200 }
    } catch {
      finish.run('failed',id)
      return { status:502, error:'Refresh failed. Previous data kept. No retry.' }
    }
  }
  return {read,refresh,close:()=>db.close()}
}
