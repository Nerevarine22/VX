import { AdditiveBlending, Color, DynamicDrawUsage, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, type Vector3 } from 'three'
import { braziers } from '../field.ts'
import { warded, type Combat } from '../combat.ts'
import type { company } from './actors.ts'
import { zOf, type Lighting } from './light.ts'

const {sin,cos,PI}=Math

// Soft emission and small shards share one stream of camera-facing quads.
// The light they cast onto nearby surfaces is evaluated in light.ts.
export function magic(u:Lighting){
  const scene=new Scene()
  const size=768
  const base=new PlaneGeometry(2,2)
  const geo=new InstancedBufferGeometry()
  geo.setAttribute('position',base.attributes.position)
  geo.setIndex(base.index)
  const buffer=(name:string)=>{
    const a=new InstancedBufferAttribute(new Float32Array(4*size),4)
    a.setUsage(DynamicDrawUsage)
    geo.setAttribute(name,a)
    return a
  }
  const place=buffer('place'),shape=buffer('shape'),dye=buffer('dye')
  const mat=new ShaderMaterial({
    transparent:true,blending:AdditiveBlending,depthWrite:false,
    vertexShader:`
      attribute vec4 place,shape,dye;
      varying vec2 q;
      varying float shapeId;
      varying vec4 paint;
      void main(){
        q=position.xy;
        shapeId=shape.w;
        paint=dye;
        vec4 center=viewMatrix*vec4(place.xyz,1.);
        float c=cos(shape.z),s=sin(shape.z);
        center.xy+=mat2(c,s,-s,c)*(shape.xy*q);
        center.z+=place.w;
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`
      varying vec2 q;
      varying float shapeId;
      varying vec4 paint;
      void main(){
        float d=dot(q,q);
        float f=max(0.,1.-sqrt(d));
        float alpha=f*f;
        if(shapeId>.5)alpha=1.-smoothstep(.58,1.,abs(q.x)+abs(q.y));
        if(shapeId>1.5)alpha=1.-smoothstep(.36,1.,d);
        if(shapeId>2.5)alpha=pow(max(0.,1.-abs(q.y)),2.)*(q.x+1.)*.5;
        gl_FragColor=vec4(paint.rgb,paint.a*alpha);
      }`,
  })
  const stream=new Mesh(geo,mat)
  stream.frustumCulled=false
  stream.renderOrder=2
  scene.add(stream)
  const shield=new Mesh(new SphereGeometry(117,48,24),new ShaderMaterial({
    uniforms:u,transparent:true,depthWrite:false,blending:AdditiveBlending,
    vertexShader:`
      varying vec3 n;
      varying vec2 v;
      void main(){n=normalMatrix*normal; v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec3 n;
      varying vec2 v;
      uniform float time;
      void main(){
        float rim=pow(max(0.,1.-normalize(n).z),3.);
        vec2 cell=abs(fract(vec2(v.x*18.+time*.42,v.y*9.))-.5);
        float star=1.-smoothstep(.06,.11,abs(cell.x+cell.y-.25));
        float band=1.-smoothstep(.009,.016,abs(v.y-.5-.068*sin(v.x*18.85+time)));
        gl_FragColor=vec4(1.,.692,.262,.034+.73*rim+.062*star+.22*band);
      }`,
  }))
  scene.add(shield)
  let used=0
  const rgb=new Color()
  function mote(x:number,h:number,z:number,w:number,b:number,color:number,alpha:number,id=0,a=0,lift=18){
    if(used===size||w<=0||b<=0)return
    rgb.setRGB((color>>16)/255,((color>>8)&255)/255,(color&255)/255)
    place.setXYZW(used,x,h,z,lift)
    shape.setXYZW(used,w,b,a,id)
    dye.setXYZW(used,rgb.r,rgb.g,rgb.b,alpha)
    used++
  }
  function update(s:Combat,stone:Vector3,reduced:boolean,trails:ReturnType<typeof company>['trails']){

    const t=u.time.value
    used=0
    if(s.room===2)for(const {x,y,scale} of braziers){
      const h=177*scale,z=zOf(y),a=x-768
      mote(a,h+15,z,139,139,0xff5910,.62,0,0,58)
      for(let j=0;j<13;j++){
        const age=(j*.314+t*(.56+j*.07))%1
        const dx=14*sin(j*9.41+t*4)+age*age*17
        const d=1-age
        mote(a+dx,h+age*54,z,11*d,30*d,j%3===0?0xffbc29:0xff4708,.87,1,.12*sin(j+t),34)
        mote(a+dx*1.38,h+age*112,z,2,5,0xffba4a,d,1,-.25,31)
      }
    }
    if(s.room===0)for(const dir of [-1,1]){
      mote(dir*71,70,zOf(118)+49,65,65,0xff6822,.77+.056*sin(t*8),0,0,36)
    }
    if(!reduced)for(let i=0;i<53;i++){
      const x=(i*382.5+t*(13+(i%5)*7))%1712-856
      const z=(i*277)%1320-622+24*cos(t+i)
      const height=28+((1024+i*67-19*t)%127+127)%127
      const ember=s.room===2
      mote(x,height,z,ember?3:6,1.8+sin(i+t*4),ember?0xffad58:i%3?0xffda62:0xdafaab,.44+.32*cos(i+t*2),1,i+1.57*t)
    }
    for(const trail of trails)for(let i=0;i<5;i++){
      const f=(Math.abs(trail.stride/PI)+i*.19)%1
      const x=trail.x-cos(trail.heading)*(18+f*37)+sin(i*5.52)*14
      const z=trail.z-sin(trail.heading)*(18+f*38)+cos(i*1.99)*10
      mote(x,7+f*34,z,9+f*10,9+f*12,0xffd59e,.26*(1-f))
      mote(x,6+34*f,z,1.8,2.8+2*f,0xffdfab,.64*(1-f),1,f*6)
    }
    const {x,y,z}=stone
    const power=reduced?0:s.cast/.55
    mote(x,y,z,28+power*39,29+power*39,0x04ffdf,.43+.28*power,0,0,11)
    mote(x,y,z,13+power*13,1.7,0xbfffff,.74,1,0,13)
    if(s.dashTime>0&&!reduced)mote(s.player.x-768,55,zOf(s.player.y),103,124,0x19edd3,.39)
    shield.visible=warded(s)
    if(shield.visible){
      const king=s.enemies.find(e=>e.kind==='king')!
      shield.position.set(king.x-768,120,zOf(king.y+14))
      for(let j=0;j<8;j++){
        const a=j*PI/4+t*.92
        mote(king.x-768+119*sin(a),120+18*sin(a*3+t),zOf(king.y+14)+120*cos(a),7,14,0xffb436,.96,1)
      }
    }
    for(const b of s.bolts){
      const a=b.direction,dir=cos(a),v=sin(a)/.8
      // A short muzzle trail joins the moving crystal to the ballistic
      // path. Hostile bolts retain a high-contrast outline above the scene.
      const kick=b.hostile?0:Math.max(0,1-(1.75-b.life)/.117)**2
      const bx=(b.x-768)*(1-kick)+x*kick,bz=zOf(b.y)*(1-kick)+z*kick
      const bh=33+(y-33)*kick
      const color=b.hostile?0xff4910:0x07ffdb
      // Bolt tips sit directly above the same coordinates used by hit tests.
      mote(bx,bh,bz,61,61,color,.84)
      mote(bx-dir*37,bh,bz-v*37,37,12,color,.93,3,-a)
      mote(bx,bh,bz,16,8,b.hostile?0xffd065:0xbdffff,1,1,-a)
      if(!b.hostile){
        mote(bx,bh,bz,12,8,0xdfffff,1,2,-a)
        const spread=reduced?0:sin(t*19)
        for(let j=0;j<24;j++){
          const f=j/24,d=69*f,side=sin(f*PI*2)*spread*(8-4*f)
          mote(bx-dir*d,bh+side,bz-v*d,4,1.82,0x98fff6,.88*(1-f),2,-a)
        }
      }
      if(!reduced)for(let j=1;j<13;j++){
        const f=(t*3.51+.217*j)%1,d=8+f*74
        const side=(5+f*11)*sin(t*11+j*8.6)
        mote(bx-dir*d,bh+side,bz-v*d,4*(1-f),2.3,color,.92,2,-a)
      }
    }
    if(!reduced)for(const fx of s.fx){
      const f=fx.age/.62
      const signal=fx.area?.label==='Signal burst'
      const color=signal?0xad50ff:fx.kind==='spark'||fx.kind==='dash'?0x27ffe3:0xff8625
      const bx=fx.x-768,bz=zOf(fx.y)
      if(fx.kind==='dash') {
        mote(bx,47,bz,43,83,color,.23*(1-f))
        if(f<.47){
          const a=s.dashAngle
          for(let i=-1;i<=1;i++)mote(bx-sin(a)*i*23,50+i*27,bz+cos(a)*i*29,33,2.5,
            0x57ffdf,.51*(1-2*f),3,-a)
        }
        continue
      }
      if(fx.area?.shape==='sector')continue
      const energy=fx.kind==='death'||fx.kind==='blast'
      const radius=energy?116:54
      mote(bx,48,bz,radius,radius,color,(1-f)**3,0,0,65)
      for(let i=0;i<(energy?24:8);i++){
        const a=i*2.41,r=radius*(1-(1-f)**3)*(.46+(i%5)*.12)
        const h=22+(energy?349:196)*f*(1-f)-20*f
        mote(bx+r*cos(a),h,bz+r*sin(a),3.5*(1-f),12*(1-f),i%3?color:0xffefa6,1-f,1,a,23)
      }
    }
    if(s.phase==='exit')for(let i=0;i<28;i++){
      const f=(i*.123+t*.67)%1
      mote(85*sin(i*2.4),146*f,zOf(228)+60*cos(i*2.4),3,14,0x45f5cb,1-f,1)
    }
    geo.instanceCount=used
    place.needsUpdate=shape.needsUpdate=dye.needsUpdate=true
  }
  return {scene,update,dispose(){
    for(const res of [base,geo,mat,shield.material,shield.geometry])res.dispose()
  }}
}
