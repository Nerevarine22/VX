import { DataTexture, LinearFilter, LinearMipMapLinearFilter, CanvasTexture, RGFormat, RepeatWrapping, ShaderMaterial } from 'three'
import { roster as realms } from '../roster.ts'
import { worldCells, type Territory } from '../../map.ts'
import { roll } from '../atlas.ts'
import { patches, type TerrainData } from './land.ts'
import { coverSize } from './cover.ts'
import type { RaidMark } from '../../ui.ts'
import type { SitePlan } from '../settlement.ts'

// A small shared texture stores one boundary bit per edge, the colors, and
// the raid state. An ownership update never invalidates terrain geometry.
export function heraldry() {
  // Keep both planes inside WebGL 2's minimum texture width, even on phones.
  const width=1024,rows=Math.ceil(worldCells.length/width),count=width*rows
  const pixels=new Uint8Array(count*8)
  const texture=new DataTexture(pixels,width,rows*2)
  function write(territory:Territory,major:number[],marks:Map<string,RaidMark>,won:string[],site?:SitePlan|null,captured=new Set<string>()) {
    pixels.fill(0)
    const parcel=site&&new Set(site.cells)
    const previous=site&&new Set(site.previous)
    const color=(at:number,value:string)=>{
      const c=parseInt(value.slice(1),16)
      pixels[at]=c>>16
      pixels[at+1]=c>>8&255
      pixels[at+2]=c&255
    }
    worldCells.forEach(({id,neighbors},i)=>{
      const owner=territory[id]
      if(site!==undefined){
        // Roles 8–12: empty, occupied, parcel, capital, land to release.
        if(parcel?.has(id)){
          pixels[(i+count)*4+3]=site?.castle.home===id?11:10
          neighbors.forEach((other,k)=>{if(!parcel.has(other))pixels[i*4+3]|=1<<k})
        }else pixels[(i+count)*4+3]=previous?.has(id)?12:owner===undefined?8:9
        return
      }
      if(owner===undefined)return
      const c=realms[owner]
      color(i*4,c.color)
      color((i+count)*4,c.fill)
      let border=0
      neighbors.forEach((other,k)=>{if(territory[other]!==owner)border|=1<<k})
      pixels[i*4+3]=border|(captured.has(id)?64:0)
      const turn=won.indexOf(id)
      pixels[(i+count)*4+3]=turn>=0 ? 5+turn : marks.get(id)==='risk'?4:marks.has(id)?3:major.includes(owner)?2:1
    })
    texture.needsUpdate=true
  }
  return {texture,write}
}

// A small seamless brush sheet. Its channels carry grass marks, broken
// washes, and ripples. All three are sampled together in the terrain pass.
function grain(){
  const n=384
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=n
  const c=canvas.getContext('2d')!
  let i=0
  const u=()=>roll(++i,71)
  c.fillStyle='#808000'
  c.fillRect(0,0,n,n)
  function mark(x:number,z:number,w:number,h:number,a:number,color:string){
    c.fillStyle=color
    const pad=Math.max(w,h)
    for(let dx=x+pad>n?-n:0;dx<=(x<pad?n:0);dx+=n)for(let dz=z+pad>n?-n:0;dz<=(z<pad?n:0);dz+=n){
      c.beginPath()
      c.ellipse(x+dx,z+dz,w,h,a,0,Math.PI*2)
      c.fill()
    }
  }
  for(let k=0;k<1170;k++){
    mark(n*u(),n*u(),4+u()*30,1+u()*9,-.41+u()*.22,u()>.52?'#7fff001f':'#7f000021')
  }
  for(let k=0;k<5300;k++){
    mark(n*u(),n*u(),.5+u()*3.5,.33+u()*.69,u()*.45-.66,u()>.5?'#ff800078':'#00800065')
  }
  for(let k=0;k<66;k++){
    const x=u()*n,z=u()*n
    mark(x+2,z+1,4,1,-.2,'#007000ba')
    for(const d of [-1,0,1])mark(x+d*2,z-1,1,1.7+u()*2,d*.46,d?'#005100e4':'#ff9e00')
  }
  for(let k=0;k<167;k++){
    mark(n*u(),n*u(),1+u()*9,.44+u()*.63,-.082+u()*.13,k%3?'#807fff7b':'#807fff')
  }
  const texture=new CanvasTexture(canvas)
  texture.wrapS=texture.wrapT=RepeatWrapping
  return texture
}

function cover(data:TerrainData){
  const size=data.id<0?1:coverSize
  const texture=new DataTexture(data.cover,size,size,RGFormat)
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
  varying float taken;
  varying vec2 uvLand;
  uniform vec2 center;
  void main() {
    pos=position;
    pigment=base;
    uvLand=(position.xz-center)*.125+.5;
    int id=int(cell.x);
    ivec2 dim=textureSize(political,0);
    ivec2 coord=ivec2(max(0,id)%dim.x,max(0,id)/dim.x);
    vec4 a=texelFetch(political,coord,0);
    vec4 b=texelFetch(political,coord+ivec2(0,dim.y/2),0);
    taken=float((int(a.a*255.+.5)>>6)&1);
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
  varying float taken;
  varying vec2 uvLand;
  void main(){
    vec3 normal=normalize(cross(dFdx(pos),dFdy(pos)));
    float lit=dot(normal,vec3(-.616,.734,.286));
    float closeup=smoothstep(18.,55.,scale);
    float atlas=1.-smoothstep(4.,15.,scale);
    vec3 detailRGB=texture2D(detail,pos.xz*.247).rgb;
    float grain=detailRGB.r-.5;
    float cloud=detailRGB.g-.5;
    vec2 cover=texture2D(shade,uvLand).rg;
    float water=1.-smoothstep(-.018,.023,edge.z);
    float shore=1.-smoothstep(.001,.023,abs(edge.z+.023+grain*.042));
    float relief=clamp(.76+.359*lit,.44,1.116);
    vec3 color=pigment*vec3(1.017,1.005,.933)*(relief+grain*.323+cloud*.324);
    color+=vec3(.022,.043,.073)*(1.-lit);
    float deep=1.-smoothstep(-.647,-.385,edge.z);
    vec3 ripples=pigment+((.086*cloud)+.357*detailRGB.b)*(1.-deep);
    color=mix(color,ripples,water);
    color+=shore*vec3(.32,.297,.223);
    // Broaden the shallow shelf just enough to read at atlas scale.
    color+=vec3(.038,.119,.105)*water*(1.-closeup)*(1.-smoothstep(.07,.38,-edge.z));
    color=mix(color,vec3(.424,.367,.227),.52*(1.-smoothstep(.003,.043,abs(edge.z-.073+grain*.024))));
    float road=cover.g*smoothstep(.05,.152,edge.z)*(1.-smoothstep(.38,.65,edge.z));
    vec3 dirt=mix(vec3(.727,.567,.321),vec3(.982,.846,.585),cover.g);
    color=mix(color,dirt*(relief+grain*.27),smoothstep(.091,.858,road+grain*.228));
    color=mix(color,color*vec3(.503,.612,.734)+vec3(.012,.027,.042),cover.r);
    if(edge.w<0.){
      color=mix(color,vec3(.102,.2353,.28235),smoothstep(.12,.51,-edge.z));
      gl_FragColor=vec4(color,1.);
      return;
    }
    float role=edge.w;
    float px=edge.x*scale;
    float edgeAA=max(.48,fwidth(px)*.61);
    if(role>7.5){
      bool open=role<8.5, held=role>8.5&&role<9.5;
      bool capital=role>10.5&&role<11.5, leaving=role>11.5;
      vec3 ink=leaving?vec3(.98,.46,.31):capital?vec3(1.,.97,.74):vec3(.42,1.,.85);
      if(held)color=color*.51+vec3(.015,.025,.042);
      else color=mix(color,leaving?vec3(.66,.21,.11):vec3(.025,.566,.463),open?.21:.63);
      float rim=1.-smoothstep(0.,held?.65:open?1.35:2.2,px);
      color=mix(color,ink,rim*(held?.18:1.));
      if(edge.y>.5){
        float width=mix(.9,2.,closeup);
        color=mix(color,vec3(.018,.15,.138),1.-smoothstep(width,width+1.65,px));
        color=mix(color,vec3(.96,1.,.888),1.-smoothstep(width-edgeAA,width+edgeAA,px));
      }
      gl_FragColor=vec4(color,1.);
      return;
    }
    if(role>0.5 && grid>.5) {
      float major=step(1.5,role);
      // Keep the underlying forms and cast shadows visible through the dye.
      float luma=dot(color,vec3(.28,.58,.14));
      vec3 wash=mix(tint,trim,.21)*(.36+luma*1.05);
      float opacity=mix(.54,.24,closeup)+.11*atlas+major*(.17+.08*closeup);
      color=mix(color,wash,opacity*(1.-.65*water));
      if(taken>.5){
        float stripe=.5+.5*cos((pos.x-pos.z)*49.);
        color=mix(color,trim,.13+.21*closeup*smoothstep(.58,.75,stripe));
      }
      if(edge.y>.5) {
        float thickness=mix(.56,1.46,closeup)+major*mix(.51,1.36,closeup);
        float fade=1.-smoothstep(0.,.134,edge.x);
        color=mix(color,tint,.29*fade);
        vec3 ink=mix(tint*.83,trim,.31+.61*major);
        color=mix(color,vec3(.038,.07,.074),(.87-.46*atlas)*(1.-smoothstep(thickness+.78-edgeAA,thickness+1.+edgeAA,px)));
        color=mix(color,ink,1.-smoothstep(thickness-edgeAA,thickness+edgeAA,px));
        color=mix(color,vec3(.04,.06,.05),major*.76*(1.-smoothstep(0.,1.18,px)));
      }
      if(role>2.5 && role<4.5){
        vec3 flag=role<3.5?vec3(1.,.851,.438):vec3(.739,1.,.92);
        vec3 stake=role<3.5?vec3(.977,.624,.174):vec3(.034,.577,.535);
        color=mix(color,stake,.358);
        float inset=abs(edge.x-.054)*scale;
        color=mix(color,vec3(.13,.126,.095),1.-smoothstep(1.,2.41,inset));
        color=mix(color,flag,1.-smoothstep(.41,1.59,inset));
      }
    }
    if(role>4.5){
      float t=clamp((seconds-.16*(role-5.))*.72,0.,1.);
      color=mix(color,mix(vec3(1.,.97,.73),trim,t),(1.-t)*.89);
    }
    if(role>=-.01 && edge.y<.5) {
      float line=(1.-smoothstep(.0,1.06,px))*grid*closeup;
      color=mix(color,vec3(.985,.948,.831),line*.29*(1.-water*.64));
    }
    gl_FragColor=vec4(color,1.);
  }`

export function surfaces(){
  const state=heraldry()
  const shared={political:{value:state.texture},detail:{value:grain()},grid:{value:1},scale:{value:50},
    seconds:{value:10},hover:{value:-1}}
  return {
    ...shared,write:state.write,
    patch(data:TerrainData){
      const {x,z}=patches[data.id]??{x:0,z:0}
      return new ShaderMaterial({
        uniforms:{...shared,shade:{value:cover(data)},center:{value:[x,z]}},
        vertexShader:vertex,fragmentShader:fragment,
      })
    },
  }
}
