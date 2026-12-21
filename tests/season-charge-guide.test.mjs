import test from 'node:test'
import assert from 'node:assert/strict'
import { createBattle, idle, tick, trainingSetup, inside, stepMs } from '../src/season/battle.ts'
import { chargeGuide } from '../src/season/chargeGuide.ts'

test('Charge hints start on lock and trim the traversed lane without changing replay geometry',()=>{
  const battle=createBattle(trainingSetup('charge'))
  const king=battle.foes[0]
  const at=ms=>{
    while(battle.ticks*stepMs<=ms)tick(battle,idle())
    return chargeGuide(battle.player,king,king.windup,battle.time)
  }
  const tracking=at(1100)
  assert(!tracking.locked&&!tracking.positive&&!tracking.negative)
  const locked=at(1110)
  assert(locked.locked&&locked.positive&&locked.negative&&!locked.clear)
  const lane=structuredClone(king.windup)
  const moving=at(1650)
  assert(moving.lane.radius<lane.radius)
  assert.equal(moving.lane.y,king.y)
  assert.deepEqual(king.windup,lane)
  const behind={x:0,y:lane.y+.5}
  assert(inside(behind,lane))
  const safe=chargeGuide(behind,king,lane,battle.time)
  assert(safe.clear&&!safe.positive&&!safe.negative)
  assert(!chargeGuide({x:0,y:king.y-.5},king,lane,battle.time).clear)
})

test('Charge hints discard exits beyond the arena and rotate with aim',()=>{
  const lane={x:7.6,y:-2,aim:{x:0,y:1},radius:5,width:2.5,shape:'lane',kind:'charge',lock:50,impact:100}
  const one=chargeGuide({x:7.6,y:0},lane,lane,80)
  assert(one.positive&&!one.negative)
  assert.equal(one.side.x,-1)
  const across={...lane,x:-2,y:7.6,aim:{x:1,y:0}}
  const other=chargeGuide({x:0,y:7.6},across,across,80)
  assert(!other.positive&&other.negative)
  assert.equal(other.side.y,1)
})
