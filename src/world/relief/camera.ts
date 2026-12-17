import { clamp, depth, width, plinth, seedLocations as locations } from './land.ts'

export type View={x:number;z:number;scale:number;yaw:number;tilt:number}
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

export function bound(v:View,size:Size) {
  const min=fit(size,v.tilt,v.yaw)
  v.scale=clamp(v.scale,min,Math.max(178,Math.min(294,size.w*.27)))
  const travel=clamp((v.scale/min-1)*1.45)
  v.x=clamp(v.x,width/2*(1-travel),width/2*(1+travel))
  v.z=clamp(v.z,depth/2*(1-travel),depth/2*(1+travel))
  return v
}

// Keep inverse and forward projection identical for HTML labels, ray picks,
// cursor-centered zoom, and the midpoint between two touch contacts.
export function projection(v:View,{w,h}:Size) {
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw),t=Math.cos(v.tilt),lift=Math.sin(v.tilt)
  return {
    screen(x:number,z:number,y=plinth) {
      const u=x-v.x,q=z-v.z
      return {x:w/2+(u*c-q*s)*v.scale,y:h/2+((u*s+q*c)*t-(y-plinth)*lift)*v.scale}
    },
    plane(x:number,y:number) {
      const u=(x-w/2)/v.scale,q=(y-h/2)/v.scale/t
      return {x:v.x+u*c+q*s,z:v.z-u*s+q*c}
    },
    visible(x:number,z:number) {
      const dx=x-v.x,dz=z-v.z
      return Math.abs(dx*c-dz*s)<w*.5/v.scale+6 && Math.abs(dx*s+dz*c)<h*.5/(t*v.scale)+6
    },
  }
}
export type Contact={x:number;y:number}
export function gesture(v:View,size:Size,from:Contact,to:Contact,ratio:number,angle:number,tilt=0) {
  const anchor=projection(v,size).plane(from.x,from.y)
  const next=bound({...v,yaw:shortest(v.yaw+angle),tilt:clamp(v.tilt+tilt,.07,halfTurn*.312),scale:v.scale*ratio},size)
  const point=projection(next,size).plane(to.x,to.y)
  return bound({...next,x:next.x+anchor.x-point.x,z:next.z+anchor.z-point.z},size)
}

export function blend(a:View,b:View,k:number) {
  return {x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,scale:a.scale+(b.scale-a.scale)*k,
    tilt:a.tilt+(b.tilt-a.tilt)*k,yaw:a.yaw+shortest(b.yaw-a.yaw)*k}
}
