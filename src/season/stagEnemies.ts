import { dot, range, stag, stepMs, technique, toward, travel } from './stag.ts'
import type { Attack, Battle, Contact, Foe, Point, Zone } from './stag.ts'
import { isRaid, opposition, patterns, pursuit, usesKingCombat } from './stag.ts'
export { opposition, patterns }

export type Arrow = Point & { source:number, aim:Point, start:number }
type Enemy = Foe & {
  entered?:number, waiting?:number, retreat?:number
  lastDuelAttack?:Attack
  cooldown?:Partial<Record<Attack,number>>, struck?:number[], lastAim?:Point
}

const A = opposition
const duelCharge = {...patterns.charge,hits:[1350],lead:240,cooldown:9500}
const duelOpeningMs = 900
const position = (p:Point):Point => ({x:p.x, y:p.y})
const reverse = (dir:Point) => ({x:-dir.x, y:-dir.y})

export function inside(point:Point, z:Zone) {
  const dx = point.x-z.x, dy = point.y-z.y
  const forward = dx*z.aim.x+dy*z.aim.y
  if (z.shape==='lane') {
    const side = dx*z.aim.y-dy*z.aim.x, half = (z.width ?? 0)/2
    if (z.kind==='spear') return forward>=0 && forward<=z.radius && Math.abs(side)<=half
    const excess = forward - Math.max(0, Math.min(z.radius,forward))
    return side*side + excess*excess <= half*half
  }
  const d = Math.hypot(dx,dy)
  return z.kind!=='roar' && d<=z.radius && (z.shape==='circle' || forward>=d*Math.cos(z.half))
}

function turn(face:Point, target:Point, degrees:number) {
  const angle = degrees * Math.PI / 180, cos = Math.cos(angle)
  if (face.x*target.x + face.y*target.y >= cos) return target
  const sin = Math.sin(angle) * (face.x*target.y < face.y*target.x ? -1 : 1)
  return {x:face.x*cos-face.y*sin, y:face.y*cos+face.x*sin}
}

// Distance along a unit ray before the moving centre reaches its arena limit.
function toWall(from:Point, aim:Point, limit:number) {
  const projection = from.x*aim.x + from.y*aim.y
  const offset = from.x*aim.y - from.y*aim.x
  return Math.max(0, Math.sqrt(Math.max(0, limit*limit-offset*offset)) - projection)
}

// First time of impact in [0,1] during a tick. Subtracting both motions
// handles a roll across a moving arrow as well as a stationary target.
function sweep(from:Point, to:Point, before:Point, after:Point, radius:number) {
  const x = from.x-before.x, y = from.y-before.y
  const c = x*x + y*y - radius*radius
  if (c <= 1e-10) return 0
  const dx = to.x-after.x-x, dy = to.y-after.y-y
  const b = x*dx + y*dy
  if (b >= 0) return Infinity
  const a = dx*dx + dy*dy, discriminant = b*b - a*c
  if (discriminant < -1e-12) return Infinity
  const t = c / (-b + Math.sqrt(Math.max(0, discriminant)))
  return t <= 1 + 1e-10 ? Math.min(1,t) : Infinity
}

// Move only the free body. Near the wall choose the nearer intersection of
// the two circles, so clamping to the arena cannot pin it inside the blocker.
function separate(free:Point, fixed:Point, gap:number, limit:number) {
  const dx = free.x-fixed.x, dy = free.y-fixed.y
  if (dx*dx + dy*dy >= gap*gap) return
  const d = Math.hypot(dx,dy)
  free.x = fixed.x + (d ? dx*gap/d : gap)
  free.y = fixed.y + (d ? dy*gap/d : 0)
  if (free.x*free.x + free.y*free.y <= limit*limit) return
  const r = Math.hypot(fixed.x,fixed.y)
  const along = (limit*limit + r*r - gap*gap)/(2*r)
  const side = Math.sqrt(Math.max(0,limit*limit-along*along)) * (fixed.x*dy < fixed.y*dx ? -1 : 1)
  free.x = (fixed.x*along - fixed.y*side)/r
  free.y = (fixed.y*along + fixed.x*side)/r
}

function clamp(p:Point, limit:number) {
  const r = Math.hypot(p.x,p.y)
  if (r>limit) { p.x*=limit/r; p.y*=limit/r }
}

export function shove(s:Battle,dir:Point) {
  const side = {x:-dir.y, y:dir.x}
  // The perpendicular pointing inwards always leaves the most room.
  travel(s.player, dot(side,s.player)>0 ? reverse(side) : side, 1)
  clamp(s.player, stag.arenaRadius-stag.hero.radius)
}

function aimAt(s:Battle,e:Enemy,z:Zone) {
  const aim = range(s.player,e)>0 ? toward(e,s.player) : e.face
  z.aim = e.lastAim ? turn(e.lastAim,aim,A.turnLimit) : aim
  if (usesKingCombat(s.setup) && z.kind==='shield') z.aim=turn(e.face,aim,A.shieldTurnPerSec*stepMs/1000)
  e.face = z.aim
  if (z.kind==='charge' || z.kind==='bow') {
    const body = z.kind==='charge' ? e.radius : 0
    z.width = 2*(body+stag.hero.radius)
    z.radius = toWall(z,z.aim,stag.arenaRadius-body)
    const speed = z.kind==='charge' ? A.chargeSpeed : A.arrowSpeed
    z.end = z.impact + Math.ceil(z.radius*1000/(speed*stepMs)-1e-10)*stepMs
  }
}

function windup(s:Battle,e:Enemy,kind:Attack,index=0) {
  const p = usesKingCombat(s.setup) && kind==='charge' ? duelCharge : patterns[kind], start = s.time
  const impact = start + p.hits[index] - (index ? p.hits[index-1] : 0)
  const z:Zone = {
    ...position(kind==='signal' ? s.player : e), kind, index, start, impact,
    lock:impact-p.lead, end:impact+p.recovery, shape:p.shape ?? 'sector',
    aim:e.face, radius:p.radius, half:(p.angles[index] ?? 360)*Math.PI/360, width:p.width,
  }
  aimAt(s,e,z)
  e.windup = z
}

export function forceAttack(s:Battle,e:Enemy,kind:Attack) {
  const interval = e.role==='king' ? stag.boss.minPatternIntervalMs : stag.guard.minAttackIntervalMs
  e.ready = s.time + Math.max(interval,e.period)
  e.waiting = undefined
  e.lastAim = undefined
  e.retreat = undefined
  if (kind==='charge') e.struck = []
  const duel = usesKingCombat(s.setup)
  if (duel) e.lastDuelAttack = kind
  const cooldown = duel && kind==='charge' ? duelCharge.cooldown : patterns[kind].cooldown
  if (cooldown) {
    e.cooldown ??= {}
    e.cooldown[kind] = s.time + cooldown
  }
  windup(s,e,kind)
}

function release(s:Battle) {
  s.guardReady = s.time+A.formationGap
}

export function interrupted(s:Battle,e:Enemy,open:boolean) {
  const i = s.arrows.findIndex(a=>a.source===e.id)
  if (i>=0) s.arrows.splice(i,1)
  if (e.role!=='king' && (e.windup || i>=0)) release(s)
  e.windup = null
  e.waiting = undefined
  e.lastAim = undefined
  if (open) {
    e.openUntil = s.time+stag.combat.openingMs
    e.counterSpent = false
  }
  if (e.hp<=0) e.openUntil=0
}

function origin(s:Battle) {
  const a = s.action
  return a?.kind==='dodge' && !a.rewarded && s.time-a.start<stag.combat.perfectRollMs ? a.origin : null
}

function fly(s:Battle,contacts:Contact[]) {
  for (let i=s.arrows.length-1;i>=0;i--) {
    const a = s.arrows[i], e = s.foes.find(f=>f.id===a.source)
    if (!e || e.hp<=0) { s.arrows.splice(i,1); release(s); continue }
    const from = position(a), remaining = toWall(from,a.aim,stag.arenaRadius)
    const stride = A.arrowSpeed*stepMs/1000
    travel(a,a.aim,Math.min(remaining,stride))
    const start = origin(s), radius = stag.hero.radius
    const hit = sweep(from,a,s.prev,s.player,radius)<Infinity
    const perfect = !!start && sweep(from,a,start,start,radius)<Infinity
    if (hit || perfect) contacts.push({source:e,kind:'bow',damage:e.damage,dir:reverse(a.aim),hit,perfect})
    if (hit || remaining<=stride+1e-10) {
      s.arrows.splice(i,1)
      release(s)
    }
  }
}

function charge(s:Battle,e:Enemy,z:Zone,contacts:Contact[]) {
  const from = position(e), dir = reverse(z.aim)
  // Absolute displacement avoids drifting a tick past the wall at 15 m/s.
  const distance = s.time>=z.end ? z.radius : (s.time-z.impact)*A.chargeSpeed/1000
  e.x = z.x + z.aim.x*distance
  e.y = z.y + z.aim.y*distance
  const struck = e.struck!
  const crossings:{t:number,contact:Contact}[] = []
  for (const victim of s.foes) {
    if (victim===e || victim.hp<=0 || struck.includes(victim.id)) continue
    const t = sweep(from,e,victim.prev,victim,e.radius+victim.radius)
    if (t===Infinity) continue
    struck.push(victim.id)
    if (usesKingCombat(s.setup) && victim.role==='shield') {
      victim.brokenUntil = s.time+technique.breakMs
      s.effect?.({...position(victim),kind:'break',target:victim.id,label:'Trampled'})
    }
    crossings.push({t,contact:{source:e,kind:'charge',victim,dir,damage:A.chargeDamage,hit:true,perfect:false}})
  }
  if (!struck.includes(-1)) {
    const radius = e.radius+stag.hero.radius, start = origin(s)
    const t = sweep(from,e,s.prev,s.player,radius)
    const perfect = !!start && sweep(from,e,start,start,radius)<Infinity
    const hit = t<Infinity
    if (hit || perfect) {
      if (hit) struck.push(-1)
      crossings.push({t,contact:{source:e,kind:'charge',damage:e.damage,dir,hit,perfect}})
    }
  }
  crossings.sort((a,b)=>a.t-b.t || (a.contact.victim?.id ?? -1)-(b.contact.victim?.id ?? -1))
  for (const crossing of crossings) contacts.push(crossing.contact)
  if (s.time>=z.end) {
    interrupted(s,e,true)
    s.effect?.({...position(e),kind:'wall',source:e.id,attack:z.kind,zone:z})
  }
}

function execute(s:Battle,e:Enemy,z:Zone,contacts:Contact[]) {
  if (s.time<=z.lock) aimAt(s,e,z)
  if (s.time===z.lock) s.effect?.({...position(e),kind:'tell',source:e.id,attack:z.kind,zone:{...z}})
  if (s.time<z.impact) return
  if (z.kind==='charge') return charge(s,e,z,contacts)
  const kind = z.kind
  e.windup = null
  if (kind==='bow') {
    s.arrows.push({...position(e),aim:z.aim,source:e.id,start:s.time})
    s.effect?.({...position(e),kind:'shot',source:e.id,attack:kind,zone:z})
  } else if (kind==='roar') {
    s.roarEnd = s.time+A.buffMs
    s.effect?.({...position(e),kind:'roar',source:e.id,attack:kind,zone:z})
  } else {
    const damage = kind==='signal' ? s.setup.enemy.spellDamage :
      kind==='slam' ? e.damage*16/12 : kind==='combo' && z.index!==2 ? e.damage/2 : e.damage
    const start = origin(s)
    contacts.push({source:e,kind,damage,dir:toward(s.player,e),hit:inside(s.player,z),perfect:!!start && inside(start,z)})
    s.effect?.({...position(z),kind:'impact',source:e.id,attack:kind,zone:z})
    if (kind==='combo' && z.index!==2) {
      e.lastAim = z.aim
      return windup(s,e,kind,(z.index ?? 0)+1)
    }
    if (e.role!=='king') release(s)
  }
  e.recovery = s.time+patterns[kind].recovery
}

function free(s:Battle,e:Enemy) {
  return !e.windup && s.time>=e.openUntil && s.time>=(e.recovery ?? 0)
}

function ready(s:Battle,e:Enemy,kind:Attack) {
  return s.time>=(e.cooldown?.[kind] ?? 0)
}

function approach(e:Enemy,target:Point,speed:number) {
  travel(e,toward(e,target),Math.min(speed*stepMs/1000,range(e,target)))
  clamp(e,stag.arenaRadius-e.radius)
}

function moveKing(s:Battle,e:Enemy,resetDistance=false) {
  const distance = range(e,s.player)
  const mode = s.setup.mode
  if (distance>0) e.face = toward(e,s.player)
  const first = !e.cooldown?.charge && s.time>=A.firstCharge
  const retreat = resetDistance || mode==='charge' || (mode!=='parry' && first)
  if (mode!=='parry' && s.time>=A.firstCharge && s.time>=e.ready && ready(s,e,'charge') && distance>=A.chargeRange) return
  if (retreat && distance<A.chargeRange) {
    e.retreat ??= s.time
    const away = reverse(e.face)
    const stride = stag.boss.walkMps*stepMs/1000
    if (toWall(e,away,stag.arenaRadius-e.radius)<stride) {
      // Back against the edge. Circle the player instead of walking in place.
      const side = {x:away.y,y:-away.x}
      travel(e,dot(side,e)>0 ? reverse(side) : side,stride)
    } else travel(e,away,stride)
  } else if (!retreat && distance>A.kingStop) {
    const speed = stag.boss.walkMps*pursuit(s.setup.enemy.swingSeconds)*stepMs/1000
    travel(e,e.face,Math.min(distance-A.kingStop,speed))
  }
  clamp(e,stag.arenaRadius-e.radius)
}

function kingChoice(s:Battle,e:Enemy,guards:boolean):Attack|undefined {
  const d = range(e,s.player), inReach = d<=patterns.sweep.radius
  if (inReach) e.entered ??= s.time
  if (!free(s,e) || s.time<e.ready) return
  if (s.setup.mode==='parry') return inReach ? 'sweep' : undefined
  if (s.setup.mode==='charge') {
    if (d>=A.chargeRange && ready(s,e,'charge')) return 'charge'
    return
  }
  if (s.time>=A.firstCharge && d>=A.chargeRange && ready(s,e,'charge')) return 'charge'
  const first = !e.cooldown?.charge
  if (first && s.time>=A.firstCharge) {
    if (s.time-(e.retreat ?? s.time)<A.retreatMs) return
    if (d<=patterns.slam.radius && ready(s,e,'slam')) return 'slam'
  }
  if (s.phase===2 && inReach && ready(s,e,'combo')) return 'combo'
  if (s.setup.enemy.spellDamage && s.time>=A.signalPeriod-patterns.signal.hits[0] && ready(s,e,'signal')) return 'signal'
  if (!first && guards && ready(s,e,'roar')) return 'roar'
  if (!first && d<=patterns.slam.radius && ready(s,e,'slam')) return 'slam'
  if (inReach && s.time+patterns.sweep.hits[0]>=(e.entered ?? s.time)+stag.boss.minPatternIntervalMs) return 'sweep'
}

// Distinct approach directions leave space in front of the king. Near a wall
// choose the first neighbouring seat which fits, then walk there at role speed.
const formation = {
  shield:{x:-1.62,y:-.85}, sword:{x:1.84,y:-.2},
  spear:{x:-3.16,y:-1.46}, bow:{x:5.15,y:-3.75},
}
const seats = [0,35,-35,70,-70,105,-105,140,-140,180].map(degrees=>({
  x:Math.cos(degrees*Math.PI/180),y:Math.sin(degrees*Math.PI/180),
}))

function moveGuard(s:Battle,e:Enemy) {
  if (e.role==='king') return
  const offset = formation[e.role], destination = position(s.player)
  const limit = stag.arenaRadius-e.radius
  for (const seat of seats) {
    destination.x = s.player.x + seat.x*offset.x - seat.y*offset.y
    destination.y = s.player.y + seat.y*offset.x + seat.x*offset.y
    if (dot(destination,destination)>limit*limit) continue
    const occupied = s.foes.some(other=>other!==e && other.hp>0 &&
      (other.role!=='king' || other.windup?.kind!=='charge') &&
      range(destination,other)<e.radius+other.radius)
    if (!occupied) break
  }
  approach(e,destination,A.guardSpeed)
  const aim = toward(e,s.player)
  e.face = e.role==='shield' ? turn(e.face,aim,A.shieldTurnPerSec*stepMs/1000) : aim
}

function space(s:Battle,drill:boolean) {
  const rolling = s.action?.kind==='dodge'
  for (const e of s.foes) {
    if (e.hp<=0 || e.windup?.kind==='charge' && s.time>=e.windup.impact) continue
    const heroGap = e.radius+stag.hero.radius
    // While a guard is committed, the king must route around its locked tell.
    // Only a live charge is allowed to travel through another body.
    if (e.role==='king' && free(s,e) && !drill) {
      for (const guard of s.foes) if (guard!==e && guard.hp>0 && !free(s,guard)) {
        separate(e,guard,e.radius+guard.radius,stag.arenaRadius-e.radius)
      }
    }
    if (e.role==='king' || !free(s,e)) {
      if (!rolling) separate(s.player,e,heroGap,stag.arenaRadius-stag.hero.radius)
      continue
    }
    if (drill) continue
    const limit = stag.arenaRadius-e.radius
    for (const other of s.foes) {
      if (e===other || other.hp<=0 || other.windup?.kind==='charge' && s.time>=other.windup.impact) continue
      separate(e,other,e.radius+other.radius,limit)
    }
    if (!rolling) separate(e,s.player,heroGap,limit)
  }
}

function guardChoice(s:Battle,guards:Enemy[]) {
  let next:Enemy|undefined
  for (const e of guards) {
    if (e.role==='king') continue
    const d = range(e,s.player)
    const inRange = e.role==='bow' ? d>=A.bowMin && d<=A.bowMax : d<=patterns[e.role].radius
    if (inRange) e.entered ??= s.time
    const broken=usesKingCombat(s.setup)&&e.role==='shield'&&(e.brokenUntil>s.time||dot(e.face,toward(e,s.player))<=.8)
    if (!inRange || broken || !free(s,e) || s.arrows.some(a=>a.source===e.id)) {
      e.waiting = undefined
      continue
    }
    e.waiting ??= s.time
    const firstContact = (e.entered ?? s.time)+stag.guard.minAttackIntervalMs
    if (s.time<e.ready || s.time+patterns[e.role].hits[0]<firstContact) continue
    if (!next || e.waiting<next.waiting! || e.waiting===next.waiting && e.id<next.id) next=e
  }
  return next
}

// In the opening, the king lets the shield close the gap before charging.
// The guard plants its feet when the lane locks. A sidestep after the cue
// leaves the guard in the path, while an early dodge can lure the king away.
function duel(s:Battle,king:Enemy,guards:Enemy[]) {
  const guard:Enemy|undefined = s.foes[1]?.hp ? s.foes[1] : undefined
  const first = !king.cooldown?.charge
  const charging = king.windup?.kind==='charge' ? king.windup : undefined
  let chargeReady = ready(s,king,'charge') && s.time>=king.ready
  if (free(s,king)) {
    // Regain room for the next charge, even after hitting the arena wall.
    // A player who stays on him can deny the run-up and force melee.
    if (chargeReady && king.retreat!==undefined && s.time-king.retreat>=A.retreatMs &&
        range(king,s.player)<A.chargeRange && king.cooldown) {
      king.cooldown.charge=s.time+king.period*2
      chargeReady=false
    }
    if (first) king.face=toward(king,s.player)
    else moveKing(s,king,chargeReady)
  }
  if (guard) {
    if (guard.windup && guard.brokenUntil>s.time) interrupted(s,guard,false)
    if (charging && s.time===charging.lock) guard.recovery=charging.end
    if (free(s,guard) && s.time>=guard.brokenUntil && s.time>=king.openUntil) {
      // Approach straight on when screening the king. In the melee, leave
      // the king a clear line to the player and threaten from one flank.
      if (first || charging || range(king,s.player)>A.chargeRange) {
        const distance = range(guard,s.player)
        const aim = toward(guard,s.player)
        guard.face = turn(guard.face,aim,A.shieldTurnPerSec*stepMs/1000)
          // Keep the face of the shield visible above the hero until the
          // opening charge locks. A player can still choose to close in.
          const stop=first||charging?2.65:1.65
          if (distance>stop) travel(guard,aim,Math.min(distance-stop,A.guardSpeed*stepMs/1000))
      } else moveGuard(s,guard)
    }
  }
  // The lead shield screens the first charge. The rest hold their positions
  // until it passes. Feed at most two guards into the melee, with the others
  // still visible, vulnerable and able to defend their ground.
  if (!first && !charging && s.time>=king.openUntil) {
    for (let i=0;i<Math.min(2,guards.length);i++) {
      const e=guards[i]
      if(e!==guard&&free(s,e)&&s.time>=e.brokenUntil)moveGuard(s,e)
    }
  }
  space(s,false)
  if (s.time<duelOpeningMs || s.arrows.length || s.foes.some(e=>e.hp>0 && !free(s,e))) return

  const d = range(king,s.player)
  if (chargeReady) {
    if (first || d>=A.chargeRange) forceAttack(s,king,'charge')
    return
  }
  if (s.time>=king.ready) {
    // Let a player learn the frontal sweep before introducing the floor
    // slam. Pressing close in phase two invites a parryable triple cut.
    const close = d<=A.kingStop+.25
    if (close && s.phase===2 && ready(s,king,'combo')) return forceAttack(s,king,'combo')
    if (s.setup.enemy.spellDamage && s.time>=A.signalPeriod-patterns.signal.hits[0] && ready(s,king,'signal'))
      return forceAttack(s,king,'signal')
    if (d<=patterns.slam.radius && ready(s,king,'slam') &&
        (king.lastDuelAttack==='sweep' || king.lastDuelAttack==='combo')) return forceAttack(s,king,'slam')
    if (guards.length && s.time>=patterns.roar.cooldown && ready(s,king,'roar')) return forceAttack(s,king,'roar')
    if (close) return forceAttack(s,king,'sweep')
  }
  if(guards.length){
    const next=guardChoice(s,guards)
    if(next&&next.role!=='king'&&s.time>=s.guardReady)forceAttack(s,next,next.role)
    return
  }
  if (guard && s.time>=guard.brokenUntil && s.time>=guard.ready && s.time>=s.guardReady &&
      range(guard,s.player)<=patterns.shield.radius && dot(guard.face,toward(guard,s.player))>.8) {
    forceAttack(s,guard,'shield')
  }
}

function coordinate(s:Battle,king:Enemy|undefined) {
  const mode = s.setup.mode
  if (mode==='dummy') return
  if (usesKingCombat(s.setup)&&king) {
    duel(s,king,isRaid(s.setup)?s.foes.filter(e=>e.hp>0&&e.role!=='king'):[])
    return
  }
  if(mode==='duel')return
  const drill = mode==='parry' || mode==='charge'
  const guards = drill ? [] : s.foes.filter(e=>e.hp>0 && e.role!=='king')
  if (king && free(s,king)) moveKing(s,king)
  for (const guard of guards) if (free(s,guard)) moveGuard(s,guard)
  space(s,drill)
  const next = guardChoice(s,guards)
  const move = king && kingChoice(s,king,guards.length>0)
  // A displayed windup owns the attack slot all the way through its last
  // contact, including gaps between combo swings and an arrow's full flight.
  if (s.arrows.length || s.foes.some(e=>e.hp>0 && (e.windup || s.time<e.openUntil))) return
  if (king && move) forceAttack(s,king,move)
  else if (next && next.role!=='king' && s.time>=s.guardReady) forceAttack(s,next,next.role)
}

export function enemies(s:Battle):Contact[] {
  const contacts:Contact[] = []
  if(s.setup.mode==='targets'){
    // Floor positions are fixed, even for a combo finisher. Wait to respawn
    // until the player has moved off the spot so they never get teleported.
    for(const e of s.foes){
      const gap=e.radius+stag.hero.radius
      if(!e.hp&&s.time>=e.ready&&range(s.player,e)>=gap){
        e.hp=e.max
        e.brokenUntil=0
      }
      if(e.hp&&s.action?.kind!=='dodge')separate(s.player,e,gap,stag.arenaRadius-stag.hero.radius)
    }
    return contacts
  }
  let king:Enemy|undefined
  for (const e of s.foes) {
    e.prev = position(e)
    if (e.hp<=0) {
      if (e.windup || s.arrows.some(a=>a.source===e.id)) interrupted(s,e,false)
      continue
    }
    if (e.role==='king') king=e
  }
  if (king && s.phase===1 && king.hp<=king.max*stag.boss.phase2At && free(s,king)) {
    s.phase=2
    s.effect?.({...position(king),kind:'phase',source:king.id})
  }
  coordinate(s,king)
  fly(s,contacts)
  for (const e of s.foes) if (e.hp>0 && e.windup) execute(s,e,e.windup,contacts)
  return contacts
}
