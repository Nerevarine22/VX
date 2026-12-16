import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCombat } from '../src/raid/combat.ts'
import { stickVector, touchAim } from '../src/raid/touch.ts'

const zero={x:0,y:0}
const start=room=>({room,hp:100,seconds:0,kills:0})
const coordinates=({x,y})=>({x,y})

test('touch sticks ignore small jitter and preserve direction outside their rings',()=>{
  assert.deepEqual(stickVector(4,-3,35,8),zero)
  const edge=stickVector(21,-28,35,8)
  const beyond=stickVector(-90,120,30,8)
  assert.ok(Math.hypot(edge.x-.6,edge.y+.8)<1e-10)
  assert.ok(Math.hypot(beyond.x+.6,beyond.y-.8)<1e-10)
})

test('centering Cast tracks a target and dragging can choose the other side or aim into space',()=>{
  const s=createCombat('Standard',start(0))
  const [left,right]=s.enemies
  s.player.x=left.x
  assert.deepEqual(touchAim(s,zero),coordinates(left))
  const aim={x:right.x-s.player.x,y:right.y-s.player.y}
  assert.deepEqual(touchAim(s,aim),coordinates(right))
  assert.deepEqual(touchAim(s,{x:0,y:1}),{x:s.player.x,y:s.player.y+180})
  s.player.x=right.x
  assert.deepEqual(touchAim(s,zero),coordinates(right))
})

test('centered Cast skips the warded boss and returns to him when the last guard falls',()=>{
  const s=createCombat('Standard',start(2),[null,null,{card:'Reach',tier:1}])
  const [king,archer]=s.enemies
  s.player={x:king.x,y:king.y+120}
  assert.deepEqual(touchAim(s,zero),coordinates(archer))
  archer.hp=0
  assert.deepEqual(touchAim(s,zero),coordinates(king))
})
