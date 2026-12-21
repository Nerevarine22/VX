import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createBattle, idle, range, replay, stag, tick, trainingSetup, verifyBattle} from '../src/season/battle.ts'
import {duelURL, guardCount, lineups} from '../src/season/lineup.ts'
import {scriptedBattle} from './season-battle-script.mjs'

test('lineups use valid links and preserve the original duel budget',()=>{
  const standard=trainingSetup()
  assert.deepEqual(createBattle(standard).foes.map(e=>e.role),['king','shield'])
  for(const bad of ['-1','0','2','4','600','6.1','undefined'])assert.equal(guardCount('?guards='+bad),1)
  for(const {guards} of lineups){
    assert.equal(guardCount(duelURL(guards)),guards)
    const setup=trainingSetup('duel',guards)
    assert.deepEqual(setup,{...standard,enemy:{...standard.enemy,guards}})
    const {foes,player}=createBattle(setup)
    assert.deepEqual(foes.map(f=>f.role),['king','shield','sword','spear','bow','shield','sword'].slice(0,guards+1))
    for(const f of foes){
      assert.ok(Math.hypot(f.x,f.y)+f.radius<stag.arenaRadius)
      assert.ok(range(f,player)>f.radius+stag.hero.radius)
      for(const other of foes.slice(f.id+1))assert.ok(range(f,other)>f.radius+other.radius)
      if(f.id>1)assert.ok(Math.abs(f.x)>f.radius+foes[0].radius)
    }
  }
})

for(const guards of [3,6]){
  const setup=trainingSetup('duel',guards)
  test(guards+' guards can flank and attack without simultaneous threats',()=>{
    const s=createBattle(setup), kinds=new Set(),wait=idle()
    while(!s.outcome){
      tick(s,wait)
      const attacks=s.foes.filter(e=>e.windup)
      assert.ok(attacks.length+s.arrows.length<=1)
      for(const f of attacks){
        if(!kinds.size){
          assert.equal(f.windup.kind,'charge')
          assert.equal(s.time,900)
        }
        kinds.add(f.windup.kind)
      }
      if(s.arrows.length)kinds.add('flight')
    }
    assert.equal(s.outcome,'loss')
    assert.ok(s.stats.trampled)
    for(const kind of ['shield','sword','spear'])assert.ok(kinds.has(kind),kind)
    assert.equal(kinds.has('flight'),guards===6)
  })
  test(guards+' guards can be beaten using ordinary replayable inputs',()=>{
    const trace=scriptedBattle(setup)
    const full=replay(createBattle(setup),trace)
    const cut=Math.floor(trace.length/2)
    const state=replay(createBattle(setup),trace.slice(0,cut))
    assert.deepEqual(replay(state,trace.slice(cut)),full)
    assert.equal(full.outcome,'win')
    assert.equal(full.foes[0].hp,0)
    assert.equal(verifyBattle(setup,trace).outcome,'win')
  })
}
