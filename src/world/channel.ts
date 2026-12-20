import { rulesVersion, type Result } from './protocol.ts'
import { authorization, demoSeat } from './testAccess.ts'

const base=import.meta.env.VITE_WORLD_URL==='self' ? location.origin : import.meta.env.VITE_WORLD_URL
export const publicSeats=import.meta.env.VITE_OPEN_TEST_CASTLES==='true'
// A deployment can briefly serve two Worker versions. Never compare
// revision numbers across independent maps, even after reconnecting.
const expectedRegion=import.meta.env.VITE_WORLD_REGION||'frontier'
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

// Full snapshots and monotonically increasing revisions make reconnects and
// duplicate delivery safe, including when the next socket lands on a new shard.
export function watch(update:(data:Result)=>void, status:(connected:boolean)=>void) {
  let socket:WebSocket|undefined, last=0, attempts=0, retry=0
  const endpoint=new URL('/watch',base)
  endpoint.protocol=endpoint.protocol==='https:'?'wss:':'ws:'
  function connect(){
    clearTimeout(retry)
    const current=new WebSocket(endpoint)
    socket=current
    last=Date.now()
    current.onmessage=event=>{
      if (socket!==current) return
      last=Date.now()
      if (event.data==='pong') return
      const msg=JSON.parse(event.data)
      if (msg.board?.region!==expectedRegion) {
        status(false)
        current.close(4001,'Wrong region')
        return
      }
      attempts=0
      status(true)
      update(msg)
    }
    current.onclose=()=>{
      if (socket!==current) return
      status(false)
      retry=window.setTimeout(connect,Math.min(30000,600*2**attempts++)+Math.random()*500)
    }
    current.onerror=()=>current.close()
  }
  function refresh() {
    if (!socket || socket.readyState>1 || Date.now()-last>55000) {
      status(false)
      socket?.close()
      connect()
    } else if (socket.readyState===1) socket.send('ping')
  }
  setInterval(refresh,20000)
  window.addEventListener('online',refresh)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
  connect()
  return ()=>{ socket?.close(); connect() }
}
