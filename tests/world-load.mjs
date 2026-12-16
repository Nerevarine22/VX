// Local only. No external test target or production credentials are accepted.
import {freemem} from 'node:os'
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import {localWorld} from '../world-server/local.mjs'
import { rulesVersion } from '../src/world/protocol.ts'

const count=Number(process.argv[2]??500)
if (!Number.isInteger(count) || count<1 || count>10000) throw Error('Use 1 to 10000 local sockets.')
const channels=16
const env=await localWorld({port:8793,ui:4183,channels})
const sockets=[],begun=[],receipt=[],delays=[]
let started=0,dropped=0
const timeout=ms=>new Promise(r=>setTimeout(r,ms))
function subscribe() {
  const socket=new WebSocket(env.api.replace('http:','ws:')+'/watch',{
    origin:env.origin,perMessageDeflate:false,handshakeTimeout:16000,
  })
  sockets.push(socket)
  const ready=Promise.withResolvers()
  const active=Promise.withResolvers()
  begun.push(active.promise)
  const received=Promise.withResolvers()
  receipt.push(received.promise)
  socket.on('message',d=>{
    const {board}=JSON.parse(d)
    if (board.revision===0) ready.resolve()
    if (board.revision===1 && board.active) active.resolve()
    if (board.revision===2 && !socket.delivered &&
      ['G5','G6','G7'].every(id=>board.territory[id]===1)) {
      socket.delivered=true
      delays.push(performance.now()-started)
      received.resolve()
    }
  })
  socket.on('close',()=>dropped++)
  socket.on('error',err=>ready.reject(err))
  return ready.promise
}
try {
  for(let n=0;n<count;n+=100) {
    if (freemem()<1.5*2**30) throw Error('Stopping to preserve host memory.')
    await Promise.all(Array.from({length:Math.min(100,count-n)},subscribe))
    if (sockets.length%1000===0) console.log('Connected',sockets.length)
    await timeout(40)
  }
  const databaseReads=env.commands()
  assert.ok(databaseReads<=channels*2)
  const id=crypto.randomUUID()
  const post=path=>fetch(env.api+'/'+path,{
    method:'POST',headers:{Origin:env.origin,Authorization:'Bearer '+env.invites[0]},
    body:JSON.stringify({revision:0,rules:rulesVersion,id,defender:1}),
  })
  assert.equal((await post('start')).status,200)
  await Promise.race([Promise.all(begun),new Promise((_,reject)=>setTimeout(()=>reject(Error('Missing start')),15000).unref())])
  started=performance.now()
  const res=await post('forfeit')
  assert.equal(res.status,200)
  await Promise.race([Promise.all(receipt),new Promise(resolve=>setTimeout(resolve,15000).unref())])
  delays.sort((a,b)=>a-b)
  console.log({clients:count,channels,databaseReads,delivered:delays.length,dropped,
    localMsFromRequest:{p50:Math.round(delays[Math.floor(count*.5)]),p95:Math.round(delays[Math.floor(count*.95)]),last:Math.round(delays.at(-1))}})
  assert.equal(delays.length,count)
  assert.equal(dropped,0)
} finally {
  for (let i=0;i<sockets.length;i+=100) {
    for(const ws of sockets.slice(i,i+100)) ws.close()
    await timeout(12)
  }
  await env.close()
}
