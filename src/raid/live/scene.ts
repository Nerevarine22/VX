import { Matrix4, OrthographicCamera, Scene, TextureLoader, WebGLRenderer, type Texture } from 'three'
import type { Combat } from '../combat.ts'
import { company } from './actors.ts'
import { court } from './court.ts'
import heraldry from '../art/heraldry.webp'
import paving from '../art/court.webp'
import relief from '../art/court-material.webp'
import { landscape } from './land.ts'
import { lights } from './light.ts'
import { magic } from './effects.ts'
import { markings } from './marks.ts'
import clearing from '../art/soil-0.webp'
import pass from '../art/soil-1.webp'
import crown from '../art/soil-2.webp'

export type Battlefield={
  render:(s:Combat,width:number,reduced:boolean,left?:number,right?:number)=>void
  dispose:()=>void
}

export async function open(canvas:HTMLCanvasElement,compact:boolean,signal:AbortSignal,initial:Combat,reduced:boolean):Promise<Battlefield|null> {
  const antialias=!compact||!initial.blade
  const gl=canvas.getContext('webgl2',{alpha:false,antialias,powerPreference:'high-performance'})
  if(!gl)return null
  const debug=gl.getExtension('WEBGL_debug_renderer_info')
  const software=!!debug&&/swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
  if(initial.blade&&software){
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return null
  }
  const renderer=new WebGLRenderer({canvas,context:gl,antialias})
  const duel=!!initial.blade
  renderer.debug.onShaderError=(gl,p,v,f)=>{
    throw Error('3D shader: '+(gl.getProgramInfoLog(p)||gl.getShaderInfoLog(v)||gl.getShaderInfoLog(f)))
  }
  renderer.autoClear=false
  renderer.setClearColor(0,1)
  const camera=new OrthographicCamera(-768,768,512,-512,1,4400)
  camera.position.set(0,1600,1200)
  camera.lookAt(0,0,0)
  const projection=camera.projectionMatrix.clone()
  const parallax=new Matrix4()
  let tilt=0,last=initial.seconds
  const light=lights(duel)
  const squad=company(light.uniforms,compact,!!initial.blade)
  const telegraphs=new Scene()
  const spells=magic(light.uniforms)
  const marks=markings(telegraphs,light.uniforms)
  let field:ReturnType<typeof landscape>|ReturnType<typeof court>|undefined
  const soils:Texture[]=[]
  let current=-1,closed=false
  function dispose(){
    if(closed)return
    closed=true
    signal.removeEventListener('abort',dispose)
    field?.dispose()
    marks.dispose()
    squad.dispose()
    spells.dispose()
    for(const texture of soils)texture?.dispose()
    renderer.dispose()
    if(!gl!.isContextLost())renderer.forceContextLoss()
  }
  signal.addEventListener('abort',dispose,{once:true})
  try{
    const loader=new TextureLoader()
    await Promise.all((duel?[paving,relief,heraldry]:[clearing,pass,crown]).map(async(url,i)=>{
      const tex=await loader.loadAsync(url)
      if(closed)tex.dispose()
      else soils[i]=tex
    }))
    if(closed)return null
    if(duel)light.uniforms.heraldry.value=soils[2]
    current=initial.room
    light.update(initial,reduced)
    squad.update(initial,reduced)
    field=duel?court(light.uniforms,soils[0],soils[1]):landscape(renderer,camera,light.uniforms,soils[current],current,compact)
    await Promise.all([...new Set([field.scene,field.live,field.terrain,telegraphs,squad.actors,spells.scene])].map(scene=>renderer.compileAsync(scene,camera)))
    if(closed)return null
    if(gl.isContextLost()){dispose();return null}
    field.project()
  } catch(e) {
    dispose()
    throw e
  }
  function render(s:Combat,width:number,reduced:boolean,left=0,right=1){
    if(closed)return
    if(canvas.width!==width)renderer.setSize(width,width*2/3,false)
    light.update(s,reduced)
    // Retain shader programs across the transition by releasing the
    // outgoing geometries after the first render of the new room.
    let previous
    if(!duel&&s.room!==current){
      previous=field
      field=landscape(renderer,camera,light.uniforms,soils[s.room],s.room,compact)
      field.project()
      current=s.room
    }
    squad.update(s,reduced)
    marks.update(s)
    spells.update(s,squad.crystal,reduced,squad.trails)
    // A small lateral shift at canopy height. The ground (Y=0) stays
    // fixed under the cursor and touch controls, including near the edges.
    const dt=Math.min(.1,Math.max(0,s.seconds-last))
    last=s.seconds
    tilt=reduced||duel?0:tilt+((s.player.x-768)*.00015-tilt)*(1-Math.exp(-4*dt))
    parallax.identity().elements[4]=tilt
    camera.projectionMatrix.copy(projection).multiply(camera.matrixWorldInverse).multiply(parallax).multiply(camera.matrixWorld)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    squad.shadows(renderer,camera)
    const cropped=left>0||right<1
    if(cropped){
      renderer.setScissor(Math.floor(width*left),0,Math.ceil(width*(right-left)),canvas.height)
      renderer.setScissorTest(true)
    }
    renderer.clear()
    renderer.render(field!.live,camera)
    renderer.render(telegraphs,camera)
    renderer.render(squad.actors,camera)
    renderer.render(spells.scene,camera)
    if(cropped)renderer.setScissorTest(false)
    previous?.dispose()
  }
  return {render,dispose}
}
