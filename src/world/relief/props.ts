import { DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferGeometry,
  InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial, type Scene } from 'three'
import type { Size, View } from './camera.ts'
import type { Design } from './model.ts'
import { designs } from './models.ts'
import type { Prop, Site } from './scenery.ts'

const material=new ShaderMaterial({
  side:DoubleSide,
  vertexShader:`
    attribute vec4 offset, pigment;
    attribute vec3 dye;
    varying vec3 vColor;
    void main(){
      vColor=pigment.rgb * mix(vec3(1.),dye,pigment.a);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position*offset.w+offset.xyz,1.);
    }`,
  fragmentShader:`
    varying vec3 vColor;
    void main(){gl_FragColor=vec4(vColor,1.);}`,
})

// One draw per visible kind, not per chunk or castle. Both resolutions read
// the same compact list of transforms. No uploads on unchanged visibility.
function batch(scene:Scene,items:Site[],near:Design,far:Design) {
  const buffer=new InstancedInterleavedBuffer(new Float32Array(items.length*7),7)
  buffer.setUsage(DynamicDrawUsage)
  function mesh({positions,colors,indices}:Design){
    const geo=new InstancedBufferGeometry()
    geo.setAttribute('position',new Float32BufferAttribute(positions,3))
    geo.setAttribute('pigment',new Float32BufferAttribute(colors,4))
    geo.setAttribute('offset',new InterleavedBufferAttribute(buffer,4,0))
    geo.setAttribute('dye',new InterleavedBufferAttribute(buffer,3,4))
    geo.setIndex(indices)
    const m=new Mesh(geo,material)
    m.frustumCulled=false
    scene.add(m)
    return m
  }
  const full=mesh(near),lite=near!==far?mesh(far):undefined
  const group=items[0].kind
  const fort=group==='round'||group==='square'
  const order=new Int32Array(items.length).fill(-1)
  return (v:View,{w,h}:Size)=>{
    // Wide screens can have every castle visible at 40+ pixels per hex.
    const coarse=v.scale<Math.max(fort?36:31,Math.sqrt(w*h)*.041)
    const m=coarse&&lite?lite:full
    const cos=Math.cos(v.yaw),sin=Math.sin(v.yaw),tilt=Math.cos(v.tilt)
    const dx=w*.5/v.scale+(fort?1:.83),dz=h*.5/v.scale+(fort?2.53:1.93)
    let count=0,changed=false
    for(let i=0;i<items.length;i++){
      const p=items[i],x=p.x-v.x,z=p.z-v.z
      if(Math.abs(x*cos-z*sin)>dx||Math.abs((x*sin+z*cos)*tilt)>dz)continue
      if(order[count]!==i){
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
    full.visible=m===full&&count>0
    if(lite)lite.visible=m===lite&&count>0
    m.geometry.instanceCount=count
    if(changed){
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0,count*7)
      buffer.needsUpdate=true
    }
  }
}

export function props(scene:Scene,sites:Site[]){
  const design=designs()
  const groups=new Map<Prop,Site[]>()
  for(const p of sites){
    if(!groups.has(p.kind))groups.set(p.kind,[])
    groups.get(p.kind)!.push(p)
  }
  const batches=Array.from(groups,([kind,items])=>batch(scene,items,design(kind,false),design(kind,true)))
  return {render:(v:View,size:Size)=>{for(const draw of batches)draw(v,size)},dispose:()=>material.dispose()}
}
