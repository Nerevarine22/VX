import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { localKey } from './settings.mjs'
import { dirname, resolve } from 'node:path'
import { summarize } from '../src/defense/metrics.ts'
import { castles, limits, midnight, availableAt, refreshCastle } from './provider.mjs'
export { castles, originals } from './provider.mjs'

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
    return availableAt(now,remaining(now),last,capture)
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
  const finish=db.prepare('UPDATE attempts SET status=? WHERE id=?')
  const storage={
    reserve,
    save(id,handle,at,posts) {
      db.prepare('INSERT INTO snapshots(handle,at,posts) VALUES(?,?,?)').run(handle,at,JSON.stringify(posts))
      finish.run('ok',id)
    },
    fail:id=>finish.run('failed',id),
    avatarUrl:handle=>db.prepare('SELECT url FROM avatar_cache WHERE handle=?').get(handle)?.url,
    saveAvatar:(handle,{url,image})=>db.prepare('INSERT OR REPLACE INTO avatar_cache(handle,url,image) VALUES(?,?,?)').run(handle,url,image),
  }
  const refresh=home=>refreshCastle(home,storage,{key,clock,send,download})
  return {read,refresh,close:()=>db.close()}
}
