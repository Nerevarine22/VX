import { DataTexture, RedFormat } from 'three'
import type { Design } from './model.ts'

// All instances of a keep have the same orientation and uniform scale.
// Project along the model's sunlight onto the ground. The highest point
// on each ray is the first surface seen from the sun. This is evaluated
// once for each of the two designs, independent of camera and territory.
const size=192
export const sunProjection='vec2(0.32,0.5)+(position.xz+position.y*vec2(0.84,-0.39))/3.0'
export function keepLight({positions,indices}:Design){
  const map=new Uint8Array(size*size)
  const coords=new Float32Array(positions.length)
  for(let i=0;i<positions.length;i+=3){
    const y=positions[i+1]
    coords[i]=(.32+(positions[i]+.84*y)/3)*size-.5
    coords[i+1]=(.5+(positions[i+2]-.39*y)/3)*size-.5
    coords[i+2]=y*127.5
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3
    const x=coords[a],y=coords[a+1],z=coords[a+2]
    const bx=coords[b]-x,by=coords[b+1]-y,cx=coords[c]-x,cy=coords[c+1]-y
    const det=bx*cy-by*cx
    if(Math.abs(det)<.001)continue
    const x0=Math.max(0,Math.ceil(x+Math.min(0,bx,cx))),x1=Math.min(size-1,x+Math.max(0,bx,cx))
    const y0=Math.max(0,Math.ceil(y+Math.min(0,by,cy))),y1=Math.min(size-1,y+Math.max(0,by,cy))
    for(let j=y0;j<=y1;j++)for(let k=x0;k<=x1;k++){
      const u=((k-x)*cy-(j-y)*cx)/det
      const v=((j-y)*bx-(k-x)*by)/det
      if(u<0 || v<0 || u+v>1)continue
      const h=z+u*(coords[b+2]-z)+v*(coords[c+2]-z)
      const p=j*size+k
      if(h>map[p])map[p]=Math.min(255,Math.round(h))
    }
  }
  const texture=new DataTexture(map,size,size,RedFormat)
  texture.needsUpdate=true
  return texture
}
