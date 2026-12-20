import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buttons as B, createBattle, idle, inside, stepMs, tick, trainingSetup } from '../src/season/battle.ts'
import { forceAttack, interrupted } from '../src/season/stagEnemies.ts'

const press = (key,x=0,y=0,ax=0,ay=0)=>[1,x,y,ax,ay,key,0]
const near = (a,b)=>assert.ok(Math.abs(a-b)<=.001, a+' != '+b)
function fight(mode='dummy') {
  const setup = trainingSetup(mode==='dummy' ? 'full' : mode)
  setup.mode = mode
  setup.hero.regen = setup.hero.crit = 0
  const s = createBattle(setup), events = []
  s.effect = event=>events.push({...event,time:s.time})
  return {s,events,king:s.foes[0],guard:s.foes[1]}
}
function to(s,ms,frame=idle()) {
  while (!s.outcome && s.ticks*stepMs<=ms) tick(s,s.ticks*stepMs===ms ? frame : idle())
  assert.equal(s.time,ms)
}

test('T08 · sidestep after lock, trample through a shield and counter at the wall',()=>{
  const {s,events,king,guard} = fight('charge')
  to(s,1060)
  assert.deepEqual(king.windup.aim,{x:0,y:1})
  assert.equal(king.windup.lock,1060)
  assert.equal(king.windup.end,1730)
  assert.ok(inside(guard,king.windup))
  to(s,1100,press(B.dodge,100))
  to(s,1720)
  assert.equal(king.openUntil,0)
  near(king.y,8.05)
  to(s,1730)
  near(king.y,8.2)
  near(king.x,0)
  assert.equal(king.openUntil,2930)
  assert.equal(guard.hp,0)
  assert.equal(s.stats.trampled,1)
  assert.equal(s.hp,100)
  assert.deepEqual(events.filter(e=>e.kind==='wall').map(e=>e.time),[1730])
  to(s,1800,press(B.heavy,0,0,-100,27))
  assert.equal(s.action.kind,'counter')
  to(s,1980)
  near(king.hp,280.2)
})

test('T09 · an early roll changes the actual ray, spares the guard and takes one hit',()=>{
  const {s,events,king,guard} = fight('charge')
  to(s,200,press(B.dodge,100))
  to(s,1060)
  assert.ok(king.windup.aim.x>0)
  assert.equal(inside(guard,king.windup),false)
  to(s,2100)
  assert.equal(guard.hp,25)
  assert.equal(s.hp,88)
  assert.equal(events.filter(e=>e.kind==='hurt').length,1)
  near(Math.hypot(king.x,king.y),8.2)
  assert.ok(Math.hypot(s.player.x,s.player.y)<=8.55)
})

test('T12 · enter phase II once, parry swing two and cancel the third',()=>{
  const {s,events,king} = fight()
  king.y = s.player.y-2.3
  king.hp = 150
  to(s,0)
  assert.equal(s.phase,2)
  forceAttack(s,king,'combo')
  to(s,1500,press(B.block))
  to(s,2600)
  assert.equal(s.hp,94)
  assert.equal(s.stats.parries,1)
  assert.equal(king.openUntil,2820)
  assert.equal(king.windup,null)
  assert.equal(events.filter(e=>e.kind==='phase').length,1)
  assert.deepEqual(events.filter(e=>e.kind==='impact').map(e=>e.time),[900,1620])
  assert.deepEqual(events.filter(e=>e.kind==='tell').map(e=>e.time),[720,1440])
})

test('T12 · each combo swing is locked and turns by at most 35 degrees',()=>{
  const {s,events,king} = fight()
  Object.assign(king,{x:0,y:0})
  s.player = {x:0,y:2}
  forceAttack(s,king,'combo')
  to(s,720)
  s.player = {x:2,y:0}
  to(s,2520)
  const hits = events.filter(e=>e.kind==='impact')
  assert.deepEqual(hits.map(e=>e.time),[900,1620,2520])
  hits.forEach(({zone},i)=>near(Math.atan2(zone.aim.x,zone.aim.y)*180/Math.PI,i*35))
  assert.equal(s.hp,88)
})

test('T13 · roar buffs guards for [1800, 7800), heavy interruption opens the king',()=>{
  for (const cancel of [false,true]) {
    const {s,king,guard} = fight()
    king.y=s.player.y-2.3
    forceAttack(s,king,'roar')
    if (cancel) {
      to(s,1000,press(B.heavy))
      to(s,1420)
      assert.equal(king.openUntil,2620)
      assert.equal(king.windup,null)
    }
    to(s,1800)
    assert.equal(s.roarEnd,cancel ? 0 : 7800)
    Object.assign(guard,{x:s.player.x,y:s.player.y-1.6})
    to(s,6940)
    forceAttack(s,guard,'shield')
    to(s,7790)
    assert.equal(s.hp,cancel ? 95 : 93.75)
  }
  const {s,king,guard} = fight()
  forceAttack(s,king,'roar')
  Object.assign(guard,{x:0,y:s.player.y-1.6})
  to(s,6950)
  forceAttack(s,guard,'shield')
  to(s,7800)
  assert.equal(s.hp,95)
})

test('T14 · one live threat across the full formation, recovery and bonus spell',()=>{
  const {s,king} = fight('full')
  s.setup.enemy.spellDamage=7
  const kinds = new Set(), last = new Map()
  let firstCharge, flight=false, guardDuringRecovery=false
  for (let i=0;i<=4000;i++) {
    s.hp=100
    if (i===1800) king.hp=150
    tick(s,idle())
    const active = s.foes.filter(e=>e.windup)
    assert.ok(active.length+s.arrows.length<=1,'overlap at '+s.time)
    if (s.foes.some(e=>e.openUntil>s.time)) assert.equal(active.length+s.arrows.length,0)
    if (s.arrows.length) flight=true
    const e = active[0]
    if (!e || e.windup.start!==s.time || e.windup.index>0) continue
    const {kind} = e.windup
    kinds.add(kind)
    if (kind==='charge') firstCharge ??= s.time
    if (e!==king && s.time<king.recovery) guardDuringRecovery=true
    assert.ok(s.time-(last.get(e.id) ?? -Infinity)>=(e===king ? 2500 : 3000))
    last.set(e.id,s.time)
  }
  for (const kind of ['shield','sword','spear','bow','sweep','roar','slam','combo','signal']) {
    assert.ok(kinds.has(kind),kind)
  }
  assert.ok(flight && guardDuringRecovery)
  assert.ok(firstCharge>=8000 && firstCharge<15000)
})

test('T14 · the archer owns the slot until the arrow hits, misses, or the archer dies',()=>{
  for (const end of ['hit','miss','death']) {
    const {s,guard} = fight('full')
    const archer=s.foes.find(e=>e.role==='bow')
    for (const e of s.foes) if (e!==archer && e!==guard) e.hp=0
    Object.assign(archer,{x:0,y:s.player.y-6})
    Object.assign(guard,{x:-1.23,y:s.player.y-.97})
    guard.ready=3000
    to(s,3000)
    assert.equal(s.arrows.length,1)
    assert.equal(guard.windup,null)
    if (end==='death') {
      archer.hp=0
      interrupted(s,archer,false)
    }
    if (end==='miss') s.player.x=2
    while (s.arrows.length && s.time<5500) {
      tick(s,idle())
      assert.equal(guard.windup,null)
    }
    assert.equal(s.arrows.length,0)
    assert.equal(s.hp,end==='hit' ? 95 : 100)
    const next = s.time+350
    to(s,next-10)
    assert.equal(guard.windup,null)
    to(s,next)
    assert.equal(guard.windup?.kind,'shield')
  }
})

test('T14 · the spear locks 300 ms before impact and a light interrupts a swordsman',()=>{
  const {s} = fight()
  const spear = s.foes.find(e=>e.role==='spear'), sword = s.foes.find(e=>e.role==='sword')
  Object.assign(spear,{x:0,y:s.player.y-3})
  forceAttack(s,spear,'spear')
  to(s,600)
  const lane = spear.windup
  assert.equal(lane.lock,600)
  assert.equal(inside({x:.45,y:s.player.y},lane),true)
  assert.equal(inside({x:.451,y:s.player.y},lane),false)
  s.player.x=.5
  to(s,900)
  assert.equal(s.hp,100)
  assert.equal(s.guardReady,1250)
  Object.assign(sword,{x:s.player.x,y:s.player.y-1.5})
  forceAttack(s,sword,'sword')
  to(s,910,press(B.light))
  to(s,1040)
  assert.equal(sword.hp,15)
  assert.equal(sword.windup,null)
  assert.equal(s.guardReady,1390)
  to(s,1550)
  assert.equal(s.hp,100)
})

test('T14 · arrows check the swept path, can be blocked but cannot be parried',()=>{
  for (const reaction of ['graze','block','roll']) {
    const {s} = fight()
    const archer = s.foes.find(e=>e.role==='bow')
    Object.assign(archer,{x:0,y:s.player.y-6.04})
    forceAttack(s,archer,'bow')
    to(s,1000)
    assert.equal(s.arrows.length,1)
    if (reaction==='graze') {
      // Both endpoints (±0.04 m from the centre line) miss the 0.45 m circle.
      s.player.x=.449
      to(s,1750)
      assert.equal(s.hp,100)
      to(s,1760)
      assert.equal(s.hp,95)
    } else if (reaction==='block') {
      to(s,1700,press(B.block))
      assert.equal(s.hp,99)
      assert.equal(s.stats.parries,0)
      assert.equal(s.stamina,85)
    } else {
      to(s,1600,press(B.dodge,100))
      to(s,1800)
      assert.equal(s.hp,100)
      assert.equal(s.stamina,90)
      assert.equal(s.stats.evades,1)
    }
  }
})

test('T14 · equal waiting times favour lower IDs and death returns the slot',()=>{
  const {s,king,guard} = fight('full')
  const sword = s.foes.find(e=>e.role==='sword')
  for (const e of s.foes) if (e!==guard && e!==sword) e.hp=0
  assert.equal(king.hp,0)
  Object.assign(guard,{x:-1.62,y:s.player.y-.85})
  Object.assign(sword,{x:1.84,y:s.player.y-.2})
  s.guardReady=3000
  to(s,3000)
  assert.equal(guard.windup?.kind,'shield')
  guard.hp=0
  interrupted(s,guard,false)
  to(s,3340)
  assert.equal(sword.windup,null)
  to(s,3350)
  assert.equal(sword.windup?.kind,'sword')
  to(s,4000)
  assert.equal(s.hp,95)
})

test('Slam bypasses guard, scales from boss damage, and finishes before the phase change',()=>{
  const {s,king,events} = fight()
  king.damage=18
  king.y=s.player.y-3.4
  forceAttack(s,king,'slam')
  king.hp=150
  to(s,1350,press(B.block))
  assert.equal(s.hp,76)
  assert.equal(s.stamina,100)
  assert.equal(king.recovery,2300)
  to(s,2290)
  assert.equal(s.phase,1)
  to(s,2300)
  assert.equal(s.phase,2)
  assert.equal(events.filter(e=>e.kind==='phase').length,1)
})
