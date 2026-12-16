import { availableAt, castles, limits, midnight, refreshCastle } from './provider.mjs'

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
export function writeLocked(db,work,initialize=true) {
  return transaction(db,async()=>{
    await db.query('SELECT pg_advisory_xact_lock(15902241)')
    if (!initialize) return work()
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

export async function budget(db,now) {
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

export function refreshPostgres(db,home,options,{initialize=true,avatars=true}={}) {
  return refreshCastle(home,{
    reserve(handle,at) {
      return writeLocked(db,async()=>{
        const {next}=await budget(db,at)
        if (at<next[handle]) return null
        const utc=midnight(at)
        const result=await db.query(`INSERT INTO tactics_attempts(handle,utc_day,at,status)
          VALUES($1,$2,$3,'pending') ON CONFLICT DO NOTHING RETURNING handle`,[handle,utc,at])
        return result.rows.length ? [handle,utc] : null
      },initialize)
    },
    save(id,handle,at,posts) {
      return transaction(db,async()=>{
        await db.query('INSERT INTO tactics_snapshots(handle,at,posts) VALUES($1,$2,$3::jsonb)',
          [handle,at,JSON.stringify(posts)])
        await db.query("UPDATE tactics_attempts SET status='ok' WHERE handle=$1 AND utc_day=$2",id)
      })
    },
    fail:id=>db.query("UPDATE tactics_attempts SET status='failed' WHERE handle=$1 AND utc_day=$2",id),
    avatarUrl:avatars ? async handle=>{
      return (await db.query('SELECT url FROM tactics_avatars WHERE handle=$1',[handle])).rows[0]?.url
    } : undefined,
    saveAvatar:(handle,{url,image})=>db.query(`INSERT INTO tactics_avatars(handle,url,image)
      VALUES($1,$2,$3) ON CONFLICT(handle) DO UPDATE SET url=excluded.url,image=excluded.image`,[handle,url,image]),
  },options)
}
