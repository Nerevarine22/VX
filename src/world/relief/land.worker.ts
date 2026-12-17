import { cover } from './cover.ts'
import { columns, rows } from '../atlas.ts'
import { height, moisture, distanceToKeep, autumn, clamp, smooth, patches, north, rowStep,
  patchRows, patchWidth, type TerrainData } from './land.ts'
import { scenery } from './scenery.ts'

const {sites,paths}=scenery()
self.postMessage({sites})

type RGB = [number,number,number]
const blend=(a:RGB,b:RGB,t:number):RGB=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
function paint(x:number,z:number,h:number) {
  if(h<=0){
    const deep=blend([26,60,72],[49,114,127],smooth(-.68,-.26,h))
    return blend(deep,[103,174,165],smooth(-.196,0,h))
  }
  const wet=moisture(x,z),warm=autumn(x,z)
  const meadow=blend([211,192,111],[86,139,82],clamp(.45+wet*1.184))
  const fall=blend([201,153,91],[125,142,79],clamp(.5+wet))
  let c=blend(meadow,fall,clamp(warm*.97))
  const d=distanceToKeep(x,z)
  c=blend([185,164,112],c,smooth(.72,.91,d))
  c=blend([221,193,139],c,smooth(.039,.173,h))
  const bare=smooth(.38,.79,h+wet*.068)
  c=blend(c,blend([164,147,117],[120,128,123],clamp(.4+wet)),bare)
  return blend(c,[232,235,222],smooth(.96,1.37,h-.105*wet))
}

function build(id:number):TerrainData {
  const patch=patches[id]
  const positions:number[]=[],colors:number[]=[],sides:number[]=[],triangles:number[]=[]
  const n=5
  // Each wedge carries its own edge distance. The shader draws a continuous
  // grid and border at screen-pixel widths regardless of camera scale.
  const corners=Array.from({length:6},(_,i)=>{
    const a=(i/3-1/6)*Math.PI
    return [Math.cos(a)/Math.sqrt(3),Math.sin(a)/Math.sqrt(3)]
  })
  const lowX=patch.col===0?-2:patch.col, lowZ=patch.row===0?-3:patch.row
  const highX=patch.col+patchWidth,highZ=patch.row+patchRows
  for(let row=lowZ;row<highZ+(highZ===rows?2:0);row++)for(let col=lowX;col<highX+(highX===columns?2:0);col++){
    const index=row<0||col<0||row>=rows||col>=columns?-1:row*columns+col
    const cx=col+1+(row&1)*.5,cz=north+row*rowStep
    // Share the elevation and palette calculations across wedge boundaries.
    const cache=new Map<number,[number,RGB]>()
    for(let side=0;side<6;side++){
      const a=corners[side],b=corners[(side+1)%6]
      const start=positions.length/3
      for(let r=0;r<=n;r++)for(let k=0;k<=r;k++){
        const u=(a[0]*(r-k)+b[0]*k)/n,v=(a[1]*(r-k)+b[1]*k)/n
        const x=cx+u,z=cz+v, key=Math.round(100*u)*1000+Math.round(100*v)
        let tuple=cache.get(key)
        if(!tuple) {
          const h=height(x,z)
          tuple=[h,paint(x,z,h)]
          cache.set(key,tuple)
        }
        const [h,c]=tuple
        positions.push(x,Math.max(0,h),z)
        colors.push(...c)
        sides.push(index,side,(n-r)/2/n,h)
        if(r===n)continue
        const t=start+r*(r+1)/2+k
        triangles.push(t,t+r+2,t+r+1)
        if(k<r)triangles.push(t,t+1,t+r+2)
      }
    }
  }
  return {id,cover:cover(id,sites,paths),positions:new Float32Array(positions),colors:new Uint8Array(colors),sides:new Float32Array(sides),
    triangles:new Uint16Array(triangles)}
}

self.onmessage=({data:id}:MessageEvent<number>)=>{
  const patch=build(id)
  self.postMessage(patch,{transfer:[patch.cover.buffer,patch.positions.buffer,patch.colors.buffer,patch.sides.buffer,
    patch.triangles.buffer]})
}
