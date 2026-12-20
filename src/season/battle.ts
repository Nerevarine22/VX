import { cfg } from './economy.ts'
import { stag, hz, stepMs, maxTicks, buttons as B, duelSteer, technique as T, melee, quick, attackFor, combatFor, isRaid, usesKingCombat, usesDuelControls, touchesBlade, toward, unit, dot, range, travel,
  type Battle, type Setup, type Drill, type Frame, type Point, type Role, type Foe, type Contact, type Attack } from './stag.ts'
import { enemies, interrupted, shove, inside } from './stagEnemies.ts'
import { duelMovement, duelReach, duelTravel, queueDuel, shieldBash, steerDuel, thrusting, tryBash } from './duel.ts'

export * from './stag.ts'
export {inside}
// Replay format: duration in 10ms ticks, move x/y, aim x/y, keys, one-based item slot.
// The server supplies the loadout and seed. No target, position or damage comes from the client.
export const battleVersion=stag.version
export const idle = (ticks = 1):Frame => [ticks,0,0,0,0,0,0]
export function countTicks(frames:Frame[],duel=false) {
  if (!Array.isArray(frames) || frames.length > maxTicks) throw Error('BATTLE_INPUT')
  let ticks = 0
  for (const f of frames) {
    if (!Array.isArray(f) || f.length !== 7) throw Error('BATTLE_INPUT')
    for (let i = 0; i < f.length; i++) {
      if (!Number.isInteger(f[i]) || (i && Math.abs(f[i]) > (duel&&i===5?duelSteer+B.reset:100))) throw Error('BATTLE_INPUT')
    }
    ticks += f[0]
    const keys=duel?f[5]&~duelSteer:f[5]
    if (f[0] < 1 || ticks > maxTicks || f[5] < 0 || keys>B.reset || keys===B.reset&&f[5]!==B.reset || f[6] < 0 || f[6] > 4) throw Error('BATTLE_INPUT')
  }
  return ticks
}

const {combat:C,hero:H,boss:K,guard:G}=stag
const {defense:{base:D},potions:P}=cfg
const snapTime=(ms:number)=>Math.ceil(ms/stepMs)*stepMs
const front=Math.cos(T.guardAngle*Math.PI/360)
export function trainingSetup(mode:Drill,fast=false):Setup {
  const duel=mode==='duel'
  if(duel)fast=true
  return {mode,...(fast?{quick:true}:{}),seed:stag.seed,pve:false,items:duel?[]:[...H.items],
    hero:{hp:H.maxHp,stamina:fast?quick.stamina:H.maxStamina,regen:fast?quick.regen:H.regenPerSec,damage:H.damage,armor:H.armor,
      speed:H.speed,move:H.move,crit:H.critChance,spell:H.spellDamage,capacity:H.items.length},
    enemy:{hp:K.maxHp,armor:K.armor,damage:K.damage,swingSeconds:K.minPatternIntervalMs/1000,
      guards:mode==='full'||mode==='targets'?G.roles.length:mode==='charge'||duel?1:0,elites:0,spellDamage:0}}
}
export function createBattle(setup:Setup):Battle {
  const {hero:h,enemy:e,pve,mode}=setup
  const drill=mode==='charge',solo=mode==='parry'
  const player={x:0,y:mode==='targets'?2.7:drill?7.5:solo?T.parryDistance/2:T.heroStart}
  const foes:Foe[]=[]
  function add(role:Role,x:number,y:number,hp:number,damage:number,period:number,armor=0,elite=false) {
    const max=hp*(pve?cfg.combat.pveHpFactor:1)
    foes.push({id:foes.length,role,x,y,elite,hp:max,max,damage:damage*(pve?cfg.combat.pveDamageFactor:1),
      period:snapTime(period),armor,radius:role==='king'?K.radius:G.radius,prev:{x,y},face:toward({x,y},player),
      ready:0,windup:null,openUntil:0,brokenUntil:0,poisonNext:0,poisonEnd:0})
  }
  add('king',0,mode==='targets'?0:drill?-.5:solo?-T.parryDistance/2:T.kingStart,e.hp,e.damage,e.swingSeconds*1000,e.armor)
  const positions=mode==='targets'?T.targets:T.formation
  for(let i=0;i<e.guards+e.elites;i++){
    const elite=i>=e.guards
    const [x,y]=usesKingCombat(setup)&&i===0?[0,1.1]:drill?[0,4]:positions[i%positions.length]
    add(G.roles[i%G.roles.length] as Role,x,y,mode==='duel'?55:elite?D.eliteHp:G.maxHp,elite?D.eliteDamage:G.damage,
      elite?D.eliteSeconds*1000:G.minAttackIntervalMs,G.armor,elite)
  }
  return {setup,ticks:0,time:0,outcome:null,rng:setup.seed>>>0,player,prev:{...player},face:{x:0,y:-1},
    hp:h.hp,stamina:h.stamina,sprint:false,blocking:false,exhausted:false,action:null,held:0,slot:0,queue:null,
    attackReady:0,parryEnd:0,parryReady:0,perfectEnd:0,combo:0,comboUntil:0,phase:1,
    stats:{parries:0,evades:0,counters:0,dealt:0,taken:0,trampled:0,duration:0,used:[],cause:''},
    spellReady:0,potionReady:0,bag:[...setup.items],rageEnd:0,shieldEnd:0,poisonEnd:0,
    foes,arrows:[],guardReady:0,roarEnd:0}
}
const point=(p:Point)=>({x:p.x,y:p.y})
function limit(p:Point,r:number){
  const k=Math.max(1,Math.sqrt(p.x*p.x+p.y*p.y)/(stag.arenaRadius-r))
  p.x/=k;p.y/=k
}
function ordered(s:Battle,aim:Point) {
  return (a:Foe,b:Foe)=>dot(aim,toward(s.player,b))-dot(aim,toward(s.player,a))||
    range(s.player,a)-range(s.player,b)||a.id-b.id
}
function inArc(s:Battle,e:Foe,aim:Point,radius:number,angle:number) {
  return e.hp>0 && range(s.player,e)<=radius+1e-9 && dot(aim,toward(s.player,e))>=Math.cos(angle*Math.PI/360)-1e-9
}
export function counterTarget(s:Battle,aim=s.face) {
  return s.foes.filter(e=>!e.counterSpent&&e.openUntil>s.time&&inArc(s,e,aim,melee[4].radius,T.guardAngle)).sort(ordered(s,aim))[0]
}
export function threat(s:Battle) {
  return s.foes.find(e=>e.windup&&inside(s.player,e.windup))?.windup??null
}
function gain(s:Battle,n:number){
  const max=s.setup.hero.stamina
  s.stamina=s.stamina+n>max-1e-9?max:Math.max(0,s.stamina+n)
}
function drink(s:Battle,slot:number) {
  const item=s.bag[slot],h=s.setup.hero
  if(!item||s.time<s.potionReady||item==='phoenix')return
  if(item==='health'){
    if(s.hp>=h.hp)return
    s.hp=Math.min(h.hp,s.hp+P.health.value)
  }else if(item==='energy'){
    if(s.stamina>=h.stamina)return
    gain(s,P.energy.value)
  }else if(item==='rage')s.rageEnd=s.time+P.rage.seconds*1000
  else if(item==='shield')s.shieldEnd=s.time+P.shield.seconds*1000
  else if(item==='poison')s.poisonEnd=s.time+P.poison.seconds*1000
  else return
  s.bag[slot]=null;s.stats.used.push(item)
  s.potionReady=s.time+C.itemCooldownMs
  s.effect?.({...s.player,kind:'potion',label:item})
}

// The approach is a short, collision-tested step, never a teleport or
// automatic pursuit. Backpedalling always overrides it.
function approachStep(s:Battle,stage:number,move:Point) {
  if(dot(move,s.face)<-.25)return 0
  const m=quick.attacks[stage-1]
  let step=Infinity
  for(const foe of s.foes){
    if(touchesBlade(s.player,s.face,m.radius+m.step,86,foe))
      step=Math.min(step,range(s.player,foe)-Math.max(1.65,foe.radius+H.radius+.12))
  }
  return Number.isFinite(step)?Math.max(0,Math.min(step,m.step)):0
}

function command(s:Battle,move:Point) {
  const C=combatFor(s.setup)
  const q=s.queue,t=s.time,a=s.action,h=s.setup.hero
  if(!q)return
  const key=q.key
  if(q.until<t||(key===B.block&&!(s.held&B.block))){s.queue=null;return}
  const defend=key===B.block||key===B.dodge
  const counter=key===B.heavy?counterTarget(s,q.direction):undefined
  const freeCut=s.setup.quick&&a&&(a.kind==='light'||a.kind==='heavy'||a.kind==='counter')
  if(a && !((defend||counter)&&freeCut) && (!defend||t<a.cancel))return
  if(!defend && !counter && (s.blocking||s.parryEnd>t))return
  if(!counter && (key===B.light||key===B.heavy) && t<s.attackReady)return
  s.queue=null
  if(!key)return drink(s,q.slot-1)
  if(key===B.block){
    if(freeCut&&(t<a.impact||usesDuelControls(s.setup)&&t===a.impact))s.attackReady=t
    s.combo=0;s.action=null;s.blocking=true
    if(t>=s.parryReady){
      // Include the first flash tick and a press on contact in the duel.
      s.parryEnd=t+C.parryMs+(usesKingCombat(s.setup)?stepMs:0);s.parryReady=t+C.parryRearmMs
      if(s.setup.mode==='parry' && s.lastImpact!==undefined && t>s.lastImpact && t-s.lastImpact<600)
        s.feedback=`${t-s.lastImpact} ms late · ${s.lastDamage} damage · No counter`
    }
    return
  }
  const spell=key===B.spell,dodge=key===B.dodge,light=key===B.light
  const castAim=q.direction??s.face
  const target=spell?s.foes.filter(e=>inArc(s,e,castAim,T.spellRadius,T.spellAngle)).sort(ordered(s,castAim))[0]:counter
  if(spell && (!h.spell||!target||t<s.spellReady)){
    s.effect?.({...s.player,kind:'cost',label:!h.spell?'Spell not learned':t<s.spellReady?'Spell cooling down':'Aim at a target'})
    return
  }
  const cost=counter&&s.setup.quick?0:dodge?C.rollCost:spell?C.spellCost:light?C.lightCost:C.heavyCost
  if(s.stamina+1e-9<cost){
    s.effect?.({...s.player,kind:'cost',amount:cost,label:'Need '+cost+' stamina'})
    return
  }
  gain(s,-cost)
  const stage=light?(s.comboUntil>=t?s.combo:0)+1:counter?5:dodge||spell?0:4
  s.combo=0;s.blocking=false;s.parryEnd=0
  const origin=point(s.player)
  if(dodge){
    if(freeCut&&(t<a.impact||usesDuelControls(s.setup)&&t===a.impact))s.attackReady=t
    const direction=move.x||move.y?move:{x:-s.face.x,y:-s.face.y}
    s.action={kind:'dodge',direction,origin,stage,start:t,impact:t,end:t+C.rollMs,cancel:t+C.rollMs}
    s.effect?.({...origin,kind:'roll',direction})
    return
  }
  const direction=target?toward(s.player,target):q.direction??{...s.face}
  if(usesDuelControls(s.setup))s.face=direction
  if(spell){
    const end=t+C.spellCastMs
    s.action={kind:'spell',direction,origin,stage,start:t,impact:end,end,cancel:end,target:target!.id}
    s.spellReady=t+C.spellCooldownMs
  }else{
    const speed=(time:number)=>t+snapTime(time/h.speed)
    const m=attackFor(s.setup,stage),impact=speed(m.hit)
    const end=speed('cycle' in m?m.cycle:light?C.lightCycleMs:C.heavyCycleMs)
    s.attackReady=end
    s.action={kind:counter?'counter':light?'light':'heavy',direction,origin,stage,
      start:t,impact,end,cancel:'cancel' in m?speed(m.cancel):t,target:counter?.id}
    if(s.setup.quick&&!counter)s.action.step=usesDuelControls(s.setup)
      ?duelReach(s,direction,stage,s.duelMove).step:approachStep(s,stage,move)
    if(counter){
      counter.counterSpent=true
      counter.openUntil=Math.max(counter.openUntil,impact+stepMs)
    }
  }
  s.effect?.({...origin,kind:'swing',direction,stage,heavy:stage>=4,target:target?.id})
}

function assistedFacing(s:Battle,held:number) {
  // Only for the centred stick. Face an actual incoming threat for defense,
  // a reserved opening for a counter, or the nearest reachable body for Light.
  let best:Foe|undefined,score=Infinity
  for(const foe of s.foes){
    if(foe.hp<=0)continue
    const d=range(s.player,foe)
    const opened=foe.openUntil>s.time&&!foe.counterSpent&&d<=3
    const guarding=foe.role==='shield'&&foe.brokenUntil<=s.time&&dot(toward(foe,s.player),foe.face)>=.5
    // A centred stick keeps the combo on the winding-up attacker rather
    // than switching to a closer bystander halfway through the shield cue.
    const meleeThreat=usesKingCombat(s.setup)&&(foe.windup?.shape==='sector'||foe.windup?.kind==='spear')&&d<=shieldBash.reach
    const rank=opened?-10:meleeThreat||((held&B.block||s.parryEnd>s.time)&&foe.windup)?-5:
      guarding&&(held&B.light)&&!(held&B.heavy)?d+.75:d
    if(rank<score){best=foe;score=rank}
  }
  if(best)s.face=toward(s.player,best)
}

function control(s:Battle,f:Frame) {
  const C=combatFor(s.setup),fast=s.setup.quick,duel=usesDuelControls(s.setup)
  const t=s.time,h=s.setup.hero
  const magnitude=fast?Math.min(1,Math.hypot(f[1],f[2])/100):1
  const move=unit(f[1],f[2])
  const held=duel?f[5]&~duelSteer:f[5],edge=held&~s.held
  const key=[B.dodge,B.block,B.heavy,B.light,B.spell].find(k=>edge&k)
  if(held===B.reset){s.queue=null;s.parryEnd=0}
  // A flask has its own cooldown. Never replace a queued sword cut with it.
  else if(isRaid(s.setup)&&f[6]&&s.slot!==f[6])drink(s,f[6]-1)
  else if(!duel&&(key||f[6]&&s.slot!==f[6]))s.queue={key:key??0,slot:f[6],until:t+(fast&&key===B.heavy&&s.action?.kind==='light'?Math.max(C.inputBufferMs,s.action.end-t):C.inputBufferMs)}
  s.slot=f[6];s.held=held
  if(s.action&&t>=s.action.end&&s.action.impact<t)s.action=null
  if(!(held&B.block))s.blocking=false
  const before=s.face
  const guard=duel&&(s.blocking||key===B.block||s.parryEnd>t||
    !!(held&B.block)&&!!s.bash&&t<=s.bash.start+shieldBash.thrust)
  if(!guard){
    if(f[3]||f[4])s.face=unit(f[3],f[4])
    else if(fast)assistedFacing(s,held)
  }else if(key===B.block){
    if(!f[3]&&!f[4])assistedFacing(s,held)
    else if(s.action?.stage&&s.time<=s.action.impact+125)s.face=s.action.direction
  }
  if(duel){
    s.duelMove={x:move.x*magnitude,y:move.y*magnitude}
    if(key){
      // An aimed counter may turn through guard, a rejected press must
      // never turn the shield or a buffered swing before it actually starts.
      if(guard&&key===B.heavy){
        if(f[3]||f[4])s.face=unit(f[3],f[4])
        else assistedFacing(s,held)
      }
      // A shield thrust uses the off hand. Leave both the current sword
      // animation and the next buffered cut intact, even on simultaneous input.
      if(key===B.block&&tryBash(s)){
        if(edge&B.light&&!s.queue)queueDuel(s,B.light)
      }else queueDuel(s,key,key===B.heavy&&!!counterTarget(s))
      if(key===B.light||key===B.heavy||key===B.spell)s.face=before
    }
    else if(f[5]&duelSteer)steerDuel(s)
  }
  if(!(held&B.sprint))s.exhausted=false
  const thrust=thrusting(s)
  if(s.bash&&t===s.bash.start+shieldBash.thrust&&held&B.block&&key!==B.dodge&&s.action?.kind!=='dodge'&&!s.blocking){
    // Holding through the jab transitions to normal guard, without a second parry.
    if(s.action&&t<=s.action.impact)s.attackReady=t
    s.queue=null;s.action=null;s.combo=0;s.blocking=true
  }
  if(fast&&!s.queue&&!s.action&&!s.blocking&&t>=s.parryEnd&&t>=s.attackReady&&
    (held&B.light)&&!(held&B.sprint)&&(!(held&B.block)||thrust)){
    const i=s.comboUntil>=t?s.combo:0,next=quick.attacks[i]
    if(duel?duelReach(s,s.face,i+1,s.duelMove).targets.length:
      s.foes.some(e=>touchesBlade(s.player,s.face,next.radius+next.step,next.angle,e)))
      s.queue={key:B.light,until:t,slot:0}
  }
  command(s,move)
  const a=s.action
  if(!a&&held&B.block&&!s.blocking&&!thrust){s.blocking=true;s.combo=0}
  s.sprint=!!(held&B.sprint)&&!!(move.x||move.y)&&!a&&!s.blocking&&t>=s.parryEnd&&!s.exhausted&&s.stamina>0
  s.prev=point(s.player)
  if(a?.kind==='dodge'){
    const elapsed=t-a.start
    const progress=(ms:number)=>1-(1-Math.min(1,ms/T.rollTravel))**2
    const distance=duel?duelMovement.rollDistance:T.rollDistance
    travel(s.player,a.direction,distance*(progress(elapsed+stepMs)-progress(elapsed)))
  }else if(a?.kind==='counter'&&t<a.impact){
    const foe=s.foes[a.target!]
    if(foe.hp>0)travel(s.player,a.direction,Math.min(T.counterMps/hz,Math.max(0,range(s.player,foe)-T.counterStop)))
  }else{
    const attackMove=fast&&a?.stage?(t<a.impact?.76:1):t<(a?.impact??0)?T.windupMove:T.recoveryMove
    const factor=s.blocking||s.parryEnd>t||thrust&&held&B.block?T.blockMove:a?attackMove:1
    if(a?.step&&t<a.impact&&dot(move,a.direction)>-.25){
      const p=(ms:number)=>1-(1-(ms-a.start)/(a.impact-a.start))**2
      travel(s.player,a.direction,a.step*(p(t+stepMs)-p(t)))
    }
    const movement=duel?duelMovement:H
    const stride=duel&&a?.stage?duelTravel(s,t<a.impact)*magnitude:
      (s.sprint?movement.sprintMps:movement.walkMps)*h.move*factor*magnitude/hz
    travel(s.player,move,stride)
  }
  limit(s.player,H.radius)
}

function wound(s:Battle,e:Foe,n:number,kind:'hit'|'critical'|'poison'|'trample'|'counter',heavy=false){
  if(!e.hp)return
  if(kind!=='trample')s.stats.dealt+=Math.min(n,e.hp)
  e.hp=e.hp-n<1e-9?0:e.hp-n
  const stage=s.action?.kind==='light'&&(kind==='hit'||kind==='critical')?s.action.stage:undefined
  s.effect?.({...point(e),kind,amount:n,target:e.id,heavy,stage})
  if(!e.hp){
    interrupted(s,e,false)
    if(s.setup.mode==='targets')e.ready=s.time+T.targetResetMs
    s.effect?.({...point(e),kind:'death',target:e.id})
  }
}
function strike(s:Battle){
  const a=s.action!,t=s.time,h=s.setup.hero
  const aim=a.direction,heavy=a.stage>=4,origin=point(s.player)
  const locked=a.target===undefined?undefined:s.foes[a.target]
  if(a.kind==='spell'){
    s.effect?.({...origin,kind:'spell',direction:aim,target:a.target})
    if(locked?.hp&&range(s.player,locked)<=T.spellRadius)wound(s,locked,h.spell,'hit')
    else s.effect?.({...origin,kind:'miss'})
    return
  }
  const m=attackFor(s.setup,a.stage)
  const targets=locked?(locked.hp?[locked]:[]):s.foes.filter(e=>touchesBlade(origin,aim,m.radius,m.angle,e))
  // A swing has one critical roll, even when it whiffs or hits several bodies.
  s.rng=(Math.imul(s.rng,1664525)+1013904223)>>>0
  const crit=s.rng/4294967296<h.crit,empowered=t<s.perfectEnd
  const damage=h.damage*('power' in m?m.power:heavy?C.heavyMultiplier:1)*(crit?H.critMultiplier:1)*
    (s.rageEnd>t?1+P.rage.value:1)*(empowered?1+C.perfectBonus:1)
  s.effect?.({...origin,kind:'strike',direction:aim,stage:a.stage,heavy,empowered})
  if(!targets.length){
    const close=s.foes.some(e=>e.hp>0&&range(origin,e)<=m.radius+e.radius)
    s.effect?.({...origin,kind:'miss',label:close?'Miss · Check direction':'Miss · Out of reach'})
  }
  const contacts=targets.filter(e=>{
    if(!heavy&&e.role==='shield'&&e.brokenUntil<=t&&e.openUntil<=t&&dot(toward(e,s.player),e.face)>=Math.cos(T.shieldAngle*Math.PI/360)-1e-9){
      s.effect?.({...point(e),kind:'shield',target:e.id,label:'Guarded'})
      return false
    }
    return true
  })
  if(!contacts.length)return
  s.perfectEnd=0
  if(a.stage<3){s.combo=a.stage;s.comboUntil=a.end+T.comboGap}
  if(a.kind==='counter')s.stats.counters++
  if(s.poisonEnd>t){
    const first=[...contacts].sort(ordered(s,aim))[0]
    first.poisonEnd=t+P.poison.seconds*1000;first.poisonNext=t+1000;s.poisonEnd=0
  }
  for(const e of contacts){
    if(heavy&&e.role==='shield'){
      e.brokenUntil=t+T.breakMs
      if(usesKingCombat(s.setup)&&e.windup)interrupted(s,e,false)
      s.effect?.({...point(e),kind:'break',target:e.id,label:'Guard broken'})
    }
    if(heavy&&e.windup?.kind==='roar')interrupted(s,e,true)
    if(!heavy&&e.role==='sword'&&e.windup)interrupted(s,e,false)
    wound(s,e,damage*(1-e.armor),a.kind==='counter'?'counter':crit?'critical':'hit',heavy)
    if(s.setup.mode!=='targets'&&a.stage===3&&e.hp>0&&e.role!=='king'&&!e.elite){
      travel(e,toward(s.player,e),T.knockback);limit(e,e.radius)
    }
  }
}
const causes:Record<Attack,string>={
  sweep:'Sword sweep · Guard as the blade flashes.',
  charge:'Antler charge breaks through block. Step sideways after the double lines appear.',
  slam:'Ground slam ignores shields. Roll as the ring fills.',
  combo:'Triple slash · Parry one swing to stop the rest.',
  bow:'Arrow · Face the archer and hold guard or roll sideways.',
  sword:'Swordsman · Interrupt the raised sword with a light hit.',
  shield:'Shield bash · Circle behind or break the shield with a heavy attack.',
  spear:'Spear thrust · Sidestep the narrow lane.',
  signal:'Signal burst · Leave the marked circle.',
  roar:'War cry · Interrupt the king with a heavy attack.'
}
function defend(s:Battle,c:Contact){
  const C=combatFor(s.setup)
  const {source:e,kind,dir}=c,t=s.time,a=s.action
  if(usesKingCombat(s.setup)&&kind==='shield'&&e.brokenUntil>t)return
  if(c.victim){
    s.stats.trampled++
    wound(s,c.victim,c.damage,'trample')
    return
  }
  if(s.setup.mode==='parry'&&kind==='sweep'&&(!c.hit||a?.kind==='dodge'&&t-a.start<C.invulnerableMs)){
    s.feedback='Avoided · 0 damage · No counter'
  }
  if(a?.kind==='dodge'&&t-a.start<C.invulnerableMs){
    if(c.perfect&&t-a.start<C.perfectRollMs&&!a.rewarded){
      a.rewarded=true;gain(s,C.perfectRefund);s.stats.evades++
      s.perfectEnd=t+C.perfectBonusMs
      s.effect?.({...s.player,kind:'evade',source:e.id,label:'Perfect dodge'})
    }
    return
  }
  if(!c.hit)return
  const frontal=dot(dir,s.face)>=front-1e-9
  const guardable=frontal&&kind!=='slam'&&kind!=='charge'&&kind!=='signal'
  const parry=guardable&&kind!=='bow'&&t<s.parryEnd
  const block=!parry&&guardable&&s.blocking&&s.stamina+1e-9>=C.blockCost
  const n=parry?0:c.damage*(e.role!=='king'&&s.roarEnd>t?1.25:1)*(1-s.setup.hero.armor)*
    (s.shieldEnd>t?1-P.shield.value:1)*(block?1-C.blockReduction:1)
  if(s.setup.mode==='parry'){
    const delta=t-(s.parryReady-C.parryRearmMs)
    s.lastDamage=+n.toFixed(1);s.lastImpact=t
    const timing=s.parryReady&&delta<2000?(delta?delta+' ms early':'On contact'):'No parry'
    s.feedback=timing+' · '+s.lastDamage+' damage · '+(parry?'Counter earned':block?'Blocked':'No counter')
  }
  s.parryEnd=0
  if(parry){
    s.stats.parries++;gain(s,C.parryGain)
    interrupted(s,e,true)
    s.effect?.({...s.player,kind:'parry',source:e.id,attack:kind,label:'Parry'})
    return
  }
  if(block)gain(s,-C.blockCost)
  s.stats.taken+=Math.min(Math.max(0,s.hp),n)
  if(s.hp>0&&s.hp-n<=1e-9)s.stats.cause=causes[kind]
  s.hp=s.hp-n<1e-9?0:s.hp-n
  s.effect?.({...s.player,kind:block?'block':'hurt',amount:n,source:e.id,attack:kind})
  if(kind==='charge')shove(s,dir)
}
function resolve(s:Battle){
  const contacts=enemies(s)
  if(s.action?.impact===s.time&&s.action.kind!=='dodge')strike(s)
  for(const c of contacts)defend(s,c)
  for(const e of s.foes){
    if(e.hp>0&&e.poisonNext&&e.poisonNext===s.time){
      wound(s,e,P.poison.value,'poison')
      e.poisonNext=s.time<e.poisonEnd?s.time+1000:0
    }
  }
  if(s.action?.end===s.time)s.action=null
  if(!s.hp&&s.bag.includes('phoenix')&&!s.stats.used.includes('phoenix')){
    s.bag[s.bag.indexOf('phoenix')]=null
    s.stats.used.push('phoenix');s.stats.cause=''
    s.hp=s.setup.hero.hp*P.phoenix.value
    s.effect?.({...s.player,kind:'revive',amount:s.hp})
  }
  if(s.setup.mode==='targets')return
  if(!s.hp)s.outcome='loss'
  else if(s.setup.mode==='duel'?!s.foes[0].hp:s.foes.every(e=>!e.hp))s.outcome='win'
  else if(s.time>=stag.limitMs){
    s.outcome='loss'
    s.stats.timedOut=true
    s.stats.cause=s.setup.mode==='duel'?'Time expired · Defeat the king within 120 seconds.':'Time expired · Defeat the king and all surviving guards within 120 seconds.'
  }
  if(s.outcome)s.stats.duration=s.time
}
export function tick(s:Battle,f:Frame) {
  const timed=s.setup.mode!=='targets'
  if(s.outcome||timed&&s.ticks>=maxTicks)return
  s.time=s.ticks*stepMs
  control(s,f)
  resolve(s)
  s.ticks++
  if(!s.outcome){
    gain(s,(s.sprint?-combatFor(s.setup).sprintPerSec:s.setup.hero.regen)/hz)
    if(s.sprint&&s.stamina<1e-9){s.exhausted=true;s.sprint=false;s.stamina=0}
    // A contact exactly on the deadline is legal, a new input isn't.
    if(timed&&s.ticks===maxTicks){
      s.time=stag.limitMs;s.prev=point(s.player)
      resolve(s)
    }
  }
}
export function replay(s:Battle,frames:Frame[]) {
  if (countTicks(frames,usesDuelControls(s.setup))+s.ticks>maxTicks) throw Error('BATTLE_INPUT')
  for (const f of frames) {
    for (let i=0;i<f[0] && !s.outcome;i++) tick(s,f)
    if (s.outcome) break
  }
  return s
}
export function verifyBattle(setup:Setup,frames:Frame[]) {
  const {ticks,outcome,bag,hp,stats}=replay(createBattle(setup),frames)
  return {ticks,outcome,unused:bag.filter((item):item is string=>item!==null),hp,stats}
}
