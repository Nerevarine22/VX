import { seasonVersion as rules, type Command, type Reply, type Update } from './protocol.ts'
import { authorization, testProfile } from '../world/testAccess.ts'

const api=import.meta.env.VITE_WORLD_URL==='self'?location.origin:import.meta.env.VITE_WORLD_URL
const key='vx.season.'+api
let token=''
try{token=sessionStorage.getItem(key)??''}catch{/* Session only. */}
if(/^#invite=[\w-]{43}$/.test(location.hash)){
  token=location.hash.slice(8)
  history.replaceState(null,'',location.pathname+location.search)
}
export const local=!!import.meta.env.VITE_LOCAL_SEATS
export const publicSeats=import.meta.env.VITE_OPEN_TEST_CASTLES==='true'
export const accelerated=!!import.meta.env.VITE_TEST_SEASON
export const signedIn=()=>!!token
// Only extract the invite. Never navigate or send a request to a pasted URL.
export function useInvite(value:string){
  const match=value.trim().match(/^(?:https:\/\/[^#\s]+#invite=)?([\w-]{43})$/)
  if(!match)throw Error('Paste the private castle link or code.')
  token=match[1]
}
export async function identity(seat:number){
  if(publicSeats)return testProfile(seat)
  if(!local)throw Error('Open the private season link for your castle.')
  const response=await fetch('/local-seat?seat='+seat,{method:'POST'})
  if(!response.ok)throw Error('Test seat unavailable.')
  return response.text()
}
let offset=0,sequence=0,latest=0
export const now=()=>Date.now()+offset
export async function send(command:Command,credential=token):Promise<Reply>{
  const seq=++sequence
  const body=JSON.stringify({...command,rules})
  const res=await fetch(new URL('/season',api),{method:'POST',body,redirect:'error',
    headers:{'Content-Type':'application/json',Authorization:authorization(credential)},
    keepalive:command.action==='checkpoint'&&body.length<32000,signal:AbortSignal.timeout(18000)})
  const reply:Reply=await res.json().catch(()=>({}))
  if(!res.ok||reply.error)throw Error(reply.error||'Cannot reach the test season. Retry.')
  if(seq>=latest&&reply.now){
    latest=seq
    offset=reply.now-Date.now()
  }
  if(reply.session&&seq>=latest){
    token=credential
    try{sessionStorage.setItem(key,token)}catch{/* Private browsing. */}
  }
  return reply
}
export function watch(onChange:(packet:Update)=>void,ready:(online:boolean)=>void){
  const url=new URL('/season-watch',api)
  url.protocol=url.protocol==='https:'?'wss:':'ws:'
  let attempts=0
  function connect(){
    const ws=new WebSocket(url)
    let last=Date.now()
    ws.onmessage=e=>{
      last=Date.now()
      if(e.data==='ready'){attempts=0;ready(true);return}
      if(e.data!=='pong')onChange(JSON.parse(e.data))
    }
    const keep=setInterval(()=>{
      if(Date.now()-last>55000)ws.close()
      else if(ws.readyState===WebSocket.OPEN)ws.send('ping')
    },22000)
    ws.onclose=()=>{
      clearInterval(keep)
      ready(false)
      setTimeout(connect,Math.min(20000,1000*2**attempts++))
    }
  }
  connect()
}
