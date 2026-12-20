import { DurableObject } from 'cloudflare:workers'
import { Client } from '@neondatabase/serverless'
import { executeSeason,type SeasonCommand } from './season.ts'
import type { Reply,Update } from '../src/season/protocol.ts'
import { collect } from './collection.ts'
import { digest, execute } from './store.ts'
import type { Command, Query } from './store.ts'
import type { Board } from '../src/world/protocol.ts'
import { demoSeat, testSeat } from '../src/world/testAccess.ts'

interface Env {
  ROOMS:DurableObjectNamespace<MapRoom>
  COORDINATORS:DurableObjectNamespace<Coordinator>
  SEASON_WRITES:RateLimit
  WRITES:RateLimit
  DATABASE_URL:string
  TWITTERAPI_IO_KEY?:string
  REGION:string
  APP_ORIGIN:string
  CHANNELS:string
  OPEN_TEST_CASTLES?:string
  // Injected by Miniflare only. There is no public database proxy.
  LOCAL_STORE?:Fetcher
}
type Data = Awaited<ReturnType<typeof execute>>
async function call(env:Env,op:Omit<Command,'region'>):Promise<Data> {
  const cmd={...op,region:env.REGION}
  if (env.LOCAL_STORE) {
    const res=await env.LOCAL_STORE.fetch('http://local/command',{method:'POST',body:JSON.stringify(cmd)})
    if (!res.ok) throw Error('Local storage unavailable')
    return res.json()
  }
  return connected(env,db=>execute(db,cmd))
}

async function connected<T>(env:Env,work:(db:import('./store.ts').Database)=>Promise<T>):Promise<T> {
  const client=new Client({connectionString:env.DATABASE_URL,connectionTimeoutMillis:6000,query_timeout:9000})
  client.on('error',()=>{})
  try {
    await client.connect()
    const query:Query['query']=(sql,args)=>client.query(sql,args)
    return await work({query,async transaction(work){
      await query('BEGIN')
      try {
        const result=await work({query})
        await query('COMMIT')
        return result
      } catch (err) {
        await query('ROLLBACK').catch(()=>{})
        throw err
      }
    }})
  } finally { await client.end().catch(()=>{}) }
}

const room=(env:Env,index:number)=>env.ROOMS.get(env.ROOMS.idFromName(env.REGION+':'+index))
const channels=(env:Env)=>Math.min(24,Math.max(1,Number(env.CHANNELS)||1))

// No broadcast can happen before the commit. A failed shard leaves a durable
// outbox row. Newer full snapshots supersede all older unacknowledged ones.
async function publish(env:Env,board:Board) {
  const body=JSON.stringify(board)
  await Promise.all(Array.from({length:channels(env)},async (_,i)=>{
    const res=await room(env,i).fetch('https://room/update',{method:'POST',body})
    if (!res.ok) throw Error('Map delivery failed')
  }))
  await call(env,{action:'ack',body:{revision:board.revision}})
}

const coordinator=(env:Env)=>env.COORDINATORS.get(env.COORDINATORS.idFromName(env.REGION))

// One coordinator per independent border. Leave the socket shards free to
// deliver updates while this object authenticates and re-simulates combat.
// The SQL transaction, not the lifetime of this object, enforces ownership.
const seasonRoom=(env:Env,i:number)=>env.ROOMS.get(env.ROOMS.idFromName(env.REGION+':season:'+i))
const seasonCoordinator=(env:Env)=>env.COORDINATORS.get(env.COORDINATORS.idFromName(env.REGION+':season'))
async function seasonal(env:Env,op:Omit<SeasonCommand,'region'>):Promise<Reply>{
  const cmd={...op,region:env.REGION}
  if(env.LOCAL_STORE){
    const res=await env.LOCAL_STORE.fetch('http://local/season',{method:'POST',body:JSON.stringify(cmd)})
    if(!res.ok)throw Error('Season unavailable')
    return res.json()
  }
  return connected(env,db=>executeSeason(db,cmd))
}
export class Coordinator extends DurableObject<Env> {
  private async seasonWake(wake:number){
    await this.ctx.blockConcurrencyWhile(async()=>{
      const alarm=await this.ctx.storage.getAlarm()
      if(!alarm||alarm>wake)await this.ctx.storage.setAlarm(Math.max(Date.now()+100,wake))
    })
  }
  private async deliver(packet:Update){
    try{
      const body=JSON.stringify(packet)
      await Promise.all(Array.from({length:channels(this.env)},async(_,i)=>{
        const res=await seasonRoom(this.env,i).fetch('https://room/patch',{method:'POST',body})
        if(!res.ok)throw Error('Season event pending')
      }))
      await seasonal(this.env,{system:'sent',body:{revision:packet.revision}})
    }catch{await this.seasonWake(Date.now()+3000)}
  }
  private async seasonAlarm(){
    const {wake,update}=await seasonal(this.env,{system:'sweep'})
    if(wake)await this.seasonWake(wake)
    if(update){
      await this.deliver(update)
      await this.seasonWake(Date.now()+1000)
    }
  }
  private async send(board:Board) {
    try { await publish(this.env,board) }
    catch {
      console.warn('Map update queued for redelivery.')
      await this.ctx.storage.setAlarm(Date.now()+15000)
    }
  }
  async fetch(req:Request) {
    const path=new URL(req.url).pathname
    const access={
      tokenHash:req.headers.get('X-Invite-Digest')??undefined,
      demoSeat:this.env.OPEN_TEST_CASTLES==='true'?testSeat(req.headers.get('X-Test-Seat')):undefined,
    }
    if(path==='/season'){
      const body=await parse(req,400000)
      if(!body)return Response.json({error:'Invalid command.'},{status:400})
      const reply=await seasonal(this.env,{body,...access})
      if(reply.wake)await this.seasonWake(reply.wake)
      if(reply.update)this.ctx.waitUntil(this.deliver(reply.update))
      return Response.json(reply,{status:reply.status??200})
    }
    if(path==='/season-maintenance'){
      await this.seasonAlarm()
      return new Response(null,{status:204})
    }
    if (path==='/daily' && this.env.TWITTERAPI_IO_KEY) {
      const key=this.env.TWITTERAPI_IO_KEY
      try {
        const statuses=await connected(this.env,db=>collect(db,key))
        if (statuses.some(status=>status!==200 && status!==429)) console.warn('Daily metrics incomplete.')
      } catch { console.warn('Daily metrics unavailable. No retry.') }
    }
    if (path==='/maintenance' || path==='/daily') {
      await this.alarm()
      return new Response(null,{status:204})
    }
    const action=path.slice(1) as 'session'|'defend'|'start'|'finish'|'forfeit'|'found'|'move'
    const body=await parse(req,action==='finish'?MAX_BODY:1024)
    if (!body) return Response.json({error:'Invalid request.'},{status:400})
    const result=await call(this.env,{action,body,...access})
    if (result.error) return Response.json({error:result.error},{status:result.status??400})
    const {seat,board,receipt,now}=result
    if (result.publish && board) {
      if (board.active) await this.ctx.storage.setAlarm(board.active.expires)
      this.ctx.waitUntil(this.send(board))
    }
    return Response.json({seat,board,receipt,now})
  }
  async alarm() {
    if(this.ctx.id.equals(this.env.COORDINATORS.idFromName(this.env.REGION+':season')))return this.seasonAlarm()
    const {board,publish:pending}=await call(this.env,{action:'maintenance'})
    if (!board) throw Error('Missing region')
    if (board.active) await this.ctx.storage.setAlarm(board.active.expires)
    if (pending) await publish(this.env,board)
  }
}

export class MapRoom extends DurableObject<Env> {
  private cached?:Board
  private refreshed=0
  private loading?:Promise<void>
  constructor(ctx:DurableObjectState,env:Env) {
    super(ctx,env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'))
  }
  private packet() { return JSON.stringify({board:this.cached,now:Date.now()}) }
  private update(next:Board) {
    if (this.cached && next.revision<=this.cached.revision) return
    this.cached=next
    this.refreshed=Date.now()
    const packet=this.packet()
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(packet) } catch { ws.close(1011,'Reconnect') }
    }
  }
  async fetch(req:Request) {
    const path=new URL(req.url).pathname
    if(path==='/patch'){
      const packet=await req.text()
      for(const ws of this.ctx.getWebSockets()){
        try{ws.send(packet)}catch{ws.close(1011,'Reconnect')}
      }
      return new Response(null,{status:204})
    }
    if(path==='/season-watch'){
      const pair=new WebSocketPair()
      this.ctx.acceptWebSocket(pair[1])
      pair[1].send('ready')
      return new Response(null,{status:101,webSocket:pair[0]})
    }
    if (req.method==='POST') {
      const board=await req.json<Board>()
      this.update(board)
      return new Response(null,{status:204})
    }
    if (!this.cached || Date.now()-this.refreshed>60_000) {
      this.loading??=call(this.env,{action:'snapshot'}).then(({board})=>{
        if (!board) throw Error('Map unavailable')
        this.update(board)
        this.refreshed=Date.now()
      }).finally(()=>{this.loading=undefined})
      await this.loading
    }
    const pair=new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    pair[1].send(this.packet())
    return new Response(null,{status:101,webSocket:pair[0]})
  }
  webSocketMessage(ws:WebSocket) { ws.close(1008,'Read-only channel') }
  webSocketClose(ws:WebSocket) { ws.close(1000) }
  webSocketError(ws:WebSocket) { ws.close(1011) }
}

const MAX_BODY=1_500_000
async function parse(req:Request,max:number) {
  if (Number(req.headers.get('Content-Length'))>max || !req.body) return
  const reader=req.body.getReader(), decoder=new TextDecoder()
  let size=0,value=''
  for (;;) {
    const {value:chunk,done}=await reader.read()
    if (done) break
    size+=chunk.length
    if (size>max) { await reader.cancel(); return }
    value+=decoder.decode(chunk,{stream:true})
  }
  try {
    const obj=JSON.parse(value+decoder.decode())
    if (obj && typeof obj==='object' && !Array.isArray(obj)) return obj
  } catch { /* reject malformed bodies */ }
}

export default {
  async fetch(req:Request,env:Env) {
    const path=new URL(req.url).pathname
    const origin=req.headers.get('Origin')??''
    if (!origin || (origin!==new URL(req.url).origin && !env.APP_ORIGIN.split(',').includes(origin))) return new Response(null,{status:403})
    const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
      'Access-Control-Allow-Headers':'Content-Type, Authorization','Vary':'Origin','Cache-Control':'no-store'}
    const fail=(status:number,error:string)=>Response.json({error},{status,headers})
    if (req.method==='OPTIONS') return new Response(null,{status:204,headers})
    try {
      if(path==='/season-watch'&&req.method==='GET'&&req.headers.get('Upgrade')?.toLowerCase()==='websocket'){
        const index=crypto.getRandomValues(new Uint32Array(1))[0]%channels(env)
        return seasonRoom(env,index).fetch('https://room/season-watch',{headers:{Upgrade:'websocket'}})
      }
      if (path==='/watch' && req.method==='GET' && req.headers.get('Upgrade')?.toLowerCase()==='websocket') {
        const index=crypto.getRandomValues(new Uint32Array(1))[0]%channels(env)
        return room(env,index).fetch('https://room/watch',{headers:{Upgrade:'websocket'}})
      }
      const routes=['season','session','defend','start','finish','forfeit','found','move'] as const
      const action=routes.find(a=>path==='/'+a)
      if (!action || req.method!=='POST') return fail(404,'Not found.')
      if (!(await (action==='season'?env.SEASON_WRITES:env.WRITES).limit({key:req.headers.get('CF-Connecting-IP')||'local'})).success) {
        return fail(429,'Too many requests. Wait a minute.')
      }
      const auth=req.headers.get('Authorization')
      const token=auth?.match(/^Bearer ([\w-]{43})$/)?.[1]
      const seat=env.OPEN_TEST_CASTLES==='true'&&action!=='found'?demoSeat(auth):undefined
      if (!token&&seat===undefined) return fail(401,'Choose a test castle or open a private link.')
      // Rebuild the internal headers. A public selector never yields a private key.
      const access=new Headers()
      if(token)access.set('X-Invite-Digest',await digest(token))
      else access.set('X-Test-Seat',String(seat))
      const response=await (action==='season'?seasonCoordinator(env):coordinator(env)).fetch('https://private/'+action,{
        method:'POST',body:req.body,headers:access,
      })
      return new Response(response.body,{status:response.status,headers:{...headers,'Content-Type':'application/json'}})
    } catch {
      return fail(503,'World temporarily unavailable. Try again.')
    }
  },
  async scheduled(event:ScheduledController,env:Env) {
    event.noRetry()
    await seasonCoordinator(env).fetch('https://private/season-maintenance').catch(()=>console.warn('Season maintenance delayed'))
    const task=new Date(event.scheduledTime).getUTCHours()===17?'daily':'maintenance'
    const response=await coordinator(env).fetch('https://private/'+task)
    if (!response.ok) throw Error('Maintenance unavailable')
  },
} satisfies ExportedHandler<Env>
