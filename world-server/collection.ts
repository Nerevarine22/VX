import { refreshPostgres } from '../server/metrics-sql.mjs'
import { creators } from '../src/map.ts'
import type { Query } from './store.ts'

// No public route invokes this. The same per-handle, per-day reservation as
// Vercel is committed before each paid call. Never replay a failed operation.
export async function collect(db:Query,key:string,clock=Date.now,send=fetch) {
  if (!key.trim()) return []
  const results:number[]=[]
  for (const {home} of creators.slice(0,2)) {
    const {status}=await refreshPostgres(db,home,{key:()=>key.trim(),clock,send},
      {initialize:false,avatars:false})
    results.push(status)
  }
  return results
}
