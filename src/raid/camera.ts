import type {Point} from './combat.ts'

// Physics and pointer coordinates remain in the 1536 x 1024 room. The camera
// translates one layer containing the artwork, cast effects and health bars.
export type View = {width:number; height:number; scale:number; top:number; bottom:number}
export function view(width:number,height:number,field:number,top:number,bottom:number): View {
  return {width,height,scale:field/1536,top,bottom:height-bottom}
}

export function follow(v:View,p:Point) {
  const {width,height,scale,top,bottom}=v
  const limit=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n))
  const field=scale*1536
  const h=scale*1024
  const portrait=width<height
  const center=(top+bottom)/2
  // Keep central movement steady. Near a wall, pan just enough to keep
  // the raider clear of the HUD and the player's thumbs.
  const edge=width*(portrait ? .34 : .22)
  const left=limit(width/2-field/2,edge-p.x*scale,width-edge-p.x*scale)
  const padding=Math.min((bottom-top)*.29,scale*208)
  const y=limit(center-h/2,top+padding-p.y*scale,bottom-padding*.72-p.y*scale)
  return {
    x: Math.round(limit(left,Math.min(width-field,(width-field)/2),Math.max(0,(width-field)/2))),
    y: Math.round(limit(y,Math.min((portrait?bottom:height)-h,center-h/2),Math.max(portrait?top:0,center-h/2))),
  }
}

export function indicator(v:View,offset:Point,at:Point) {
  const x=at.x*v.scale+offset.x
  const y=(at.y-34)*v.scale+offset.y
  if (x>=9 && x<=v.width-9 && y>=(v.width>v.height?9:v.top-8) && y<=v.bottom+8) return null
  const left=Math.min(v.width-16,Math.max(16,x))
  const top=Math.min(v.bottom-17,Math.max(v.top+15,y))
  return {left,top,angle:Math.atan2(y-top,x-left)}
}
