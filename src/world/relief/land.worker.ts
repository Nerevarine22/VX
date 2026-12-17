import { cover } from './cover.ts'
import { columns, rows, roll } from '../atlas.ts'
import { height, moisture, distanceToKeep, autumn, clamp, smooth, patches, north, rowStep,
  patchRows, patchWidth, noise, type TerrainData } from './land.ts'

type RGB = [number,number,number]
const blend=(a:RGB,b:RGB,t:number):RGB=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
function paint(x:number,z:number,h:number) {
  if(h<0) {
    const sea=blend([21,56,72],[36,132,149],smooth(-.42,-.015,h))
    return blend(sea,[150,202,189],smooth(-.075,.015,h)*.78)
  }
  const wet=moisture(x,z)
  const field=blend([161,159,96],[61,104,75],clamp(.38+wet))
  let c=blend(field,blend([181,115,69],[145,140,84],wet+.4),clamp(autumn(x,z)*.8))
  c=blend([216,191,136],c,smooth(.016,.143,h))
  c=blend(c,[116,122,120],smooth(.29,.56,h))
  c=blend(c,[230,239,233],smooth(.52,.9,h-.09*wet))
  const grove=smooth(.03,.51,wet)*smooth(.06,.18,h)*(1-smooth(.23,.46,h))
  const base=distanceToKeep(x,z)
  const shade=(1-.28*grove)*(1-.34*(1-smooth(.46,.86,base)))
  return c.map(v=>v*shade) as RGB
}

function build(id:number):TerrainData {
  const patch=patches[id]
  const positions:number[]=[],colors:number[]=[],sides:number[]=[],triangles:number[]=[]
  const forest:number[]=[],stones:number[]=[]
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
    const seed=(row+5)*64+col+4
    const samples=18
    for(let i=0;i<samples;i++){
      const x=cx+roll(seed,i*4)-.5,z=cz+(roll(seed,i*4+1)-.5)*rowStep
      const h=height(x,z)
      const d=distanceToKeep(x,z)
      if(h<.04||d<.64)continue
      const wet=moisture(x,z), variation=roll(seed,i*4+2), scale=roll(seed,i*4+3)
      if(h<.39 && h>.095 && wet>.085 && (wet+.12)*1.5>variation) {
        const burn=clamp(autumn(x,z)+noise(x*1.7,z*1.7)*.46+variation*.12)
        forest.push(x,h-.011,z,.128+scale*.2,variation,burn)
      } else if(((h>.33 && h<.69 && variation<.22) || h<.105 || variation<.021) && scale>.36) {
        stones.push(x,h-.026,z,(h>.33?.185:.117)*scale,variation,clamp((h-.3)*2))
      }
    }
  }
  return {id,cover:cover(id,forest,stones),positions:new Float32Array(positions),colors:new Uint8Array(colors),sides:new Float32Array(sides),
    triangles:new Uint16Array(triangles),forest:new Float32Array(forest),stones:new Float32Array(stones)}
}

self.onmessage=({data:id}:MessageEvent<number>)=>{
  const patch=build(id)
  self.postMessage(patch,{transfer:[patch.cover.buffer,patch.positions.buffer,patch.colors.buffer,patch.sides.buffer,
    patch.triangles.buffer,patch.forest.buffer,patch.stones.buffer]})
}
