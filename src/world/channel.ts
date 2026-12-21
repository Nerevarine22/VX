import { rulesVersion, type Result } from './protocol.ts'
import { authorization, demoSeat } from './testAccess.ts'

import { base, expectedRegion } from './watch.ts'
export { watch } from './watch.ts'
export const publicSeats=import.meta.env.VITE_OPEN_TEST_CASTLES==='true'
const key='vx.world.'+base+':'+expectedRegion
const personal=key+':personal'
const pending=key+':pending'
let token=''
try {
  token=sessionStorage.getItem(key)??localStorage.getItem(personal)??localStorage.getItem(pending)??''
} catch { /* In-memory invites still work in private browsing. */ }
if (/^#invite=[\w-]{43}$/.test(location.hash)) {
  token=location.hash.slice(8)
  history.replaceState(null,'',location.pathname+location.search)
}
export const invited=()=>Boolean(token)
export const demoPlaying=()=>demoSeat(token)!==undefined
// Reuse the signed-in test seat in this tab without putting its invite in the URL.
export function openRaidTest(){
  if(!token)return
  const seat=demoSeat(token)
  if(seat!==undefined){
    location.assign('/?raids&raid=auto&seat='+seat)
    return
  }
  try{sessionStorage.setItem('vx.season.'+base,token)}
  catch{throw Error('Use the private raid link to open the test map.')}
  location.assign('/?raids&raid=auto')
}
// Create the private key before sending a founding request so a timeout
// can be retried with the same identity. Only the digest goes into storage
// on the server. Local demo invites stay session-only.
function newKey(){
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+','-').replaceAll('/','_').slice(0,43)
}
export function personalKey(){try{return localStorage.getItem(personal)??''}catch{return ''}}
// Persist before the first write. If the page closes after the transaction
// commits, the next session can still prove it owns the new castle.
let candidate=''
export function reserveKey(){
  try{
    candidate=personalKey()||localStorage.getItem(pending)||candidate||newKey()
    localStorage.setItem(pending,candidate)
  }catch{candidate||=newKey()}
  return candidate
}
export function savePersonal(value=token){
  setInvite(value)
  candidate=''
  try{
    localStorage.setItem(personal,value)
    localStorage.removeItem(pending)
  }catch{ /* The private link still works. */ }
}
export function privateLink(){return location.origin+location.pathname+'#invite='+token}
export function setInvite(value:string) {
  token=value
  try {
    if (value) sessionStorage.setItem(key,value)
    else {
      sessionStorage.removeItem(key)
      sessionStorage.removeItem('vx.season.'+base)
    }
  } catch { /* See above. */ }
}

export async function command(action:string,data:Record<string,unknown>={},credential=token):Promise<Result> {
  let res:Response
  try {
    res=await fetch(new URL('/'+action,base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{'Content-Type':'application/json',Authorization:authorization(credential)},
      body:JSON.stringify({...data,rules:rulesVersion})})
  } catch { throw Error('Server unavailable. Please reconnect and retry.') }
  const result=await res.json().catch(()=>null)
  if (!res.ok || !result?.board) {
    if (res.status===401 && token===credential){
      try {
        for(const stored of [personal,pending])if(localStorage.getItem(stored)===token)localStorage.removeItem(stored)
      }catch{ /* Storage disabled. */ }
      setInvite('')
    }
    throw Error(result?.error??'The world is temporarily unavailable.')
  }
  if (result.board.region!==expectedRegion) throw Error('Switching maps. Reconnect in a moment.')
  setInvite(token)
  return result
}
