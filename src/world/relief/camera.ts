import { clamp, depth, width, plinth, rowStep, smooth, seedLocations as locations } from './land.ts'

export type View={x:number;z:number;scale:number;yaw:number;tilt:number;atlas?:boolean}
export type Size={w:number;h:number}
const halfTurn=Math.PI
export const shortest=(rad:number)=>Math.atan2(Math.sin(rad),Math.cos(rad))
export const flatTilt=.32

export function fit({w,h}:Size,tilt=flatTilt,yaw=0) {
  const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw))
  return Math.min(w/(width*c+depth*s+1),h/((depth*c+width*s)*Math.cos(tilt)+2.8))
}

export function home(size:Size,phone:boolean):View{
  const {w,h}=size
  const scale=phone ? Math.min(w/8.14,Math.max(35,h/6.67),70) : clamp(Math.min(w/11.72,h/7.93),49,148)
  return {x:(locations[0].x+locations[1].x)/2,z:locations[0].z,scale,yaw:0,tilt:phone?.602:.75}
}
export const overview=(size:Size):View=>({x:width/2,z:depth/2,scale:fit(size),yaw:0,tilt:flatTilt})

// A single planar map in hex pitches, from world view to individual keeps.
const atlasWidth=816,atlasDepth=640*rowStep
const localTilt=({w,h}:Size)=>(w<=820||w<=1100&&(h>w||h<540)) ? .602 : .75
export const atlasFit=({w,h}:Size)=>Math.min(w/886,h/540)
export const transitionStart=({w,h}:Size)=>clamp(Math.sqrt(w*h)*.014,9,30)
export const atlasBase=({w,h}:Size)=>Math.min(w/(w<h*.94?156:310),h/190,transitionStart({w,h})*.8)
export const atlasHome=(size:Size):View=>({
  atlas:true,x:415,z:279,scale:atlasBase(size),yaw:0,tilt:localTilt(size),
})
export const atlasWorld=(size:Size):View=>({
  ...atlasHome(size),x:atlasWidth/2,z:atlasDepth/2,scale:atlasFit(size),
})

// Perspective gives the foreground more room without bending the ground.
// Fade it out before the 3D handoff to match the orthographic scene exactly.
export function atlasProjection(v:View,size:Size) {
  const end=transitionStart(size)
  if(!v.atlas||v.scale>=end)return {perspective:0,tilt:v.tilt,centerY:.5}
  const base=atlasBase(size)
  const framed=smooth(atlasFit(size),base,v.scale)
  const far=1-smooth(base,end,v.scale)
  const tilt=clamp(v.tilt+.11*far*framed,.07,.98)
  const perspective=(.12+.54*framed)*far*Math.min(1,Math.tan(tilt))
  return {perspective,tilt,centerY:.5-(.035+.02*framed)*far}
}

export function bound(v:View,size:Size) {
  const min=v.atlas?atlasFit(size):fit(size,v.tilt,v.yaw)
  v.scale=clamp(v.scale,min,Math.max(178,Math.min(294,size.w*.27)))
  const travel=clamp((v.scale/min-1)*1.45)
  const midX=(v.atlas?atlasWidth:width)/2,midZ=(v.atlas?atlasDepth:depth)/2
  v.x=clamp(v.x,midX*(1-travel),midX*(1+travel))
  v.z=clamp(v.z,midZ*(1-travel),midZ*(1+travel))
  return v
}

// Keep inverse and forward projection identical for HTML labels, ray picks,
// cursor-centered zoom, and the midpoint between two touch contacts.
export function projection(v:View,size:Size) {
  const {w,h}=size
  const {perspective,tilt,centerY}=atlasProjection(v,size)
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw),t=Math.cos(tilt),lift=Math.sin(tilt)
  const mid=h*centerY,scale=v.scale
  const depthScale=perspective/h
  function screen(x:number,z:number,y=plinth){
    const dx=x-v.x,dz=z-v.z
    const u=dx*c-dz*s,q=(dx*s+dz*c)*t*scale
    const wClip=1-q*depthScale
    return {x:w/2+u*scale/wClip,y:mid+(q-(y-plinth)*lift*scale)/wClip}
  }
  return {
    screen,
    plane(x:number,y:number) {
      const k=scale*(1+(y-mid)*depthScale)
      const u=(x-w/2)/k,q=(y-mid)/(k*t)
      return {x:v.x+u*c+q*s,z:v.z-u*s+q*c}
    },
    visible(x:number,z:number) {
      const dx=x-v.x,dz=z-v.z
      const u=(dx*c-dz*s)*scale,q=(dx*s+dz*c)*t*scale
      const wClip=1-q*depthScale,margin=6*scale
      return wClip>0&&Math.abs(u)<w*.5*wClip+margin&&q>-mid*wClip-margin&&q<(h-mid)*wClip+margin
    },
  }
}
export type Contact={x:number;y:number}
export function gesture(v:View,size:Size,from:Contact,to:Contact,ratio:number,angle:number,tilt=0) {
  const old=projection(v,size)
  const next=bound({...v,yaw:shortest(v.yaw+angle),tilt:clamp(v.tilt+tilt,.07,halfTurn*.312),scale:v.scale*ratio},size)
  const dest=projection(next,size)
  const anchor=old.plane(from.x,from.y),point=dest.plane(to.x,to.y)
  const dx=anchor.x-point.x,dz=anchor.z-point.z
  return bound({...next,x:next.x+dx,z:next.z+dz},size)
}

export function blend(a:View,b:View,k:number):View {
  if(a.atlas&&b.atlas){
    // Interpolate magnification logarithmically. Travel in proportion to
    // ground covered, keeping a selected castle in view on a long flight.
    const ratio=b.scale/a.scale,gain=ratio**k
    const travel=Math.abs(ratio-1)<1e-6?k:(1-1/gain)/(1-1/ratio)
    return {atlas:true,
      x:a.x+(b.x-a.x)*travel,z:a.z+(b.z-a.z)*travel,scale:a.scale*gain,
      tilt:a.tilt+(b.tilt-a.tilt)*k,yaw:a.yaw+shortest(b.yaw-a.yaw)*k}
  }
  return {x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,scale:a.scale+(b.scale-a.scale)*k,
    tilt:a.tilt+(b.tilt-a.tilt)*k,yaw:a.yaw+shortest(b.yaw-a.yaw)*k}
}
