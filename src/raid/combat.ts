// Fixed-step combat has no dependency on the map, engagement, DOM or storage.
import type { Tier } from './defense.ts'
import type { Checkpoint, Room } from './state.ts'
import type { Slot } from '../defense/lineup.ts'
import { phases } from '../defense/lineup.ts'

export const rooms = phases
export const STEP = 1/60
export const DODGE = 1.6
export const GATE = { x: 768, y: 228 }
export const heal = 28
export type Point = { x: number; y: number }
export type Input = { move: Point; aim: Point; fire: boolean; dodge: boolean }
export type EnemyKind = 'guard' | 'archer' | 'king'
type Shape = 'sector' | 'circle' | 'ray'
export type Warning = Point & {
  shape: Shape; angle: number; half: number; radius: number
  duration: number; left: number; damage: number; label: string
  // Sword arena warnings use world angles and lengths before projection.
  floor?: 'arc' | 'slam' | 'charge' | 'spear' | 'bow'
  locked?: boolean
}
export type BladePose={
  gear?: 'king'|'shield'|'sword'|'spear'|'bow'
  wind:number; block:boolean; heavy?:boolean; counter?:boolean
  reverse?:boolean; slam?:boolean; charge?:boolean; roar?:boolean
  rush?:number; deflect?:number; channel?:number
  broken?:boolean; open?:boolean; fury?:boolean; bounce?:number
  holdUntil?:number; glint?:boolean
  finisher?:boolean
  duel?:boolean; flinch?:number; knockAngle?:number; buckle?:number; queued?:boolean; bash?:number
  chain?:{beat:number,phase:number,weight:number}
  palm?:Point
  tip?:Point; crown?:Point
}
export type Enemy = Point & {
  pose?: BladePose
  bonus?: Slot['card']
  technique?: 'slam' | 'thrust'
  id: number; kind: EnemyKind; hp: number; max: number; delay: number
  direction: number; stride: number; flash: number; turns: number
  windup: Warning[]; recoil: number; spawned: number
}
type Bolt = Point & { direction: number; hostile: boolean; damage: number; life: number }
type Effect = Point & { kind: 'wound' | 'spark' | 'death' | 'dash' | 'blast' | 'block' | 'debris'; age: number; area?: Warning; amount?: number }
export type Combat = Checkpoint & {
  // Optional presentation for the single-arena sword fight.
  blade?: BladePose
  tier: Tier; phase: 'fight' | 'exit' | 'victory' | 'defeat'
  player: Point; face: number; stride: number; dashTime: number; dashAngle: number; cooldown: number
  invulnerable: number; flash: number; cast: number; wave: number; intermission: number
  enemies: Enemy[]; bolts: Bolt[]; fx: Effect[]; roomTime: number; serial: number
  seals: number; slots:Slot[]; signal:Warning[]; nextSignal:number
}

export const distance = (a: Point, b: Point) => Math.hypot(b.x-a.x,b.y-a.y)
const angle = (a: Point,b: Point) => Math.atan2(b.y-a.y,b.x-a.x)
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(x,max))
function move(p: Point, bearing: number, d: number) {
  p.x += Math.cos(bearing)*d
  p.y += Math.sin(bearing)*d
}

// Collision follows the fenced clearing, narrowing pass and circular hilltop.
function constrain(p: Point, room: Room) {
  if (room === 2) {
    const factor = Math.max(1, Math.hypot((p.x-768)/455,(p.y-538)/380))
    p.x = 768 + (p.x-768)/factor
    p.y = 538 + (p.y-538)/factor
  } else {
    p.y = clamp(p.y,210,room === 0 ? 816 : 896)
    const width = room === 0 ? 480 : 224 + (p.y-210)*.36
    p.x = clamp(p.x,768-width,768+width)
  }
}

function unit(s: Combat, kind: EnemyKind, x: number, y: number, bonus?:Slot['card']) {
  const hp = { guard: 8, archer: 5, king: 45 }[kind]
  const enemy: Enemy = { id: ++s.serial, kind, bonus, x,y,hp,max:hp, stride:0,
    delay: kind === 'king' ? 1.5 : 1 + .35*s.enemies.length, direction: Math.PI/2, flash:0,
    turns:0, windup:[], recoil:0, spawned:s.roomTime }
  constrain(enemy,s.room)
  s.enemies.push(enemy)
}

export function waveCount(s:Combat) {
  return s.slots[s.room]?.card==='Conversation' ? 3 : 2
}

function extras(s:Combat) {
  const slot=s.slots[s.room]
  if (!slot) return
  for (let i=0;i<slot.tier;i++) {
    const offset=(i-(slot.tier-1)/2)*175
    if (slot.card!=='Reach') unit(s,'guard',768+offset,545,slot.card)
    // Leave a clear lane through the boss and keep additional archers
    // separate from the base garrison, even on Heavy.
    else if (s.room===2) unit(s,'archer',[482,1054,768][i],i===2?625:400,'Reach')
    else if (s.room===1) unit(s,'archer',768+offset,347,'Reach')
    else if (s.tier==='Heavy') unit(s,'archer',[578,958,768][i],i===2?383:270,'Reach')
    else unit(s,'archer',768+offset,270,'Reach')
  }
}

function spawn(s: Combat) {
  if (s.wave===3) { extras(s); return }
  if (s.room === 2) { unit(s,'king',768,390); return }
  const spread = s.room === 0 ? 225 : 148
  const archers = s.tier === 'Light' ? Number(s.room === 1 && s.wave === 2) :
    Number(s.wave === 2 || s.room === 1) + Number(s.tier === 'Heavy')
  const guards = s.wave === 2 && s.tier !== 'Light' ? 3 : 2
  for (let i = 0; i < guards; i++) unit(s,'guard',768+[ -spread, spread, 0 ][i],415 + (i === 2 ? 115 : 0))
  for (let i = 0; i < archers; i++) unit(s,'archer',768+(archers === 1 ? 0 : i ? 130 : -130),270)
}

export function createCombat(tier: Tier, cp: Checkpoint, slots:Slot[]=[]): Combat {
  const s: Combat = {
    ...cp, tier, phase:'fight', player:{ x:768, y: cp.room === 0 ? 715 : 782 }, face:-Math.PI/2, stride:0,
    dashTime:0, dashAngle:0, cooldown:0, invulnerable:0, flash:0, cast:0, wave:1, intermission:0,
    enemies:[],bolts:[],fx:[],roomTime:0,serial:0,seals:0,slots,signal:[],nextSignal:4.8,
  }
  spawn(s)
  const card=slots[s.room]?.card
  if (card==='Reach' || card==='Momentum') extras(s)
  return s
}

export function snapshot(s: Combat): Checkpoint {
  return { room:s.room, hp:s.hp, seconds:s.seconds, kills:s.kills }
}

function warn(s: Combat, e: Enemy): Warning[] {
  const target = angle(e,s.player)
  const zone = (shape: Shape, radius: number, half: number, duration: number, damage: number, label: string): Warning =>
    ({ x:e.x, y:e.y, shape, angle:target, half, radius, duration, left:duration, damage, label })
  if (e.kind === 'guard') return [zone('sector',175,1.08,.89,11,'Sweep')]
  if (e.kind === 'archer') return [zone('ray',1150,0,1.04,9,'Ember shot')]
  const patterns = s.tier === 'Light' ? 2 : s.tier === 'Heavy' ? 4 : 3
  const turn = e.turns % patterns
  if (turn === 0) return [zone('sector',645,.61,1.45,20,'Crown cleave')]
  if (turn === 1) {
    return [0,-1,1].map(dir => {
      const circle = zone('circle',125,0,1.34,16,'Cinder marks')
      circle.x = s.player.x + 252*dir
      circle.y = s.player.y
      return circle
    })
  }
  if (turn === 2) {
    return [-1,0,1].map(dir => ({ ...zone('ray',1050,0,1.18,12,'Flame volley'), angle:target+.375*dir }))
  }
  return Array.from({length:10},(_,i) => ({ ...zone('ray',950,0,1.4,13,'Solar storm'), angle:target+i*Math.PI/5 }))
}

export function inZone(p: Point, area: Warning) {
  if (distance(p,area) > area.radius) return false
  return area.shape === 'circle' || (area.shape === 'sector' &&
    Math.cos(angle(area,p)-area.angle) >= Math.cos(area.half))
}

function damage(s: Combat, amount: number) {
  if (s.invulnerable > 0 || s.hp <= 0) return
  s.hp = Math.max(0,s.hp-amount)
  s.flash = .24
  s.invulnerable = .78
  s.fx.push({ ...s.player, kind:'wound', age:0, amount })
}

function strike(s: Combat, e: Enemy) {
  for (const a of e.windup) {
    if (a.shape === 'ray') {
      s.bolts.push({ x:a.x, y:a.y, direction:a.angle, hostile:true, damage:a.damage, life:3.3 })
    } else {
      if (inZone(s.player,a)) damage(s,a.damage)
      s.fx.push({x:a.x, y:a.y, kind:'blast', age:0, area:a})
    }
  }
  e.recoil = .28
  e.delay = e.kind === 'king' ? 1.28 : e.kind === 'guard' ? 1.4 : 2.45
  e.turns++
  e.windup = []
}

function enemyStep(s: Combat, e: Enemy) {
  e.flash = Math.max(0,e.flash-STEP)
  e.recoil = Math.max(0,e.recoil-STEP)
  if (s.roomTime-e.spawned < .6) return
  if (e.windup.length) {
    for (const a of e.windup) a.left -= STEP
    if (e.windup[0].left <= 0) strike(s,e)
    return
  }
  const d = distance(e,s.player)
  e.direction = angle(e,s.player)
  e.delay -= STEP
  if (e.delay <= 0 && (e.kind !== 'guard' || d < 132)) {
    e.windup = warn(s,e)
    return
  }
  let travel = 0
  if (e.kind === 'guard' && d > 89) travel = e.bonus==='Momentum' ? 165 : s.tier === 'Light' ? 87 : 105
  if (e.kind === 'archer') travel = d > 525 ? 72 : d < 285 ? -83 : 0
  if (e.kind === 'king' && d > 272) travel = 88
  if (e.recoil <= 0 && travel) {
    move(e,e.direction,travel*STEP)
    e.stride += STEP*10
  }
  for (const other of s.enemies) {
    if (other === e) continue
    const minDist = other.kind === 'king' || e.kind === 'king' ? 133 : 83
    const overlap = minDist-distance(e,other)
    if (overlap > 0) move(e,angle(other,e),overlap*.1)
  }
  constrain(e,s.room)
}

export function warded(s: Combat) {
  return !s.blade && s.room === 2 && s.enemies.some(e => e.kind !== 'king' && e.hp > 0)
}

function hit(s: Combat, e: Enemy) {
  if (e.kind === 'king' && warded(s)) {
    s.fx.push({ x:e.x, y:e.y, kind:'block', age:0 })
    return
  }
  e.hp--
  e.flash = .12
  s.fx.push({ x:e.x,y:e.y,kind:e.hp ? 'spark' : 'death',age:0 })
  if (!e.hp) s.kills++
  if (e.kind==='king' && e.hp===22 && s.slots[2]?.card==='Conversation') extras(s)
  if (e.kind === 'king' && (e.hp === 30 || e.hp === 15)) {
    s.seals++
    const x = s.seals === 1 ? 490 : 1046
    unit(s,'guard',x,435)
    if (s.tier !== 'Light') unit(s,'archer',1536-x,445)
    if (s.tier === 'Heavy') unit(s,'guard',768,675)
  }
}

function playerStep(s: Combat, input: Input) {
  for (const key of ['cooldown','invulnerable','dashTime','flash','cast'] as const) s[key] = Math.max(0,s[key]-STEP)
  const moving = input.move.x || input.move.y
  const direction = Math.atan2(input.move.y,input.move.x)
  s.face = angle(s.player,input.aim)
  if (input.dodge && s.cooldown <= 0) {
    s.cooldown = DODGE
    s.dashTime = .21
    s.dashAngle = moving ? direction : s.face
    s.invulnerable = Math.max(s.invulnerable,.38)
  }
  if (s.dashTime > 0) {
    move(s.player,s.dashAngle,STEP*855)
    s.fx.push({ ...s.player, kind:'dash', age:0 })
  } else if (moving) {
    move(s.player,direction,STEP*245)
    s.stride += STEP*13
  }
  constrain(s.player,s.room)
  if (input.fire && s.cast <= 0 && !s.dashTime && s.phase === 'fight') {
    // Aiming at a sprite's head or feet should target the same hit circle.
    const over = s.enemies.find(e => {
      const radius = e.kind === 'king' ? 98 : 53
      return Math.hypot(e.x-input.aim.x,e.y-radius*.5-input.aim.y) < radius
    })
    s.face = angle(s.player,over ?? input.aim)
    s.bolts.push({ ...s.player, direction:s.face, hostile:false, damage:1, life:1.75 })
    s.cast = .55
  }
}

function boltStep(s: Combat) {
  s.bolts = s.bolts.filter(b => {
    b.life -= STEP
    move(b,b.direction,STEP*(b.hostile ? 317 : 798))
    if (b.life <= 0 || b.x < 0 || b.x > 1536 || b.y < 0 || b.y > 1024) return false
    if (b.hostile && distance(b,s.player) < 29) {
      damage(s,b.damage)
      return false
    }
    if (!b.hostile) {
      const victim = s.enemies.find(e => e.hp > 0 && distance(b,e) < (e.kind === 'king' ? 76 : 43))
      if (victim) { hit(s,victim); return false }
    }
    return true
  })
}

// Field-wide signal, including Crown Rise. Fix the impact points at the
// start of the warning. Moving or dodging before detonation avoids the hit.
function signalStep(s:Combat) {
  const slot=s.slots[s.room]
  if (slot?.card!=='Signal') return
  if (s.roomTime>=s.nextSignal && s.enemies.length) {
    s.nextSignal=s.roomTime+8
    s.signal=Array.from({length:slot.tier},(_,i)=>({
      x:s.player.x+[0,-204,204][i], y:s.player.y, label:'Signal burst', shape:'circle',
      radius:108, half:Math.PI, angle:0, duration:1.6, left:1.6, damage:12,
    }))
  }
  if (!s.signal.length) return
  for (const zone of s.signal) zone.left-=STEP
  if (s.signal[0].left>0) return
  for (const area of s.signal) {
    if (inZone(s.player,area)) damage(s,area.damage)
    s.fx.push({x:area.x,y:area.y,kind:'blast',age:0,area})
  }
  s.signal=[]
}

export function step(s: Combat, input: Input) {
  if (s.phase === 'victory' || s.phase === 'defeat') return
  s.seconds += STEP
  s.roomTime += STEP
  s.fx = s.fx.filter(effect => (effect.age += STEP) < .62)
  playerStep(s,input)
  if (s.phase === 'exit') {
    if (distance(s.player,GATE) < 97) {
      const next = { ...snapshot(s), room:(s.room+1) as Room, hp:Math.min(100,s.hp+heal) }
      Object.assign(s,createCombat(s.tier,next,s.slots))
    }
    return
  }
  for (const e of s.enemies) enemyStep(s,e)
  signalStep(s)
  boltStep(s)
  s.enemies = s.enemies.filter(e => e.hp > 0)
  if (!s.hp) { s.phase = 'defeat'; return }
  if (s.enemies.length) return
  s.bolts = []
  s.signal=[]
  if (s.room === 2) s.phase = 'victory'
  else if (s.wave === waveCount(s)) s.phase = 'exit'
  else {
    s.intermission += STEP
    if (s.intermission >= 1.65) {
      s.wave++
      s.intermission = 0
      spawn(s)
    }
  }
}
