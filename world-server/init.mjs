import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { withDatabase } from '../server/postgres.mjs'
import { localSettings } from '../server/settings.mjs'
import { seed } from './store.ts'

export const region='frontier'
export const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8')
export const token=()=>randomBytes(32).toString('base64url')
export function keys(name) {
  mkdirSync('data',{recursive:true})
  const path='data/'+name+'.json'
  if (!existsSync(path)) writeFileSync(path,JSON.stringify([token(),token()]),{flag:'wx',mode:0o600})
  const values=JSON.parse(readFileSync(path,'utf8'))
  if (values.length!==2 || !values.every(v=>/^[\w-]{43}$/.test(v))) throw Error('Invalid key file')
  return values
}

export const worldUrl=()=>process.env.WORLD_DATABASE_URL || localSettings().WORLD_DATABASE_URL

if (import.meta.main) {
  if (!worldUrl()) throw Error('Set WORLD_DATABASE_URL to the designated Neon branch in .env.local')
  try {
    const invites=keys('world-invites')
    await withDatabase(worldUrl(),async db=>{
      await db.query('BEGIN')
      try {
        await db.query(schema)
        await seed(db,region,invites,Date.now())
        await db.query('COMMIT')
      } catch (error) {
        await db.query('ROLLBACK')
        throw error
      }
    })
    console.log('World initialized. Private castle invites stored in data/world-invites.json.')
  } catch {
    console.error('Initialization failed. Check the Neon branch, permissions and existing invites.')
    process.exitCode=1
  }
}
