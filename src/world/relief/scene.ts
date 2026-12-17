import { BufferAttribute, BufferGeometry, Mesh, OrthographicCamera, Raycaster, Scene,
  Vector2, WebGLRenderer, Color, type ShaderMaterial } from 'three'
import { patches, plinth, type TerrainData } from './land.ts'
import { worldCells } from '../../map.ts'
import { props } from './props.ts'
import type { Site } from './scenery.ts'
import { surfaces } from './surface.ts'
import { projection, type Size, type View } from './camera.ts'

function terrain(data:TerrainData,material:ShaderMaterial) {
  const geo=new BufferGeometry()
  geo.setAttribute('position',new BufferAttribute(data.positions,3))
  geo.setAttribute('base',new BufferAttribute(data.colors,3,true))
  geo.setAttribute('cell',new BufferAttribute(data.sides,4))
  geo.setIndex(new BufferAttribute(data.triangles,1))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return new Mesh(geo,material)
}

export function createScene(canvas:HTMLCanvasElement,context:WebGL2RenderingContext,invalidate:()=>void) {
  const renderer=new WebGLRenderer({canvas,context,alpha:false})
  const scene=new Scene(),camera=new OrthographicCamera(-1,1,1,-1,.1,180)
  scene.background=new Color(0x1a3c48)
  let objects:ReturnType<typeof props>|undefined
  const floor=surfaces()
  const parts=new Map<number,ReturnType<typeof terrain>>()
  const grounds:Mesh[]=[]
  const worker=new Worker(new URL('./land.worker.ts',import.meta.url),{type:'module'})
  let wanted:number[]=[],loading=false
  const ray=new Raycaster()
  const cursor=new Vector2()
  function load(){
    if(loading || wanted.length===0)return
    loading=true
    worker.postMessage(wanted.shift())
  }
  worker.onmessage=({data}:MessageEvent<TerrainData|{sites:Site[]}>)=>{
    if("sites" in data){
      objects=props(scene,data.sites)
      return
    }
    const chunk=terrain(data,floor.patch(data))
    parts.set(data.id,chunk)
    scene.add(chunk)
    loading=false
    wanted=wanted.filter(i=>i!==data.id)
    load()
    invalidate()
  }
  let prevW=0,prevH=0,viewport=1
  function render(v:View,size:Size,elapsed:number,ratio:number){
    const {w,h}=size
    const resized=w!==prevW||h!==prevH
    if(resized){
      // High-DPI devices should not need a full 3x or 4x framebuffer.
      const dpr=Math.min(Math.max(devicePixelRatio,1.55),2,Math.sqrt(3_450_000/(w*h)))
      renderer.setSize(Math.ceil(w*dpr),Math.ceil(h*dpr),false)
      prevW=w;prevH=h
    }
    if(resized||viewport!==ratio){
      // Render fewer pixels during gestures without allocating
      // another framebuffer. The camera and HTML targets stay in CSS pixels.
      viewport=ratio
      renderer.setViewport(0,0,Math.ceil(canvas.width*ratio),Math.ceil(canvas.height*ratio))
      canvas.style.scale=ratio<1?String(1/ratio):''
    }
    const {visible}=projection(v,size)
    floor.seconds.value=elapsed
    floor.scale.value=v.scale
    camera.left=-(camera.right=w/(v.scale*2))
    camera.bottom=-(camera.top=h/(v.scale*2))
    const d=85*Math.sin(v.tilt)
    camera.position.set(v.x+d*Math.sin(v.yaw),plinth+85*Math.cos(v.tilt),v.z+d*Math.cos(v.yaw))
    camera.lookAt(v.x,plinth,v.z)
    camera.updateProjectionMatrix()
    grounds.length=0
    wanted=[]
    for(const patch of patches) {
      const exists=parts.get(patch.id)
      const show=visible(patch.x,patch.z)
      if(!exists) {
        if(show)wanted.push(patch.id)
        continue
      }
      exists.visible=show
      if(show)grounds.push(exists)
    }
    objects?.render(v,size)
    const distance=(id:number)=>(patches[id].x-v.x)**2+(patches[id].z-v.z)**2
    wanted.sort((a,b)=>distance(a)-distance(b))
    load()
    renderer.render(scene,camera)
    const status=wanted.length||loading?'loading':'ready'
    if(canvas.dataset.ready!==status)canvas.dataset.ready=status
  }
  function pick(x:number,y:number) {
    cursor.set(x*2/prevW-1,1-y*2/prevH)
    ray.setFromCamera(cursor,camera)
    const hit=ray.intersectObjects(grounds,false)[0]
    if(!hit?.face)return
    const mesh=hit.object as Mesh
    return worldCells[mesh.geometry.attributes.cell.getX(hit.face.a)]
  }
  return {render,pick,floor,dispose:()=>{
    worker.terminate()
    scene.traverse(obj=>{if(obj instanceof Mesh)obj.geometry.dispose()})
    for(const land of parts.values()){
      land.material.uniforms.shade.value.dispose()
      land.material.dispose()
    }
    floor.political.value.dispose()
    floor.detail.value.dispose()
    objects?.dispose()
    renderer.dispose()
  }}
}
