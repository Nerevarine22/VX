import { DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedBufferGeometry,
  InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial, type Scene } from 'three'
import type { Size, View } from './camera.ts'
import type { detailLimits } from './detail.ts'
import type { Design } from './model.ts'
import { keepLight, sunProjection } from './keepLight.ts'
import { mast } from './castles.ts'
import { animation, moves } from './motion.ts'
import { designs } from './models.ts'
import type { Prop, Site } from './scenery.ts'

function landscapeMaterial(keep?:Design) {
  return new ShaderMaterial({
    defines:keep?{FORTRESS:1}:{},
    uniforms:keep?{sunHeight:{value:keepLight(keep)}}:{},
    side:DoubleSide,
    vertexShader:`
      attribute vec4 offset, pigment;
      attribute vec3 dye;
      varying vec3 vColor;
      #ifdef FORTRESS
        varying vec3 sun;
        varying vec4 wall;
      #endif
      void main(){
        vColor=pigment.rgb * mix(vec3(1.),dye,pigment.a);
        #ifdef FORTRESS
          sun=vec3(${sunProjection},position.y);
          wall=vec4(position,pigment.a);
          vColor*=mix(vec3(.42,.5,.64),vec3(1.045,1.,.987),smoothstep(-.01,.51,position.y));
        #else
          vColor*=mix(vec3(.51,.64,.76),vec3(1.06,1.045,1.),smoothstep(-.19,.36,position.y));
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position*offset.w+offset.xyz,1.);
      }`,
    fragmentShader:`
      varying vec3 vColor;
      #ifdef FORTRESS
        uniform sampler2D sunHeight;
        varying vec3 sun;
        varying vec4 wall;
        float shade(vec2 delta){
          float top=texture2D(sunHeight,sun.xy+delta).r*2.;
          return smoothstep(.035,.089,top-sun.z);
        }
        // Warm ashlar, cool slate and a sunlit lip along each shingle row.
        // Measure the footprint before staggering or wrapping the pattern.
        vec3 courses(){
          vec3 n=normalize(cross(dFdx(wall.xyz),dFdy(wall.xyz)));
          float slate=wall.w;
          vec3 footprint=fwidth(wall.xyz);
          bool side=abs(n.x)>abs(n.z);
          float rows=mix(15.,24.,slate),cols=mix(8.,14.,slate);
          float row=wall.y*rows;
          float col=(side?wall.z:wall.x)*cols;
          float px=max(footprint.y*rows,(side?footprint.z:footprint.x)*cols);
          col+=.5*mod(floor(row),2.);
          vec2 cell=floor(vec2(col,row)),uv=fract(vec2(col,row));
          float tone=fract(dot(cell,vec2(.373,.716))+.037*cell.x*cell.y)-.5;
          float seam=min(uv.y,uv.x*1.7);
          float joint=1.-smoothstep(0.,max(.115,px),seam);
          float lip=smoothstep(.76,1.,uv.y)*slate;
          float visible=(1.-smoothstep(.23,.58,px))*(1.-smoothstep(.75,.97,abs(n.y)));
          vec3 grain=mix(vec3(.176,.142,.112),vec3(.138,.175,.208),slate);
          return 1.+visible*(grain*tone+.115*lip-.191*joint);
        }
      #endif
      void main(){
        vec3 ink=vColor;
        #ifdef FORTRESS
          vec2 d=vec2(.44)/vec2(textureSize(sunHeight,0));
          float shadow=.25*(shade(d)+shade(-d)+shade(vec2(d.x,-d.y))+shade(vec2(-d.x,d.y)));
          ink=mix(ink,ink*vec3(.505,.634,.783)+vec3(.024,.031,.048),shadow);
          ink*=courses();
        #endif
        gl_FragColor=vec4(ink,1.);
      }`,
  })
}
const still=landscapeMaterial()

// One draw per visible kind, not per chunk or castle. Both resolutions read
// the same compact list of transforms. No uploads on unchanged visibility.
function batch(scene:Group,items:Site[],near:Design,far:Design,material:ShaderMaterial) {
  const buffer=new InstancedInterleavedBuffer(new Float32Array(items.length*7),7)
  buffer.setUsage(DynamicDrawUsage)
  function mesh({positions,colors,indices,joint}:Design,paint:ShaderMaterial){
    const geo=new InstancedBufferGeometry()
    geo.setAttribute('position',new Float32BufferAttribute(positions,3))
    geo.setAttribute('pigment',new Float32BufferAttribute(colors,4))
    geo.setAttribute('offset',new InterleavedBufferAttribute(buffer,4,0))
    geo.setAttribute('dye',new InterleavedBufferAttribute(buffer,3,4))
    if(joint)geo.setAttribute('joint',new Float32BufferAttribute(joint,1))
    geo.setIndex(indices)
    const m=new Mesh(geo,paint)
    m.frustumCulled=false
    scene.add(m)
    return m
  }
  const full=mesh(near,material),lite=near!==far?mesh(far,still):undefined
  const group=items[0].kind,animated=moves(group)
  const fort=group==='round'||group==='square'
  const order=new Int32Array(items.length).fill(-1)
  const trees=group==='pine'||group==='oak'
  const scales=fort||group==='flag'
  const bins=new Map<number,number[]>()
  items.forEach((p,i)=>{
    const key=Math.floor(p.x/6)+32*Math.floor(p.z/6)
    if(!bins.has(key))bins.set(key,[])
    bins.get(key)!.push(i)
  })
  return (v:View,{w,h}:Size,detail:ReturnType<typeof detailLimits>)=>{
    const min=group==='flag'?detail.castles:fort?0:trees?9:group==='bridge'?11:
      group==='wheel'||group==='rotor'||group==='tower'?15:
      group==='grove'||animated?Math.max(26,detail.trees):18
    if(v.scale<min){
      full.visible=false
      if(lite)lite.visible=false
      return false
    }
    const coarse=v.scale<(fort?detail.castles:detail.trees)
    const m=coarse&&lite?lite:full
    const cos=Math.cos(v.yaw),sin=Math.sin(v.yaw),tilt=Math.cos(v.tilt)
    const dx=w*.5/v.scale+(group==='gull'?4.2:fort?1.27:.98)
    const dz=h*.5/v.scale+(group==='gull'?7.9:fort?3.04:1.93)
    let count=0,changed=false
    // The viewport covers more ground along camera depth when tilted.
    // Gather all intersecting bins before testing individual objects.
    const rx=Math.abs(cos)*dx+Math.abs(sin)*dz/tilt,rz=Math.abs(sin)*dx+Math.abs(cos)*dz/tilt
    const lift=Math.sin(v.tilt)
    const step=!trees||v.scale>=17?1:v.scale>=12?2:4
    for(let z=Math.max(0,Math.floor((v.z-rz)/6));z<=Math.min(12,(v.z+rz)/6);z++)
    for(let x=Math.max(0,Math.floor((v.x-rx)/6));x<=Math.min(17,(v.x+rx)/6);x++){
      const ids=bins.get(x+32*z)
      if(!ids)continue
      for(let j=0;j<ids.length;j+=step){
        const i=ids[j],p=items[i],x=p.x-v.x,z=p.z-v.z
        if(Math.abs(x*cos-z*sin)>dx||Math.abs((x*sin+z*cos)*tilt)>dz)continue
        if(animated){
          const radius=group==='gull'?4.13:group==='fish'?1:group==='stag'?.5:.62
          if(Math.abs(x*cos-z*sin)>w*.5/v.scale+radius||
            Math.abs((x*sin+z*cos)*tilt-(p.y-.235)*lift)>h*.5/v.scale+radius)continue
        }
        if(order[count]!==i||scales&&buffer.array[count*7+3]!==Math.fround(p.size)){
          changed=true
          order[count]=i
          const index=count*7
          buffer.array[index]=p.x
          buffer.array[index+1]=p.y
          buffer.array[index+2]=p.z
          buffer.array[index+3]=p.size
          buffer.array[index+4]=(p.tint>>16)/255
          buffer.array[index+5]=(p.tint>>8&255)/255
          buffer.array[index+6]=(p.tint&255)/255
        }
        count++
      }
    }
    full.visible=m===full&&count>0
    if(lite)lite.visible=m===lite&&count>0
    m.geometry.instanceCount=count
    if(changed){
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0,count*7)
      buffer.needsUpdate=true
    }
    return count>0
  }
}

let cached:ReturnType<typeof designs>|undefined
// Keep the two baked projections across settlement moves and roster updates.
const stone=new Map<Prop,ShaderMaterial>()
export function props(scene:Scene,sites:Site[],time:{value:number}){
  const design=cached??=designs()
  const group=new Group(),moving=new Group()
  scene.add(group,moving)
  const groups=new Map<Prop,Site[]>()
  function insert(p:Site){
    if(!groups.has(p.kind))groups.set(p.kind,[])
    groups.get(p.kind)!.push(p)
  }
  const castles:((size:number)=>void)[]=[]
  for(const p of sites){
    insert(p)
    if(p.kind==='round'||p.kind==='square'){
      const {mx,mz,yaw,peak}=mast(p.kind==='square')
      const flag:Site={...p,kind:'flag'}
      const dx=mx*Math.cos(yaw)+mz*Math.sin(yaw),dz=mz*Math.cos(yaw)-mx*Math.sin(yaw)
      const resize=(size:number)=>{
        if(p.size===size&&flag.y!==p.y)return
        p.size=flag.size=size
        flag.x=p.x+dx*size
        flag.y=p.y+(peak+.223)*size
        flag.z=p.z+dz*size
      }
      resize(p.size)
      insert(flag)
      castles.push(resize)
    }else if(p.kind==='wheel'){
      insert({...p,kind:'rotor',x:p.x+.324*Math.sin(.22),y:p.y+.628,z:p.z+.324*Math.cos(.22)})
    }
  }
  const batches=Array.from(groups,([kind,items])=>{
    const animated=moves(kind)
    if((kind==='round'||kind==='square')&&!stone.has(kind))stone.set(kind,landscapeMaterial(design(kind,false)))
    const material=animated?animation(kind,time):stone.get(kind)??still
    return {animated,draw:batch(animated?moving:group,items,design(kind,false),design(kind,true),material)}
  })
  return {moving,render:(v:View,size:Size,detail:ReturnType<typeof detailLimits>,sizes:number[])=>{
    if(sizes.length===castles.length)castles.forEach((resize,i)=>resize(sizes[i]))
    let active=false
    for(const b of batches)if(b.draw(v,size,detail)&&b.animated)active=true
    return active
  },dispose:(final=false)=>{
    group.removeFromParent()
    moving.removeFromParent()
    for(const mesh of group.children)if(mesh instanceof Mesh)mesh.geometry.dispose()
    for(const mesh of moving.children)if(mesh instanceof Mesh){mesh.geometry.dispose();mesh.material.dispose()}
    if(!final)return
    for(const material of stone.values()){
      material.uniforms.sunHeight.value.dispose()
      material.dispose()
    }
    stone.clear()
    still.dispose()
  }}
}
