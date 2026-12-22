import { BufferAttribute, BufferGeometry, Mesh, OrthographicCamera, Raycaster, Scene, Sphere,
  Vector2, WebGLRenderer, Color, type ShaderMaterial } from 'three'
import { columns, rows } from '../atlas.ts'
import { patches, patchRows, patchWidth, rowStep, plinth, type TerrainData } from './land.ts'
import { worldCells } from '../../map.ts'
import { detailLimits, type Profile } from './detail.ts'
import { foreground } from './foreground.ts'
import { props } from './props.ts'
import type { Site } from './scenery.ts'
import { paints } from './paint.ts'
import { surfaces } from './surface.ts'
import type { globe } from './globe.ts'
import type { outer } from './outer.ts'
import type { Size, View } from './camera.ts'

// Project the whole patch, including the extra ring of coastal hexes and
// the mountain peaks. A little overscan lets the worker lead a slow pan.
const bounds=patches.map(({col,row,x,z})=>({
  x,z,
  rx:patchWidth*.5+.25+Number(!col||col+patchWidth===columns),
  rz:(patchRows-1)*.5*rowStep+1/Math.sqrt(3)+Number(!row||row+patchRows===rows)*rowStep,
  // land.height() adds the mountain range only east of x=62.
  top:col+patchWidth+2<62 ? .55 : 3.5,
}))
export function patchVisibility(v:View,{w,h}:Size){
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw),tilt=Math.cos(v.tilt),lift=Math.sin(v.tilt)
  const dx=w*.5/v.scale+.65,dz=h*.5/v.scale+.65
  return (id:number)=>{
    const {x,z,rx,rz,top}=bounds[id]
    const u=x-v.x,q=z-v.z
    if(Math.abs(u*c-q*s)>dx+rx*Math.abs(c)+rz*Math.abs(s))return false
    const depth=(u*s+q*c)*tilt
    const span=dz+(rx*Math.abs(s)+rz*Math.abs(c))*tilt
    return depth>=-span-plinth*lift && depth<=span+(top-plinth)*lift
  }
}

function terrain(data:TerrainData,material:ShaderMaterial) {
  const geo=new BufferGeometry()
  geo.setAttribute('position',new BufferAttribute(data.positions,3))
  geo.setAttribute('base',new BufferAttribute(data.colors,3,true))
  geo.setAttribute('cell',new BufferAttribute(data.sides,4))
  geo.setIndex(new BufferAttribute(data.triangles,1))
  geo.computeBoundingBox()
  // Reuse the picking bounds instead of walking every vertex twice more.
  geo.boundingSphere=geo.boundingBox!.getBoundingSphere(new Sphere())
  return new Mesh(geo,material)
}

export function createScene(canvas:HTMLCanvasElement,context:WebGL2RenderingContext,invalidate:()=>void,
  atlas?:{sky:ReturnType<typeof globe>;outside:typeof outer}) {
  const renderer=new WebGLRenderer({canvas,context,alpha:false})
  const scene=new Scene(),camera=new OrthographicCamera(-1,1,1,-1,.1,180)
  scene.background=new Color(0x1a3c48)
  let objects:ReturnType<typeof props>|undefined
  const paint=paints(invalidate)
  const floor=surfaces(paint,!!atlas)
  scene.add(floor.sea)
  const sky=atlas?.sky
  const rim=atlas?.outside(scene,atlas.sky.maps,floor)
  const ambient=foreground(renderer,camera,scene,floor)
  // Upload just one surface per idle period instead of stalling the first
  // 3D frame with all the texture decodes, mipmaps and transfers at once.
  const uploads=sky?[paint.earth.earth,paint.canopy.canopy,floor.detail,floor.sky,
    floor.shelfMap,{value:sky.maps.elevation}]:[]
  let warmup=0
  function warm(){
    warmup=0
    if(canvas.dataset.layer!=='globe'||document.hidden||context.isContextLost())return
    const i=uploads.findIndex(x=>x.value!==null)
    if(i<0)return
    renderer.initTexture(uploads.splice(i,1)[0].value!)
    queueUpload()
  }
  function queueUpload(){
    if(!warmup&&uploads.length&&sky?.ready)
      warmup=window.requestIdleCallback?window.requestIdleCallback(warm):window.setTimeout(warm,70)
  }
  const parts=new Map<number,ReturnType<typeof terrain>>()
  const grounds:Mesh[]=[]
  const strips=Array.from({length:rows/patchRows},(_,i)=>-i-1)
  const used=new Map<number,number>()
  let tick=0,overview=false,lastDraw=-Infinity
  const stale=new Set<number>()
  let pending=0,initialized=false
  function rebuild(homes:string[]){
    pending++
    worker.postMessage(homes)
  }
  function discard(land:ReturnType<typeof terrain>){
    scene.remove(land)
    land.geometry.dispose()
    land.material.uniforms.shade.value.dispose()
    land.material.dispose()
  }
  // Zooming out can retire a whole screen of detailed terrain. Give a
  // quick zoom back time to reuse it, then release it in small batches.
  let trimTimer=0
  function trim(limit:number){
    const oldest=[...used].filter(([,t])=>t<tick).sort((a,b)=>a[1]-b[1])
    for(const [id] of oldest.slice(0,4)){
      if(used.size<=limit)break
      discard(parts.get(id)!)
      parts.delete(id);used.delete(id);stale.delete(id)
    }
    if(used.size>limit&&oldest.length>4)trimTimer=window.setTimeout(()=>trim(limit),32)
  }
  const worker=new Worker(new URL('./land.worker.ts',import.meta.url),{type:'module'})
  worker.postMessage(!!atlas)
  let wanted:number[]=[],loading=false
  const ray=new Raycaster()
  const cursor=new Vector2()
  function load(){
    if(loading || pending)return
    const next=wanted.shift()??strips.find(id=>!parts.has(id)||stale.has(id))
    if(next===undefined)return
    loading=true
    worker.postMessage(next)
  }
  worker.onmessage=({data}:MessageEvent<TerrainData|{sites:Site[]}>)=>{
    if('sites' in data){
      if(initialized)pending--
      initialized=true
      if(pending)return
      objects?.dispose()
      objects=props(scene,sky?data.sites.concat(sky.sites):data.sites,ambient.time,paint,floor.sky)
      // Link the small animation programs while terrain is streaming.
      // Otherwise the first sight of a distant flock or school of fish can
      // force a synchronous WebGL program query mid-gesture.
      renderer.compile(objects.moving,camera,scene)
      // Keep the previous surface in place while its replacement is built.
      for(const id of parts.keys())stale.add(id)
      invalidate()
      return
    }
    if(pending){loading=false;return}
    const old=parts.get(data.id)
    if(old)discard(old)
    stale.delete(data.id)
    const chunk=terrain(data,floor.patch(data))
    parts.set(data.id,chunk)
    if(data.id<0){
      chunk.renderOrder=-1
      chunk.material.depthWrite=false
    }else used.set(data.id,tick)
    scene.add(chunk)
    // Start linking the terrain, keeps, sea and distant grid as soon as the
    // first coarse strip arrives. This leaves the overview interactive while
    // the driver compiles the programs, before the first flight to a castle.
    if(sky&&data.id===-1)void renderer.compileAsync(scene,camera)
    loading=false
    wanted=wanted.filter(i=>i!==data.id)
    load()
    // Coalesce intermediate worker replies while converging on a parked
    // camera. Gestures and the final visible patch always draw immediately.
    if(!loading || (data.id>=0&&!wanted.length) ||
      ((data.id>=0||overview)&&performance.now()-lastDraw>=33))invalidate()
  }
  let prevW=0,prevH=0,viewport=1,veil=false
  function animate(seconds:number){
    ambient.animate(seconds)
    if(veil)sky?.paint(renderer,camera,seconds)
  }
  function render(v:View,size:Size,elapsed:number,ratio:number,motion:{seconds:number;animate:boolean;profile:Profile;sizes:number[];chart?:{view:View;lift:number;mix:number}}){
    const {seconds,animate,profile,sizes}=motion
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
    lastDraw=performance.now()
    const chart=motion.chart
    const mix=chart?.mix??1
    const layer=mix===0?'globe':mix<1?'blend':'terrain'
    if(canvas.dataset.layer!==layer)canvas.dataset.layer=layer
    if(canvas.dataset.quality!==profile)canvas.dataset.quality=profile
    if(sky&&chart&&mix===0){
      grounds.length=0
      if(wanted.length)wanted=[]
      load()
      queueUpload()
      if(sky.ready)sky.draw(renderer,camera,chart.view,size,chart.lift,seconds,0,floor.grid.value)
      const status=sky.ready?'ready':'loading'
      if(canvas.dataset.ready!==status)canvas.dataset.ready=status
      const live=animate&&sky.ready
      if(canvas.dataset.motion!==String(live))canvas.dataset.motion=String(live)
      return live
    }
    const outside=rim?.update(v,size)
    veil=!!chart&&(mix<1||!!outside)
    const visible=patchVisibility(v,size)
    floor.seconds.value=elapsed
    floor.scale.value=v.scale
    camera.left=-(camera.right=w/(v.scale*2))
    camera.bottom=-(camera.top=h/(v.scale*2))
    const d=85*Math.sin(v.tilt)
    camera.position.set(v.x+d*Math.sin(v.yaw),plinth+85*Math.cos(v.tilt),v.z+d*Math.cos(v.yaw))
    camera.lookAt(v.x,plinth,v.z)
    camera.updateProjectionMatrix()
    tick++
    grounds.length=0
    wanted=[]
    const detail=detailLimits(size,profile)
    const cutoff=detail.terrain
    // Hysteresis prevents repeated swaps around the detail threshold.
    overview=v.scale<cutoff*(overview?1.08:.96)
    for(const patch of patches) {
      if(!patch.land)continue
      const exists=parts.get(patch.id)
      const show=!overview&&visible(patch.id)
      if(show&&(!exists||stale.has(patch.id)))wanted.push(patch.id)
      if(!exists)continue
      exists.visible=show
      if(show){grounds.push(exists);used.set(patch.id,tick)}
    }
    // Coarse geometry covers the viewport during a fast jump. It never
    // writes depth over a detailed patch or intercepts its hit tests.
    const backdrop=new Set(wanted.map(id=>-1-patches[id].row/patchRows))
    for(const id of strips){
      const strip=parts.get(id)
      if(!strip)continue
      strip.visible=overview||backdrop.has(id)
      strip.material.depthWrite=overview
      if(overview)grounds.push(strip)
    }
    const limit=Math.max(grounds.length+6,w<700?24:40)
    clearTimeout(trimTimer)
    if(used.size>limit){
      if(!overview&&used.size>limit+12)trim(limit)
      else trimTimer=window.setTimeout(()=>trim(limit),650)
    }
    const visibleMotion=objects?.render(v,size,detail,sizes)
    const distance=(id:number)=>(patches[id].x-v.x)**2+(patches[id].z-v.z)**2
    wanted.sort((a,b)=>distance(a)-distance(b))
    const incomplete=wanted.length||pending||(overview&&strips.some(id=>!parts.has(id)||stale.has(id)))
    load()
    // Draw open water behind the depth-tested landscape. The temporary
    // overview strips don't write depth, so draw water first while loading.
    floor.sea.renderOrder=backdrop.size?-2:1
    const live=animate && mix===1 && !incomplete && !overview && ratio===1 &&
      (veil||visibleMotion||!grounds.length||grounds.some(p=>p.geometry.boundingBox!.min.y===0))
    ambient.paint(objects?.moving,live,seconds)
    if(veil&&sky&&chart)sky.draw(renderer,camera,chart.view,size,chart.lift,seconds,mix,floor.grid.value)
    const status=incomplete?'loading':'ready'
    if(canvas.dataset.lod!==(overview?'regional':'local'))canvas.dataset.lod=overview?'regional':'local'
    const keeps=v.scale<detail.castles?'distant':'full'
    if(canvas.dataset.keeps!==keeps)canvas.dataset.keeps=keeps
    if(canvas.dataset.ready!==status)canvas.dataset.ready=status
    if(canvas.dataset.motion!==String(live))canvas.dataset.motion=String(live)
    return live
  }
  function pick(x:number,y:number) {
    cursor.set(x*2/prevW-1,1-y*2/prevH)
    ray.setFromCamera(cursor,camera)
    const hit=ray.intersectObjects(grounds,false)[0]
    if(!hit?.face)return
    const mesh=hit.object as Mesh
    return worldCells[mesh.geometry.attributes.cell.getX(hit.face.a)]
  }
  return {render,pick,floor,rebuild,ambient:{...ambient,animate},dispose:()=>{
    worker.terminate()
    if(warmup){
      if(window.cancelIdleCallback)window.cancelIdleCallback(warmup)
      else clearTimeout(warmup)
    }
    clearTimeout(trimTimer)
    for(const land of parts.values())discard(land)
    rim?.dispose()
    sky?.dispose()
    paint.dispose()
    floor.political.value.dispose()
    floor.detail.value.dispose()
    floor.sky.value.dispose()
    floor.shelfMap.value.dispose()
    floor.sea.geometry.dispose()
    floor.sea.material.dispose()
    objects?.dispose(true)
    ambient.dispose()
    renderer.dispose()
  }}
}
