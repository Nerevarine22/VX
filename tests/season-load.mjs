// Local-only exercise. One hundred watching sockets, two attacking accounts,
// ten day transitions. Performance figures are for this machine only.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import WebSocket from 'ws'
import {localWorld} from '../world-server/local.mjs'
import {stakes} from '../src/season/land.ts'
import {seasonVersion as rules} from '../src/season/protocol.ts'

const env=await localWorld({port:8795,ui:4193,channels:8,season:true})
const sockets=[],metrics={quote:[],start:[],settle:[],delivery:[]}
let start=0,expected=0
async function subscriber(){
  const socket=new WebSocket(env.api.replace('http:','ws:')+'/season-watch',{origin:env.origin})
  const s={socket,revision:0}
  sockets.push(s)
  const [welcome]=await once(socket,'message')
  assert.equal(String(welcome),'ready')
  socket.on('message',bytes=>{
    const packet=JSON.parse(String(bytes))
    assert.equal(packet.revision,s.revision+1)
    assert.deepEqual(Object.keys(packet).filter(k=>!['revision','season','lock','cells','change','captured','owner'].includes(k)),[])
    s.revision=packet.revision
    if(packet.change)metrics.delivery.push(performance.now()-start)
  })
}
async function flush(){
  const until=performance.now()+8000
  while(sockets.some(s=>s.revision!==expected)){
    if(performance.now()>until)throw Error('Missing live event')
    await new Promise(r=>setTimeout(r,5))
  }
}
async function call(seat,action,data={}){
  const before=performance.now()
  const res=await fetch(env.api+'/season',{method:'POST',headers:{Origin:env.origin,Authorization:'Bearer '+env.invites[seat],'Content-Type':'application/json'},body:JSON.stringify({action,rules,...data})})
  const result=await res.json()
  assert(res.ok,result.error)
  const sample=action==='forfeit'?'settle':action
  if(metrics[sample])metrics[sample].push(performance.now()-before)
  return result
}
try{
  for(let i=0;i<5;i++)await Promise.all(Array.from({length:20},subscriber))
  // Switch direction each day and transfer the exact same tile back.
  let focus={}
  for(let i=0;i<10;i++){
    const a=i%2,d=1-a
    const {session:s}=await call(a,i===0?'view':'advance')
    const p=stakes(s,a,d,1,focus)
    assert(p)
    const {offer}=await call(a,'quote',{...p,defender:d})
    const {run}=await call(a,'start',{...p,id:crypto.randomUUID(),tag:offer.tag,epoch:s.epoch,version:s.version,defender:d})
    expected++
    await flush()
    start=performance.now()
    const {report}=await call(a,'forfeit',{raid:run.id})
    expected++
    await flush()
    assert.deepEqual(report.cells,p.own)
    focus={own:report.cells}
  }
  assert.equal(metrics.delivery.length,1000)
  for(const [k,values] of Object.entries(metrics)){
    const sorted=values.toSorted((a,b)=>a-b)
    console.log(k,'samples',values.length,'median ms',Math.round(sorted[Math.floor(sorted.length*.5)]),'p95 ms',Math.round(sorted[Math.ceil(sorted.length*.95)-1]))
  }
}finally{
  for(const {socket} of sockets)socket.close()
  await env.close()
}