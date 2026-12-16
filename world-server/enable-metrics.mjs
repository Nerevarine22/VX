// Explicit operator action. Installs only the collector's minimal additional grants.
// No provider call or secret upload here.
import { readFileSync } from 'node:fs'
import { worldUrl } from './init.mjs'
import { withDatabase } from '../server/postgres.mjs'

if (!worldUrl()) throw Error('Set WORLD_DATABASE_URL to the target branch.')
try {
  await withDatabase(worldUrl(),async db=>{
    await db.query(readFileSync(new URL('./metrics.sql',import.meta.url),'utf8'))
  })
  console.log('Daily metrics grants applied. The Worker still requires a secret to collect.')
} catch {
  console.error('Metrics grants were not applied. Check branch and role.')
  process.exitCode=1
}
