import { DataTexture, FloatType, Mesh, PlaneGeometry, RGFormat, ShaderMaterial, Vector2, type Scene, type Texture } from 'three'
import { materials } from './paint.ts'
import { waterLight, type surfaces } from './surface.ts'
import type { Size, View } from './camera.ts'
import { north } from './land.ts'
import { gridIndex } from '../../map.ts'
import { columns, rows } from '../atlas.ts'
import chart from './chart/world.json' with {type:'json'}

type Maps={terrain:Texture;elevation:Texture;realms:Texture;palette:Texture}
const {W,H,step,ox,oz}=chart

// Test the real outline including indentations, not the old rectangular
// bounds. Each lookup skips the whole run of authored hexes in that row.
const run=new Uint8Array(columns*rows)
for(let i=run.length-1;i>=0;i--){
  if(gridIndex[i]>=0)run[i]=1+((i+1)%columns?run[i+1]:0)
}
function interior(left:number,right:number,top:number,bottom:number){
  const first=Math.ceil((top-north-.58)/step),last=Math.floor((bottom-north+.58)/step)
  if(first<0||last>=rows)return false
  for(let row=first;row<=last;row++){
    const x=1+(row&1)*.5
    const start=Math.ceil(left-x-.5),end=Math.floor(right-x+.5)
    if(start<0||end>=columns||run[row*columns+start]<=end-start)return false
  }
  return true
}

// Keep the baked landscape and the original interactive frontier in separate
// meshes. A single grid follows the viewport, sampling heights on the GPU.
const gridSize=192
const coords=`
  const vec2 extent=vec2(${W}.,${H*step});
  const vec2 offset=vec2(${ox},${oz});
  varying vec2 chart;
`
const vertex=`
  ${coords}
  varying vec3 pos;
  uniform vec2 origin;
  uniform float spacing;
  uniform sampler2D elevation;
  void main(){
    chart=origin+position.xy*vec2(spacing,-spacing);
    vec2 local=chart-offset;
    float h=textureLod(elevation,chart/extent,0.).r*(255./68.);
    pos=vec3(local.x,h,local.y);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
  }`

const fragment=`
  ${coords}
  ${waterLight}
  ${materials}
  uniform sampler2D terrain, realms, palette, keeps;
  uniform float grid;
  vec3 keepShadow(vec3 color,vec2 q,int owner){
    if(dot(q,q)>7.)return color;
    // Contact at the foot of the walls, then a tapered cast in the same
    // afternoon light as the baked shadows on the home region.
    float shade=1.-smoothstep(.57,1.13,length(q));
    vec2 ray=mat2(.907,.421,-.421,.907)*q;
    float point=clamp(ray.x,0.,1.23);
    float penumbra=length(ray-vec2(point,0.))+.41*point;
    shade=max(shade,.82*(1.-smoothstep(.57,.88,penumbra)));
    float side=(owner-1)%3==0?-1.:1.;
    float house=distance(q,vec2(-1.42*side+.095,.47));
    float tower=distance(q,vec2(1.51*side+.08,-.64));
    shade=max(shade,.69*(1.-smoothstep(.12,.46,min(house,tower))));
    return mix(color,color*vec3(.29,.445,.639)+vec3(.015,.043,.089),shade);
  }
  void main(){
    vec3 normal=normalize(cross(dFdx(pos),dFdy(pos)));
    if(pos.y<.001||any(lessThan(chart,vec2(0.)))||any(greaterThan(chart,extent)))discard;
    // Nearest point of the two staggered row lattices. The region map
    // stores one owner byte and one six-bit border mask per hex.
    vec2 p=chart-vec2(.5,.4330127),stride=vec2(1.,1.7320508);
    vec2 a=round(p/stride)*stride,b=(round(p/stride-.5)+.5)*stride;
    vec2 c=dot(p-a,p-a)<dot(p-b,p-b)?a:b;
    vec2 d=p-c;
    int row=int(round(c.y/.8660254));
    ivec2 ij=ivec2(int(round(c.x-.5*float(row&1))),row);
    ivec2 realm=ivec2(round(texelFetch(realms,clamp(ij,ivec2(0),textureSize(realms,0)-1),0).rg*255.));
    if(realm.x==1)discard;
    vec3 soil=texture2D(terrain,chart/extent).rgb;
    float sun=dot(normal,vec3(-.616,.734,.286));
    vec3 grain=texture2D(detail,pos.xz*.239).rgb;
    vec2 brush=grain.rg-.5;
    vec2 wash=texture2D(detail,mat2(.076,.051,-.051,.076)*pos.xz).rg-.5;
    float near=smoothstep(15.,52.,scale);
    float rock=smoothstep(.46,1.09,pos.y+.13*brush.g);
    float light=clamp(.736+.36*sun+.47*brush.r+.39*brush.g+.61*wash.g,.47,1.37);
    // The terraces beneath outposts are leveled after baking the color
    // chart. Settle them into meadow even on a steep or coastal site.
    float grass=smoothstep(.062,.16,pos.y)*(1.-rock)*smoothstep(.72,.98,normal.y);
    vec3 meadow=mix(vec3(.189,.35,.241),vec3(.594,.643,.326),smoothstep(.11,.59,tone(soil)+.41*wash.g));
    soil=mix(soil,meadow,.68*grass);
    vec3 color=soil*light+vec3(.02,.046,.075)*(.83-sun);
    // The same grain and rock swatches as the inner region hold up when
    // the camera gets closer than the baked four samples per tile.
    if(hasEarth&&scale>15.){
      vec2 field=mat2(.42,.116,-.116,.42)*pos.xz+wash*.14;
      vec3 turf=swatch(vec2(0.),field);
      vec3 stone=swatch(vec2(1.,0.),pos.xz*.32+vec2(.12,.3)*pos.y+brush*.08);
      float textureLight=mix(tone(turf)-.398,tone(stone)-.37,rock);
      color*=1.+near*(1.38*textureLight-.041);
      color+=vec3(.162,.142,.066)*near*(1.-rock)*smoothstep(.14,.32,textureLight);
      color+=vec3(.085,.11,.137)*near*rock*smoothstep(.73,1.6,pos.y)*smoothstep(.41,.91,sun);
    }
    vec3 cool=mix(vec3(tone(color)),color,.76)*vec3(.81,.85,.91)+vec3(.017,.018,.041);
    color=mix(color,cool,.26+.48*near);

    if(realm.x>1){
      vec2 keep=texelFetch(keeps,ivec2(realm.x,0),0).rg;
      color=keepShadow(color,chart-keep,realm.x);
      if(grid>.5){
        vec3 dye=texelFetch(palette,ivec2(realm.x,0),0).rgb;
        float value=tone(color);
        color=mix(color,dye*(.48+1.10*value)+.06*color,(.39-.19*near)*(1.-.53*smoothstep(.61,.95,value)));
        vec3 edges=vec3(d.x,.5*d.x+.8660254*d.y,-.5*d.x+.8660254*d.y);
        vec3 dist=abs(edges);
        float px=(.5-max(dist.x,max(dist.y,dist.z)))*scale;
        color=mix(color,vec3(.976,.927,.817),.15*(1.-smoothstep(0.,1.12,px)));
        if(realm.y!=0){
          float edge=-1.;
          for(int j=0;j<3;j++){
            if((realm.y&(1<<j))!=0)edge=max(edge,edges[j]);
            if((realm.y&(8<<j))!=0)edge=max(edge,-edges[j]);
          }
          float line=(.5-edge)*scale;
          color=mix(color,vec3(.047,.081,.085),.87*(1.-smoothstep(.85,2.36,line)));
          color=mix(color,mix(dye,vec3(.97,.876,.651),.53),1.-smoothstep(.36,1.32,line));
        }
      }
    }
    float join=1.-smoothstep(2.,4.8,borderDistance()+wash.g*.81);
    color=mix(color,pasture(grain,wash),join);
    // Blend the last elevation samples into the exact underlying ocean.
    // Otherwise individual half-hex height texels would outline the coast.
    float wet=0.;
    if(pos.y<.11){
      float h=pos.y*(1.+.56*brush.g+.37*wash.r);
      float surf=1.-smoothstep(.001,.007,abs(h-.027));
      vec3 bank=vec3(.692,.606,.396)*light;
      vec3 shelf=mix(vec3(.083,.336,.434),vec3(.196,.492,.481),smoothstep(.01,.031,h));
      shelf+=vec3(.312,.447,.398)*(surf+.49*grain.b+.36*brush.g);
      vec3 shore=mix(shelf,bank,smoothstep(.024,.042,h));
      shore=mix(shore,color,smoothstep(.036,.078,h));
      color=mix(offshore(grain),shore,smoothstep(.001,.017,h));
      wet=.47*(1.-smoothstep(.02,.039,h));
    }
    gl_FragColor=finish(color,wet);
  }`

export function outer(scene:Scene,maps:Maps,floor:ReturnType<typeof surfaces>){
  // Two floats per territory, shared by every frame and zoom level.
  const sites=new Float32Array(256*2)
  chart.lords.forEach(({x,y},i)=>sites.set([x,y],(i+1)*2))
  const keeps=new DataTexture(sites,256,1,RGFormat,FloatType)
  keeps.needsUpdate=true
  const geometry=new PlaneGeometry(gridSize,gridSize,gridSize,gridSize)
    .translate(gridSize/2,-gridSize/2,0)
  geometry.deleteAttribute('normal')
  geometry.deleteAttribute('uv')
  const origin=new Vector2(),spacing={value:.5}
  const mesh=new Mesh(geometry,new ShaderMaterial({
    uniforms:{
      ...floor.weather,...floor.earth,shelfMap:floor.shelfMap,cacheView:floor.cacheView,grid:floor.grid,
      origin:{value:origin},spacing,keeps:{value:keeps},
      terrain:{value:maps.terrain},elevation:{value:maps.elevation},
      realms:{value:maps.realms},palette:{value:maps.palette},
    },
    vertexShader:vertex,fragmentShader:fragment,
  }))
  mesh.frustumCulled=false
  mesh.visible=false
  scene.add(mesh)

  function update(v:View,{w,h}:Size){
    const c=Math.abs(Math.cos(v.yaw)),s=Math.abs(Math.sin(v.yaw))
    const x=w/(2*v.scale),z=h/(2*v.scale*Math.cos(v.tilt))+3.75*Math.tan(v.tilt)
    const rx=c*x+s*z,rz=s*x+c*z
    mesh.visible=!interior(v.x-rx,v.x+rx,v.z-rz,v.z+rz)
    if(!mesh.visible)return false
    // Power-of-two steps keep every coarse sample on the finer lattice.
    // Snapping to texel centers stops the ridges sliding during a pan.
    const span=2*Math.hypot(x,z)/(gridSize-2)
    const pitch=spacing.value=Math.max(.25,2**Math.ceil(Math.log2(span)))
    const snap=(a:number)=>Math.floor((a-.25)/pitch)*pitch+.25
    origin.set(snap(v.x+ox-rx),snap(v.z+oz-rz))
    const rows=Math.ceil((v.z+oz+rz-origin.y)/pitch)
    geometry.setDrawRange(0,rows*gridSize*6)
    return true
  }
  return {update,dispose(){
    scene.remove(mesh)
    geometry.dispose()
    keeps.dispose()
    mesh.material.dispose()
  }}
}
