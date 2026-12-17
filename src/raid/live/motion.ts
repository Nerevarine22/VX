import type { Point } from '../combat.ts'
import type { Role } from '../poses.ts'
import type { Rig } from './rig.js'

const {sin,cos,atan2,hypot,PI,max,min}=Math
const smooth=(v:number)=>{ const f=min(1,max(0,v)); return f*f*(3-2*f) }
const angle=(v:number)=>atan2(sin(v),cos(v))
const strideLength={hero:126,guard:79,archer:77,king:125}

export function motion(p:Point,bearing:number) {
  return {x:p.x,y:p.y,time:-1,cycle:0,mix:0,pace:0,heading:bearing,legs:bearing}
}
export type Motion=ReturnType<typeof motion>

// Sample physical displacement, not key state. The upper body tracks the
// lock-on angle separately so a caster can backpedal and strafe while firing.
export function animate(r:Rig,m:Motion,role:Role,p:Point,bearing:number,time:number,
  wind:number,release:number,dash:number,hit:number,reduced:boolean) {
  const dt=m.time<0?0:Math.max(0,min(.08,time-m.time))
  const dx=p.x-m.x,dy=(p.y-m.y)/.8
  const dist=hypot(dx,dy)
  const running=dist>.075 && dt>0 && !wind && !dash && !reduced
  const hero=role==='hero',boss=role==='king',bow=role==='archer'
  if(running) {
    const travel=atan2(dy,dx)
    const reverse=cos(travel-bearing)<-.3
    const feet=travel+(reverse?PI:0)
    m.legs+=angle(feet-m.legs)*(1-Math.exp(-dt*25))
    m.cycle+=min(dist,21)*(reverse?-1:1)*2*PI/strideLength[role]
  }else m.legs+=angle(bearing-m.legs)*(1-Math.exp(-dt*14))
  m.mix+=((running?1:0)-m.mix)*(1-Math.exp(-dt*21))
  m.pace=running?atan2(dy,dx):m.pace
  m.heading+=angle(bearing-m.heading)*(1-Math.exp(-dt*(hero?26:18)))
  if(reduced||dash||m.time<0)m.heading=bearing
  m.time=time
  m.x=p.x
  m.y=p.y
  const f=reduced?0:m.mix,phase=m.cycle
  const breath=reduced?0:sin(time*3.6+p.x*.023)*(1-f)
  const evade=reduced?0:sin(PI*min(1,dash/.21))
  const strike=reduced?0:hero?smooth(release*1.51):smooth(release*1.52)*(1-smooth((release-.68)/.32))
  const pull=reduced||hero?0:max(smooth(wind*1.6),smooth((release-.69)/.31))
  const recoil=reduced?0:smooth(hit/.12)
  const twist=f*.198*sin(phase)+pull*(bow?.33:.9)-strike*(hero?.44:.92)
  const {root,hips,body,head,flap,mantle}=r
  root.rotation.y=PI/2-m.heading
  hips.rotation.y=reduced?0:angle(m.heading-m.legs)
  const lift=.074*f*cos(phase*2)-.083*pull-.104*strike-.216*evade
  hips.position.y=.761+lift
  body.position.set(0,hips.position.y+.018*breath,strike*.115-.057*recoil)
  body.rotation.set(.054+.194*f-.146*pull+.318*strike+.59*evade-.21*recoil,twist,.062*f*sin(phase)+.119*pull)
  head.rotation.set(-body.rotation.x*.71+.023*breath,-twist*.79,-.083*recoil)
  const tail=reduced?0:sin(time*6+.6*phase)
  mantle.rotation.set(.37+.65*f+.089*tail+evade*.73+.25*strike,hips.rotation.y*.45,.143*f*sin(phase))
  flap.rotation.set(-.14+.22*f*sin(phase*2+.63)+.17*tail+evade*.37,0,.084*tail)
  for(const {s,leg,knee,boot,arm,elbow,grip} of r.limbs){
    const swing=s*sin(phase)*f,back=max(0,s*cos(phase))*f
    leg.rotation.set(-.302-.14*f+s*(.146+.395*strike)-.71*swing-.315*back-evade*(.61+s*.52),0,s*(.171+.09*pull))
    knee.rotation.x=.56+back*1.041+strike*.137+evade*.81
    boot.rotation.x=-.77*(leg.rotation.x+knee.rotation.x)
    arm.rotation.set(.51*swing-.16,0,s*(.26+.205*pull))
    elbow.rotation.x=-.8-.28*f
    if(s<0){
      if(bow){
        arm.rotation.x=-.78-pull*.77
        elbow.rotation.x=-.61+pull*.61
        grip.rotation.set(-arm.rotation.x-elbow.rotation.x+.18,-.845,.44)
        grip.position.x=-.121
      }else{
        if(hero)arm.rotation.z-=.22
        arm.rotation.x-=pull*1.502+strike*.93
        elbow.rotation.x+=.508*strike
        grip.rotation.set(-arm.rotation.x-elbow.rotation.x+(hero?.12:boss?.197:.43)-pull*1.19+strike*(hero?.74:1.13),
          -.26*pull,hero?.4:boss?.27:.416)
      }
    }else if(bow){
      arm.rotation.x=-.433+pull*.802
      arm.rotation.z=-.34
      elbow.rotation.x=-1.495-pull*.772
    }else if(hero)arm.rotation.x-=strike*.49
  }
}
