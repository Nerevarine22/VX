import { CustomBlending, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, OneFactor, ShaderMaterial } from 'three'
import type { Site } from './scenery.ts'

// One depth-tested batch for the whole frontier. Lamp positions are already
// rotated by the model builder. Only a resizing keep needs new world positions.
export function lanterns(){
  const fixtures:{site:Site;lamps:number[];size:number;first:number}[]=[]
  let count=0
  function add(sites:Site[],lamps:number[]){
    for(const site of sites){
      fixtures.push({site,lamps,size:-1,first:count})
      count+=lamps.length/4
    }
  }
  function build(){
    const geo=new InstancedBufferGeometry()
    geo.setAttribute('position',new Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
    geo.setIndex([0,1,2,0,2,3])
    const sockets=new InstancedBufferAttribute(new Float32Array(count*4),4)
    geo.setAttribute('socket',sockets)
    geo.instanceCount=count
    const strength={value:0}
    const material=new ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{strength},
      // Add light without changing the cached terrain's water mask in alpha.
      blending:CustomBlending,blendSrc:OneFactor,blendDst:OneFactor,
      vertexShader:`
        attribute vec4 socket;
        varying vec2 uvLamp;
        void main(){
          uvLamp=position.xy;
          vec4 p=modelViewMatrix*vec4(socket.xyz,1.);
          p.xy+=position.xy*socket.w;
          p.z+=socket.w*.23;
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`
        uniform float strength;
        varying vec2 uvLamp;
        void main(){
          float r=dot(uvLamp,uvLamp);
          float halo=max(0.,exp2(-6.*r)-.015625);
          vec3 light=vec3(.468,.213,.051)*halo+vec3(.87,.663,.26)*exp2(-92.*r);
          gl_FragColor=vec4(light*strength,0.);
        }`,
    })
    const mesh=new Mesh(geo,material)
    mesh.frustumCulled=false
    function update(scale:number,threshold:number){
      strength.value=Math.min(1,Math.max(0,(scale-Math.max(34,threshold))/46))
      mesh.visible=count>0&&strength.value>0
      if(!mesh.visible)return
      for(const f of fixtures){
        const {site,lamps,first}=f
        const s=site.size
        if(f.size===s)continue
        f.size=s
        for(let j=0;j<lamps.length;j+=4){
          sockets.setXYZW(first+j/4,site.x+s*lamps[j],site.y+s*lamps[j+1],site.z+s*lamps[j+2],s*lamps[j+3])
        }
        sockets.needsUpdate=true
      }
    }
    return {mesh,update}
  }
  return {add,build}
}
