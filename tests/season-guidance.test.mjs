import test from 'node:test'
import assert from 'node:assert/strict'
import {cfg,accrue,newPlayer,newDay,manage,usedPoints} from '../src/season/economy.ts'
import {secondsToUnit,sources,resourceGuide,skillPreview} from '../src/season/guidance.ts'

test('the next unit timer matches the first whole credit, including fractional carry and idle production',()=>{
  const p=newPlayer([],[],0)
  assert.equal(secondsToUnit(p,0),864)
  assert.equal(secondsToUnit(p,5),null)
  accrue(p,863)
  assert.equal(secondsToUnit(p,0),1)
  assert.equal(p.wallet[0],cfg.economy.start[0])
  accrue(p,864)
  assert.equal(p.wallet[0],cfg.economy.start[0]+1)
  assert.equal(secondsToUnit(p,0),864)
})
test('treasury breakdown includes reduced production and skips ruins',()=>{
  const types=Object.fromEntries(['forest','mountain','plain','ruin','herb','shrine','mine','forest'].map((type,i)=>['A'+i,type]))
  const p=newPlayer(Object.keys(types),Object.values(types),0)
  for(const [i,guide] of resourceGuide.entries()){
    assert(cfg.economy.plots[guide.land].daily[i]>0)
    assert.equal(sources(p,types,i).reduce((sum,x)=>sum+x.rate,0),p.rate100[i]/100)
  }
  assert.equal(sources(p,types,0).at(-1).rate,37.5)
  assert.equal(sources(p,types,1).at(-1).rate,15)
})
test('skill previews show the combat stamina bonus, unlearned costs and the 16 point equip limit',()=>{
  const p=newPlayer([],[],0)
  const plan=skillPreview(p,'stamina')
  assert.equal(plan.current,120)
  assert.equal(plan.next,135)
  assert.equal(plan.auto,true)
  assert.deepEqual(skillPreview(p,'spell').missing,[0,0,0,0,0,3])
  p.learned={hp:4,damage:4,armor:4,crit:4}
  p.active={...p.learned}
  assert.equal(usedPoints(p.active),16)
  assert.equal(skillPreview(p,'stamina').auto,false)
  manage(p,newDay(),{action:'upgrade',skill:'stamina'},{})
  assert.equal(skillPreview(p,'stamina').learned,1)
  assert.equal(skillPreview(p,'stamina').current,120)
})
