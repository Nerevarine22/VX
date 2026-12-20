import {buttons as B, duelAttacks, duelSteerMs, hz, quick, stag, stepMs, technique, touchesBlade, dot, range, toward, travel, isRaid, usesKingCombat, type Battle, type Foe, type Point} from './stag.ts'

const walkInSwing=.76
const still={x:0,y:0}
// King's Duel and its practice targets share movement and hit prediction.
export const duelMovement={walkMps:6.2,sprintMps:8,rollDistance:3.4}
export const duelTravel=(s:Battle,windup:boolean)=>duelMovement.walkMps*s.setup.hero.move*(windup?walkInSwing:1)/hz

export const shieldBash={delay:600,cooldown:3000,thrust:200,reach:3,cost:quick.combat.blockCost}
export const thrusting=(s:Battle)=>!!s.bash&&s.time<s.bash.start+shieldBash.thrust&&s.action?.kind!=='dodge'&&!s.blocking
const facing=Math.cos(technique.guardAngle*Math.PI/360)
export function facesSwing(s:Battle,foe:Foe){
  const aim=s.action?.stage&&s.time<=s.action.impact+125?s.action.direction:s.face
  return dot(aim,toward(s.player,foe))>=facing-1e-9
}

// The duel schedules one telegraph at a time. The flash belongs to parry,
// including the very first tick of the flash and the frame of contact.
export function bashTarget(s:Battle){
  if(!usesKingCombat(s.setup)||s.blocking||s.action?.kind==='dodge'||s.action?.kind==='spell'||s.parryEnd>s.time||
    s.time<(s.bash?.ready??0)||s.stamina+1e-9<shieldBash.cost)return
  return s.foes.find(e=>{
    const z=e.windup
    return e.hp>0&&z&&!z.bashed&&s.time<z.lock&&
      (z.kind==='sweep'||z.kind==='combo'||z.kind==='shield'||z.kind==='sword'||z.kind==='spear')&&
      range(s.player,e)<=shieldBash.reach&&facesSwing(s,e)
  })
}

export function tryBash(s:Battle){
  const foe=bashTarget(s),z=foe?.windup
  if(!foe||!z)return false
  const {delay,cooldown,thrust,cost}=shieldBash,t=s.time
  // Rewind just this beat. Keep the same attack, tracking and parry window.
  z.bashed=true
  z.start=Math.min(t,z.start+delay)
  z.lock+=delay
  z.impact+=delay
  z.end+=delay
  foe.ready+=delay
  s.stamina=Math.max(0,s.stamina-cost)
  const direction=toward(s.player,foe)
  s.bash={start:t,ready:t+cooldown,direction}
  if(s.combo&&s.comboUntil>=t)s.comboUntil+=thrust
  s.stats.bashes=(s.stats.bashes??0)+1
  s.effect?.({kind:'bash',x:foe.x,y:foe.y,target:foe.id,attack:z.kind,direction})
  return true
}

// Limit the lunge against circular bodies and the wall, along the requested
// bearing. The enemy never picks a direction for a manually aimed sword.
function freeStep(s:Battle,p:Point,aim:Point,length:number) {
  const limit=stag.arenaRadius-stag.hero.radius
  const end=travel({...p},aim,length)
  if(end.x**2+end.y**2>limit**2){
    const projection=dot(p,aim)
    length=Math.min(length,Math.sqrt(Math.max(0,projection**2+limit**2-p.x**2-p.y**2))-projection)
  }
  for(const e of s.foes){
    if(!e.hp)continue
    const x=e.x-p.x,y=e.y-p.y
    const along=x*aim.x+y*aim.y
    if(along<=0)continue
    const cross=x*aim.y-y*aim.x
    const inside=(e.radius+stag.hero.radius+.06)**2-cross**2
    if(inside>0)length=Math.min(length,along-Math.sqrt(inside))
  }
  return Math.max(0,length)
}

// Predict one impact against current enemy positions. Use the same result for
// the floor cue, a held repeat and the actual step. A moving enemy may still
// evade; damage is decided only at contact, from the actual player position.
export function duelReach(s:Battle,aim:Point,stage:number,move:Point=still){
  const m=duelAttacks[stage-1]
  const ticks=Math.ceil(m.hit/(s.setup.hero.speed*stepMs))
  const origin=travel({...s.player},move,duelTravel(s,true)*ticks+duelTravel(s,false))
  const extent=range(origin,still)
  const limit=stag.arenaRadius-stag.hero.radius
  if(extent>limit){origin.x*=limit/extent;origin.y*=limit/extent}
  const targets:Foe[]=[]
  let step=0
  if(m.step&&dot(move,aim)>=-.25){
    for(const foe of s.foes){
      if(touchesBlade(origin,aim,m.radius+m.step,m.angle,foe)){
        step=Math.max(step,Math.min(m.step,range(origin,foe)-1.85))
      }
    }
    if(step>0){
      step=freeStep(s,origin,aim,step)
      travel(origin,aim,step)
    }
  }
  for(const e of s.foes)if(touchesBlade(origin,aim,m.radius,m.angle,e))targets.push(e)
  return {origin,step,targets}
}

// One command, released at the next legal moment. After contact, light and
// heavy follow-ups have the same rules. Dodge and guard replace any intent.
// Never store an attack through a held guard or the entire heavy recovery.
export function queueDuel(s:Battle,key:number,counter=false){
  const t=s.time,a=s.action
  if(key===B.block||key===B.dodge){
    s.queue={key,until:t+quick.combat.inputBufferMs,slot:0}
    return
  }
  if(key!==B.light&&key!==B.heavy&&!(key===B.spell&&isRaid(s.setup)))return
  // A confirmed counter can cut through a held guard or a sword recovery.
  // It cannot cancel a roll or turn into a delayed heavy after the opening.
  if(counter&&a?.kind!=='dodge'){
    s.queue={key,slot:0,until:t,direction:{...s.face}}
    return
  }
  const next=a&&a.stage&&t>=a.impact?a.end:s.attackReady
  const buffer=a?.kind==='light'?a.end-t:380
  const delay=next-t
  if((a?.stage&&t<a.impact&&!(a.kind==='light'&&thrusting(s)))||delay>buffer||s.blocking||a?.kind==='dodge'&&a.end-t>quick.combat.inputBufferMs){
    if(!s.queue)s.effect?.({...s.player,kind:'cost',label:s.blocking?'Release guard':'Recovering'})
    return
  }
  s.queue={key,slot:0,pressedAt:t,until:Math.max(next,t+quick.combat.inputBufferMs),direction:{...s.face}}
}

// A centered thumb can cross the stick's dead zone just after contact with
// the glass. Its first intentional drag steers either the buffered attack
// or the current windup. A released stick cannot retarget that swing.
export function steerDuel(s:Battle){
  const q=s.queue,a=s.action
  if(q){
    if(q.key===B.light&&q.pressedAt!==undefined&&s.time-q.pressedAt<=duelSteerMs){
      q.direction={...s.face}
      q.pressedAt=undefined
    }
  }else if(a?.kind==='light'&&!a.steered&&s.time-a.start<=duelSteerMs&&s.time<a.impact){
    a.steered=true
    a.direction={...s.face}
    // Stop the old lunge instead of dragging the hero toward a rejected target.
    a.step=0
  }
}
