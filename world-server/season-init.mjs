import { readFileSync } from 'node:fs'
import { withDatabase } from '../server/postgres.mjs'
import { region,worldUrl } from './init.mjs'
import { seedSeason } from './season.ts'

export const seasonSchema=readFileSync(new URL('./season.sql',import.meta.url),'utf8')
if(import.meta.main){
  const url=worldUrl()
  if(!url)throw Error('Set WORLD_DATABASE_URL for the isolated test branch first.')
  await withDatabase(url,async db=>{
    await db.query('BEGIN')
    try{
      const test=await db.query('SELECT seat FROM world_players WHERE region=$1 AND seat IN (0,1)',[region])
      if(test.rows.length!==2)throw Error('Initialize the two castle invitations first.')
      await db.query(seasonSchema)
      await seedSeason(db,region,Date.now())
      await db.query('COMMIT')
    }catch(err){await db.query('ROLLBACK');throw err}
  })
  console.log('Raid playtest ready. Existing maps and progress preserved.')
}
