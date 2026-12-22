import { DataTexture, LinearFilter, LinearMipMapLinearFilter, CanvasTexture, Mesh, PlaneGeometry, RedFormat, RGBAFormat, RGFormat, RepeatWrapping, ShaderMaterial } from 'three'
import { roster as realms } from '../roster.ts'
import { byId, PITCH, worldCells, type Territory } from '../../map.ts'
import { roll } from '../atlas.ts'
import { patches, type TerrainData } from './land.ts'
import { coverSize } from './cover.ts'
import { materials, type Paints } from './paint.ts'
import { daylight, sky } from './daylight.ts'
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
      pixels[(i+count)*4+3]=turn>=0 ? 5+turn%3 : marks.get(id)==='risk'?4:marks.has(id)?3:major.includes(owner)?2:1
    })
    texture.needsUpdate=true
  }
  return {texture,write}
}

// A small seamless brush sheet. Its channels carry grass marks, broken
// washes, and ripples. All three are sampled together in the terrain pass.
function grain(){
  const n=512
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
  for(let k=0;k<1920;k++){
    mark(n*u(),n*u(),4+u()*30,1+u()*9,-.41+u()*.22,u()>.52?'#7fff001f':'#7f000021')
  }
  for(let k=0;k<8500;k++){
    mark(n*u(),n*u(),.5+u()*3.5,.33+u()*.69,u()*.45-.66,u()>.5?'#ff800078':'#00800065')
  }
  for(let k=0;k<166;k++){
    const x=u()*n,z=u()*n
    mark(x+2,z+1,4,1,-.2,'#007000ba')
    for(const d of [-1,0,1])mark(x+d*2,z-1,1,1.7+u()*2,d*.46,d?'#005100e4':'#ff9e00')
  }
  for(let k=0;k<168;k++){
    const x=n*u(),z=n*u(),w=2+u()*8
    mark(x,z,w,.57+u()*.59,-.067,'#807fffca')
    mark(x+w*.87,z-2.6,w*.6,.76,-.08,'#807fffb0')
    mark(x-w,z+3.1,w*.35,.65,-.057,'#807fff')
  }
  // Grouped flecks catch light along the tufts without alpha sprites.
  for(let j=0;j<59;j++){
    const a=n*u(),b=n*u()
    for(let k=0;k<9;k++){
      const x=a+(u()-.5)*31,y=b+(u()-.5)*17
      mark(x+1,y+1.3,2.4,1.2,-.47,'#00350099')
      mark(x,y,.86+u(),.5+u(),-.6,j%4?'#ffb800':'#ff4000')
    }
  }
  const texture=new CanvasTexture(canvas)
  texture.wrapS=texture.wrapT=RepeatWrapping
  return texture
}

function cover(data:TerrainData){
  const size=data.id<0?1:coverSize
  const texture=new DataTexture(data.cover,size,size,data.cover.length===size*size*4?RGBAFormat:RGFormat)
  texture.minFilter=LinearMipMapLinearFilter
  texture.magFilter=LinearFilter
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}

// Distance to the nearest coastal hex in quarters of a map unit. The
// padding is wider than the shelf, so clamping gives deep sea on all sides.
const shelfWidth=512,shelfHeight=384,padding=12,resolution=4
export function coastalShelf(){
  const pixels=new Uint8Array(shelfWidth*shelfHeight).fill(255)
  const reach=8*resolution
  for(const cell of worldCells){
    if(cell.neighbors.every(id=>byId[id]))continue
    const x=(cell.x/PITCH+padding)*resolution-.5,z=(cell.y/PITCH+padding)*resolution-.5
    for(let j=Math.ceil(z-reach);j<=z+reach;j++)for(let i=Math.ceil(x-reach);i<=x+reach;i++){
      const k=j*shelfWidth+i
      const d=Math.sqrt((i-x)**2+(j-z)**2)
      pixels[k]=Math.min(pixels[k],Math.round(255*d/reach))
    }
  }
  const texture=new DataTexture(pixels,shelfWidth,shelfHeight,RedFormat)
  texture.minFilter=texture.magFilter=LinearFilter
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
// The last ring of coast and the open sea use the same water pigment.
// All textures are anchored to the map, including the distant swells.
export const waterLight=`
  ${daylight}
  uniform bool cacheView;
  uniform sampler2D shelfMap;
  varying vec3 pos;
  // Cache alpha 1 is opaque scenery, .5 is ground and smaller values
  // store the strength of the current out to the shoreline.
  vec4 finish(vec3 ink,float wet){
    if(cacheView)return vec4(ink,.5-.5*wet);
    return vec4(daylight(ink,pos,wet),1.);
  }
  float borderDistance(){
    vec2 st=(pos.xz+${padding}.)*${resolution}./vec2(textureSize(shelfMap,0));
    return texture2D(shelfMap,st).r*8.;
  }
  // Shared pigment across the irregular overlap of the two terrain meshes.
  vec3 pasture(vec3 brush,vec2 wash) {
    vec3 meadow=mix(vec3(.184,.298,.241),vec3(.511,.478,.295),
      smoothstep(-.19,.23,wash.r+.56*wash.g+.36*(brush.g-.5)));
    return meadow*(.97+.62*(brush.r-.5)+.65*(brush.g-.5)+.68*wash.g+.4*brush.b);
  }
  vec3 offshore(vec3 brush){
    vec2 uv=pos.xz*vec2(.027,.062);
    float swell=texture2D(sky,uv).r-.5;
    float crest=texture2D(detail,uv*vec2(2.,3.)).b;
    float d=max(0.,borderDistance()-.53+.41*swell+.085*(brush.g-.5));
    vec3 sea=mix(vec3(.037,.134,.223),vec3(.079,.221,.329),1.-smoothstep(.6,7.8,d));
    sea=mix(sea,vec3(.123,.393,.477),1.-smoothstep(0.,1.83,d));
    float band=abs(fract(d*1.63+.16*swell)-.5);
    float tide=texture2D(sky,pos.xz*vec2(.081,.195)).r-.5;
    float coast=1.-smoothstep(.19,2.7,d);
    sea+=coast*vec3(.15,.28,.25)*(tide+.12*brush.r);
    float chart=1.-smoothstep(10.,26.,scale);
    float channel=d+.43*tide+.18*swell;
    float contour=abs(fract(channel*.64+.144)-.5);
    float shoals=(1.-smoothstep(.016,.052,contour))*(1.-smoothstep(2.7,5.8,d));
    sea+=chart*vec3(.31,.56,.61)*(.22*shoals+.13*tide);
    sea=mix(sea,vec3(.031,.108,.178),smoothstep(4.,8.,d)*.39);
    float lace=(1.-smoothstep(.012,.115,band))*(1.-smoothstep(.28,2.46,d));
    return sea+vec3(.085,.159,.18)*swell
      +vec3(.62,.92,.94)*(.14*lace+.063*(brush.g-.5)+.31*brush.b+.19*crest);
  }`

const fragment=`
  ${waterLight}
  ${materials}
  uniform sampler2D shade;
  uniform bool mainland;
  uniform float grid, seconds;
  varying vec3 pigment, tint, trim;
  varying vec4 edge;
  varying float taken;
  varying vec2 uvLand;
  void main(){
    vec3 normal=normalize(cross(dFdx(pos),dFdy(pos)));
    float lit=dot(normal,vec3(-.616,.734,.286));
    float closeup=smoothstep(18.,55.,scale);
    float atlas=1.-smoothstep(4.,15.,scale);
    // Both scales use the same mipmapped brush sheet. Sample in world
    // coordinates so a patch boundary never changes the pattern.
    vec3 brush=texture2D(detail,pos.xz*.239).rgb;
    vec2 washUV=mat2(.076,.051,-.051,.076)*pos.xz;
    vec2 wash=texture2D(detail,washUV).rg-.5;
    float grain=brush.r-.5;
    float cloud=brush.g-.5;
    vec4 cover=texture2D(shade,uvLand);
    float h=edge.z;
    float shoreNoise=grain*.045+cloud*.067+wash.r*.049;
    float shelf=h+shoreNoise;
    float water=1.-smoothstep(-.009,.014,shelf);
    // The broad light on the ridges is baked into the vertex pigment.
    // Keep only a trace of the individual facets, especially in the atlas.
    float rock=smoothstep(.4,.84,h+cloud*.19);
    float terrace=1.-smoothstep(.117,.304,h);
    float bankFace=1.-smoothstep(.67,.94,normal.y);
    float softened=max(.8*terrace,.69*bankFace);
    lit=mix(lit,.706,mix(softened,mix(.88,.773,closeup),rock));
    float sun=clamp(.491+.716*lit,.31,1.19);
    float dapple=clamp(1.+.72*wash.g+.23*wash.r,.68,1.2);
    vec3 light=mix(vec3(.6,.78,1.04),vec3(1.097,1.045,.891),smoothstep(.18,.99,lit));
    vec3 color=pigment*light*(sun*dapple+.44*grain+.49*cloud);
    // Small brush strokes stay anchored in the meadow during orbit.
    vec2 tuft=texture2D(detail,pos.xz*.81).rg-.5;
    color+=vec3(.032,.046,.076)*(1.-lit);
    // Break up the snowline and exposed faces using the same two brush reads.
    float crag=rock*(1.-smoothstep(.48,.83,normal.y+wash.g*.67));
    color=mix(color,vec3(.27,.306,.341)*(sun+grain+cloud),crag*mix(.13,.239,closeup));
    color+=vec3(.096,.111,.13)*rock*smoothstep(1.17,1.92,h+cloud)*smoothstep(.48,.88,lit);
    // Sunlit flower heads, warmer on the plain than on exposed rock.
    float meadow=smoothstep(.09,.19,h)*(1.-smoothstep(.43,.64,h));
    color+=vec3(.135,.178,.073)*(tuft.r+.57*tuft.g)*meadow*closeup;
    float blossom=smoothstep(.18,.43,grain)*meadow;
    color+=mix(vec3(.23,.19,.33),vec3(.394,.296,.085),smoothstep(-.24,.09,cloud))*blossom;
    color+=vec3(.094,.055,-.017)*meadow*smoothstep(.011,.17,wash.g+.32*cloud);
    if(cover.b>.01){
      vec3 crop=mix(vec3(.276,.302,.167),vec3(.843,.63,.276),cover.a);
      color=mix(color,crop*(sun*dapple+.49*grain),cover.b*meadow*.89);
    }
    float road=cover.g*smoothstep(.043,.126,h)*(1.-smoothstep(.39,.65,h));
    float wear=road+.32*grain+.24*cloud+.18*wash.r;
    float rut=1.-smoothstep(.02,.145,abs(road-.837+.08*cloud));
    vec3 dirt=mix(vec3(.53,.349,.215),vec3(.985,.835,.562),.5+.3*rut+.81*grain+.53*wash.r);
    color=mix(color,dirt*sun*dapple,smoothstep(.21,.694,wear));
    // Hand-painted wildflowers, fallen rock and the paving between cart
    // tracks. Break up the long repeats with the same low-frequency field
    // on both sides of every chunk boundary.
    float nearby=smoothstep(13.,66.,scale);
    vec3 granite=vec3(.4);
    // At world scale the local material weights are zero. Skip both
    // distortion reads and all four fine material samples on that view.
    if(hasEarth&&scale<36.){
      vec2 ridgeUV=mat2(.102,.031,-.031,.102)*pos.xz;
      vec3 belt=swatch(vec2(0.),ridgeUV);
      vec3 relief=swatch(vec2(1.,0.),pos.xz*.115+pos.y*.043);
      float contrast=mix(tone(belt)-.38,tone(relief)-.37,rock);
      color*=1.+(1.-smoothstep(12.,36.,scale))*(1.26*contrast-.037);
    }
    if(hasEarth&&scale>13.){
      vec2 warp=texture2D(sky,pos.xz*.073).rr+texture2D(sky,pos.zx*.129).rr*.33;
      vec2 field=mat2(.42,.116,-.116,.42)*pos.xz+vec2(.19,-.163)*warp;
      vec3 grass=swatch(vec2(0.),field);
      granite=swatch(vec2(1.,0.),pos.xz*.32+vec2(.12,.3)*pos.y+warp*.092);
      vec3 face=swatch(vec2(1.,0.),vec2(pos.x*.41+pos.z*.293,-.51*pos.y)+warp*.091);
      granite=mix(granite,face,bankFace*max(rock,1.-smoothstep(.11,.24,h))*.83);
      vec3 stones=swatch(vec2(0.,1.),mat2(.61,-.23,.23,.61)*pos.xz+warp*.1);
      float trail=smoothstep(.21,.7,wear);
      float plant=nearby*meadow*(1.-trail)*(1.-cover.b)*(.48+.32*warp.x);
      float fleck=tone(grass)-.398;
      color*=1.+plant*(1.36*fleck-.064);
      color+=plant*(grass-vec3(.419,.418,.173))*vec3(.46,.41,.54);
      color+=plant*vec3(.155,.116,.048)*smoothstep(.16,.32,fleck);
      color=mix(color,(stones*vec3(1.02,.98,.91)+vec3(.086,.064,.051))*sun*dapple,
                nearby*trail*.83);
      color+=vec3(.04,.038,.013)*rut*trail;
      // The harvested furrows follow the worker's plot orientation.
      color*=1.+cover.b*(.41*fleck+.27*grain+.22*cloud)*nearby;
      color*=1.-.11*exp(-22.*abs(wear-.32))*nearby;
      color*=1.+nearby*rock*(tone(granite)-.37)*1.39;
      // Chipped ledges run across a cliff, following the slope. Let snow
      // settle on their upper lips and leave cold fissures in the recesses.
      float relief=tone(granite)-.376;
      float slope=1.-smoothstep(.663,.964,normal.y);
      float vein=fract(pos.y*4.3+pos.x*.604+pos.z*.293+wash.g*1.4+1.35*relief);
      float shelfLight=smoothstep(.68,.979,vein)-.87*(1.-smoothstep(.0,.182,vein));
      float ledge=nearby*rock*(.32+.68*slope);
      color=mix(color,granite*vec3(.81,.91,1.04)*sun,nearby*crag*.46);
      color+=ledge*(vec3(.056,.069,.083)*shelfLight+relief*vec3(.421,.487,.554));
      color+=ledge*vec3(.112,.119,.117)*smoothstep(.885,1.787,h)*smoothstep(.45,.95,shelfLight+lit*.28);
    }
    // A mineral shelf under translucent water, with broken foam over the
    // last few centimetres. Suppress hard triangle normals on the banks.
    float deep=smoothstep(.31,.67,-h);
    float shallow=smoothstep(-.26,.027,shelf+.092*wash.g);
    vec3 river=mix(vec3(.078,.183,.29),vec3(.161,.351,.413),shallow);
    river=mix(river,vec3(.046,.123,.227),deep);
    float surf=(1.-smoothstep(.001,.025,abs(shelf+.019)))*smoothstep(-.2,.16,cloud+wash.g+.036);
    river+=vec3(.283,.189,.125)*smoothstep(-.068,.013,shelf);
    float rip=1.-smoothstep(.003,.017,abs(shelf+.078+.096*wash.g));
    river+=vec3(.276,.294,.31)*surf+vec3(.665,.826,.92)*(.48*brush.b+.22*wash.g+.11*cloud+.092*rip);
    float strata=tone(granite)-.4;
    river+=nearby*shallow*strata*vec3(.35,.53,.46);
    river+=nearby*vec3(.35,.42,.39)*surf*smoothstep(.34,.53,tone(granite));
    float flow=texture2D(sky,pos.xz*vec2(.21,.45)).r-.5;
    river+=vec3(.078,.135,.14)*(flow+wash.g*.6);
    river+=vec3(.15,.24,.19)*surf*smoothstep(.025,.28,flow+cloud);
    color=mix(color,river,water);
    float bank=smoothstep(.001,.024,shelf)*(1.-smoothstep(.065,.153,shelf));
    vec3 gravel=mix(vec3(.298,.273,.235),vec3(.784,.663,.458),smoothstep(.006,.073,shelf+wash.g*.11));
    color=mix(color,gravel*(.69+.31*sun+.91*grain+.73*cloud),bank*.9);
    // Blend an exposed, moss-capped rock face from the waterline to the
    // grass. Reuse the wall sample and the brush sheet at the river scale.
    float bluff=bank*nearby;
    float seam=smoothstep(.03,.152,shelf+strata*.064+.047*cloud);
    vec3 slate=granite*vec3(.83,.965,1.126)*(.86+sun*.29)+vec3(.008,.028,.053);
    vec3 moss=vec3(.302,.425,.238)*(.88+strata+.35*cloud);
    color=mix(color,mix(slate,moss,seam*.63),bluff*(.66+.22*bankFace));
    color+=bluff*(clamp(strata,-.124,.214)*.53+.233*tuft.r);
    color-=bluff*vec3(.038,.029,.014)*(1.-seam);
    color+=nearby*water*shallow*vec3(.312,.386,.432)*smoothstep(.158,.342,tuft.r+.18*cloud)*surf;
    float shadeAmount=clamp(cover.r*(1.+.21*cloud),0.,1.);
    color=mix(color,color*vec3(.29,.445,.639)+vec3(.015,.043,.089),shadeAmount);
    // Preserve the cool shadows in rock and snow without clipping sunlit ridges.
    color-=.56*rock*max(vec3(0.),color-vec3(.76,.785,.82));
    // Blue evening skylight in the woods. Let the last warm highlights
    // pick out the meadow, leaving ownership colours for the next stage.
    float value=tone(color);
    float rimLight=smoothstep(.44,.85,value);
    vec3 skylight=mix(vec3(.658,.691,.94),vec3(.819,.8,.878),rimLight);
    vec3 land=mix(vec3(value),color,.61)*skylight;
    land+=vec3(.003,.019,.052)*(1.-rimLight);
    land+=vec3(.061,.027,.001)*rimLight*meadow;
    color=mix(color,land,(1.-water)*(.68+.32*nearby));
    float wet=water*(1.-shadeAmount)*(.45+.55*shallow);
    if(edge.w<0.){
      if(mainland){
        gl_FragColor=finish(mix(color,pasture(brush,wash),smoothstep(.52,1.1,borderDistance())),wet);
        return;
      }
      float ocean=smoothstep(.12,.51,-edge.z);
      gl_FragColor=finish(mix(color,offshore(brush),ocean),mix(wet,.47,ocean));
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
      vec3 dye=mix(tint,trim,.19)*(.112+luma*1.36);
      float opacity=mix(.56,.184,closeup)+.11*atlas+major*.145;
      color=mix(color,dye,opacity*(1.-.8*water)*(1.-.53*road));
      if(taken>.5){
        float stripe=.5+.5*cos((pos.x-pos.z)*39.);
        color=mix(color,trim,.13+.19*closeup*smoothstep(.5,.87,stripe));
      }
      if(edge.y>.5) {
        float thickness=mix(.76,1.53,closeup)+major*mix(.51,1.45,closeup);
        float fade=1.-smoothstep(0.,.193,edge.x);
        color=mix(color,tint,(.32+.16*major)*fade);
        vec3 ink=mix(tint*.87,trim,.78+.22*major);
        ink=mix(ink,vec3(1.,.85,.593),.24*closeup);
        color=mix(color,vec3(.038,.07,.074),(.87-.46*atlas)*(1.-smoothstep(thickness+.78-edgeAA,thickness+1.+edgeAA,px)));
        color=mix(color,ink,(1.-closeup*.136)*(1.-smoothstep(thickness-edgeAA,thickness+edgeAA,px)));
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
      color=mix(color,vec3(.985,.948,.831),line*.164*(1.-water*.64));
    }
    gl_FragColor=finish(color,wet);
  }`

export function surfaces(paint:Paints,mainland=false){
  const state=heraldry()
  const weather={detail:{value:grain()},sky:{value:sky()},wind:{value:0},scale:{value:50}}
  const shared={...weather,shelfMap:{value:coastalShelf()},cacheView:{value:false},political:{value:state.texture},grid:{value:1},
    seconds:{value:10},hover:{value:-1},mainland:{value:mainland}}
  // The atlas can pan beyond the old island in either direction. This
  // remains a single pair of triangles even over the outer provinces.
  const sea=new Mesh(new PlaneGeometry(1600,1600).rotateX(-Math.PI/2),new ShaderMaterial({
    uniforms:{...weather,shelfMap:shared.shelfMap,cacheView:shared.cacheView},
    vertexShader:`varying vec3 pos;
      void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`${waterLight}
      void main(){gl_FragColor=finish(offshore(texture2D(detail,pos.xz*.239).rgb),.47);}`,
  }))
  sea.position.y=-.001
  return {
    ...shared,weather,sea,earth:paint.earth,write:state.write,
    patch(data:TerrainData){
      const {x,z}=patches[data.id]??{x:0,z:0}
      return new ShaderMaterial({
        uniforms:{...shared,...paint.earth,shade:{value:cover(data)},center:{value:[x,z]}},
        vertexShader:vertex,fragmentShader:fragment,
      })
    },
  }
}
