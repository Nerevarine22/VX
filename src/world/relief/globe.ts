import { DataTexture, GLSL3, LinearFilter, Mesh, PlaneGeometry, RawShaderMaterial, RepeatWrapping,
  Scene, TextureLoader, Vector2, type Camera, type WebGLRenderer } from 'three'
import { gridIndex, worldCells, type Territory } from '../../map.ts'
import { columns, rows } from '../atlas.ts'
import { roster } from '../roster.ts'
import { atlasProjection, transitionStart, type Size, type View } from './camera.ts'
import { plinth, smooth } from './land.ts'
import { detailField } from './mist.ts'
import type { Site } from './scenery.ts'
import fragmentShader from './chart/atlas.glsl?raw'
import chart from './chart/world.json' with {type:'json'}
import terrainUrl from './chart/valleys.webp'
import regionsUrl from './chart/regions.png'
import elevationUrl from './chart/elevation.png'
import noiseUrl from './chart/sky.webp'

const {ox,oz,lords}=chart
// A regular grid over the viewport is displaced by the baked heights. Its
// extra bottom rows let peaks just below the screen rise into the frame.
const vertexShader=`
  precision highp float;
  in vec3 position;
  uniform vec2 size,origin,yaw;
  uniform float centerY,perspective,tilt,px,opacity;
  uniform sampler2D elevation;
  out vec2 st;
  void main(){
    st=vec2(position.x*.5+.5,.55-position.y*.57);
    vec2 p=st-vec2(.5,centerY);
    float dep=1.+p.y*perspective;
    vec2 ground=p*size/(px*dep);
    ground.y/=cos(tilt);
    vec2 pos=origin+mat2(yaw.x,-yaw.y,yaw.y,yaw.x)*ground;
    float h=opacity>0.?textureLod(elevation,pos/vec2(816.,554.25626),0.).r*3.75:.235;
    float rise=(h-.235)*px*dep*sin(tilt)*opacity/size.y;
    gl_Position=vec4(position.x,1.-2.*(st.y-rise),0.,1.);
  }`

// Palettes and the changing home estates are tiny data textures. The large
// surface, territory indices and cloud noise never change during play.
function colors(){
  const pixels=new Uint8Array(256*4)
  lords.forEach(({color},i)=>{
    const n=parseInt(color,16)
    pixels.set([n>>16,n>>8,n,255],(i+1)*4)
  })
  const texture=new DataTexture(pixels,256,1)
  texture.needsUpdate=true
  return texture
}

function political(){
  const pixels=new Uint8Array(columns*rows*4)
  const texture=new DataTexture(pixels,columns,rows)
  function update(territory:Territory){
    pixels.fill(0)
    for(const {id,c,r} of worldCells){
      const owner=territory[id]
      if(owner===undefined||!roster[owner])continue
      const index=r*columns+c-1,b=columns+(r&1),a=b-2*columns
      const offsets=[1,b,b-1,-1,a-1,a]
      const color=parseInt(roster[owner].fill.slice(1),16)
      let edges=0
      offsets.forEach((delta,j)=>{
        const other=worldCells[gridIndex[index+delta]]
        if(!other||territory[other.id]!==owner)edges|=1<<j
      })
      pixels.set([color>>16,color>>8,color,edges+1],index*4)
    }
    texture.needsUpdate=true
  }
  return {texture,update}
}

// Only capitals and their immediate surroundings have permanent props.
// They join the original instance batches and spatial index.
function outposts(){
  const sites:Site[]=[]
  for(const [i,p] of lords.entries()){
    if(i===0)continue
    const place=(kind:Site['kind'],dx:number,dz:number,size=1,tint=0xffffff)=>
      sites.push({kind,x:p.x-ox+dx,z:p.y-oz+dz,y:plinth,size,tint})
    place(i%2?'round':'square',0,0,1.04,parseInt(p.color,16))
    const dir=i%3?1:-1
    place('houses',-1.42*dir,.5,.87)
    place(i%4?'wheel':'tower',dir*1.51,-.6,.9)
    place('fence',-1.46*dir,.93,.86)
    for(let j=0;j<13;j++){
      const a=j*.36+.81,r=1.47+.6*Math.sin(j*13+i)**2
      const x=Math.cos(a)*r,z=-Math.sin(a)*r
      if(Math.abs(x)>1.06&&Math.abs(z)<1.11)continue
      place(j%3?'pine':'oak',x,z,.74+.22*Math.sin(i+j),[0x386855,0x598149,0x959449,0x305e57][(i+j)%4])
    }
  }
  return sites
}

export function globe(invalidate:()=>void){
  const loader=new TextureLoader()
  let loaded=0,failed=false
  function load(url:string,data=false){
    const texture=loader.load(url,()=>{loaded++;invalidate()},undefined,()=>{failed=true;invalidate()})
    texture.flipY=false
    if(data){
      texture.generateMipmaps=false
      texture.minFilter=LinearFilter
    }
    return texture
  }
  const estates=political()
  const maps={terrain:load(terrainUrl),realms:load(regionsUrl,true),elevation:load(elevationUrl,true),
    cloud:load(noiseUrl),palette:colors(),estates:estates.texture,field:detailField()}
  maps.cloud.wrapS=maps.cloud.wrapT=RepeatWrapping
  const uniforms={
    ...Object.fromEntries(Object.entries(maps).map(([name,value])=>[name,{value}])),
    size:{value:new Vector2()},origin:{value:new Vector2()},yaw:{value:new Vector2()},
    centerY:{value:.5},px:{value:1},perspective:{value:0},tilt:{value:0},lift:{value:0},
    clock:{value:0},mode:{value:1},opacity:{value:1},mist:{value:0},
  }
  const material=new RawShaderMaterial({glslVersion:GLSL3,uniforms,vertexShader,fragmentShader,
    depthTest:false,depthWrite:false,transparent:true})
  const layer=new Scene(),quad=new Mesh(new PlaneGeometry(2,2,224,144),material)
  quad.frustumCulled=false
  layer.add(quad)
  function paint(renderer:WebGLRenderer,camera:Camera,seconds:number){
    uniforms.clock.value=seconds
    renderer.autoClear=uniforms.opacity.value===1
    renderer.render(layer,camera)
    renderer.autoClear=true
  }
  function draw(renderer:WebGLRenderer,camera:Camera,v:View,size:Size,lift:number,seconds:number,mix:number,lines:number){
    const {perspective,tilt,centerY}=atlasProjection(v,size)
    uniforms.size.value.set(size.w,size.h)
    uniforms.origin.value.set(v.x,v.z)
    uniforms.yaw.value.set(Math.cos(v.yaw),Math.sin(v.yaw))
    uniforms.perspective.value=perspective
    uniforms.px.value=v.scale
    uniforms.tilt.value=tilt
    uniforms.centerY.value=centerY
    uniforms.lift.value=lift
    uniforms.mist.value=smooth(.62,1.14,v.scale/transitionStart(size))
    uniforms.mode.value=lines
    uniforms.opacity.value=1-mix
    paint(renderer,camera,seconds)
  }
  return {maps,sites:outposts(),draw,paint,update:estates.update,
    get ready(){return loaded===4},get failed(){return failed},
    dispose(){
      Object.values(maps).forEach(t=>t.dispose())
      material.dispose()
      quad.geometry.dispose()
    }}
}
