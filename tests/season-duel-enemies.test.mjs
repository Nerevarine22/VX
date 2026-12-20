import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buttons as B,createBattle,idle,inside,range,stag,stepMs,tick,toward,trainingSetup} from '../src/season/battle.ts'
import {playFrame} from './season-battle-script.mjs'

function start(){
  const s=createBattle(trainingSetup('duel'))
  const [king,shield]=s.foes
  const log=[]
  s.effect=e=>log.push({...e,at:s.time})
  return {s,king,shield,log}
}
function until(s,ms,input=idle()){
  while(!s.outcome&&s.ticks*stepMs<=ms)tick(s,input)
  assert.equal(s.time,ms)
}
function waitFor(s,foe,kind){
  for(let n=0;n<1500&&!s.outcome;n++){
    if(foe.windup?.kind===kind)return foe.windup
    tick(s,idle())
  }
  assert.fail('No '+kind+' before '+s.time)
}
function aim(s,foe,key){
  const d=toward(s.player,foe)
  return [1,0,0,Math.round(100*d.x),Math.round(100*d.y),key,0]
}

test('Duel · bait a charge, step out on the lock, then close and counter at the wall',()=>{
  const {s,king,shield,log}=start()
  assert.deepEqual(s.foes.map(e=>e.role),['king','shield'])
  const lane=waitFor(s,king,'charge')
  assert.equal(lane.start,900)
  assert.equal(lane.impact-lane.lock,240)
  until(s,lane.lock)
  assert(inside(shield,lane))
  const planting={x:shield.x,y:shield.y},bearing={...lane.aim}
  until(s,lane.lock+120)
  until(s,lane.lock+470,[1,100,0,100,0,0,0])
  assert(!inside(s.player,lane))
  until(s,lane.end)
  assert.deepEqual(lane.aim,bearing)
  assert.equal(range(shield,planting),0)
  assert.equal(s.stats.trampled,1)
  assert.equal(shield.hp,shield.max-25)
  assert(shield.brokenUntil>lane.end)
  assert.equal(log.filter(e=>e.kind==='wall').length,1)
  assert.equal(king.openUntil,lane.end+1200)
  assert.equal(s.hp,stag.hero.maxHp)
  // Walk diagonally toward the opening, instead of warping to the boss.
  until(s,lane.end+250,[1,-100,100,-100,100,0,0])
  tick(s,aim(s,king,B.heavy))
  assert.equal(s.action?.kind,'counter')
  until(s,s.action.impact)
  assert.equal(s.stats.counters,1)
  assert(king.hp<king.max)
})

test('Duel · rolling before lock lets the king track past the shield and hit only once',()=>{
  const {s,king,shield,log}=start()
  const lane=waitFor(s,king,'charge')
  until(s,lane.lock-320)
  tick(s,[1,100,0,100,0,B.dodge,0])
  until(s,lane.lock)
  assert(lane.aim.x>0)
  assert(!inside(shield,lane))
  until(s,lane.end+100)
  assert.equal(s.stats.trampled,0)
  assert.equal(shield.hp,shield.max)
  assert.equal(log.filter(e=>e.kind==='hurt').length,1)
  assert.equal(s.stats.taken,king.damage)
})

test('Duel · follow the sweep cue exactly to parry and create an uncontested opening',()=>{
  const {s,king,shield}=start()
  const sweep=waitFor(s,king,'sweep')
  until(s,sweep.lock-stepMs)
  const hp=s.hp
  tick(s,[1,0,0,0,0,B.block,0])
  until(s,sweep.impact)
  assert.equal(s.hp,hp)
  assert.equal(s.stats.parries,1)
  assert(king.openUntil>s.time)
  until(s,king.openUntil-stepMs)
  assert(!king.windup&&!shield.windup)
})

test('Duel · heavy interrupts a shield bash, the lowered shield cannot start a new one',()=>{
  const {s,shield}=start()
  const bash=waitFor(s,shield,'shield')
  const hp=s.hp
  tick(s,aim(s,shield,B.heavy))
  until(s,bash.impact)
  assert.equal(s.hp,hp)
  assert(shield.hp>0&&shield.brokenUntil>s.time)
  while(s.time<shield.brokenUntil-stepMs){
    tick(s,idle())
    assert(!shield.windup)
  }
})

test('Duel · no overlapping threats, pressure at range and in melee, passive play loses',()=>{
  const {s,king}=start()
  const moves=[]
  while(!s.outcome){
    tick(s,idle())
    const active=s.foes.filter(e=>e.windup)
    assert(active.length<=1)
    if(s.foes.some(e=>e.openUntil>s.time))assert.equal(active.length,0)
    if(active.length&&active[0].windup.start===s.time)moves.push(active[0].windup.kind)
  }
  assert.equal(s.outcome,'loss')
  assert(s.hp===0&&king.hp===king.max)
  for(const kind of ['shield','slam','sweep'])assert(moves.includes(kind))
  assert(moves.filter(kind=>kind==='charge').length>=2)
})

test('Duel · advancing into the guard still triggers the opener and phase II has a parryable combo',()=>{
  const {s,king}=start()
  let charged=false,combo=false
  while(!s.outcome){
    tick(s,playFrame(s))
    if(king.windup?.kind==='charge'&&s.time<2000)charged=true
    if(king.windup?.kind==='combo'){
      assert.equal(s.phase,2)
      combo=true
    }
  }
  assert(charged&&combo)
  assert(s.stats.parries>0&&s.stats.counters>0)
  assert.equal(s.outcome,'win')
})
