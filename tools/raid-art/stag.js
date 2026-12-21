// Canvas fallback for devices with no accelerated WebGL. Sample the same
// articulated characters, movement and three sword cuts as the live scene.
import * as T from 'three'
import {frames,headings,stagFrames,tipHeight} from '../../src/raid/poses.ts'
import {assemble} from '../../src/raid/live/rig.js'
import {animate,motion} from '../../src/raid/live/motion.ts'
import {pack} from './fighters.js'

export async function bake(source){
  const atlas=await new T.TextureLoader().loadAsync(source)
  atlas.colorSpace=T.SRGBColorSpace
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
    model.traverse(o=>{if(o.material?.userData.heraldry)o.material.map=atlas})
    const span=king||gear==='spear'?12:9, size=king?324:hero?264:218
    const anchor=.61
    const camera=new T.OrthographicCamera(-span/2,span/2,anchor*span,(anchor-1)*span,.1,50)
    camera.position.set(0,16,12)
    camera.lookAt(0,0,0)
    const across=Math.floor(4096/size),columns=hero?stagFrames.counter+3:king?stagFrames.slam+4:frames.count
    const rows=Math.ceil(columns*headings/across)
    renderer.setSize(size*across,size*rows)
    renderer.clear()
    const tips=[]
    for(let i=0;i<headings;i++)for(let j=0;j<columns;j++){
      const dir=Math.PI/2-i*2*Math.PI/headings
      const p={x:0,y:0},m=motion(p,dir)
      const run=j>=frames.run&&j<frames.brace
      if(run){m.mix=1;m.cycle=(j-frames.run)*2*Math.PI/frames.steps}
      const charge=king&&(j===stagFrames.brace||j===stagFrames.rush)
      const wind=charge?1:j===frames.wind?.64:j===frames.brace?.32:0
      const release=j===frames.strike?.96:j===frames.recover?.49:0
      const blade={gear:hero?undefined:gear,wind,duel:true,heavy:hero,block:j===29,bash:j===30?1:0}
      if(hero&&j===stagFrames.channel)blade.channel=1
      if(charge){blade.charge=true;blade.rush=Number(j===stagFrames.rush)}
      if(king&&j===stagFrames.deflect){blade.deflect=1;blade.open=true}
      if(hero&&j>=17&&j<29){
        blade.heavy=false
        blade.chain={beat:1+Math.floor((j-17)/4),phase:[.53,.98,1.31,1.8][(j-17)%4],weight:1}
      }
      let dash=0,swing=release
      if(hero&&j>=stagFrames.counter){
        blade.counter=true
        blade.wind=j===stagFrames.counter?.51:0
        swing=[0,1,.64][j-stagFrames.counter]
      }else if(hero&&j>=stagFrames.dash){
        dash=.21*[.85,.55,.23][j-stagFrames.dash]
      }else if(king&&j>=stagFrames.slam){
        blade.slam=true
        blade.wind=[.28,.8,0,0][j-stagFrames.slam]
        swing=[0,0,1,.37][j-stagFrames.slam]
      }
      animate(rig,m,role,p,dir,0,blade.wind,swing,dash,0,false,blade)
      const k=i*columns+j
      renderer.setViewport(k%across*size,(rows-1-Math.floor(k/across))*size,size,size)
      renderer.render(scene,camera)
      // Only the channel and the parry cue need a projected weapon anchor.
      if(hero?j===stagFrames.channel:j===frames.rest||j===frames.wind){
        const v=rig.limbs[0].grip.localToWorld(new T.Vector3(0,tipHeight(gear),0))
        tips.push([Math.round(size*v.x/span),Math.round(size*(.8*v.z-.6*v.y)/span)])
      }
    }
    const sheet=pack(renderer.domElement,gear,size,across,columns,rects)
    Object.assign(rects[gear],{anchor,span,tips})
    await writeArt('stag-'+gear,sheet.toDataURL('image/webp',.88))
    scene.traverse(obj=>obj.geometry?.dispose())
  }
  atlas.dispose()
  renderer.dispose()
  await writeRects(rects)
}
