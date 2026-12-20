import type { Combat, Enemy, Point } from '../combat.ts'
import type { Role } from '../poses.ts'
import type { Rig } from './rig.js'
import { Euler, Quaternion } from 'three'
import { swordCombo } from './swordCombo.ts'

const {sin,cos,atan2,hypot,PI,max,min}=Math
const smooth=(v:number)=>{ const f=min(1,max(0,v)); return f*f*(3-2*f) }
const angle=(v:number)=>atan2(sin(v),cos(v))
const strideLength={hero:126,guard:79,archer:77,king:125}
const bladeAngle=new Euler(0,0,0,'YXZ'),wrist=new Quaternion(),edge=new Quaternion()

export function motion(p:Point,bearing:number) {
  return {x:p.x,y:p.y,time:-1,cycle:0,mix:0,pace:0,heading:bearing,legs:bearing}
}
export type Motion=ReturnType<typeof motion>

// Sample physical displacement, not key state. The upper body tracks the
// lock-on angle separately so a caster can backpedal and strafe while firing.
export function animate(r:Rig,m:Motion,role:Role,p:Point & Pick<Enemy,'technique'>,bearing:number,time:number,
  wind:number,release:number,dash:number,hit:number,reduced:boolean,blade?:Combat['blade']) {
  const dt=m.time<0?0:Math.max(0,min(.08,time-m.time))
  const dx=p.x-m.x,dy=(p.y-m.y)/.8
  const dist=hypot(dx,dy)
  const running=dist>.075 && dt>0 && (!wind || !!blade) && !dash && !reduced
  const hero=role==='hero',boss=role==='king',bow=role==='archer'
  const nimble=!!blade?.quick&&hero,finish=nimble&&blade?.finisher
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
  if(reduced||m.time<0||!nimble&&(dash||blade&&(wind||release||blade.block))||
    blade?.duel&&(wind||blade.block||release>.95))m.heading=bearing
  else if(nimble&&(wind||blade?.block))m.heading+=angle(bearing-m.heading)*(1-Math.exp(-dt*34))
  m.time=time
  m.x=p.x
  m.y=p.y
  // Authored light cuts layer over locomotion instead of the generic swing.
  const chain=hero&&blade?.chain
  if(chain){wind=release=0}
  const f=reduced?0:m.mix,phase=m.cycle
  const breath=reduced?0:sin(time*3.6+p.x*.023)*(1-f)
  const evade=reduced?0:sin(PI*min(1,dash/.21))
  // The leading edge of release is the simulation's contact frame. The
  // final part of the wind-up already carries the blade into the target.
  const drive=nimble?(blade?.heavy?.37:.52):hero?.34:.135
  const cut=blade&&!blade.charge&&!blade.roar?smooth((wind+drive-1)/drive):0
  const strike=blade?max(cut,smooth(release*1.52)):reduced?0:hero?smooth(release*1.51):smooth(release*1.52)*(1-smooth((release-.68)/.32))
  const pull=blade?smooth(wind*1.65)*(1-cut):reduced||hero?0:max(smooth(wind*1.6),smooth((release-.69)/.31))
  const recoil=reduced?0:smooth(hit/.12)
  const heavy=blade?.heavy?1:0
  const slam=blade?.slam||p.technique==='slam'?1:0, thrust=blade?.gear==='spear'||p.technique==='thrust'?1:0
  const brace=blade?.charge?smooth(wind*1.54):0,stun=Number(!!blade?.open)
  const roar=blade?.roar?pull:0,sign=blade?.reverse?-1:1
  // Carry the shoulder past contact, then let the wrist and cloak follow.
  // The feet remain planted during a reversal, independent of the torso.
  const follow=release>0?smooth((1-release)*3.3):0
  const sweep=nimble?sign*((finish?1.29:.93)*pull-(.12+(finish?1.06:.78)*follow)*strike):
    blade?sign*(pull*1.16-strike*(.04+smooth((1-release)*4)*.91)*Number(release>0))*(1-slam)*(1-thrust)*(1-brace)*(1-roar):0
  const twist=f*.198*sin(phase)+(blade?(bow?pull*.43:sweep): (pull*.9-strike*.92)*(1-.68*slam-.5*thrust))
  const {root,hips,body,head,flap,mantle}=r
  const duel=!!blade?.duel,shield=blade?.gear==='shield'
  const stagger=blade?.buckle??0
  const force=blade?.flinch??0
  // Shift the struck torso away from the point of contact in its own basis.
  // Foot anchors, shadows and the simulation centre stay planted.
  const away=m.heading-(blade?.knockAngle??m.heading)
  const forward=cos(away)*force,side=sin(away)*force
  root.rotation.y=PI/2-m.heading
  if(blade){
    // Pivot about the tucked body's centre. Keep the root on the roll path.
    const roll=reduced||nimble?0:2*PI*smooth((blade.roll??0)*1.2)
    root.rotation.order='YXZ'
    root.rotation.x=roll
    root.position.set(-sin(roll)*cos(bearing)*.85,(1-cos(roll))*.85,-sin(roll)*sin(bearing)*.85)
  }
  hips.rotation.y=reduced?0:angle(m.heading-m.legs)
  const lift=.074*f*cos(phase*2)-.083*pull-.104*strike-.216*evade+slam*(.17*pull-.16*strike)
  hips.position.y=.761+lift
  body.position.set(0,hips.position.y+.018*breath,strike*(blade?.counter?.24:.115+.21*thrust)-.057*recoil)
  body.rotation.set(.054+.194*f-.146*pull+(.318+.32*slam)*strike+.59*evade-.21*recoil,twist,.062*f*sin(phase)+.119*pull)
  if(nimble){
    hips.rotation.y+=.25*sweep
    body.position.z+=.11*strike-.08*pull+.21*evade
    body.rotation.x+=.13*evade+.08*Number(!!finish)*strike
    body.rotation.z+=sign*(.11*pull-.12*strike)
  }
  head.rotation.set(-body.rotation.x*.71+.023*breath,-twist*.79,-.083*recoil)
  if(blade){
    body.rotation.x+=.74*brace+.33*stun-.24*roar+.09*Number(!!blade.fury)
    body.position.y-=.186*brace+.116*stun
    head.rotation.x+=.407*brace+.41*stun-.266*roar
  }
  if(duel){
    const braceKnee=hero?Number(!!blade?.block):shield?1-stagger:0
    const coil=hero?heavy*pull:brace
    body.position.x+=.134*side
    body.position.z+=.16*forward+.08*braceKnee-.16*coil
    body.rotation.z-=.34*side+.18*stagger
    body.rotation.x+=.32*forward+.11*braceKnee+.32*stagger
    head.rotation.x+=.17*forward+.18*stagger
    head.rotation.z-=.18*side
    const crouch=.078*braceKnee+.094*coil+.16*stagger
    hips.position.y-=crouch
    body.position.y-=crouch
    if(hero){
      // Draw over the shoulder for a heavy, then drive the hips and wrist.
      body.rotation.y-=2*sweep+sign*(heavy?.21:.1)*(pull-strike)
      hips.rotation.y-=.18*sign*(heavy*pull-strike)
      head.rotation.y=-body.rotation.y*.79
      body.position.z+=.13*heavy*strike-.11*(blade?.bounce??0)
    }else if(boss){
      body.rotation.x+=.12*brace-.15*slam*pull
      body.rotation.y+=.24*sign*pull*(1-slam)*(1-brace)
      head.rotation.x+=.16*brace
    }
  }
  const tail=reduced?0:sin(time*6+.6*phase)
  mantle.rotation.set(.37+.65*f+.089*tail+evade*.73+.25*strike,hips.rotation.y*.45,.143*f*sin(phase))
  if(nimble)mantle.rotation.y-=sweep*.44
  flap.rotation.set(-.14+.22*f*sin(phase*2+.63)+.17*tail+evade*.37,0,.084*tail)
  for(const {s,leg,knee,boot,arm,elbow,grip} of r.limbs){
    const swing=s*sin(phase)*f,back=max(0,s*cos(phase))*f
    leg.rotation.set(-.302-.14*f+s*(.146+.395*strike)-.71*swing-.315*back-evade*(.61+s*.52),0,s*(.171+.09*pull))
    knee.rotation.x=.56+back*1.041+strike*.137+evade*.81
    boot.rotation.x=-.77*(leg.rotation.x+knee.rotation.x)
    if(duel){
      const sink=.46*stagger+.25*brace+.21*heavy*pull+.2*Number(!!blade?.block||shield)
      leg.rotation.x-=sink*(1-s*.23)
      leg.rotation.z+=s*(.08+.13*stagger+.1*heavy*pull)
      knee.rotation.x+=1.62*sink
      boot.rotation.x-=.62*sink
    }
    arm.rotation.set(.51*swing-.16,0,s*(.26+.205*pull))
    elbow.rotation.x=-.8-.28*f
    if(blade&&bow){
      if(s<0){
        arm.rotation.set(-.84-.71*pull,.17,-.2)
        elbow.rotation.x=-.54+.54*pull
        grip.rotation.set(-arm.rotation.x-elbow.rotation.x+.05,-.41,.56)
        if(r.string){
          r.string.scale.z=1+pull*2.8
          r.string.position.z=.377*(r.string.scale.z-1)
        }
      }else{
        arm.rotation.set(-.83+.89*pull,-.34,-.35)
        elbow.rotation.x=-1.41-.91*pull
      }
    }else if(nimble&&blade&&s<0){
      const rebound=blade.bounce??0
      const reach=blade.counter?1.24:finish?1.12:1
      arm.rotation.set(-.35+.33*swing-pull*(heavy?1.78:.94)-strike*1.13*reach+.37*rebound,
        sign*(.48*pull-.36*strike*follow),-.39-.4*sign*pull+.28*sign*follow*strike-.36*rebound)
      elbow.rotation.x=-.84-.36*pull+.64*strike
      const level=.26-pull*(heavy?1.25:.66)+strike*(heavy?1.36:1.07)+.16*follow*strike
      grip.rotation.set(level-arm.rotation.x-elbow.rotation.x,
        -.3*pull,.36*(1-strike)+sign*(.5*pull-.65*follow*strike)+.53*rebound)
      if(duel){
        const ready=Number(!chain&&!!blade.queued)*(1-strike)
        grip.scale.set(1.45,1.35,1)
        // Keep the idle blade clear of the hood when viewed from behind.
        arm.rotation.z-=.32*(1-strike)+.24*rebound
        arm.rotation.x-=.24*heavy*pull+.19*ready
        grip.rotation.z+=.32*(1-strike)+.34*ready+.47*rebound
        grip.rotation.x-=.45*rebound
        if(blade.block)arm.rotation.z-=.42
        const weight=pull+strike
        if(weight>0){
          // Put the blade through the aimed centre on the contact frame.
          // Undo the shoulder chain at the wrist so turning the chest cannot
          // fold the cut back onto the sword side. Reverse on the second beat.
          const sweepAngle=sign*(follow*strike-pull)*(finish||blade.counter?1.24:1.08)
          const pitch=(heavy?.86:.31)*pull-.16*strike+.84*rebound
          wrist.copy(body.quaternion).multiply(arm.quaternion).multiply(elbow.quaternion).invert()
          edge.setFromEuler(bladeAngle.set(PI/2-pitch,sweepAngle+.43,.16*sign)).premultiply(wrist)
          grip.quaternion.slerp(edge,min(1,weight))
        }
      }
    }else if(blade&&s<0){
      const open=stun+(blade.bounce??0)
      arm.rotation.set(-.31+.31*swing-1.12*strike-(1.13+heavy*.84+slam*.71)*pull+.84*brace+.47*open,
        .32*strike,-.42-.43*pull-.78*open+.31*strike)
      elbow.rotation.x=-.84-.32*pull+.566*strike
      if(thrust){
        arm.rotation.set(.18+.69*pull-1.59*strike,0,-.14)
        elbow.rotation.x=-.79+.59*strike
      }
      if(slam){
        const joined=min(1,pull+strike)
        arm.rotation.set(-.31*(1-joined)-2.42*pull-1.21*strike,0,-.42+1.01*joined)
        elbow.rotation.x=-.84+.21*joined+.451*strike
      }
      const level=thrust?1.16+.33*pull+.07*strike:.34-.96*pull+strike*(1.01+.3*slam)-.71*brace-.39*open
      grip.rotation.set(-arm.rotation.x-elbow.rotation.x+level,-.33*pull,
        (thrust?.05:boss?.55:.42)*(1-strike)+open*.66+(!slam&&!thrust&&boss?.64*pull:0))
      if(duel&&boss){
        // Sweep starts to the side. Slam lifts the sword above the crown.
        if(slam)grip.rotation.x+=.64*pull
        else if(blade.charge)arm.rotation.z-=.5*brace
        else arm.rotation.z-=.35*pull
        arm.rotation.x+=.16*stagger
      }
    }else if(blade&&(blade.block||blade.gear==='shield')){
      const down=Number(!!blade.broken)
      arm.rotation.set(-.61-.456*pull-.89*strike+down*.92,-.45,.173+down*.818)
      elbow.rotation.x=-1.03+.79*strike
      grip.rotation.set(-arm.rotation.x-elbow.rotation.x+.19+down*.72,.22+down*.85,down*.71)
      if(duel){
        const low=shield?max(stagger,down):0
        grip.scale.set(shield?1.32:1.23,shield?1.14:1.23,1)
        arm.rotation.x+=.16*force+.21*low
        arm.rotation.z+=.19*low
        grip.rotation.z+=.24*low
        if(!low)grip.rotation.x-=.33
      }
    }else if(blade&&slam){
      const joined=min(1,pull+strike)
      arm.rotation.set(-.16*(1-joined)-2.42*pull-1.21*strike,0,.26-.85*joined)
      elbow.rotation.x=-.8+.17*joined+.451*strike
    }else if(blade){
      arm.rotation.z+=.93*roar+.49*brace
      arm.rotation.x-=.51*strike
      if(hero){
        grip.rotation.set(.89,.45,0)
        if(duel)grip.scale.set(1.23,1.23,1)
      }
    }else if(s<0){
      if(bow){
        arm.rotation.x=-.78-pull*.77
        elbow.rotation.x=-.61+pull*.61
        grip.rotation.set(-arm.rotation.x-elbow.rotation.x+.18,-.845,.44)
        grip.position.x=-.121
      }else{
        if(hero)arm.rotation.z-=.22
        arm.rotation.x-=pull*(1.502+.68*heavy+.94*slam-.82*thrust)+strike*(.93+.26*thrust)
        elbow.rotation.x+=.508*strike
        grip.rotation.set(-arm.rotation.x-elbow.rotation.x+(hero?.12:boss?.197:.43)-pull*(1.19-.71*slam-1.86*thrust)+strike*(hero?.74:1.13),
          -.26*pull,hero?.4:boss?.27:.416)
      }
    }else if(bow){
      arm.rotation.x=-.433+pull*.802
      arm.rotation.z=-.34
      elbow.rotation.x=-1.495-pull*.772
    }else if(hero)arm.rotation.x-=strike*.49
  }
  if(chain)swordCombo(r,blade!,reduced,f)
  if(hero&&blade?.bash){
    // Drive the shield forward independently of the sword. Undo the torso
    // twist at the wrist so the shield stays face-on through all three cuts.
    const {arm,elbow,grip,leg,knee}=r.limbs[1]
    const push=smooth(blade.bash),plant=push*(reduced?.4:1)
    body.position.z+=.24*plant
    if(!chain&&!blade.heavy){
      body.rotation.y-=.36*plant
      body.rotation.x+=.2*plant
      head.rotation.y+=.29*plant
    }
    leg.rotation.x-=.38*plant*(1-f)
    knee.rotation.x+=.19*plant
    wrist.copy(body.quaternion).invert()
    edge.setFromEuler(bladeAngle.set(-1.49,-.26,.05)).premultiply(wrist)
    arm.quaternion.slerp(edge,push)
    elbow.rotation.x+=(-.16-elbow.rotation.x)*push
    wrist.copy(body.quaternion).multiply(arm.quaternion).multiply(elbow.quaternion).invert()
    edge.setFromEuler(bladeAngle.set(-.29,0,-.06)).premultiply(wrist)
    grip.quaternion.slerp(edge,push)
  }
}
