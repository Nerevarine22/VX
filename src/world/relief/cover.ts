import { patches } from './land.ts'
import type { Road, Site } from './scenery.ts'

// Red stores afternoon shadows, green stores cart tracks. Only settled
// areas need two more channels for field coverage and furrow color.
export const coverSize=256
export function cover(id:number,sites:Site[],roads:Road[]) {
  const p=patches[id],n=coverSize
  const farms=sites.filter(s=>(s.kind==='houses'||s.kind==='wheel')&&Math.abs(s.x-p.x)<5.3&&Math.abs(s.z-p.z)<5.3)
  const stride=farms.length?4:2
  const tex=new Uint8Array(n*n*stride)
  // Stamp the same smallholdings on both sides of a patch seam. The
  // furrows are baked here, so distant fields filter into a single wash.
  for(const {x,z,kind} of farms){
    const turn=Math.sin(x*17+z*7),angle=.29+.58*turn
    const c=Math.cos(angle),s=Math.sin(angle)
    const cx=(x-p.x+4)*n/8-.5,cy=(z-p.z+4)*n/8-.5
    const radius=1.2*n/8
    for(let j=Math.max(0,Math.floor(cy-radius));j<=Math.min(n-1,cy+radius);j++)
    for(let i=Math.max(0,Math.floor(cx-radius));i<=Math.min(n-1,cx+radius);i++){
      const dx=(i-cx)*8/n,dz=(j-cy)*8/n
      const u=c*dx+s*dz,v=c*dz-s*dx
      const left=u<-.06
      const outer=v>-.16
      if(outer&&left&&kind!=='wheel')continue
      const a=Math.abs(u-(left?-.366:.287))-(left?.274:.324)
      const b=Math.abs(v-(outer?.067:left?-.43:-.37))-(outer?.186:left?.256:.19)
      const border=Math.max(a,b,(a+b+.061)*.707)
      if(border>.036||dx*dx+dz*dz<.055)continue
      const k=(j*n+i)*stride
      tex[k+2]=255*Math.min(1,(.036-border)*19)
      tex[k+3]=border>-.009?8:
        (left!==outer?127:204)+turn*16+31*Math.cos((left?u:v)*60)
    }
  }
  function stamp(x:number,z:number,r:number,opacity:number,channel=0,hardness=1,aspect=1){
    const cx=(x-p.x+4)*n/8-.5,cy=(z-p.z+4)*n/8-.5,size=r*n/8
    const endX=Math.min(n-1,cx+size),endY=Math.min(n-1,cy+size*aspect)
    const sx=1/(size*size),sy=sx/(aspect*aspect)
    for(let j=Math.max(0,Math.floor(cy-size*aspect));j<=endY;j++){
      const row=1-(j-cy)**2*sy
      for(let i=Math.max(0,Math.floor(cx-size));i<=endX;i++){
        const d=row-(i-cx)**2*sx
        const k=(j*n+i)*stride+channel
        if(d>0)tex[k]=Math.max(tex[k],opacity*Math.min(1,d*hardness))
      }
    }
  }
  for(const {x,z,kind,size:s} of sites){
    if(Math.abs(x-p.x)>5.9 || Math.abs(z-p.z)>5.4)continue
    const cast=(h:number,r:number,opacity=205)=>stamp(x+h*s*.84,z-h*s*.39,r*s,opacity,0,3.6,.92)
    switch(kind){
      case 'round':case 'square':
        stamp(x,z,1.14,255,0,1.86,.99)
        cast(.46,.746)
        cast(.84,.56)
        cast(1.15,.356)
        cast(1.39,.196)
        break
      case 'pine':case 'oak':{
        const wide=kind==='oak'
        stamp(x,z,.535*s,196,0,1.45)
        cast(.16,.283)
        cast(.36,wide?.302:.269)
        cast(.58,wide?.273:.216)
        cast(.776,wide?.199:.159)
        if(wide){
          stamp(x+.386*s,z-.398*s,.151*s,211,0,3)
          stamp(x+.526*s,z-.06*s,.162*s,211,0,3)
        }else{cast(.933,.112);cast(1.082,.066)}
        break
      }
      case 'grove':stamp(x,z,.424*s,219,0,1.6);cast(.31,.241);cast(.46,.119);break
      case 'fence':stamp(x+.061,z-.038,.394*s,132,0,1,.36);break
      case 'bridge':
        stamp(x+.091,z-.095,.649,158,0,2,.41)
        for(const side of [-1,1])stamp(x+.44*side,z,.188,218,0,2.3,1.48)
        break
      case 'sail':stamp(x+.03,z,.31,113,0,2,.46);break
      case 'wheel':case 'tower':cast(.53,.183);cast(.72,.181);cast(.339,.204)
        cast(kind==='tower'?.987:.866,.132)
        stamp(x,z,.359,231);break
      case 'stag':stamp(x+.076,z-.04,.227*s,154,0,1.5,.62);break
      case 'stone':cast(.107,.171,93);break
      case 'houses':
        stamp(x,z,.425*s,183,0,1.55,.87)
        stamp(x+.19*s,z-.144*s,.209*s,224,0,3.1,.88)
        stamp(x+.331*s,z+.119*s,.156*s,208,0,3.1)
        stamp(x-.112*s,z+.046*s,.138*s,208,0,3.1)
        break
    }
  }
  // One continuous falloff encodes distance from a trail. The material
  // resolves the ruts after filtering, even on diagonals and tight bends.
  for(const {x,z} of roads){
    if(Math.abs(x-p.x)>4.2 || Math.abs(z-p.z)>4.2)continue
    stamp(x,z,.139,255,1)
  }
  return tex
}
