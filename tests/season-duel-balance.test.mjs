import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buttons as B,createBattle,idle,replay,trainingSetup,verifyBattle,tick} from '../src/season/battle.ts'
import {scriptedBattle} from './season-battle-script.mjs'
import {forceAttack} from '../src/season/stagEnemies.ts'

const press=(key,ticks=1)=>[ticks,0,0,0,0,key,0]

test('Duel · default and former drill links share the same encounter and stamina budget',()=>{
  const duel=trainingSetup('duel')
  for(const mode of [undefined,'full','quick','standard'])assert.deepEqual(trainingSetup(mode),duel)
  assert.deepEqual(createBattle(duel).foes.map(e=>e.role),['king','shield'])
  assert.equal(duel.hero.stamina,120)
  assert.equal(duel.hero.regen,15)
  const state=createBattle(duel)
  tick(state,press(B.dodge))
  assert.equal(state.stamina,120-16+15/100) // One 10 ms tick of regeneration.
})

function dummy() {
  const setup=trainingSetup('parry')
  setup.hero.regen=0;setup.hero.crit=0
  const state=createBattle(setup)
  state.setup.mode='dummy'
  return state
}
test('Duel · holding a centred stick reaches a king at 2.3 m and plays all three cuts for free',()=>{
  const q=dummy(),hits=[]
  q.effect=e=>{if(e.kind==='hit')hits.push([q.time,q.action.stage])}
  replay(q,[press(B.light,140),idle(90)])
  assert.deepEqual(hits,[[100,1],[520,2],[980,3]])
  assert.equal(q.stamina,120)
})
test('Duel · heavy takes over from held Light, guard and dodge immediately cancel before contact',()=>{
  const q=dummy()
  replay(q,[press(B.light,15),press(B.light|B.heavy),press(B.light,36)])
  assert.equal(q.action.kind,'heavy')
  assert.equal(q.stamina,100)
  const hp=q.foes[0].hp
  tick(q,press(B.dodge))
  assert.equal(q.action.kind,'dodge');assert.equal(q.stamina,84)
  replay(q,[idle(60)]);assert.equal(q.foes[0].hp,hp)
  const b=dummy()
  tick(b,press(B.heavy));tick(b,press(B.block))
  assert.equal(b.blocking,true);assert.equal(b.action,null)
})
test('Duel · a correctly timed parry always affords its counter even at zero stamina',()=>{
  const s=dummy()
  forceAttack(s,s.foes[0],'sweep');s.stamina=0
  replay(s,[idle(103),press(B.block),idle(15),press(B.heavy),idle(20)])
  assert.equal(s.stats.parries,1);assert.equal(s.stats.counters,1);assert.equal(s.hp,100)
  assert.equal(s.stamina,15)
})
test('Duel · sprint, two heavy strikes, two dodges leave energy in reserve under the same inputs',()=>{
  const frames=[[100,100,0,0,0,B.sprint,0],press(B.heavy),idle(169),press(B.dodge),idle(59),press(B.heavy),idle(169),press(B.dodge)]
  const s=dummy()
  s.setup.hero.regen=15
  assert(Math.abs(replay(s,frames).stamina-100.15)<.001)
})
test('Duel · holding Light alone loses while the same fixture can be won with ordinary commands',()=>{
  const setup=trainingSetup('duel'),start=structuredClone(setup)
  assert.equal(verifyBattle(setup,[press(B.light,12000)]).outcome,'loss')
  const result=verifyBattle(setup,scriptedBattle(setup))
  assert.equal(result.outcome,'win');assert(result.stats.parries&&result.stats.evades)
  assert.deepEqual(setup,start)
})
