import { DataTexture, LinearFilter, LinearMipMapLinearFilter, RedFormat, RGFormat, RepeatWrapping, ShaderMaterial } from 'three'
import { realms, worldCells, type Territory } from '../../map.ts'
import { roll } from '../atlas.ts'
import { patches, type TerrainData } from './land.ts'
import { coverSize } from './cover.ts'
import type { RaidMark } from '../../ui.ts'

// A small shared texture stores one boundary bit per edge, the colors, and
// the raid state. An ownership update never invalidates terrain geometry.
export function heraldry() {
  const count=worldCells.length
  const pixels=new Uint8Array(count*8)
  const texture=new DataTexture(pixels,count,2)
  function write(territory:Territory,major:number[],marks:Map<string,RaidMark>,won:string[]) {
    pixels.fill(0)
    const color=(at:number,value:string)=>{
      const c=parseInt(value.slice(1),16)
      pixels[at]=c>>16
      pixels[at+1]=c>>8&255
      pixels[at+2]=c&255
    }
    worldCells.forEach(({id,neighbors},i)=>{
      const owner=territory[id]
      if(owner===undefined)return
      const c=realms[owner]
      color(i*4,c.color)
      color((i+count)*4,c.fill)
      let border=0
      neighbors.forEach((other,k)=>{if(territory[other]!==owner)border|=1<<k})
      pixels[i*4+3]=border
      const turn=won.indexOf(id)
      pixels[(i+count)*4+3]=turn>=0 ? 5+turn : marks.get(id)==='risk'?4:marks.has(id)?3:major.includes(owner)?2:1
    })
    texture.needsUpdate=true
  }
  return {texture,write}
}

function grain() {
  const bytes=Uint8Array.from({length:256*256},(_,i)=>roll(i,21)*255)
  const texture=new DataTexture(bytes,256,256,RedFormat)
  texture.magFilter=LinearFilter
  texture.minFilter=LinearMipMapLinearFilter
  texture.generateMipmaps=true
  texture.wrapS=texture.wrapT=RepeatWrapping
  texture.needsUpdate=true
  return texture
}

function cover(data:TerrainData){
  const texture=new DataTexture(data.cover,coverSize,coverSize,RGFormat)
  texture.minFilter=LinearMipMapLinearFilter
  texture.magFilter=LinearFilter
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}

const vertex=`
  attribute vec4 cell;
  attribute vec3 base;
  uniform sampler2D political;
  uniform float hover;
  varying vec3 pos, pigment, tint, trim;
  varying vec4 edge;
  varying vec2 uvLand;
  uniform vec2 center;
  void main() {
    pos=position;
    pigment=base;
    uvLand=(position.xz-center)*.125+.5;
    int id=int(cell.x);
    vec4 a=texelFetch(political,ivec2(max(0,id),0),0);
    vec4 b=texelFetch(political,ivec2(max(0,id),1),0);
    float border=float((int(a.a*255.+.5)>>int(cell.y))&1);
    float role=floor(b.a*255.+.5);
    edge=vec4(cell.z, id<0?-1.:border, cell.w, id<0?-1.:role);
    tint=b.rgb;
    trim=a.rgb;
    if(id>=0 && abs(cell.x-hover)<.1) pigment+=vec3(.18,.175,.14);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`
const fragment=`
  uniform sampler2D detail, shade;
  uniform float grid, scale, seconds;
  varying vec3 pos, pigment, tint, trim;
  varying vec4 edge;
  varying vec2 uvLand;
  void main(){
    vec3 normal=normalize(cross(dFdx(pos),dFdy(pos)));
    float lit=dot(normal,vec3(-.53,.71,-.46));
    float closeup=smoothstep(22.,62.,scale);
    float grain=texture2D(detail,pos.xz*vec2(.24,.28)).r-.5;
    float cloud=texture2D(detail,pos.xz*.035).r-.5;
    vec2 cover=texture2D(shade,uvLand).rg;
    vec3 color=pigment*(.54+.62*lit+grain*.17+cloud*.12);
    color+=vec3(.039,.064,.092)*(1.-lit);
    float water=1.-smoothstep(-.018,.026,edge.z);
    float foam=1.-smoothstep(.0,.02,abs(edge.z+.018+grain*.02));
    float ribbon=texture2D(detail,pos.xz*vec2(.07,.35)).r;
    color=mix(color,pigment*(.94+cloud*.16+ribbon*.15)+vec3(.29,.39,.4)*smoothstep(.815,1.,ribbon),water);
    color+=foam*vec3(.23,.24,.21);
    float road=cover.g*closeup*smoothstep(.05,.11,edge.z)*(1.-smoothstep(.32,.48,edge.z));
    color=mix(color,vec3(.83,.686,.43)*(.66+lit*.38+grain*.18),road*.76);
    float role=edge.w;
    float px=edge.x*scale;
    float edgeAA=max(.57,fwidth(px)*.63);
    if(role>0.5) {
      float major=step(1.5,role);
      vec3 wash=tint*.84+trim*.16;
      float opacity=(.26+.16*major)*(1.-.68*water);
      color=mix(color,wash*(.64+.55*lit+grain*.14),opacity);
      if(edge.y>.5) {
        float thickness=(1.04+.88*major)*(.95+.34*closeup);
        float fade=1.-smoothstep(0.,.16,edge.x);
        color=mix(color,trim,.21*fade);
        color=mix(color,vec3(.035,.084,.09),1.-smoothstep(thickness+.7-edgeAA,thickness+.7+edgeAA,px));
        color=mix(color,trim,1.-smoothstep(thickness-edgeAA,thickness+edgeAA,px));
      }
      if(role>2.5 && role<4.5){
        vec3 flag=vec3(1.,.805,.398);
        color=mix(color,vec3(.039,.094,.119),.36);
        float inset=abs(edge.x-.078)*scale;
        color=mix(color,vec3(.06,.05,.025),1.-smoothstep(.8,2.5,inset));
        color=mix(color,flag,1.-smoothstep(.46,1.57,inset));
      }
      if(role>4.5){
        float t=clamp((seconds-.16*(role-5.))*.72,0.,1.);
        color=mix(color,mix(vec3(1.,.97,.73),trim,t),(1.-t)*.89);
      }
    }
    if(role>=-.01 && edge.y<.5) {
      float line=(1.-smoothstep(.0,1.15,px))*grid*closeup;
      color=mix(color,vec3(.92,.94,.83),line*.42*(1.-water*.66));
    }
    color*=1.-cover.r*.57;
    gl_FragColor=vec4(color,1.);
  }`

export function surfaces(){
  const state=heraldry()
  const shared={political:{value:state.texture},detail:{value:grain()},grid:{value:1},scale:{value:50},
    seconds:{value:10},hover:{value:-1}}
  return {
    ...shared,write:state.write,
    patch(data:TerrainData){
      const {x,z}=patches[data.id]
      return new ShaderMaterial({
        uniforms:{...shared,shade:{value:cover(data)},center:{value:[x,z]}},
        vertexShader:vertex,fragmentShader:fragment,
      })
    },
  }
}
