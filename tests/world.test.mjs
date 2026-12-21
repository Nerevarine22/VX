import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { collect } from '../world-server/collection.ts'
import { token, schema } from '../world-server/init.mjs'
import { execute, seed, digest } from '../world-server/store.ts'
import { asGame, castleSummary, neighbors, raidWindow, rulesVersion } from '../src/world/protocol.ts'
import { record, verifyRun } from '../src/world/replay.ts'
import { createCombat, distance, step, GATE } from '../src/raid/combat.ts'
import { planSite } from '../src/world/settlement.ts'
import { byId, count, protectedFor, legacyWorld, legacyCastles, initialCastles, protectedTiles, realms, seedMap, seedWorld, worldCells, worldProtectedTiles } from '../src/map.ts'
import { day } from '../src/defense/metrics.ts'

import { startRaid } from '../src/raid/state.ts'
import { battleVersion,countTicks,stepMs } from '../src/season/battle.ts'
import { scriptedBattle } from './season-battle-script.mjs'
import { garrison } from '../src/world/encounter.ts'

const db=new PGlite()
await db.exec(schema)
const at=Date.UTC(2026,11,16,12)
after(()=>db.close())
async function setup(region) {
  const invites=[token(),token()]
  const hashes=await Promise.all(invites.map(digest))
  const init=()=>db.transaction(tx=>seed(tx,region,invites,at))
  await init()
  const send=(action,seat=0,body={},now=at)=>execute(db,{region,tokenHash:hashes[seat],action,body:{rules:rulesVersion,...body}},now)
  const start=(seat=0,revision=0,now=at,id=crypto.randomUUID())=>send('start',seat,{revision,defender:1-seat,id},now)
  return {init,send,start,invites}
}

function simulate(run,win) {
  const s=createCombat(run.tier,run.checkpoint,run.loadout.slots)
  const path=[[474,650],[557,344],[984,337],[1045,664],[763,815]].map(([x,y])=>({x,y}))
  const trace=[]
  let n=0
  for (let i=0;i<15000;i++) {
    if (s.phase==='defeat' || s.phase==='victory') break
    if (distance(s.player,path[n])<65) n=(n+1)%path.length
    const target=s.phase==='exit'?GATE:path[n]
    const priority=e=>distance(s.player,e)+(e.kind==='king'?2000:0)
    const enemy=s.enemies.slice().sort((a,b)=>priority(a)-priority(b))[0]
    const input={move:win?{x:Math.sign(target.x-s.player.x),y:Math.sign(target.y-s.player.y)}:{x:0,y:0},
      aim:enemy?{x:enemy.x,y:enemy.y-20}:GATE,fire:win,dodge:!!(win && enemy && distance(s.player,enemy)<95)}
    record(trace,input)
    step(s,input)
  }
  assert.equal(s.phase,win?'victory':'defeat')
  return trace
}

test('two seats race, authenticate independently and cannot forge a settlement or stake',async()=>{
  const {send,start,invites}=await setup('race')
  assert.equal((await send('session',9)).status,401)
  assert.equal((await send('start',0,{defender:0,id:crypto.randomUUID(),revision:0})).status,400)
  const results=await Promise.all([start(0),start(1)])
  assert.equal(results.filter(r=>r.status===409).length,1)
  const {board,seat}=results.find(r=>r.board)
  const {id}=board.active.run
  assert.equal((await start(seat,0,at,id)).board.revision,1)
  assert.equal((await send('forfeit',1-seat,{id})).status,404)
  assert.equal((await send('finish',seat,{id,outcome:'win',trace:[[1,0,0,0,0,0]]})).status,422)
  assert.equal((await send('finish',seat,{id,trace:[[500000,0,0,0,0,0]]})).status,422)
  assert.equal((await send('finish',seat,{id,trace:[[1,0,0,0,0,99]]})).status,422)
  assert.equal((await send('defend',seat,{cards:['Reach','Reach','Signal'],revision:1})).status,400)
  const snapshot=JSON.stringify(await send('snapshot'))
  for(const value of invites) assert.ok(!snapshot.includes(value) && !snapshot.includes(await digest(value)))
})

for (const win of [true,false]) test('replayed '+(win?'victory':'defeat')+' transfers only 3 legal tiles and returns the same receipt',async()=>{
  const region=win?'victory':'loss'
  const {send,start,init}=await setup(region)
  const seat=win?0:1
  const {board}=await start(seat)
  const {run}=board.active
  const trace=simulate(run,win)
  assert.ok(!verifyRun(run,trace,at+200))
  const end=at+240000
  assert.equal(verifyRun(run,trace,end).outcome,win?'win':'loss')
  const submit=()=>send('finish',seat,{id:run.id,trace,outcome:win?'loss':'win'},end)
  const [a,b]=await Promise.all([submit(),submit()])
  assert.deepEqual(a.receipt,b.receipt)
  assert.equal(a.board.revision,2)
  assert.equal(a.board.shields[1-seat],0)
  assert.equal(count(a.board.territory,seat),count(seedMap(),seat)+(win?3:-3))
  for(const cell of protectedTiles) assert.equal(a.board.territory[cell],seedMap()[cell])
  assert.equal((await db.query('SELECT * FROM world_transfers WHERE region=$1',[region])).rows.length,3)
  await init()
  assert.deepEqual((await send('snapshot')).board,a.board)
  const rematch=await start(seat,2,end)
  assert.ok(rematch.board.active)
  assert.notEqual(rematch.board.active.run.id,run.id)
  assert.notDeepEqual(rematch.board.active.run.stakes,run.stakes)
  assert.equal((await start(seat,3,end)).status,409)
  assert.deepEqual((await submit()).board,rematch.board)
  assert.equal((await db.query('SELECT * FROM world_transfers WHERE region=$1',[region])).rows.length,3)
})

test('an existing daily shield is ignored on reconnect, for spectators and on the first rematch',async()=>{
  const region='old-shield'
  const {send,start}=await setup(region)
  const board=(await send('session')).board
  board.shields[1]=at+day
  await db.query('UPDATE world_regions SET board=$1::jsonb WHERE region=$2',[JSON.stringify(board),region])
  for(const action of ['snapshot','session']){
    const fresh=(await send(action)).board
    assert.equal(fresh.shields[1],0)
    assert.equal(fresh.revision,0)
    assert.deepEqual(fresh.territory,board.territory)
    assert.ok(neighbors(fresh,0,at).some(n=>n.id===1&&!n.reason))
  }
  const first=await start()
  const loss=await send('forfeit',0,{id:first.board.active.run.id})
  assert.equal(loss.board.shields[1],0)
  assert.ok((await start(0,2,at)).board.active)
})

test('cached daily stats and defense changes never rewrite a running raid',async()=>{
  const {send,start}=await setup('cards')
  const post={id:'1',createdAt:at-3*day,viewCount:99,replyCount:3,quoteCount:1,retweetCount:0}
  for(const [time,value] of [[at-day,99],[at,100]]) {
    await db.query('INSERT INTO tactics_snapshots VALUES($1,$2,$3::jsonb)',['CrypoTerri',time,JSON.stringify([{...post,viewCount:value}])])
  }
  const data=await send('maintenance')
  assert.equal(data.board.summaries[1].values.viewCount,1)
  const cards=['Signal','Momentum','Reach']
  await send('defend',1,{cards,revision:1})
  const {board}=await start(0,2)
  const slots=board.active.run.loadout.slots
  assert.equal(slots[2].card,'Reach')
  assert.equal(slots[2].tier,1)
  const queued=await send('defend',1,{cards:cards.reverse(),revision:3})
  assert.deepEqual(queued.board.active,board.active)
  assert.deepEqual(queued.board.schedules[1].next,cards)
  assert.equal((await send('defend',1,{cards,revision:3})).status,409)
})

test('expiry, redelivery and out-of-order acknowledgements are idempotent',async()=>{
  const {send,start}=await setup('retry')
  const {board}=await start()
  const deadline=at+raidWindow
  const result=await send('maintenance',0,{},deadline)
  assert.equal(result.board.recent[0].expired,true)
  assert.equal(result.board.recent[0].winner,1)
  assert.equal(result.board.revision,2)
  await send('ack',0,{revision:1})
  assert.equal((await send('maintenance',0,{},deadline)).publish,true)
  await send('ack',0,{revision:2})
  assert.equal((await send('maintenance',0,{},deadline)).publish,false)
  const again=await send('finish',0,{id:board.active.run.id},deadline+1200)
  assert.equal(again.board.revision,2)
  assert.equal(again.receipt.outcome,'loss')
  assert.equal(again.board.shields[1],0)
  assert.ok((await start(0,2,deadline+1200)).board.active)
})

test('expanded frontier is deterministic, connected and leaves the original provinces intact',()=>{
  const first=seedWorld()
  assert.deepEqual(first,seedWorld())
  assert.equal(new Set(worldCells.map(c=>c.id)).size,5040)
  assert.equal(new Set(realms.map(c=>c.handle)).size,48)
  assert.equal(worldProtectedTiles.size,realms.length*2)
  assert.equal(byId.Z3.neighbors[0],'AA3')
  assert.equal(byId.AA3.neighbors[3],'Z3')
  for(const [id,owner] of Object.entries(seedMap())) assert.equal(first[id],owner)
  realms.forEach((c,id)=>{
    assert.equal(first[c.home],id)
    assert.equal([...worldProtectedTiles].filter(key=>first[key]===id).length,2)
    const reached=new Set([c.home])
    for (const cell of reached) for (const n of byId[cell].neighbors) if (first[n]===id) reached.add(n)
    assert.equal(reached.size,count(first,id),c.home)
    assert.equal(castleSummary({summaries:[]},id,at).source,'Mock')
  })
})

test('upgrade with live raids and the legacy defender foreign key preserves all progress',async()=>{
  const {send,init,start}=await setup('migration')
  // Simulate the old schema and an active raid on a six-castle save.
  const {board}=await start(1)
  const {id}=board.active.run
  delete board.atlasVersion
  board.territory={...seedMap(),D4:0,D3:0,E3:0}
  board.schedules[0]={day:1,today:['Momentum','Reach','Signal']}
  board.shields=[0,at+day]
  await db.query("UPDATE world_regions SET board=$1::jsonb WHERE region='migration'",[JSON.stringify(board)])
  await db.exec(`ALTER TABLE world_raids DROP CONSTRAINT world_raids_castle_fk;
    ALTER TABLE world_raids ADD FOREIGN KEY(region,defender) REFERENCES world_players;`)
  await db.exec(schema)
  await init()
  await db.exec(schema)
  await init()
  const next=(await send('session',1)).board
  assert.deepEqual(next.active,board.active)
  assert.equal(next.revision,board.revision+1)
  assert.equal(next.shields[1],0)
  assert.deepEqual(next.schedules,board.schedules)
  assert.deepEqual(next.territory,{...seedWorld(),...board.territory})
  assert.equal((await send('forfeit',1,{id})).receipt.transferred.length,3)
})

for (const seat of [0,1]) test('NPC raid for player '+seat+' validates the target, defense, result and new border',async()=>{
  const {send,init}=await setup('npc'+seat)
  const initial=(await send('session',seat)).board
  const available=neighbors(initial,seat,at).filter(n=>!n.reason).map(n=>n.id)
  assert.ok(available.length>=3 && available.includes(7))
  const request=(defender,revision=0,now=at)=>send('start',seat,{revision,defender,id:crypto.randomUUID()},now)
  for (const id of [seat,-1,48,'7',null,1.1]) assert.equal((await request(id)).status,400)
  for (const id of [4,47]) assert.equal((await request(id)).status,409)
  const {board}=await request(7)
  const {run}=board.active
  const expected=startRaid(asGame(initial,seat,7),at,castleSummary(initial,7,at)).raid
  assert.deepEqual(run.loadout,expected.loadout)
  assert.equal(run.loadout.defender,7)
  assert.equal(run.loadout.attacker,seat)
  assert.equal(new Set(run.loadout.slots.map(s=>s.card)).size,3)
  assert.equal(run.loadout.snapshot.source,'Mock')
  assert.equal((await request(7,1)).status,409)
  const win=seat===0
  const trace=simulate(run,win)
  const end=at+240000
  const submit=()=>send('finish',seat,{id:run.id,trace},end)
  const settled=await submit()
  assert.deepEqual(settled.receipt,(await submit()).receipt)
  assert.equal(settled.board.shields[7],0)
  assert.equal(settled.board.shields[1-seat],0)
  const winner=win?seat:7, loser=win?7:seat
  const {rows}=await db.query('SELECT previous_owner,new_owner,cell FROM world_transfers WHERE region=$1',[initial.region])
  assert.equal(rows.length,3)
  for(const row of rows) {
    assert.equal(row.previous_owner,loser)
    assert.equal(row.new_owner,winner)
    assert.equal(settled.board.territory[row.cell],winner)
    assert.ok(!worldProtectedTiles.has(row.cell))
  }
  assert.equal(settled.board.recent[0].winner,winner)
  assert.equal(settled.board.recent[0].loser,loser)
  await init()
  assert.deepEqual((await send('session',1-seat)).board,settled.board)
  const rematch=await request(7,2,end)
  // A win by seat 0 exhausts this NPC's legal border. Seat 1 can retry immediately.
  if(win)assert.equal(rematch.error,'No legal border tiles are available.')
  else assert.equal(rematch.board.active.run.loadout.defender,7)
})

test('worker collector reserves exactly two daily calls across duplicate triggers including a failure',async()=>{
  await db.exec('CREATE ROLE vx_frontier_worker')
  await db.exec(readFileSync('world-server/metrics.sql','utf8'))
  await db.exec('GRANT USAGE ON SCHEMA public TO vx_frontier_worker; GRANT SELECT ON tactics_snapshots TO vx_frontier_worker')
  const calls=[]
  const clock=()=>at+2*day
  async function provider(url,init) {
    const handle=url.searchParams.get('userName')
    assert.equal(init.headers['X-API-Key'],'test')
    calls.push(handle)
    if(handle==='CrypoTerri')return new Response(null,{status:500})
    return Response.json({status:'success',data:{tweets:[{id:'1024',createdAt:new Date(clock()-60000).toISOString(),
      viewCount:9000,replyCount:3,quoteCount:7,retweetCount:2,author:{userName:handle}}]}})
  }
  await db.exec('SET ROLE vx_frontier_worker')
  try {
    assert.deepEqual(await collect(db,'',clock,provider),[])
    assert.deepEqual(await collect(db,'test',clock,provider),[200,502])
    assert.deepEqual(await collect(db,'test',clock,provider),[429,429])
    assert.deepEqual(calls,['fabriziodegeno','CrypoTerri'])
    const {rows}=await db.query('SELECT status FROM tactics_attempts ORDER BY status')
    assert.deepEqual(rows.map(r=>r.status),['failed','ok'])
    assert.equal((await db.query("SELECT count(*) AS n FROM tactics_snapshots WHERE handle='CrypoTerri'")).rows[0].n,2)
  } finally { await db.exec('RESET ROLE') }
})

test('two players compete for a free site, only one can build, reconnect, defend and raid',async()=>{
  const region='colonies'
  const {send,init}=await setup(region)
  // Existing deployments constrained world_players to the original pair.
  await db.exec('ALTER TABLE world_players ADD CONSTRAINT world_players_seat_check CHECK (seat IN (0,1)) NOT VALID')
  await db.exec(schema)
  const keys=await Promise.all([token(),token()].map(digest))
  const issue=(i,action,body={})=>execute(db,{region,tokenHash:keys[i],action,body:{rules:rulesVersion,...body}},at)
  const request={id:crypto.randomUUID(),cell:'E0',revision:0,seat:1,cells:['E6','J6']}
  for(const cell of ['E6','__proto__','D6','A1300',null])assert.equal((await issue(0,'found',{...request,cell})).status,409)
  const results=await Promise.all(keys.map((_,i)=>issue(i,'found',request)))
  const k=results.findIndex(x=>x.seat!==undefined)
  assert.equal(results[1-k].status,409)
  const {seat,board}=results[k]
  assert.equal(seat,initialCastles.length)
  assert.equal(board.castles[seat].home,'E0')
  assert.equal(count(board.territory,seat),10)
  assert.equal(board.territory.E6,0)
  assert.equal(board.revision,1)
  assert.deepEqual((await issue(k,'found',request)).board,board)
  assert.equal((await issue(k,'found',{...request,id:crypto.randomUUID()})).status,409)
  assert.equal((await issue(1-k,'found',{...request,revision:1})).status,409)
  await init()
  await db.exec(schema)
  assert.deepEqual((await issue(k,'session')).board,board)
  assert.equal((await send('session',1)).seat,1)
  assert.equal(neighbors(board,seat,at).find(r=>r.id===6)?.reason,'')
  const cards=['Signal','Momentum','Conversation']
  const locked=await issue(k,'defend',{revision:1,cards})
  assert.deepEqual(locked.board.schedules[seat].today,cards)
  const id=crypto.randomUUID()
  const raid=await issue(k,'start',{id,revision:2,defender:6})
  assert.equal(raid.board.active.run.loadout.attacker,seat)
  assert.equal((await issue(k,'move',{revision:3,cell:'A0',id:crypto.randomUUID()})).status,409)
  const loss=await issue(k,'forfeit',{id})
  assert.equal(count(loss.board.territory,seat),7)
  const {home,foundation}=board.castles[seat]
  for(const c of [home,foundation])assert.equal(loss.board.territory[c],seat)
  const moved=await issue(k,'move',{id:crypto.randomUUID(),revision:4,cell:'Q8'})
  assert.equal(count(moved.board.territory,seat),7)
  assert.ok(neighbors(moved.board,seat,at).some(r=>!r.reason),'can raid again after moving')
  assert.deepEqual(moved.board.schedules[seat],loss.board.schedules[seat])
  assert.equal(JSON.stringify(moved.board).includes(keys[k]),false)
})

test('relocation keeps all territory where possible, updates protection, and cannot replay',async()=>{
  const {send}=await setup('relocate')
  const request={id:crypto.randomUUID(),revision:0,cell:'Q8'}
  const original=(await send('session')).board
  const {board}=await send('move',0,request)
  assert.equal(count(board.territory,0),count(original.territory,0))
  assert.equal(board.castles[0].home,'Q8')
  assert.equal(board.territory.E6,undefined)
  const locks=protectedFor(board.castles)
  assert.ok(!locks.has('E6')&&!locks.has('D6')&&locks.has('Q8')&&locks.has(board.castles[0].foundation))
  assert.deepEqual((await send('move',0,request)).board,board)
  assert.equal((await send('move',1,{...request,cell:'AZ5'})).status,409)
  const log=await db.query('SELECT * FROM world_placements WHERE region=$1',['relocate'])
  assert.equal(log.rows.length,1)
  assert.equal(log.rows[0].previous.length,18)
  assert.equal(log.rows[0].acquired.length,18)
  assert.ok(neighbors(board,0,at).some(r=>!r.reason))
  for(const [cell,owner] of Object.entries(original.territory)){
    if(owner!==0)assert.equal(board.territory[cell],owner)
  }
})

test('world cards use their frozen tiers and slot priority in the Stag King fight',()=>{
  const slots=['Reach','Conversation','Signal'].map(card=>({card,tier:3}))
  const enemy=garrison(slots)
  assert.equal(enemy.hp,360)
  assert.equal(enemy.guards,5)
  assert.equal(enemy.spellDamage,10)
  assert.equal(enemy.damage,12)
  const changed=garrison([{card:'Momentum',tier:2},slots[1],slots[0]])
  assert.equal(changed.hp,312)
  assert.equal(changed.spellDamage,0)
  assert.equal(changed.damage,16)
})

test('Stag King after relocation reserves the selected new neighbor and verifies a single three-tile win',async()=>{
  const {send}=await setup('stag-move')
  const {board:moved}=await send('move',0,{revision:0,id:crypto.randomUUID(),cell:'Q8'})
  const defender=neighbors(moved,0,at).find(r=>!r.reason).id
  assert.notEqual(defender,1)
  const id=crypto.randomUUID()
  const start={revision:moved.revision,id,defender,combat:battleVersion,setup:{seed:2,hero:{hp:5000}}}
  assert.equal((await send('start',0,{...start,combat:'unsupported'})).status,409)
  const {board}=await send('start',0,start)
  const {run,expires}=board.active
  assert.equal(expires,at+135000)
  assert.equal(run.loadout.defender,defender)
  assert.equal(run.stag.version,battleVersion)
  const {setup:config}=run.stag
  assert.equal(config.mode,'raid')
  assert.equal(config.hero.hp,100)
  assert.equal(config.hero.stamina,120)
  assert.deepEqual(config.enemy,garrison(run.loadout.slots))
  assert.deepEqual((await send('start',0,start)).board.active,board.active)
  const trace=scriptedBattle(config)
  const done={id,trace}
  const end=at+countTicks(trace,true)*stepMs
  assert.equal((await send('finish',0,done,at)).status,422)
  assert.equal((await send('finish',0,{id,trace:[[1,0,0,0,0,0]]},end)).status,422)
  assert.equal((await send('finish',0,{id,trace:[[1,0,0,0,0,0,0]]},end)).status,422)
  const won=await send('finish',0,done,end)
  assert.equal(won.receipt.outcome,'win')
  assert.deepEqual(won.receipt.transferred,run.stakes.win)
  assert.equal(won.board.castles[0].home,'Q8')
  assert.equal(won.board.territory.Q8,0)
  assert.equal(won.board.territory[board.castles[defender].home],defender)
  assert.equal(count(won.board.territory,0),21)
  assert.deepEqual((await send('finish',0,done,end)).receipt,won.receipt)
  assert.equal(won.board.recent.length,1)
})

for(const [area,defender,expected] of [[6,30,1],[6,31,1],[2,31,0]]) test('moved Stag King castle at Z40 with '+area+' tiles can raid '+defender+' safely',async()=>{
  const region='small-'+area+'-'+defender
  const {send}=await setup(region)
  const {board:b}=await send('session')
  const locks=protectedFor(b.castles??initialCastles)
  for(const c in b.territory){
    if(b.territory[c]===0 && !locks.has(c) && count(b.territory,0)>area)delete b.territory[c]
  }
  await db.query('UPDATE world_regions SET board=$2::jsonb WHERE region=$1',[region,JSON.stringify(b)])
  const plan=planSite(b,0,'Z40',at)
  assert.ok(plan.targets.includes(defender))
  const {board:moved}=await send('move',0,{revision:b.revision,id:crypto.randomUUID(),cell:'Z40'})
  const target=neighbors(moved,0,at).find(n=>n.id===defender)
  assert.equal(target.reason,'')
  assert.equal(target.tiles,expected)
  const id=crypto.randomUUID()
  const body={revision:moved.revision,id,defender}
  assert.equal((await send('start',0,body)).status,409,'old clients still require three tiles')
  const {board}=await send('start',0,{...body,combat:battleVersion})
  const {run}=board.active
  assert.equal(run.stag.version,battleVersion)
  const reserved=protectedFor(board.castles)
  for(const [side,owner] of [['win',defender],['loss',0]]){
    assert.equal(run.stakes[side].length,expected)
    for(const tile of run.stakes[side]){
      assert.equal(moved.territory[tile],owner)
      assert.ok(!reserved.has(tile))
    }
  }
  const lost=await send('forfeit',0,{id})
  assert.deepEqual(lost.receipt.transferred,run.stakes.loss)
  assert.deepEqual((await send('forfeit',0,{id})).receipt,lost.receipt)
  assert.equal(count(lost.board.territory,0),area-expected)
  for(const c of reserved)assert.equal(lost.board.territory[c],moved.territory[c])
  assert.equal((await db.query('SELECT cell FROM world_transfers WHERE region=$1',[region])).rows.length,expected)
})

test('Stag King accepts adjacent rivals across brackets but rejects distant castles',async()=>{
  const {send}=await setup('adjacent')
  const body={revision:0,id:crypto.randomUUID(),combat:battleVersion}
  assert.equal((await send('start',0,{...body,defender:47})).status,409)
  assert.equal((await send('start',0,{...body,defender:4})).board.active.run.opponent,4)
})

test('smaller destination needs exact consent, even after another raid or defending',async()=>{
  const {send}=await setup('smaller')
  const request={id:crypto.randomUUID(),revision:0,cell:'AZ5'}
  const original=(await send('session')).board
  for(const acceptLoss of [undefined,true,0,1,7,9,'8']){
    assert.equal((await send('move',0,{...request,acceptLoss})).status,409)
  }
  assert.deepEqual((await send('session')).board,original)
  const {board}=await send('move',0,{...request,acceptLoss:8})
  assert.equal(count(board.territory,0),10)
  assert.equal(board.revision,1)
  const active=await setup('move-during-raid')
  const raid=await active.start()
  for(const seat of [0,1])assert.equal((await active.send('move',seat,{...request,cell:'A0',revision:1})).status,409)
  const settled=await active.send('forfeit',0,{id:raid.board.active.run.id})
  const gained=await active.send('move',1,{...request,cell:'A0',revision:2})
  assert.equal(count(gained.board.territory,1),19)
  assert.equal(gained.board.shields[1],settled.board.shields[1])
  assert.equal(gained.board.shields[1],0)
})

test('every neutral hex including the edges offers a connected parcel with maximum attainable area',()=>{
  const b={territory:seedWorld(),shields:[]}
  let open=0
  for(const {id} of worldCells){
    const plan=planSite(b,0,id,at)
    if(b.territory[id]!==undefined){assert.equal(plan,undefined); continue}
    open++
    const visited=new Set()
    for(const c of plan.cells){
      assert.ok(!visited.has(c))
      assert.ok(c===id||byId[c].neighbors.some(n=>visited.has(n)))
      assert.ok(b.territory[c]===undefined||b.territory[c]===0)
      visited.add(c)
    }
    assert.equal(visited.size+plan.loss,18)
    assert.equal(plan.castle.home,id)
    if(plan.loss)for(const c of visited)for(const n of byId[c].neighbors){
      if(byId[n]&&!visited.has(n))assert.ok(b.territory[n]!==undefined&&b.territory[n]!==0)
    }
  }
  assert.equal(open,3202)
})

test('two newly founded castles can raid each other with the real player loadout and protections',async()=>{
  const region='two-founders'
  await setup(region)
  const keys=await Promise.all([token(),token()].map(digest))
  const issue=(i,action,revision,fields)=>execute(db,{region,tokenHash:keys[i],action,
    body:{rules:rulesVersion,id:crypto.randomUUID(),revision,...fields}},at)
  const defender=await issue(0,'found',0,{cell:'CT2'})
  const attacker=await issue(1,'found',1,{cell:'CU0'})
  const cards=['Conversation','Signal','Reach']
  await issue(0,'defend',2,{cards})
  const {board}=await issue(1,'start',3,{defender:defender.seat})
  const {id,loadout,stakes}=board.active.run
  assert.equal(loadout.attacker,attacker.seat)
  assert.equal(loadout.defender,defender.seat)
  assert.deepEqual(loadout.slots.map(s=>s.card),cards)
  const locks=protectedFor(board.castles)
  for(const cell of [...stakes.win,...stakes.loss])assert.ok(!locks.has(cell))
  assert.equal((await issue(0,'move',4,{cell:'H13'})).status,409)
  const settled=await issue(1,'forfeit',4,{id})
  assert.equal(count(settled.board.territory,defender.seat),13)
  const relocated=await issue(0,'move',5,{cell:'H13'})
  assert.equal(count(relocated.board.territory,defender.seat),13)
  assert.equal(relocated.board.shields[defender.seat],0)
  assert.deepEqual((await issue(1,'forfeit',6,{id})).board,relocated.board)
})

test('frontier upgrade preserves player parcels, changed NPCs and all captured hexes',async()=>{
  const {init,send}=await setup('coast')
  const board=(await send('session')).board
  board.atlasVersion=1
  board.territory=legacyWorld()
  board.castles=[...legacyCastles,{home:'A0',foundation:'B0'}]
  board.shields.push(at+day)
  board.territory.A0=board.territory.B0=48
  const capture=Object.keys(board.territory).find(c=>board.territory[c]===25&&!protectedFor(board.castles).has(c))
  board.territory[capture]=0
  await db.query("UPDATE world_regions SET board=$1::jsonb WHERE region='coast'",[JSON.stringify(board)])
  await init()
  await init()
  const next=(await send('session')).board
  assert.equal(next.revision,1)
  assert.equal(next.atlasVersion,2)
  assert.deepEqual(next.castles[25],legacyCastles[25])
  assert.deepEqual(next.castles[26],initialCastles[26])
  assert.deepEqual(next.castles[48],board.castles[48])
  assert.equal(next.shields[48],0)
  for(const [key,owner] of Object.entries(board.territory))if([0,1,25,48].includes(owner))assert.equal(next.territory[key],owner)
})
