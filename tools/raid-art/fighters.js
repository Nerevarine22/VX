import * as T from 'three'
import { frames, headings, anchor } from '../../src/raid/poses.ts'

import { assemble } from '../../src/raid/live/rig.js'
const { sin,cos,PI,max }=Math

function fighter(scene,kind) {
  const hero=kind==='hero', big=kind==='king', archer=kind==='archer'
  const {root,body,head,hips,mantle,flap,limbs}=assemble(scene,kind)
  return (frame,angle)=>{
    root.rotation.y=angle
    const side=frame>=frames.count
    if(side)frame-=frames.count-frames.run
    const run=frame>=frames.run&&frame<frames.brace
    hips.rotation.y=side?1.23:0
    const phase=run?(frame-frames.run)*PI*2/frames.steps:0
    const wind=frame===frames.brace?.49:frame===frames.wind?1:0
    const lunge=frame===frames.strike?1:frame===frames.recover?.49:0
    const lift=run?.087*cos(phase*2):0
    const twist=(run?.185*sin(phase):0)+wind*.514-lunge*.644
    body.position.y=hips.position.y=.752+lift-wind*.044-lunge*.086
    body.rotation.set((run?.198:.034)-wind*.133+lunge*.327,twist,(run?.055*sin(phase):0)+wind*.1)
    head.rotation.set(-body.rotation.x*.655,-twist*.72,0)
    mantle.rotation.y=side?.766:0
    mantle.rotation.x=.361+(run?.495+.142*sin(2*phase):0)+lunge*.38
    mantle.rotation.z=run?.135*sin(phase):.039
    flap.rotation.z=run?.119*sin(phase+.67):.025
    flap.rotation.x=run?.235*sin(phase*2+.63):-.137
    for(const {s,leg,knee,boot,arm,elbow,grip} of limbs) {
      const swing=s*sin(phase),back=run?max(0,s*cos(phase)):0
      leg.rotation.set(run?-.41-.711*swing-back*.325:-.302+s*(.133+lunge*.443),0,s*.178)
      knee.rotation.x=run?.45+1.021*back:.562+lunge*.144
      boot.rotation.x=-.71*(leg.rotation.x+knee.rotation.x)
      arm.rotation.set((run?.53*swing:0)-.164,0,s*(.271+.161*wind))
      elbow.rotation.x=run?-1.062:-.785
      if(s===-1) {
        arm.rotation.x-=wind*1.502+lunge*.785+(archer?.371:0)
        elbow.rotation.x+=.508*lunge+(archer?.229:0)
        if(archer) {
          arm.rotation.x=-.78-wind*.77
          elbow.rotation.x=-.61+wind*.61
          grip.rotation.set(-arm.rotation.x-elbow.rotation.x+.18,-.845,.44)
          grip.position.x=-.121
        } else {
          const tilt=hero?.104:big?.197:.423
          grip.rotation.set(-arm.rotation.x-elbow.rotation.x+tilt-wind*1.119+lunge*1.075,0,hero?.231:big?.27:.416)
        }
      } else if(archer) {
        arm.rotation.x=-.433+wind*.802
        arm.rotation.z=-.34
        elbow.rotation.x=-1.495-wind*.772
      }
    }
  }
}

export async function bake() {
  const rects={}
  const shadows=document.createElement('canvas')
  const ratio=.375
  shadows.width=2048*ratio
  shadows.height=4096
  const pen=shadows.getContext('2d')
  let offset=0
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
  renderer.autoClear=false
  renderer.setClearColor(0,0)
  for (const role of ['hero','guard','archer','king']) {
    const boss=role==='king', size=boss?272:role==='hero'?204:180, span=boss?4.88:3.96
    const columns=role==='hero'?frames.count+frames.steps:frames.count
    const scene=new T.Scene()
    scene.add(new T.HemisphereLight('#fff6e6','#7596d2',1.47))
    const sun=new T.DirectionalLight('#fff1d9',2.34)
    sun.position.set(-8,10,3)
    const rim=new T.DirectionalLight('#ffdfab',3.72)
    rim.position.set(3,4,-6)
    scene.add(sun,rim)
    const pose=fighter(scene,role)
    const camera=new T.OrthographicCamera(-span/2,span/2,(1.5-anchor)*span,(.5-anchor)*span,.1,50)
    camera.position.set(0,10,16)
    camera.lookAt(0,0,0)
    const across=Math.floor(3960/size)
    const rows=Math.ceil(columns*headings/across)
    renderer.setSize(size*across,size*rows)
    renderer.clear()
    for(let i=0;i<headings;i++) for(let j=0;j<columns;j++) {
      pose(j,i*2*PI/headings)
      const index=i*columns+j
      renderer.setViewport((index%across)*size,(rows-1-Math.floor(index/across))*size,size,size)
      renderer.render(scene,camera)
    }
    const sheet=pack(renderer.domElement,role,size,across,columns,rects)
    pen.drawImage(sheet,0,offset,shadows.width,sheet.height*ratio)
    rects[role].shadowY=offset
    offset+=Math.ceil(sheet.height*ratio)+2
    await writeArt(role,sheet.toDataURL('image/webp',.94))
    scene.traverse(obj=>obj.geometry?.dispose())
  }
  renderer.dispose()
  const mask=document.createElement('canvas')
  mask.width=shadows.width
  mask.height=offset
  const c=mask.getContext('2d')
  c.drawImage(shadows,0,0)
  c.globalCompositeOperation='source-in'
  c.fillStyle='#112035'
  c.fillRect(0,0,mask.width,mask.height)
  await writeArt('shade',mask.toDataURL('image/webp',.75))
  await writeRects(rects)
}

// Strip transparent margins at bake time. Keep the feet anchored at the
// same point across every pose, including long weapon sweeps and antlers.
export function pack(source,role,size,across,columns,rects) {
  const canvas=document.createElement('canvas')
  canvas.width=source.width
  canvas.height=source.height
  const ctx=canvas.getContext('2d')
  ctx.drawImage(source,0,0)
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
  const tiles=[]
  for(let i=0;i<headings*columns;i++) {
    const sx=i%across*size,sy=Math.floor(i/across)*size
    let l=size,r=0,t=size,b=0
    for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
      if(!pixels[((sy+y)*canvas.width+sx+x)*4+3])continue
      if(!x||!y||x===size-1||y===size-1)throw Error('Clipped pose '+role+' '+i+' at '+x+','+y)
      l=Math.min(l,x)
      t=Math.min(t,y)
      r=Math.max(r,x)
      b=Math.max(b,y)
    }
    if(r<=l||b<=t)throw Error('Missing pose '+role+' '+i)
    tiles.push({i,x:sx+l,y:sy+t,w:r-l+1,h:b-t+1,l,t})
  }
  const frames=[]
  let x=2,y=2,next=2
  for(const tile of tiles.sort((a,b)=>b.h-a.h)) {
    if(x+tile.w+2>2048){x=2;y=next}
    frames[tile.i]=[x,y,tile.w,tile.h,tile.l,tile.t]
    next=Math.max(next,y+tile.h+4)
    x+=tile.w+4
  }
  canvas.width=2048
  canvas.height=next
  for(const tile of tiles){
    const [x,y,w,h]=frames[tile.i]
    ctx.drawImage(source,tile.x,tile.y,w,h,x,y,w,h)
  }
  rects[role]={size,columns,frames}
  console.log(role,canvas.width+'x'+canvas.height)
  return canvas
}
