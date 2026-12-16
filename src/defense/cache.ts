import {creators} from '../map.ts'
import type {CreatorId} from '../map.ts'
import {fixture} from './metrics.ts'
import type {Summary} from './metrics.ts'

interface Account { handle:string; nextAt:number; snapshot:Summary|null; avatar?:string }
interface Cache { dev:boolean; enabled:boolean; remaining:number; limit:number; accounts:Record<string,Account> }
const initial=typeof document==='undefined' ? '' : document.getElementById('castle-cache')?.textContent
export let cache:Cache=initial ? JSON.parse(initial) : {dev:false,enabled:false,remaining:0,limit:2,accounts:{}}
export const account=(id:CreatorId)=>cache.accounts[creators[id].home]
export const metricsFor=(id:CreatorId,now:number)=>account(id)?.snapshot ?? fixture(id,now)

function updatePortraits() {
  if (typeof document==='undefined') return
  creators.forEach(c=>{
    const image=cache.accounts[c.home]?.avatar
    if (image && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) {
      document.documentElement.style.setProperty('--portrait-'+c.home,'url("'+image+'")')
    }
  })
}
updatePortraits()

export async function refreshMetrics(id:CreatorId) {
  if (!cache.dev || !account(id)) return 'Local development only.'
  try {
    const reply=await fetch('/api/defense/refresh/'+creators[id].home,{
      method:'POST',headers:{'X-Castle-Action':'refresh'},redirect:'error',
    })
    const data=await reply.json()
    if (data.accounts) {cache=data;updatePortraits()}
    return data.error ?? 'Snapshot saved.'
  } catch { return 'Refresh failed. Saved metrics retained.' }
}
