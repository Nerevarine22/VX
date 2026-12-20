import {test} from 'node:test'
import assert from 'node:assert/strict'
import {hero} from '../src/season/economy.ts'
import {mockDefense} from '../src/season/metrics.ts'
import {buttons as B,createBattle,raidSetup,replay,tick,verifyBattle,idle} from '../src/season/battle.ts'
import {forceAttack} from '../src/season/stagEnemies.ts'
import {playFrame,scriptedBattle} from './season-battle-script.mjs'

const loadout=(points={},slots)=>({
  hero:hero(points),enemy:mockDefense(2,4,slots).enemy,items:['health'],seed:42,pve:false,
})

test('Raid · rehearsal mirrors the server roster, upgrades and every contact without mutating the loadout',()=>{
  const input=loadout({stamina:1,regen:2,damage:1,speed:1},['replies','smartFollowers','quotes'])
  const original=structuredClone(input)
  const setup=raidSetup('raid',input),practice=raidSetup('practice',input)
  assert.equal(setup.hero.stamina,135)
  assert.equal(setup.hero.regen,19)
  assert.equal(setup.hero.damage,12)
  assert.equal(setup.hero.speed,1.08)
  const s=createBattle(setup)
  assert.equal(s.foes.length,9)
  assert.equal(s.foes.filter(e=>e.elite).length,2)
  assert.equal(s.foes[1].role,'shield')
  assert.equal(s.foes[1].hp,25)
  const kinds=new Set()
  for(let i=0;i<2400&&!s.outcome;i++){
    tick(s,idle())
    const incoming=s.foes.filter(e=>e.windup)
    assert(incoming.length+s.arrows.length<=1)
    if(incoming.length)kinds.add(incoming[0].windup.kind)
  }
  assert.equal([...kinds][0],'charge')
  assert(kinds.has('signal'))
  const trace=scriptedBattle(setup)
  const result=verifyBattle(setup,trace)
  assert.equal(result.outcome,'win')
  assert.deepEqual(verifyBattle(practice,trace),result)
  assert.deepEqual(input,original)
})

test('Raid · a dead king leaves an active garrison, and its close attacks can be bashed',()=>{
  for(const [index,kind] of [[2,'sword'],[3,'spear']]){
    const s=createBattle(raidSetup('raid',loadout()))
    const foe=s.foes[index]
    for(const other of s.foes)if(other!==foe)other.hp=0
    foe.x=s.player.x
    foe.y=s.player.y-1.7
    forceAttack(s,foe,kind)
    const {lock,impact}=foe.windup
    tick(s,[1,0,0,0,-100,B.block,0])
    assert.equal(s.outcome,null)
    assert.equal(s.stats.bashes,1)
    assert.equal(foe.windup.lock,lock+600)
    assert.equal(foe.windup.impact,impact+600)
    replay(s,[idle(impact/10)])
    assert.equal(s.hp,100)
    replay(s,[idle(60)])
    assert(s.hp<100)
    for(let i=0;i<750&&!s.outcome;i++)tick(s,playFrame(s))
    assert.equal(s.outcome,'win')
  }
})
