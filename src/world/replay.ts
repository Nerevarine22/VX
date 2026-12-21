import { createCombat, step, STEP, snapshot } from '../raid/combat.ts'
import type { Input } from '../raid/combat.ts'
import type { Run } from '../raid/state.ts'
import { raidWindow } from './protocol.ts'
import { battleVersion, countTicks, createBattle, replay as replayStag, stepMs } from '../season/battle.ts'

// Encode only player intent. Play the exact decoded inputs on both sides.
// Each record contains repeat count, stick vector, cursor position and flags.
export type Frame = [number,number,number,number,number,number]
export const maxSteps = Math.ceil(raidWindow / 1000 / STEP)

export function record(trace:Frame[], input:Input) {
  const clamp = (n:number,max:number) => Math.round(Math.max(-max, Math.min(max,n))) || 0
  const x=clamp(input.move.x*1000,1000), y=clamp(input.move.y*1000,1000)
  const a=clamp(input.aim.x,8192), b=clamp(input.aim.y,8192)
  const flags=Number(input.fire)+2*Number(input.dodge)
  input.move.x=x/1000
  input.move.y=y/1000
  // touchAim can return a point owned by the simulation.
  input.aim={x:a,y:b}
  const last=trace.at(-1)
  if (last && last[1]===x && last[2]===y && last[3]===a && last[4]===b && last[5]===flags) last[0]++
  else trace.push([1,x,y,a,b,flags])
}

export function replay(run:Run, trace:unknown, now:number) {
  if (!Array.isArray(trace) || !trace.length || trace.length>maxSteps) return null
  let ticks=0
  for (const frame of trace) {
    if (!Array.isArray(frame) || frame.length!==6 || !frame.every(Number.isSafeInteger)) return null
    const [count,x,y,a,b,flags]=frame
    if (count<1 || Math.max(Math.abs(x),Math.abs(y))>1000 ||
        Math.max(Math.abs(a),Math.abs(b))>8192 || flags<0 || flags>3) return null
    ticks+=count
    if (ticks>maxSteps || ticks*STEP*1000>now-run.started+1000) return null
  }
  const s=createCombat(run.tier,run.checkpoint,run.loadout!.slots)
  for (const [count,x,y,a,b,flags] of trace) {
    const input={move:{x:x/1000,y:y/1000},aim:{x:a,y:b},fire:!!(flags&1),dodge:!!(flags&2)}
    for (let i=0;i<count;i++) {
      if (s.phase==='victory' || s.phase==='defeat') return null
      step(s,input)
    }
  }
  return s
}

export function verifyRun(run:Run, trace:unknown, now:number) {
  if(run.stag){
    const {version,setup}=run.stag
    if(version!==battleVersion||!Array.isArray(trace))return null
    let ticks:number
    try{ticks=countTicks(trace,true)}catch{return null}
    if(!ticks||ticks*stepMs>now-run.started+1000)return null
    const s=replayStag(createBattle(setup),trace)
    if(!s.outcome||s.ticks!==ticks)return null
    return {outcome:s.outcome,final:{room:2 as const,hp:s.hp,seconds:s.time/1000,kills:s.foes.filter(e=>!e.hp).length}}
  }
  const s=replay(run,trace,now)
  if (!s) return null
  if (s.phase!=='victory' && s.phase!=='defeat') return null
  return {outcome:s.phase==='victory'?'win' as const:'loss' as const,final:snapshot(s)}
}
