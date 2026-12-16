import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture,day,hour } from '../src/defense/metrics.ts'
import { assign,buildSlots,defaultOrder,level,lineup,lock,stale,thresholds } from '../src/defense/lineup.ts'
import { newGame } from '../src/duel.ts'
import { schedule,startRaid,advanceRaidClock,settleRaid,checkpoint,remainingShield,previewRaid,migrate } from '../src/raid/state.ts'
import { createCombat,step,STEP,waveCount } from '../src/raid/combat.ts'
import { count, protectedTiles } from '../src/map.ts'
const t=Date.UTC(2026,11,16,13)
const cp=(room,hp=100)=>({room,hp,kills:0,seconds:0})
const data=fixture(0,t)
const tiles=['H5','H6','H7']
const slots=order=>buildSlots(order,tiles,data,'10K–50K')
const reachLast=assign(defaultOrder,'Reach',2)
const input={fire:false,dodge:false,aim:{x:0,y:0},move:{x:0,y:0}}

test('bracket cuts are inclusive, bounded at tier 3 and missing remains unavailable',()=>{
  for(const [bracket,table] of Object.entries(thresholds)) for(const [card,[lo,hi]] of Object.entries(table)) {
    assert.deepEqual([null,lo-1,lo,hi-1,hi,1e12].map(n=>level(card,n,bracket)),[1,1,2,2,3,3])
  }
  const sample={...data,source:'Cached',values:{...data.values,viewCount:null}}
  assert.equal(buildSlots(defaultOrder,tiles,sample,'10K–50K')[0].value,null)
  assert.ok(!stale(sample,t+26*hour))
  assert.ok(stale(sample,t+26*hour+1))
  assert.ok(!stale(data,t+48*hour))
})

test('unique slots, today frozen, tomorrow scheduled on the demo UTC day',()=>{
  assert.deepEqual(reachLast,['Signal','Conversation','Reach'])
  assert.deepEqual(assign(reachLast,'Momentum',1),['Signal','Momentum','Reach'])
  assert.equal(lock(undefined,['Reach','Reach','Signal'],t),undefined)
  let game=schedule(newGame(),1,defaultOrder,t)
  game=schedule(game,1,reachLast,t+1)
  assert.deepEqual(lineup(game.schedules[1],t).active,defaultOrder)
  assert.deepEqual(lineup(game.schedules[1],t).queued,reachLast)
  const next=advanceRaidClock(game,day)
  assert.deepEqual(lineup(next.schedules[1],t+next.offset).active,reachLast)
  assert.ok(lineup(next.schedules[1],t+next.offset).locked)
  assert.equal(lineup(next.schedules[1],t+2*day).locked,false)
})

test('moving Reach moves the actual extra archers from Gatehouse to Crown Keep at every tier',()=>{
  for(const tier of [1,2,3]) {
    const arrangement=order=>slots(order).map(s=>({...s,tier}))
    const archers=(room,order)=>createCombat('Standard',cp(room),arrangement(order)).enemies.filter(e=>e.kind==='archer' && e.bonus==='Reach').length
    assert.deepEqual([0,1,2].map(room=>archers(room,defaultOrder)),[tier,0,0])
    assert.deepEqual([0,1,2].map(room=>archers(room,reachLast)),[0,0,tier])
  }
})

test('Signal telegraphs, Conversation spawns a real third wave and Momentum pursues faster',()=>{
  const s=createCombat('Standard',cp(2),slots(defaultOrder))
  for(let i=0;i<5/STEP;i++) step(s,input)
  assert.equal(s.signal.length,3)
  assert.ok(s.signal.every(a=>a.left>1))
  const hall=createCombat('Standard',cp(1),slots(defaultOrder))
  assert.equal(waveCount(hall),3)
  hall.wave=2;hall.enemies=[]
  for(let i=0;i<1.8/STEP;i++) step(hall,input)
  assert.equal(hall.enemies.filter(e=>e.bonus==='Conversation').length,3)
  const fast=createCombat('Standard',cp(0),slots(['Momentum','Conversation','Signal']))
  const patrol=fast.enemies.find(e=>e.bonus==='Momentum')
  const before={...patrol}
  for(let i=0;i<.85/STEP;i++) step(fast,input)
  assert.ok(Math.hypot(patrol.x-before.x,patrol.y-before.y)>33)
})

for(const home of [false,true]) for(const result of ['win','loss']) test('locked '+(home?'E6':'J6')+' raid '+result+' protects holdings and settles once',()=>{
  const source=structuredClone(data)
  const start={...newGame(),siegeHome:home}
  const defender=home?0:1
  let g=startRaid(schedule(start,defender,reachLast,t),t,source)
  const {id,loadout,stakes}=g.raid
  assert.deepEqual(loadout.slots.map(s=>s.tile),stakes.win)
  assert.equal(loadout.defender,defender)
  assert.strictEqual(schedule(g,defender,defaultOrder,t+1),g)
  assert.strictEqual(advanceRaidClock(g,day),g)
  source.values.viewCount=0
  assert.equal(loadout.slots[2].tier,3)
  assert.equal(loadout.snapshot.values.viewCount,data.values.viewCount)
  g=checkpoint(g,id,cp(1))
  g=migrate(JSON.parse(JSON.stringify(g)))
  assert.deepEqual(g.raid.loadout,loadout)
  g=checkpoint(g,id,cp(2))
  const done=settleRaid(g,id,result,t+600,cp(2))
  assert.equal(count(done.territory,0),home===(result==='win') ? 15:21)
  assert.equal(done.raidLog.length,1)
  assert.deepEqual(done.raidLog[0].transferred,stakes[result])
  assert.strictEqual(settleRaid(done,id,result,t+900,cp(2)),done)
  for(const tile of protectedTiles) assert.equal(done.territory[tile],start.territory[tile])
  assert.equal(remainingShield(done,defender,t+600),day)
  assert.equal(remainingShield(done,home?1:0,t+600),0)
  assert.ok(previewRaid({...done,report:false},t+800).reason)
})
