import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCombat } from '../src/raid/combat.ts'
import { follow, indicator, view } from '../src/raid/camera.ts'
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

test('auto-fire tracks a target and dragging can choose the other side or aim into space',()=>{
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

test('auto-fire skips the warded boss and returns to him when the last guard falls',()=>{
  const s=createCombat('Standard',start(2),[null,null,{card:'Reach',tier:1}])
  const [king,archer]=s.enemies
  s.player={x:king.x,y:king.y+120}
  assert.deepEqual(touchAim(s,zero),coordinates(archer))
  archer.hp=0
  assert.deepEqual(touchAim(s,zero),coordinates(king))
})

test('mobile camera keeps the raider visible at the edges of each room',()=>{
  const screens=[view(320,470,563,98,171),view(320,568,563,98,171),view(390,844,829,98,200),
    view(568,320,636,59,41),view(844,390,792,59,41),view(768,1024,1352,98,240),view(1024,1110,1802,98,240)]
  const positions=[[288,210],[288,816],[1248,816],[1239,896],[768,158],[768,918],[768,538]]
  for (const v of screens) for (const [x,y] of positions) {
    const offset=follow(v,{x,y})
    const left=offset.x+x*v.scale, top=offset.y+y*v.scale
    assert.ok(left>28 && left<v.width-28,JSON.stringify({v,left}))
    assert.ok(top>v.top && top<v.bottom,JSON.stringify({v,top}))
  }
})

test('only offscreen targets need a direction marker, clamped inside the play area',()=>{
  const v=view(390,844,829,98,200)
  const offset=follow(v,{x:288,y:530})
  assert.equal(indicator(v,offset,{x:450,y:530}),null)
  const east=indicator(v,offset,{x:1248,y:530})
  assert.equal(east.left,374)
  assert.equal(east.angle,0)
  const west=indicator(v,follow(v,{x:1248,y:530}),{x:288,y:530})
  assert.equal(west.left,16)
  assert.equal(Math.abs(west.angle),Math.PI)
})
