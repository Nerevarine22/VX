import type { EnemyKind, Point } from './combat.ts'

// Columns per facing in each baked sheet. A full run is two steps.
export const frames = { rest:0, run:1, steps:12, brace:13, wind:14, strike:15, recover:16, count:17 }
// Gear sheets share the base columns and append their own special poses.
export const stagFrames = { channel:31, dash:32, counter:35, brace:17, rush:18, deflect:19, slam:20 }
export const tipHeight=(gear?:string)=>gear==='king'?1.88:gear==='spear'?2.915:1.095
export const headings = 8
export const anchor = .757

export type Role = EnemyKind|'hero'
type Sample = Point & { stride:number; lastStep:number; travel:number; cycle:number }

// Rendering samples the simulation, never the inverse. In particular no
// animation state is serialized into checkpoints or the server replay.
const motion = new WeakMap<Point,Sample>()
const TAU=Math.PI*2
export function pose(p:Point,kind:Role,bearing:number,stride:number,time:number,
                     wind:number,release:number,dash:number,reduced:boolean) {
  let prev=motion.get(p)
  if (!prev) {
    prev={x:p.x,y:p.y,stride,lastStep:-1,travel:bearing,cycle:0}
    motion.set(p,prev)
  }
  const dx=p.x-prev.x,dy=p.y-prev.y
  const dist=Math.hypot(dx,dy)
  if (stride!==prev.stride && dist>.12 && dash<=0) {
    prev.travel=Math.atan2(dy,dx)
    prev.lastStep=time
    // Fast patrols take quicker steps. A guard pushing against the
    // boundary never runs in place. Cap the first step after a dash.
    const length=kind==='hero'?116:kind==='king'?116:kind==='archer'?67:72
    prev.cycle=(prev.cycle+Math.min(dist,13)/length)%1
  }
  prev.x=p.x
  prev.y=p.y
  prev.stride=stride
  const moving=time-prev.lastStep<.058 && wind<=0 && dash<=0
  let frame:number=frames.rest
  if (!reduced) {
    if (dash>0) frame=frames.run+3
    else if (moving) {
      if (kind==='hero' && release<=0) bearing=prev.travel
      const angle=prev.travel-bearing
      const lateral=kind==='hero' && Math.abs(Math.sin(angle))>Math.SQRT1_2
      const reverse=lateral ? Math.sin(angle)>0 : Math.cos(angle)<0
      const step=Math.floor(prev.cycle*frames.steps)
      frame=(lateral?frames.count:frames.run)+(reverse?(frames.steps-step)%frames.steps:step)
    } else if (wind>0) frame=wind>.37 ? frames.wind : frames.brace
    else if (release>.48) frame=release>.72 ? frames.strike : frames.recover
  }
  const row=(Math.round((Math.PI/2-bearing)*headings/TAU)+headings)%headings
  return {frame,row,moving,cycle:prev.cycle,travel:prev.travel}
}
