import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buttons as B,createBattle,countTicks,duelSteer,idle,duelAttacks,replay,stepMs,tick,trainingSetup,verifyBattle} from '../src/season/battle.ts'
import {forceAttack} from '../src/season/stagEnemies.ts'
import {duelReach} from '../src/season/duel.ts'
import {scriptedBattle} from './season-battle-script.mjs'

function start(){
  const s=createBattle(trainingSetup('duel')),log=[]
  s.effect=e=>log.push({...e,at:s.time})
  return {s,king:s.foes[0],guard:s.foes[1],log}
}
const press=(key,ax=0,ay=-100,x=0,y=0)=>[1,x,y,ax,ay,key,0]
function until(s,t,frame=idle()){
  while(s.ticks*stepMs<t&&!s.outcome)tick(s,frame)
  assert.equal(s.ticks*stepMs,t)
}

test('Duel · a follow-up after light contact keeps its clicked bearing across the old buffer boundary',()=>{
  for(const ms of [100,180,190,260,270,390])for(const key of [B.light,B.heavy]){
    const {s,guard,log}=start()
    guard.y=s.player.y-2
    guard.brokenUntil=9999
    tick(s,press(B.light))
    until(s,ms)
    tick(s,press(key,100,0))
    assert.equal(s.queue.key,key)
    until(s,410,press(0,-100,0))
    assert.equal(s.action.start,400)
    assert.equal(s.action.stage,key===B.light?2:4)
    assert.deepEqual(s.action.direction,{x:1,y:0})
    assert.equal(log.filter(e=>e.kind==='swing').length,2)
    assert.equal(log.filter(e=>e.kind==='hit').length,1)
  }
})

test('Duel · one pending command, superseded by last intent or cancelled by defense or focus loss',()=>{
  for(const key of [B.heavy,B.block,B.dodge,B.reset]){
    const {s,log}=start()
    tick(s,press(B.light))
    until(s,180)
    tick(s,press(B.light))
    tick(s,idle())
    tick(s,press(key,100,0))
    until(s,890)
    assert.equal(s.queue,null)
    assert.deepEqual(log.filter(e=>e.kind==='swing').map(e=>e.stage),key===B.heavy?[1,4]:[1])
  }
})

test('Duel · real contact and projected lunge agree at the tip, a held miss never repeats on empty space',()=>{
  for(const [angle,hit] of [[42,true],[55,false]]){
    const {s,guard,log}=start()
    guard.brokenUntil=9999
    guard.x=Math.sin(angle*Math.PI/180)*3.05
    guard.y=s.player.y-Math.cos(angle*Math.PI/180)*3.05
    const reach=duelReach(s,{x:0,y:-1},1)
    assert.equal(reach.targets.includes(guard),hit)
    until(s,110,press(B.light))
    assert(Math.abs(reach.origin.y-s.player.y)<1e-8)
    assert.equal(guard.hp<guard.max,hit)
    if(!hit){
      until(s,890,press(B.light))
      assert.equal(log.filter(e=>e.kind==='swing').length,1)
      assert.equal(log.filter(e=>e.kind==='miss').length,1)
    }
  }
})

test('Duel · moving away while attacking respects the retreat and removes the reach cue',()=>{
  const {s,king,guard}=start()
  guard.hp=0
  king.y=s.player.y-3
  const aim={x:0,y:-1},back={x:0,y:1}
  assert(duelReach(s,aim,1).targets.includes(king))
  const reach=duelReach(s,aim,1,back)
  assert.equal(reach.step,0)
  assert.equal(reach.targets.length,0)
  until(s,110,press(B.light,0,-100,0,100))
  assert(Math.abs(reach.origin.y-s.player.y)<1e-8)
  assert.equal(king.hp,king.max)
})

test('Duel · facing holds through retreat, first flash and contact both parry, counter through held guard is free',()=>{
  for(const early of [190,180,0]){
    const {s,king,guard}=start()
    guard.hp=0
    king.y=s.player.y-1.9
    forceAttack(s,king,'sweep')
    const impact=king.windup.impact
    until(s,impact-early)
    until(s,impact+10,press(B.block,0,100,0,100))
    assert.deepEqual(s.face,{x:0,y:-1})
    assert.equal(s.stats.parries,early===190?0:1)
    if(early===190){
      assert.equal(s.stats.bashes,1)
      assert.equal(s.hp,100)
      until(s,impact+610,press(B.block,0,100))
      assert(Math.abs(s.hp-97.6)<1e-8)
      continue
    }
    assert.equal(s.hp,100)
    s.stamina=0
    tick(s,press(B.block|B.heavy))
    assert.equal(s.action.kind,'counter')
    until(s,s.action.impact+10)
    assert.equal(s.stats.counters,1)
    assert.equal(king.counterSpent,true)
  }
})

test('Duel · shield broken on the contact tick cannot finish its bash',()=>{
  const {s,guard}=start()
  guard.y=s.player.y-1.6
  forceAttack(s,guard,'shield')
  const impact=guard.windup.impact
  until(s,impact-duelAttacks[3].hit)
  tick(s,press(B.heavy))
  until(s,impact+10)
  assert.equal(s.hp,100)
  assert.equal(guard.brokenUntil,s.time+2000)
})

test('Duel · the king alone decides victory and the finished match stops accepting input',()=>{
  const {s,king,guard}=start()
  king.hp=1
  king.y=s.player.y-1.6
  guard.x=5
  tick(s,press(B.light))
  until(s,110)
  assert.equal(s.outcome,'win')
  assert.equal(guard.hp,guard.max)
  tick(s,press(B.heavy))
  assert.equal(s.time,100)
})

test('Duel · steering needs the matching input format and full win/loss replays are deterministic',()=>{
  const setup=trainingSetup('duel')
  assert.deepEqual(setup.items,[])
  assert.throws(()=>countTicks([press(duelSteer)]),/BATTLE_INPUT/)
  assert.throws(()=>countTicks([press(duelSteer|B.reset)],true),/BATTLE_INPUT/)
  const steered=replay(createBattle(setup),[press(B.light),idle(4),press(duelSteer,100,0),press(duelSteer,-100,0)])
  assert.deepEqual(steered.action.direction,{x:1,y:0})
  for(const outcome of ['win','loss']){
    const frames=scriptedBattle(setup,outcome)
    const result=verifyBattle(setup,frames)
    const mid=Math.floor(frames.length/2)
    const s=replay(createBattle(setup),frames.slice(0,mid))
    replay(s,frames.slice(mid))
    assert.equal(result.outcome,outcome)
    assert.equal(result.hp,s.hp)
    assert.deepEqual(result.stats,s.stats)
  }
})

test('Duel · 30, 60 and 120 Hz paints preserve the verified timeline, each blade contacts each target at most once',()=>{
  const setup=trainingSetup('duel')
  const frames=scriptedBattle(setup)
  const verified=verifyBattle(setup,frames)
  const inputs=frames.flatMap(f=>Array(f[0]).fill(f))
  const traces=[]
  for(const rate of [30,60,120]){
    const {s,log}=start()
    for(let paint=1;s.ticks<inputs.length&&!s.outcome;paint++){
      const end=Math.min(inputs.length,Math.floor(paint*1000/(stepMs*rate)))
      while(!s.outcome&&s.ticks<end)tick(s,inputs[s.ticks])
    }
    assert.equal(s.hp,verified.hp)
    assert.deepEqual(s.stats,verified.stats)
    const contacts=log.filter(e=>['hit','counter','critical','shield'].includes(e.kind))
    assert(contacts.length>10)
    const keys=contacts.map(e=>[e.at,e.target].join('/'))
    assert.equal(new Set(keys).size,keys.length)
    traces.push(keys)
  }
  assert.deepEqual(traces[0],traces[1])
  assert.deepEqual(traces[1],traces[2])
})
