import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buttons as B,createBattle,idle,stepMs,tick,trainingSetup} from '../src/season/battle.ts'
import {forceAttack} from '../src/season/stagEnemies.ts'
import {bashTarget} from '../src/season/duel.ts'

const press=(key)=>[1,0,0,0,-100,key,0]
function until(s,t,f=idle()){
  while(s.ticks*stepMs<t&&!s.outcome)tick(s,f)
  assert.equal(s.ticks*stepMs,t)
}
function fight(kind='sweep',distance=2){
  const s=createBattle(trainingSetup('duel')),events=[]
  s.effect=e=>events.push({...e,time:s.time})
  const [king,guard]=s.foes
  const enemy=kind==='shield'?guard:king
  if(enemy===king)guard.hp=0
  enemy.y=s.player.y-distance
  forceAttack(s,enemy,kind)
  return {s,enemy,events,z:enemy.windup}
}

test('Shield bash · weave Q through a held chain even on the same tick as a cut',()=>{
  for(const at of [0,50,100,280,390,400,500,520,760,820,980]){
    const {s,enemy,events,z}=fight()
    until(s,at,press(B.light))
    assert.equal(bashTarget(s),enemy)
    const hp=enemy.hp
    tick(s,press(B.block|B.light))
    if(![100,520,980].includes(at))assert.equal(enemy.hp,hp)
    assert.equal(s.blocking,false)
    assert.equal(s.stamina,110.15)
    assert.equal(z.impact,1780)
    assert.equal(z.lock,1600)
    assert.equal(z.end,2430)
    assert(z.start<=s.time)
    until(s,at+110,press(B.block|B.light))
    until(s,1190,press(B.light))
    assert.equal(s.hp,100)
    assert.equal(s.stats.bashes,1)
    assert.deepEqual(events.filter(e=>e.kind==='strike').map(e=>[e.stage,e.time]),[[1,100],[2,520],[3,980]])
    until(s,1790)
    assert.equal(s.hp,88)
    assert.deepEqual(events.filter(e=>e.kind==='tell').map(e=>e.time),[1600])
    assert.deepEqual(events.filter(e=>e.kind==='impact').map(e=>e.time),[1780])
  }
})

test('Shield bash · a tapped follow-up survives Q, including one queued during the jab',()=>{
  for(const [bash,follow] of [[40,70],[170,200],[200,140],[410,460],[760,960]]){
    const {s,events}=fight()
    tick(s,press(B.light))
    for(const [ms,key] of [[bash,B.block],[follow,B.light]].sort((a,b)=>a[0]-b[0])){
      until(s,ms)
      tick(s,press(key))
    }
    until(s,1110)
    assert.deepEqual(events.filter(e=>e.kind==='strike').map(e=>e.stage),[1,2])
    assert.equal(s.stats.bashes,1)
  }
})

test('Shield bash · cools down for 3 s, keeps the flash parry and free counter',()=>{
  const {s,z,enemy,events}=fight()
  until(s,400)
  tick(s,press(B.block))
  assert.equal(s.bash.ready,3400)
  until(s,780)
  tick(s,press(B.block))
  assert.equal(z.impact,1780)
  assert.equal(events.filter(e=>e.kind==='bash').length,1)
  until(s,z.lock)
  tick(s,press(B.block))
  until(s,z.impact+10)
  assert.equal(s.stats.parries,1)
  assert.equal(s.hp,100)
  tick(s,press(B.heavy))
  assert.equal(s.action.kind,'counter')
  until(s,3150)
  forceAttack(s,enemy,'sweep')
  until(s,3390)
  assert.equal(bashTarget(s),undefined)
  until(s,3400)
  tick(s,press(B.block))
  assert.equal(s.stats.bashes,2)
})

test('Shield bash · stalls one beat of a triple cut and a guard attack without breaking its armor',()=>{
  const {s,enemy,events}=fight('combo')
  until(s,200)
  tick(s,press(B.block))
  until(s,1510)
  assert.equal(enemy.windup.index,1)
  assert.equal(enemy.windup.impact,2220)
  until(s,3130)
  assert.deepEqual(events.filter(e=>e.kind==='impact').map(e=>e.time),[1500,2220,3120])
  const guard=fight('shield',1.6)
  tick(guard.s,press(B.block))
  assert.equal(guard.z.impact,1450)
  assert.equal(guard.enemy.brokenUntil,0)
  tick(guard.s,press(B.heavy))
  until(guard.s,350)
  assert.equal(guard.enemy.windup,null)
  assert(guard.enemy.brokenUntil>2000)
})

test('Shield bash · no effect on charge, slam, back attacks, out-of-range swings or other modes',()=>{
  for(const [kind,d] of [['charge',2],['slam',2],['sweep',-2],['sweep',3.01],['sweep',2]]){
    const {s,z}=fight(kind,d)
    if(kind==='sweep'&&d===2)s.stamina=9
    const impact=z.impact
    tick(s,press(B.block))
    assert(s.blocking)
    assert.equal(s.bash,undefined)
    assert.equal(z.impact,impact)
  }
  for(const mode of ['parry','full','targets']){
    const s=createBattle(trainingSetup(mode,true))
    forceAttack(s,s.foes[0],'sweep')
    tick(s,press(B.block))
    assert.equal(s.bash,undefined)
    assert(s.blocking)
  }
})
