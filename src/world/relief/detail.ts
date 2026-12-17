import type { Size } from './camera.ts'

// Inputs are frame intervals measured *after* drawing the moving camera.
// An idle map or a slow series of wheel events is never treated as a slow GPU.
export const profiles=['high','balanced','economy','low'] as const
export type Profile=typeof profiles[number]
export function adaptiveDetail(){
  let level=1,frames=0,late=0,smooth=0,hold=0
  function reset(){
    frames=late=smooth=0
  }
  function frame(ms:number){
    if(ms<3||ms>250||!Number.isFinite(ms))return
    if(hold>0){hold--;return}
    frames++
    if(ms>23)late++
    if(frames<18)return
    let next=level
    if(late>=6)next=Math.min(profiles.length-1,level+1)
    else if(late<=1){
      smooth++
      if(smooth>=4)next=Math.max(0,level-1)
    }
    if(late>1||next!==level)smooth=0
    if(next!==level){
      // Back off quickly. Require a longer stable run before restoring
      // detail so a camera near a threshold never flaps between modes.
      hold=next>level?24:36
      level=next
    }
    frames=late=0
  }
  return {frame,reset,get profile(){return profiles[level]}}
}

// CSS pixels per hex. The footprint of a view grows with its dimensions.
// Keep buildings readable after reducing ground and forest detail.
const limits={
  high:    {terrain:18,trees:16,castles:14,factor:.021},
  balanced:{terrain:20,trees:17,castles:16,factor:.024},
  economy: {terrain:25,trees:23,castles:16,factor:.029},
  low:     {terrain:31,trees:29,castles:22,factor:.034},
}
export function detailLimits({w,h}:Size,profile:Profile='balanced'){
  const p=limits[profile],span=Math.sqrt(w*h)
  const castleScale=profile==='low'?.02:profile==='high'?.013:.015
  return {
    terrain:Math.max(p.terrain,span*p.factor),
    trees:Math.max(p.trees,span*p.factor*.875),
    castles:Math.max(p.castles,Math.min(36,span*castleScale)),
  }
}
