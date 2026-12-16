import { DatabaseSync } from 'node:sqlite'
import { castles, midnight } from './provider.mjs'
import { withDatabase, writeLocked } from './postgres.mjs'
import { databaseUrl } from './settings.mjs'

// Read a consistent local snapshot. Never open an absent file for writing or
// send the whole SQLite database, credentials or browser saves to Postgres.
export async function importHistory(db,filename='data/tactics.sqlite') {
  const local=new DatabaseSync(filename,{readOnly:true})
  const history=[]
  try {
    local.exec('BEGIN')
    const avatars=local.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='avatar_cache'").get()
    for (const handle of Object.values(castles)) {
      history.push({
        handle,
        snapshots:local.prepare('SELECT at,posts FROM snapshots WHERE handle=?').all(handle),
        attempts:local.prepare('SELECT at,status FROM attempts WHERE handle=? ORDER BY at DESC').all(handle),
        avatar:avatars && local.prepare('SELECT url,image FROM avatar_cache WHERE handle=?').get(handle),
      })
    }
    local.exec('COMMIT')
  } finally { local.close() }

  return writeLocked(db,async()=>{
    const added={snapshots:0,attempts:0,avatars:0}
    for (const {handle,snapshots,attempts,avatar} of history) {
      for (const {at,posts} of snapshots) {
        const result=await db.query(`INSERT INTO tactics_snapshots(handle,at,posts)
          VALUES($1,$2,$3::jsonb) ON CONFLICT DO NOTHING RETURNING at`,[handle,at,posts])
        added.snapshots+=result.rows.length
      }
      for (const {at,status} of attempts) {
        const result=await db.query(`INSERT INTO tactics_attempts(handle,utc_day,at,status)
          VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING at`,[handle,midnight(at),at,status])
        added.attempts+=result.rows.length
      }
      if (avatar) {
        const result=await db.query(`INSERT INTO tactics_avatars(handle,url,image)
          VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING handle`,[handle,avatar.url,avatar.image])
        added.avatars+=result.rows.length
      }
    }
    return added
  })
}

if (import.meta.main) {
  try {
    const url=databaseUrl()
    if (!url) {
      console.error('Set DATABASE_URL in .env.local before importing the local SQLite history.')
      process.exitCode=1
    } else {
      const added=await withDatabase(url,db=>importHistory(db))
      console.log('PostgreSQL import complete. New records',added)
    }
  } catch {
    console.error('Import failed. Check DATABASE_URL, table permissions and data/tactics.sqlite.')
    process.exitCode=1
  }
}
