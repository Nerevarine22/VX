import { collector } from './collector.mjs'
import { localKey, databaseUrl } from './settings.mjs'
import { readCache, refreshPostgres, withDatabase } from './postgres.mjs'

// An explicitly configured local Neon connection shares Vercel's paid budget.
// Do not fall back to a second paid ledger if that connection fails.
export function localStore() {
  const url=databaseUrl()
  if (!url) return collector()
  return {
    read:liveCastle=>withDatabase(url,db=>readCache(db,{dev:true,enabled:Boolean(localKey()),liveCastle})),
    refresh:home=>withDatabase(url,db=>refreshPostgres(db,home,{key:localKey})),
    close() {},
  }
}
