import {Euler, Quaternion, Vector3} from 'three'
import type {BladePose} from '../combat.ts'
import type {Rig} from './rig.js'

// Three linked sword poses, in the hero's local frame. Each clip has its
// contact at 1 and ends at 2. The end of a cut is the next clip's start.
type Key=[
  yaw:number,pitch:number,twist:number,lean:number,bank:number,
  shoulder:number,out:number,elbow:number,drive:number,dip:number,step:number,
]
const rest:Key=[-.52,1.02,0,.05,0, -.35,-.71,-.84,0,0,0]
const left:Key=[1.32,-.23,.83,.24,-.19, -.94,.23,-.72,.06,.08,.31]
const high:Key=[-1.28,.95,-.77,-.08,.18, -1.95,-.95,-.78,-.02,-.035,-.25]
type Clip=[number,Key][]
const cuts:Clip[]=[
  // Open at the sword shoulder, carve across the ribs, catch low by the shield.
  [[0,rest],
   [.45,[-1.64,.23,-.88,.05,.18, -.84,-1.04,-.85,-.08,.075,-.18]],
   [1,[0,-.12,.17,.28,-.09, -1.49,-.28,-.22,.21,.065,.72]],
   [1.29,[1.53,-.04,1.14,.26,-.21, -1.28,.31,-.51,.14,.09,.53]],
   [2,left]],
  // Sweep back from a bent knee, rising into the overhead preparation.
  [[0,left],
   [.39,[1.59,-.38,1.02,.32,-.23, -.94,.38,-.52,.11,.16,.24]],
   [1,[0,.12,-.04,.12,.14, -1.65,-.31,-.24,.19,.045,-.63]],
   [1.33,[-1.47,.76,-1.15,-.13,.29, -2.04,-1.02,-.43,.04,-.055,-.49]],
   [2,high]],
  // Raise above the helm, drive down into a planted forward leg, pull free.
  [[0,high],
   [.47,[-1.06,1.68,-.58,-.24,.13, -2.46,-.59,-.94,-.14,.055,-.18]],
   [.73,[-.41,1.21,-.36,-.095,.13, -2.38,-.44,-.56,.02,-.05,.28]],
   [1,[0,-.26,.28,.54,-.09, -1.88,-.19,-.12,.32,.145,1]],
   [1.19,[.56,-.53,.66,.64,-.16, -1.63,.1,-.26,.28,.22,.91]],
   [1.48,[.68,-.31,.53,.43,-.13, -1.22,.18,-.51,.22,.16,.78]],
   [2,rest]],
]

const wrist=new Quaternion(),sword=new Quaternion(),orient=new Euler(0,0,0,'YXZ')
const hand=new Vector3()
const ease=(n:number)=>n*n*(3-2*n)
const mix=(a:number,b:number,t:number)=>a+(b-a)*t

// Keep the locomotion cycle under the cuts. The procedural pose is the base
// to blend back to if an attack misses or the continuation window closes.
export function swordCombo(r:Rig,pose:BladePose,reduced:boolean,walking:number){
  const {beat,phase,weight}=pose.chain!
  if(!weight)return
  const keys=cuts[beat-1]
  let i=1
  while(i<keys.length-1&&phase>keys[i][0])i++
  const [t0,a]=keys[i-1],[t1,b]=keys[i]
  const f=Math.max(0,Math.min(1,(phase-t0)/(t1-t0)))
  // Through contact, preserve travel speed. Ease only into the turnaround.
  const u=t1===1?f*f:t0===1?f*(2-f):ease(f)
  const key=(j:number)=>mix(a[j],b[j],u)
  const {body,hips,head,mantle,flap,limbs}=r
  const {arm,elbow,grip}=limbs[0]
  const rebound=pose.bounce??0
  const swing=weight*(reduced?.52:1)
  const twist=key(2),lean=key(3),step=key(10)
  const flinch=pose.flinch??0
  const drop=key(9)*swing
  body.position.z+=key(8)*swing
  body.position.y-=drop
  hips.position.y-=drop
  body.rotation.y=mix(body.rotation.y,twist,swing)
  body.rotation.x=mix(body.rotation.x,lean,swing*(1-.5*flinch))
  body.rotation.z+=key(4)*swing
  head.rotation.y=mix(head.rotation.y,-twist*.84,swing)
  head.rotation.x=mix(head.rotation.x,-lean*.74,swing)
  hips.rotation.y+=twist*.29*swing
  mantle.rotation.y-=twist*.48*swing
  mantle.rotation.x+=swing*(.23*Math.abs(step)+.37*lean)
  flap.rotation.z+=swing*.33*twist
  for(const {s,leg,knee,boot} of limbs){
    const plant=swing*(1-.82*walking)*step*s
    leg.rotation.x+=plant*.49-drop*1.15
    leg.rotation.z+=s*Math.abs(plant)*.135
    knee.rotation.x+=drop*1.83
    boot.rotation.x-=plant*.46+drop*.68
  }
  // Move the shield behind the crossing blade and lift it to balance the chop.
  const guard=limbs[1]
  guard.arm.rotation.x-=swing*(.28+.48*Math.abs(step))
  guard.arm.rotation.z+=swing*(.29+.34*Math.max(0,twist))
  guard.elbow.rotation.x+=swing*.35
  guard.grip.rotation.y+=swing*.28
  arm.rotation.x=mix(arm.rotation.x,key(5)+.48*rebound,weight)
  arm.rotation.z=mix(arm.rotation.z,key(6)-.28*rebound,weight)
  elbow.rotation.x=mix(elbow.rotation.x,key(7),weight)

  // Orient the sword in root space. At contact compensate for the actual
  // offset of the hand from the hero's centre, including movement and recoil.
  hand.copy(grip.parent!.position).applyQuaternion(elbow.quaternion).add(elbow.position)
    .applyQuaternion(arm.quaternion).add(arm.position)
    .applyQuaternion(body.quaternion).add(body.position)
  const length=1.095*grip.scale.y
  const pitch=Math.max(key(1)+.88*rebound,Math.asin(Math.max(-1,(.07-hand.y)/length)))
  const center=Math.asin(Math.max(-.9,Math.min(.9,-hand.x/(length*Math.max(.52,Math.cos(pitch))))))
  const yaw=key(0)+center*Math.max(0,1-Math.abs(phase-1)*2.6)
  wrist.copy(body.quaternion).multiply(arm.quaternion).multiply(elbow.quaternion).invert()
  sword.setFromEuler(orient.set(Math.PI/2-pitch,yaw,0)).premultiply(wrist)
  grip.quaternion.slerp(sword,weight)
}
