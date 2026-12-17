// Paint only the ground albedo. All structures, foliage, lighting, shadows,
// characters and spell effects are drawn in 3D during play.
import { ground } from './ground.js'
import { layout } from './scenery.js'
import { paving } from './inlay.js'
import { seedForField, generator } from '../../src/raid/live/sites.ts'

function stones(c,room,rand) {
  const {abs,sin,cos}=Math
  const stone=room===2?['#74858c','#829192','#6a797c']:['#b99d78','#c6aa80','#bca584']
  const slab=(x,y,w,h,angle,alpha)=>{
    c.save()
    c.translate(x,y)
    c.rotate(angle)
    c.beginPath()
    c.moveTo(-w*.86,-h)
    c.lineTo(w*.69,-h*.87)
    c.lineTo(w,-h*.58)
    c.lineTo(w*.94,h*.57)
    c.lineTo(w*.66,h)
    c.lineTo(-w*.79,h*.87)
    c.lineTo(-w,h*.44)
    c.lineTo(-w,-h*.51)
    c.closePath()
    c.globalAlpha=alpha
    c.fillStyle='#41382e'
    c.fill()
    c.translate(0,-1.5)
    c.scale(.94,.86)
    c.fillStyle=stone[Math.floor(rand()*3)]
    c.fillRect(-.8*w,-.86*h,w*1.6,h*1.72)
    c.fillStyle='#fff3cd'
    c.fillRect(-.76*w,-.86*h,w*1.36,1.9)
    c.restore()
  }
  if(room===2) {
    for(let row=0;row<14;row++){
      const r=161+row*23
      const count=Math.floor(r*6.28/51)
      for(let i=0;i<count;i++){
        const a=(i+row%2*.5)*Math.PI*2/count
        if(rand()<.12 || r>278&&r<342 || r>421)continue
        slab(768+sin(a)*r,532-cos(a)*r*.8,24,10,a,(.14+.23*rand()))
      }
    }
  }else{
    for(let line=0;line<56;line++) {
      const y=line*19
      const cx=768+(room===1?-47*sin(y/103):70*sin((y-190)/142)-27*sin(y/89))
      for(let j=-2;j<=2;j++){
        const x=cx+j*36+(line%2-.5)*16
        if(rand()<.28+.12*abs(j)||Math.hypot(x-768,(y-530)*1.24)<143)continue
        slab(x,y,16+rand()*4,8+rand()*2,rand()*.21-.105,(.23+rand()*.37)*(.6+.4*abs(y-530)/530))
      }
    }
  }
}

export async function bake(){
  const base=document.createElement('canvas')
  base.width=1536
  base.height=1024
  const out=document.createElement('canvas')
  out.width=2304
  out.height=1536
  const c=out.getContext('2d')
  for (let stage=0; stage<3;stage++){
    ground(base.getContext('2d'),stage,generator(19997+stage*3152))
    c.setTransform(1.5,0,0,1.5,0,0)
    c.drawImage(base,0,0)
    const rand=generator(4113+stage)
    stones(c,stage,rand)
    paving(c,stage,rand)
    for(const site of layout(stage,generator(seedForField[stage]))){
      if(!site.ao)continue
      c.save()
      c.translate(site.x,site.y)
      c.scale(site.ao,site.ao*.76)
      const grad=c.createRadialGradient(0,0,0,0,0,1.57)
      grad.addColorStop(0,'#1c182bce')
      grad.addColorStop(.66,'#2413204a')
      grad.addColorStop(1,'#24132000')
      c.fillStyle=grad
      c.fillRect(-2,-2,4,4)
      c.restore()
    }
    await writeArt('soil-'+stage,out.toDataURL('image/webp',.95))
  }
}
