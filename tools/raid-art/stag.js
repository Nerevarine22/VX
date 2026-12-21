// Canvas fallback for devices with no accelerated WebGL. Sample the same
// articulated characters, movement and three sword cuts as the live scene.
import * as T from 'three'
import {frames,headings} from '../../src/raid/poses.ts'
import {assemble} from '../../src/raid/live/rig.js'
import {animate,motion} from '../../src/raid/live/motion.ts'
import {pack} from './fighters.js'

export async function bake(){
  const rects={}
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
  renderer.autoClear=false
  renderer.setClearColor(0,0)
  for(const gear of ['hero','king','shield','sword','spear','bow']){
    const hero=gear==='hero',king=gear==='king'
    const role=hero||king?gear:gear==='bow'?'archer':'guard'
    const scene=new T.Scene()
    const sun=new T.DirectionalLight('#fff1d9',2.4)
    sun.position.set(-8,10,3)
    const rim=new T.DirectionalLight('#cbe4ff',3.6)
    rim.position.set(3,4,-6)
    const model=new T.Group()
    model.scale.y=1.55
    scene.add(sun,rim,model,new T.HemisphereLight('#fff6e6','#7596d2',1.5))
    const rig=assemble(model,role,true,true,hero?undefined:gear)
    const span=king||gear==='spear'?12:9, size=king?324:hero?264:218
    const anchor=.61
    const camera=new T.OrthographicCamera(-span/2,span/2,anchor*span,(anchor-1)*span,.1,50)
    camera.position.set(0,16,12)
    camera.lookAt(0,0,0)
    const across=Math.floor(4096/size),columns=frames.count+(hero?14:0)
    const rows=Math.ceil(columns*headings/across)
    renderer.setSize(size*across,size*rows)
    renderer.clear()
    for(let i=0;i<headings;i++)for(let j=0;j<columns;j++){
      const dir=Math.PI/2-i*2*Math.PI/headings
      const p={x:0,y:0},m=motion(p,dir)
      const run=j>=frames.run&&j<frames.brace
      if(run){m.mix=1;m.cycle=(j-frames.run)*2*Math.PI/frames.steps}
      const wind=j===frames.wind?.64:j===frames.brace?.32:0
      const release=j===frames.strike?.96:j===frames.recover?.49:0
      const blade={gear:hero?undefined:gear,wind,quick:true,duel:true,heavy:hero,block:j===29,bash:j===30?1:0}
      if(hero&&j>=17&&j<29){
        blade.heavy=false
        blade.chain={beat:1+Math.floor((j-17)/4),phase:[.53,.98,1.31,1.8][(j-17)%4],weight:1}
      }
      animate(rig,m,role,p,dir,0,wind,release,0,0,false,blade)
      const k=i*columns+j
      renderer.setViewport(k%across*size,(rows-1-Math.floor(k/across))*size,size,size)
      renderer.render(scene,camera)
    }
    const sheet=pack(renderer.domElement,gear,size,across,columns,rects)
    Object.assign(rects[gear],{anchor,span})
    await writeArt('stag-'+gear,sheet.toDataURL('image/webp',.88))
    scene.traverse(obj=>obj.geometry?.dispose())
  }
  renderer.dispose()
  await writeRects(rects)
}
