import * as T from 'three'
import { braziers } from '../../src/raid/field.ts'
import { ground } from './ground.js'
import { illuminate } from './lighting.js'
import { layout } from './scenery.js'

const w=1536,h=1024,tilt=.8
const camera=new T.OrthographicCamera(-w/2,w/2,h/2,-h/2,1,4400)
camera.position.set(0,1600,1200)
camera.lookAt(0,0,0)

function render(renderer,c,sites,stage) {
  const geometry=new T.BufferGeometry()
  const xyz=[],rgb=[],index=[]
  for(const {design,x,y,k,z,height,tint,yaw,ao} of sites) {
    const root=xyz.length/3
    const tintColor=new T.Color(tint).convertLinearToSRGB()
    const {positions:p,colors:v,indices}=design
    const co=Math.cos(yaw),si=Math.sin(yaw)
    for(let i=0,j=0;i<p.length;i+=3,j+=4){
      const a=p[i]*k,b=p[i+2]*z
      xyz.push(x-w/2+a*co+b*si,p[i+1]*height,(y-h/2)/tilt+b*co-a*si)
      if(v[j+3])rgb.push(tintColor.r*v[j],tintColor.g*v[j+1],tintColor.b*v[j+2])
      else rgb.push(v[j],v[j+1],v[j+2])
    }
    for(const i of indices)index.push(root+i)
    if(!ao)continue
    c.save()
    c.translate(x,y)
    c.scale(ao,ao*.75)
    const fog=c.createRadialGradient(0,0,0,0,0,1.6)
    fog.addColorStop(0,'#19152bdd')
    fog.addColorStop(.6,'#24192c55')
    fog.addColorStop(1,'#24253100')
    c.fillStyle=fog
    c.fillRect(-2,-2,4,4)
    c.restore()
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('pigment',new T.Float32BufferAttribute(rgb,3))
  geometry.setIndex(index)
  illuminate(renderer,camera,geometry,c.canvas,stage)
  geometry.dispose()
}

function firelight(c,stage) {
  c.save()
  c.globalCompositeOperation='lighter'
  function lamp(x,y,r,power){
    const gradient=c.createRadialGradient(x,y,0,x,y,r)
    gradient.addColorStop(0,'#ff9b39')
    gradient.addColorStop(.28,'#ff6225ad')
    gradient.addColorStop(.61,'#f755212d')
    gradient.addColorStop(1,'#ff742000')
    c.globalAlpha=power
    c.fillStyle=gradient
    c.fillRect(x-r,y-r,2*r,2*r)
  }
  if(stage===2)for(const {x,y,scale} of braziers){
    lamp(x,y-60*scale,172,.58)
    lamp(x+(x<768?34:-34),y+11,113,.23)
  }
  if(stage===0) for(const s of [-1,1]){
    lamp(768+s*71,111,53,.89)
    lamp(768+s*71,148,73,.21)
  }
  c.restore()
}

export async function bake() {
  const gpu=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
  gpu.setSize(w*1.5,h*1.5)
  gpu.setClearColor(0,0)
  const frame=document.createElement('canvas')
  frame.width=w
  frame.height=h
  const c=frame.getContext('2d')
  for(const [stage,name] of ['march','pass','rise'].entries()) {
    let seed=19997+stage*3152
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    ground(c,stage,rand)
    render(gpu,c,layout(stage,rand),stage)
    firelight(c,stage)
    const grad=c.createRadialGradient(w/2,520,368,w/2,520,952)
    grad.addColorStop(0,'#071d2800')
    grad.addColorStop(.61,'#0c151f29')
    grad.addColorStop(1,'#050d23a6')
    c.fillStyle=grad
    c.fillRect(0,0,w,h)
    await writeArt(name,frame.toDataURL('image/webp',.93))
  }
  gpu.dispose()
}
