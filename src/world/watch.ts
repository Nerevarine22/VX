import type { Result } from './protocol.ts'

export const base=import.meta.env.VITE_WORLD_URL==='self' ? location.origin : import.meta.env.VITE_WORLD_URL
export const expectedRegion=import.meta.env.VITE_WORLD_REGION||'frontier'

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
