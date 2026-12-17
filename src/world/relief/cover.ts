import { roll } from '../atlas.ts'
import { locations, patches, villages } from './land.ts'

// The roads connect the closest capitals across each valley. A second
// channel stores baked contact shadows, so neither needs a draw call.
export const coverSize=256
const trails=locations.flatMap((p,i)=>locations.flatMap((q,j)=>{
  const length=Math.hypot(p.x-q.x,p.z-q.z)
  if(i>=j || length>5.38)return []
  const bend=(roll(i,j)-.5)*.88
  return [{p,q,length,bend}]
}))

export function cover(id:number,forest:number[],stones:number[]) {
  const p=patches[id],n=coverSize
  const tex=new Uint8Array(n*n*2)
  const stamp=(x:number,z:number,r:number,opacity:number,channel=0)=>{
    const cx=(x-p.x+4)*n/8-.5,cy=(z-p.z+4)*n/8-.5,size=r*n/8
    const endX=Math.min(n-1,cx+size), endY=Math.min(n-1,cy+size)
    for(let j=Math.max(0,Math.floor(cy-size));j<=endY;j++)
      for(let i=Math.max(0,Math.floor(cx-size));i<=endX;i++){
        const d=1-((i-cx)**2+(j-cy)**2)/(size*size)
        const k=(j*n+i)*2+channel
        if(d>0)tex[k]=Math.max(tex[k],Math.min(240,d*opacity))
      }
  }
  for(const objects of [forest,stones])for(let i=0;i<objects.length;i+=6){
    const x=objects[i],z=objects[i+2],size=objects[i+3]
    stamp(x,z,size*.58,153)
    stamp(x+size*.28,z+size*.19,size*.49,178)
    stamp(x+size*.53,z+size*.36,size*.36,128)
  }
  for(const {x,z} of locations){
    if(Math.abs(x-p.x)>5 || Math.abs(z-p.z)>5)continue
    stamp(x,z,.69,306)
    stamp(x+.21,z+.2,.77,255)
    stamp(x+.47,z+.34,.55,177)
  }
  for(const {x,z,size} of villages){
    if(Math.abs(x-p.x)>4 || Math.abs(z-p.z)>4)continue
    stamp(x+.05*size,z+.035*size,.155*size,213)
    stamp(x+.21*size,z+.103*size,.121*size,189)
    stamp(x-.075*size,z+.18*size,.104*size,182)
  }
  for(const {p:a,q:b,length,bend} of trails){
    if(Math.abs((a.x+b.x)*.5-p.x)>7 || Math.abs((a.z+b.z)*.5-p.z)>7)continue
    const dx=b.x-a.x,dz=b.z-a.z
    for(let i=0;i<length*48;i++){
      const t=i/(length*48)
      const offset=(bend*Math.sin(t*6.28)+.095*Math.sin(t*15.71))/length
      stamp(a.x+t*dx+dz*offset,a.z+t*dz-dx*offset,.05,310,1)
    }
  }
  return tex
}
