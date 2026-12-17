import { BufferAttribute, BufferGeometry, Group, Mesh, OrthographicCamera, Raycaster, Scene,
  Vector2, WebGLRenderer, Color, type ShaderMaterial } from 'three'
import { patches, locations, plinth, villages, ford, patchRows, rowStep, patchWidth, type TerrainData } from './land.ts'
import { realms, worldCells } from '../../map.ts'
import { bridge, hamlet, forts, outpost, oak, spruce, woods, rock, rgb, modelMaterial } from './models.ts'
import { surfaces } from './surface.ts'
import { projection, type Size, type View } from './camera.ts'

function vegetation(data:TerrainData) {
  const dense:number[]=[],broad:number[]=[],rubble:number[]=[],low:number[]=[]
  const f=data.forest
  for(let i=0;i<f.length;i+=6){
    const x=f[i],y=f[i+1],z=f[i+2],s=f[i+3],v=f[i+4],fall=f[i+5]
    const deciduous=fall>.46 || v>.7
    const color=deciduous ? [.44+fall*.52,.64-fall*.2,.27-fall*.13] : [.24+v*.14,.54+v*.13,.405-v*.14]
    const item=[x,y,z,s,...color]
    if(deciduous)broad.push(...item)
    else dense.push(...item)
    if(s>.19)low.push(x,y,z,s*1.08,...color)
  }
  const r=data.stones
  for(let i=0;i<r.length;i+=6){
    const k=.74+.25*r[i+5]
    rubble.push(r[i],r[i+1],r[i+2],r[i+3],k,k,k)
  }
  const detail=new Group(),far=new Group()
  if(dense.length)detail.add(spruce.instances(new Float32Array(dense)))
  if(broad.length)detail.add(oak.instances(new Float32Array(broad)))
  if(rubble.length)detail.add(rock.instances(new Float32Array(rubble)))
  if(low.length)far.add(woods.instances(new Float32Array(low)))
  const towns:number[]=[]
  const patch=patches[data.id]
  const w=patchWidth/2,h=patchRows*rowStep/2
  for(const {x,y,z,size} of villages){
    if(x<patch.x-w||x>=patch.x+w||z<patch.z-h||z>=patch.z+h)continue
    towns.push(x,y,z,size,1,1,1)
  }
  if(towns.length)detail.add(hamlet.instances(new Float32Array(towns)))
  return {detail,far}
}

function terrain(data:TerrainData,material:ShaderMaterial) {
  const geo=new BufferGeometry()
  geo.setAttribute('position',new BufferAttribute(data.positions,3))
  geo.setAttribute('base',new BufferAttribute(data.colors,3,true))
  geo.setAttribute('cell',new BufferAttribute(data.sides,4))
  geo.setIndex(new BufferAttribute(data.triangles,1))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  const land=new Mesh(geo,material)
  const patch=new Group()
  const {detail,far}=vegetation(data)
  patch.add(land,detail,far)
  return {patch,land,detail,far}
}

export function createScene(canvas:HTMLCanvasElement,context:WebGL2RenderingContext,invalidate:()=>void) {
  const renderer=new WebGLRenderer({canvas,context,alpha:false})
  const scene=new Scene(),camera=new OrthographicCamera(-1,1,1,-1,.1,180)
  scene.background=new Color(0x163a49)
  const crossings=[1.84,5.32,9.05].flatMap(z=>[ford(z),z>8?.177:.143,z,1,1,1,1])
  scene.add(bridge.instances(new Float32Array(crossings)))
  const floor=surfaces()
  const parts=new Map<number,ReturnType<typeof terrain>>()
  const grounds:Mesh[]=[]
  const worker=new Worker(new URL('./land.worker.ts',import.meta.url),{type:'module'})
  let wanted:number[]=[],loading=false
  const ray=new Raycaster()
  const cursor=new Vector2()
  const keeps=locations.map(({x,z},id)=>{
    const tint=rgb(parseInt(realms[id].fill.slice(1),16)).map((v,i)=>Math.min(1,v*1.1+(i===0?.08:.035)))
    const lod=(lite:boolean)=>{
      const shape=lite?outpost:forts[id%3]
      const mesh=shape.instances(new Float32Array([x,plinth,z,1,...tint]))
      return mesh
    }
    const full=lod(false),small=lod(true)
    scene.add(full,small)
    return {x,z,full,small}
  })
  function load(){
    if(loading || wanted.length===0)return
    loading=true
    worker.postMessage(wanted.shift())
  }
  worker.onmessage=({data}:MessageEvent<TerrainData>)=>{
    const chunk=terrain(data,floor.patch(data))
    parts.set(data.id,chunk)
    scene.add(chunk.patch)
    loading=false
    wanted=wanted.filter(i=>i!==data.id)
    load()
    invalidate()
  }
  let prevW=0,prevH=0,reduced=false
  function render(v:View,size:Size,elapsed:number,preview:boolean){
    const {w,h}=size
    const resized=w!==prevW||h!==prevH
    if(resized){
      // High-DPI devices should not need a full 3x or 4x framebuffer.
      const ratio=Math.min(Math.max(devicePixelRatio,1.55),2,Math.sqrt(3_450_000/(w*h)))
      renderer.setSize(Math.ceil(w*ratio),Math.ceil(h*ratio),false)
      prevW=w;prevH=h
    }
    if(resized||reduced!==preview){
      // A smaller viewport while struggling saves fill rate without allocating
      // another framebuffer. The camera and HTML targets stay in CSS pixels.
      reduced=preview
      const ratio=preview?.72:1
      renderer.setViewport(0,0,Math.ceil(canvas.width*ratio),Math.ceil(canvas.height*ratio))
      canvas.style.scale=preview?String(1/ratio):''
    }
    const {visible}=projection(v,size)
    const detailed=v.scale>(w<600?31:39)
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
      exists.patch.visible=show
      if(show) {
        exists.detail.visible=detailed
        exists.far.visible=!detailed
        grounds.push(exists.land)
      }
    }
    for(const c of keeps) {
      const show=visible(c.x,c.z)
      c.full.visible=show&&detailed
      c.small.visible=show&&!detailed
    }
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
    for(const {land} of parts.values()){
      land.material.uniforms.shade.value.dispose()
      land.material.dispose()
    }
    floor.political.value.dispose()
    floor.detail.value.dispose()
    modelMaterial.dispose()
    renderer.dispose()
  }}
}
