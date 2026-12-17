import { initialCastles, profileFor, realms, type Castle, type Realm } from '../map.ts'

// Browser-only view. The rules and server never mutate the seeded roster.
export const roster:Realm[]=realms.slice()
export function syncRoster(castles:Castle[]=initialCastles){
  if(roster.length===castles.length&&castles.every((c,i)=>roster[i].home===c.home))return false
  roster.splice(0,roster.length,...castles.map((c,i)=>({...profileFor(i),home:c.home})))
  return true
}
