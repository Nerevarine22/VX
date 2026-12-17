import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pose, frames, headings } from '../src/raid/poses.ts'
import { createCombat, step, STEP } from '../src/raid/combat.ts'

test('all rigs run a full cycle with distance and stop at a blocked edge',()=>{
  for(const kind of ['hero','guard','king','archer']){
    const p={x:300,y:603}
    const seen=new Set()
    const sample=i=>pose(p,kind,0,i,i*STEP,0,0,0,false)
    assert.equal(sample(0).frame,frames.rest)
    for(let i=1;i<=80;i++){
      p.x+=2
      const {frame,row}=sample(i)
      assert.equal(row,2)
      seen.add(frame)
    }
    assert.equal(seen.size,frames.steps)
    assert.equal(sample(90).frame,frames.rest)
  }
})

test('casting sideways uses the strafe cycle, reduced motion suppresses it',()=>{
  const p={x:300,y:500}
  pose(p,'hero',0,0,0,0,0,0,false)
  p.x+=4
  const aim=-Math.PI/2
  const strafe=pose(p,'hero',aim,1,.03,0,.8,0,false)
  assert.ok(strafe.frame>=frames.count && strafe.frame<frames.count+frames.steps)
  assert.equal(strafe.row,headings/2)
  const run=pose(p,'hero',aim,1,.03,0,0,0,false)
  assert.equal(run.row,headings/4)
  const still=pose(p,'hero',aim,1,.03,0,.8,0,true)
  assert.equal(still.row,strafe.row)
  assert.equal(still.frame,frames.rest)
})

test('wind-up and recovery follow combat timing without touching replay state',()=>{
  const state=createCombat('Standard',{room:2,hp:100,seconds:0,kills:0})
  const samples=new Set()
  for(let i=0;i<4/STEP;i++){
    step(state,{aim:{x:768,y:30},move:{x:0,y:0},dodge:false,fire:false})
    const e=state.enemies[0]
    const saved=structuredClone(state)
    const tell=e.windup[0]
    const wind=tell?Math.max(.001,1-tell.left/tell.duration):0
    samples.add(pose(e,e.kind,e.direction,e.stride,state.seconds,wind,e.recoil/.28,0,false).frame)
    assert.deepEqual(state,saved)
  }
  for(const frame of [frames.brace,frames.wind,frames.strike,frames.recover])assert.ok(samples.has(frame))
})
