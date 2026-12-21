import { gridIndex } from '../../map.ts'
import { cover } from './cover.ts'
import { columns, rows } from '../atlas.ts'
import { height, moisture, distanceToKeep, autumn, noise, clamp, smooth, patches, north, rowStep,
  patchRows, patchWidth, type TerrainData } from './land.ts'
import type { Site, Road } from './scenery.ts'

type RGB = [number,number,number]
const blend=(a:RGB,b:RGB,t:number):RGB=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
function paint(x:number,z:number,h:number) {
  if(h<=0){
    const deep=blend([26,60,72],[49,114,127],smooth(-.68,-.26,h))
    return blend(deep,[103,174,165],smooth(-.196,0,h))
  }
  const wet=moisture(x,z),warm=autumn(x,z)
  // The alluvial flats stay green, while higher ground dries to straw.
  // Broad forest belts follow the same moisture and noise as the tree
  // placement pass. Keep their cool understory visible at atlas scale.
  const woods=smooth(.08,.69,wet+.27+noise(x*.22,z*.22)*.57)
  const meadow=blend([195,178,103],[88,150,91],clamp(.61+wet*1.4))
  const fall=blend([214,148,63],[148,153,65],clamp(.42+wet*1.2))
  let c=blend(meadow,fall,clamp(warm))
  c=blend(c,blend([23,75,70],[99,77,45],clamp(warm)),woods*.83)
  c=blend(c,[104,161,91],.34*(1-smooth(.17,.33,h)))
  const d=distanceToKeep(x,z)
  c=blend([142,124,93],c,smooth(.43,.95,d))
  c=blend([205,189,148],c,smooth(.027,.123,h))
  if(h>.4){
    // Sample along the fixed world-space sun ray at both levels of detail.
    // The difference gives the exposure, the second difference distinguishes
    // snow-catching ledges and bright crests from dark ravines.
    const toward=height(x-.397,z+.184),away=height(x+.397,z-.184)
    const slope=away-toward,crest=clamp((2*h-toward-away)*1.38,-1,1)
    const sun=smooth(-.61,.64,slope+.18*crest)
    const rock=blend([38,59,87],[166,155,139],sun)
    const snowline=h+.32*crest-.36*Math.abs(slope)-.33*wet
    const snow=smooth(.97,1.74,snowline)
    const alpine=blend(rock,blend([99,144,193],[251,247,227],sun),snow)
    const shade=clamp(.94+.22*crest+.16*wet,.63,1.04)
    c=blend(c,[alpine[0]*shade,alpine[1]*shade,alpine[2]*shade],smooth(.44,.88,h+wet*.045))
  }
  return c
}

// All hexes have the same topology. Keep split edges for the border shader,
// but only evaluate height and color once for each distinct sample.
function hexTemplate(n:number) {
  const vertices:{u:number;v:number;source:number;side:number;inset:number}[]=[]
  const triangles:number[]=[]
  const corners=Array.from({length:6},(_,i)=>{
    const a=(i/3-1/6)*Math.PI
    return [Math.cos(a)/Math.sqrt(3),Math.sin(a)/Math.sqrt(3)]
  })
  const samples=new Map<number,number>()
  for(let side=0;side<6;side++){
    const a=corners[side],b=corners[(side+1)%6],start=vertices.length
    for(let r=0;r<=n;r++)for(let k=0;k<=r;k++){
      const u=(a[0]*(r-k)+b[0]*k)/n,v=(a[1]*(r-k)+b[1]*k)/n
      const key=Math.round(100*u)*1000+Math.round(100*v)
      const source=samples.get(key)??-1
      if(source<0)samples.set(key,vertices.length)
      vertices.push({u,v,source,side,inset:(n-r)/2/n})
      if(r===n)continue
      const t=start+r*(r+1)/2+k
      triangles.push(t,t+r+2,t+r+1)
      if(k<r)triangles.push(t,t+1,t+r+2)
    }
  }
  return {n,vertices,triangles:new Uint16Array(triangles)}
}
const closeUp=hexTemplate(5),overview=hexTemplate(2)

export function buildTerrain(id:number,sites:Site[],paths:Road[]):TerrainData {
  // Negative IDs are the permanent low-detail coastline, in 5-row strips.
  const far=id<0
  const patch=far?{col:0,row:(-id-1)*patchRows}:patches[id]
  const {n,vertices,triangles:pattern}=far?overview:closeUp
  const cells:number[]=[]
  const lowX=patch.col===0?-2:patch.col, lowZ=patch.row===0?-3:patch.row
  const highX=far?columns:patch.col+patchWidth,highZ=patch.row+patchRows
  for(let row=lowZ;row<highZ+(highZ===rows?2:0);row++)for(let col=lowX;col<highX+(highX===columns?2:0);col++){
    const index=row<0||col<0||row>=rows||col>=columns?-1:gridIndex[row*columns+col]
    if(index<0){
      let coastal=false
      for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)
        if(col+k>=0&&col+k<columns&&gridIndex[(row+j)*columns+col+k]>=0)coastal=true
      if(!coastal)continue
    }
    cells.push(index,col+1+(row&1)*.5,north+row*rowStep)
  }
  // Write directly into transferable buffers. In particular, the overview
  // no longer allocates and copies four expanding JS arrays per strip.
  const count=cells.length/3*vertices.length
  const positions=new Float32Array(3*count),colors=new Uint8Array(3*count)
  const sides=new Float32Array(4*count),triangles=new Uint16Array(cells.length/3*pattern.length)
  // Adjacent hexes share their edge samples, even though they require
  // distinct IDs. The lattice step is 1/(2n) horizontally and rowStep/(3n)
  // vertically. Include the two extra cells of coastal padding on each axis.
  const stride=(highX-lowX+4)*2*n
  const samples=new Uint16Array(stride*(highZ-lowZ+5)*3*n)
  let addr=0,face=0
  for(let i=0;i<cells.length;i+=3){
    const index=cells[i],cx=cells[i+1],cz=cells[i+2],start=addr
    for(const {u,v,source,side,inset} of vertices){
      const x=cx+u,z=cz+v,p=3*addr,q=4*addr
      let h:number
      let src=start+source
      if(source<0){
        const key=Math.round((x-lowX)*2*n)+stride*Math.round(((z-north)/rowStep-lowZ+1)*3*n)
        src=samples[key]-1
        if(src<0)samples[key]=addr+1
      }
      if(src<0){
        h=height(x,z)
        const rgb=paint(x,z,h)
        // Near-white snow can exceed 255 on a sunlit peak. Saturate
        // each channel before the byte conversion would wrap it to blue.
        colors[p]=Math.min(255,rgb[0])
        colors[p+1]=Math.min(255,rgb[1])
        colors[p+2]=Math.min(255,rgb[2])
      }else{
        h=sides[4*src+3]
        colors[p]=colors[3*src]
        colors[p+1]=colors[3*src+1]
        colors[p+2]=colors[3*src+2]
      }
      positions[p]=x
      positions[p+1]=Math.max(0,h)
      positions[p+2]=z
      sides[q]=index
      sides[q+1]=side
      sides[q+2]=inset
      sides[q+3]=h
      addr++
    }
    for(let j=0;j<pattern.length;j++)triangles[face++]=start+pattern[j]
  }
  return {id,cover:far?new Uint8Array(2):cover(id,sites,paths),positions,colors,sides,triangles}
}
