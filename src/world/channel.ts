import { rulesVersion, type Result } from './protocol.ts'

const base=import.meta.env.VITE_WORLD_URL==='self' ? location.origin : import.meta.env.VITE_WORLD_URL
// A deployment can briefly serve two Worker versions. Never compare
// revision numbers across independent maps, even after reconnecting.
const expectedRegion=import.meta.env.VITE_WORLD_REGION||'frontier'
const key='vx.world.'+base+':'+expectedRegion
let token=''
try {
  token=sessionStorage.getItem(key)??''
} catch { /* In-memory invites still work in private browsing. */ }
if (/^#invite=[\w-]{43}$/.test(location.hash)) {
  token=location.hash.slice(8)
  history.replaceState(null,'',location.pathname+location.search)
}
export const invited=()=>Boolean(token)
export function setInvite(value:string) {
  token=value
  try {
    if (value) sessionStorage.setItem(key,value)
    else sessionStorage.removeItem(key)
  } catch { /* See above. */ }
}

export async function command(action:string,data:Record<string,unknown>={}):Promise<Result> {
  let res:Response
  try {
    res=await fetch(new URL('/'+action,base),{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify({...data,rules:rulesVersion})})
  } catch { throw Error('Server unavailable. Please reconnect and retry.') }
  const result=await res.json().catch(()=>null)
  if (!res.ok || !result?.board) {
    if (res.status===401) setInvite('')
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
