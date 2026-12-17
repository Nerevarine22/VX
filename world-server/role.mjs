// Run after world:init on the test branch. Only this restricted login goes to Cloudflare.
import { writeFileSync, existsSync } from 'node:fs'
import { withDatabase } from '../server/postgres.mjs'
import { worldUrl,token } from './init.mjs'

const path='data/worker-secrets.json'
if (!worldUrl() || existsSync(path)) throw Error('Set WORLD_DATABASE_URL first. Never overwrite a saved service login.')
const url=new URL(worldUrl())
const name='vx_frontier_worker'
const password=token()
try {
  await withDatabase(url.href,async db=>{
    await db.query('BEGIN')
    try {
      // Fixed identifier and generated base64url password. No user-provided SQL fragments.
      await db.query(`CREATE ROLE ${name} LOGIN PASSWORD '${password}'`)
      await db.query(`GRANT USAGE ON SCHEMA public TO ${name}`)
      await db.query(`GRANT SELECT ON tactics_snapshots,world_players TO ${name}`)
      await db.query('GRANT INSERT ON world_players,world_castles TO vx_frontier_worker')
      await db.query('GRANT SELECT,INSERT ON world_placements TO vx_frontier_worker')
      await db.query(`GRANT SELECT,UPDATE ON world_regions TO ${name}`)
      await db.query(`GRANT SELECT,INSERT,UPDATE ON world_raids TO ${name}`)
      await db.query(`GRANT INSERT ON world_transfers TO ${name}`)
      await db.query(`GRANT SELECT,INSERT,DELETE ON world_outbox TO ${name}`)
      url.username=name
      url.password=password
      url.searchParams.delete('channel_binding')
      url.searchParams.set('sslmode','require')
      writeFileSync(path,JSON.stringify({DATABASE_URL:url.href}),{flag:'wx',mode:0o600})
      await db.query('COMMIT')
    } catch (error) {
      await db.query('ROLLBACK')
      throw error
    }
  })
  console.log('Worker role created. Credentials saved outside the build.')
} catch (err) {
  console.error('Could not provision Worker role.',err.code)
  process.exitCode=1
}
