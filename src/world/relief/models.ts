import { Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, DoubleSide } from 'three'

type V=[number,number,number]
const tau=Math.PI*2
const point=(x:number,y:number,z:number,r:number,a:number):V=>[x+r*Math.cos(a),y,z+r*Math.sin(a)]
export const rgb=(c:number)=>[(c>>16)/255,(c>>8&255)/255,(c&255)/255]

// One vertex stream per design. Material colors are painted in display space.
// The fourth channel lets a roof, banner or tree take the instance's livery.
class Model {
  pos:number[]=[]
  paint:number[]=[]
  face(pts:V[],c:number,tint=0,light=1) {
    const color=rgb(c).map(v=>v*light)
    for(let i=2;i<pts.length;i++){
      this.pos.push(...pts[0],...pts[i-1],...pts[i])
      for(let j=0;j<3;j++)this.paint.push(...color,tint)
    }
  }
  ring(x:number,y:number,z:number,r:number,top:number,h:number,c:number,tint=0,n=8,angle=0) {
    const lid:V[]=[]
    for(let i=0;i<n;i++){
      const a=angle+i*tau/n,b=a+tau/n
      const A=point(x,y,z,r,a),B=point(x,y,z,r,b),C=point(x,y+h,z,top,b),D=point(x,y+h,z,top,a)
      const light=.76-.22*Math.cos((a+b)/2-.74)
      this.face(top?[A,B,C,D]:[A,B,D],c,tint,light)
      if(top)lid.push(D)
    }
    if(top)this.face(lid,c,tint,1.09)
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,c:number,tint=0,angle=0) {
    const ca=Math.cos(angle),sa=Math.sin(angle)
    const corner=(i:number,j:number,k:number):V=>[x+(i*w*ca-k*d*sa)*.5,y+j*h,z+(k*d*ca+i*w*sa)*.5]
    const a=corner(-1,0,-1),b=corner(1,0,-1),e=corner(1,0,1),f=corner(-1,0,1)
    const A=corner(-1,1,-1),B=corner(1,1,-1),E=corner(1,1,1),F=corner(-1,1,1)
    this.face([A,B,E,F],c,tint,1.12)
    this.face([a,b,B,A],c,tint,.87+.11*sa)
    this.face([b,e,E,B],c,tint,.7-.15*ca)
    this.face([e,f,F,E],c,tint,.68-.08*sa)
    this.face([f,a,A,F],c,tint,.81+.13*ca)
  }
  private positions?:Float32BufferAttribute
  private colors?:Float32BufferAttribute
  instances(values:Float32Array) {
    const geo=new InstancedBufferGeometry()
    geo.setAttribute('position',this.positions??=new Float32BufferAttribute(this.pos,3))
    geo.setAttribute('pigment',this.colors??=new Float32BufferAttribute(this.paint,4))
    const offset=new Float32Array(values.length/7*4),dye=new Float32Array(values.length/7*3)
    for(let i=0;i<values.length/7;i++){
      offset.set(values.subarray(i*7,i*7+4),i*4)
      dye.set(values.subarray(i*7+4,i*7+7),i*3)
    }
    geo.setAttribute('offset',new InstancedBufferAttribute(offset,4))
    geo.setAttribute('dye',new InstancedBufferAttribute(dye,3))
    geo.instanceCount=values.length/7
    const mesh=new Mesh(geo,modelMaterial)
    // The camera culls whole patches, which include every scaled instance.
    mesh.frustumCulled=false
    return mesh
  }
}

export const modelMaterial=new ShaderMaterial({
  side:DoubleSide,
  vertexShader:`
    attribute vec4 offset;
    attribute vec4 pigment;
    attribute vec3 dye;
    varying vec3 vColor;
    void main(){
      vColor=pigment.rgb * mix(vec3(1.),dye,pigment.a);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position*offset.w+offset.xyz,1.);
    }`,
  fragmentShader:`
    varying vec3 vColor;
    void main(){gl_FragColor=vec4(vColor,1.);}`,
})

const stone=0xd7c6ac, trim=0xeee0c4, dark=0x493d35
function castle(style:number,low:boolean) {
  const m=new Model()
  const crenels=(x:number,y:number,z:number,r:number,n:number,s:number)=>{
    for(let i=0;i<n;i++) {
      const a=i*tau/n
      m.box(x+r*Math.cos(a),y,z+r*Math.sin(a),s,s*1.1,s*1.2,trim,0,a)
    }
  }
  const turret=(x:number,z:number,r:number,y:number,h:number,spire:boolean)=>{
    const n=low?5:9
    m.ring(x,.042,z,r*1.1,r,y-.042,stone,0,n)
    if(!low){
      m.ring(x,y-.067,z,r*1.05,r*1.2,.037,0x99876e,0,n)
      m.ring(x,y-.03,z,r*1.21,r*1.21,.048,trim,0,n)
      for(let i=0;i<5;i++){
        const angle=i*tau/5+.29
        const [wx,,wz]=point(x,0,z,r*1.003,angle)
        m.box(wx,y-.17,wz,.016,.08,r*.28,0x363941,0,angle)
      }
    }
    if(spire){
      m.ring(x,y+.018,z,r*1.51,0,h,0xeaf6fa,1,n)
      if(!low){
        m.ring(x,y+.008,z,r*1.52,r*1.53,.026,0x667080,.8,n)
        m.ring(x,y+.021,z,r*1.54,r*1.31,.052,0xd9ddef,1,n)
        for(let k=1;k<=3;k++) {
          const band=1-k*.216
          m.ring(x,y+.018+h*(1-band),z,r*band*1.56,r*band*1.47,.019,0xc9c9c9,1,n)
        }
        m.ring(x,y+h-.05,z,.022,0,.086,0xf2d99a,0,5)
      }
    } else if(!low)crenels(x,y+.01,z,r,7,.044)
  }
  m.ring(0,-.085,0,.591,.532,.155,0x817763,0,10)
  m.ring(0,.069,0,.54,.532,.04,0xc4b597,0,10)
  m.box(0,.102,0,.744,.046,.665,0x8e7962)
  for(const sign of [-1,1]){
    m.box(0,.127,sign*.306,.715,.18,.061,stone)
    m.box(sign*.339,.127,0,.063,.18,.619,stone)
    m.box(0,.297,sign*.309,.721,.037,.073,trim)
    m.box(sign*.342,.297,0,.075,.037,.587,trim)
  }
  if(!low){
    for(const sign of [-1,1])for(let i=-2;i<=2;i++){
      m.box(i*.103,.33,sign*.321,.057,.077,.064,stone)
      m.box(sign*.354,.33,i*.09,.058,.07,.052,trim)
    }
    for(const dir of [-1,1])for(let i=0;i<4;i++){
      m.box(dir*.373,.167+(i%2)*.035,.095*i-.15,.012,.021,.05,0xa3947f)
      m.box(dir*(.127+(i%2)*.054),.16+i*.032,.338,.063,.024,.008,0xb6a489)
    }
    m.box(0,.095,.353,.201,.245,.08,0xbaa88d)
    m.box(0,.335,.358,.242,.041,.12,trim)
    for(let i=-1;i<=1;i++)m.box(i*.084,.38,.385,.054,.049,.06,stone)
    m.box(0,.091,.397,.126,.18,.017,0x362e29)
    m.box(0,.09,.408,.108,.143,.018,0x78543b)
    for(let i=-1;i<=1;i++)m.box(i*.032,.145,.418,.007,.104,.007,0x34281c)
    for(const sign of [-1,1]){
      m.box(sign*.086,.112,.412,.032,.181,.046,trim)
      m.box(sign*.066,.271,.408,.073,.047,.037,trim,0,sign*.28)
      m.box(sign*.165,.279,.346,.068,.027,.018,trim)
      m.box(sign*.165,.151,.347,.057,.124,.019,0xf8f4f2,1)
    }
    m.box(0,.08,.48,.178,.024,.164,0xb59a71)
    for(const sign of [-1,1])m.box(sign*.095,.095,.475,.021,.025,.18,dark)
    m.box(0,.146,0,.472,.544,.342,stone)
    m.box(0,.408,0,.496,.048,.36,0xbaa890)
    m.box(0,.655,0,.506,.041,.367,trim)
    for(let i=-1;i<=1;i++)for(const sign of [-1,1]){
      m.box(i*.11,.48,.174*sign,.036,.113,.01,dark)
      m.box(i*.11,.503,.18*sign,.018,.065,.009,0xffc76c)
    }
    for(const sign of [-1,1]){
      m.box(.235*sign,.476,.038,.018,.175,.094,0xf0f4f2,1)
      m.box(.235*sign,.46,.038,.021,.025,.099,trim)
    }
  }
  for(const i of [-1,1])for(const j of [-1,1]){
    const peak=j===-1 || (style===0 && i===1) || style===2
    const rise=style===1&&i===1&&j===-1?.18:0
    turret(i*.339,j*.291,.111,(j===1?.411:.62)+rise,style===2?.25:.33,peak)
  }
  const top=style===1?1.26:style===2?1.42:1.35
  turret(-.039,-.052,.185,.854,top-.854,true)
  if(!low){
    turret(.174,-.117,.104,.775,.32,style!==2)
    turret(-.188,.117,.093,style===0?.835:.73,.285,true)
    if(style===2)turret(.208,.144,.092,.673,.3,true)
  }
  m.box(-.04,top-.04,-.052,.02,.305,.02,dark)
  m.face([[-.03,top+.25,-.052],[.133,top+.234,-.011],[.133,top+.09,-.011],[-.03,top+.11,-.052]],0xffffff,1)
  m.face([[.133,top+.234,-.011],[.345,top+.196,-.078],[.133,top+.09,-.011]],0xc9d5d9,1)
  const a=[-.43,.32,.58][style]
  for(let i=0;i<m.pos.length;i+=3){
    const x=m.pos[i],z=m.pos[i+2]
    m.pos[i]=x*Math.cos(a)-z*Math.sin(a)
    m.pos[i+2]=z*Math.cos(a)+x*Math.sin(a)
  }
  return m
}

export const forts=[0,1,2].map(i=>castle(i,false))
export const outpost=castle(0,true)
export function grove(small:boolean,deciduous=false) {
  const m=new Model()
  if(small) {
    m.ring(0,0,0,.382,0,1,0xd3d8de,1,4)
  }else{
    m.ring(0,0,0,.073,.042,.36,0x694d36,0,4)
    if(deciduous) {
      m.ring(0,.18,0,.22,.43,.36,0x9ba29b,1,6)
      m.ring(0,.54,0,.43,.225,.338,0xffffff,1,6)
    }else{
      m.ring(0,.134,0,.34,0,.51,0x9faaa0,1,6)
      m.ring(0,.355,0,.283,0,.477,0xd1d6ce,1,6,.38)
      m.ring(0,.547,0,.215,0,.53,0xffffff,1,5)
    }
  }
  return m
}
export const spruce=grove(false), oak=grove(false,true), woods=grove(true)
export const rock=new Model()
rock.ring(0,-.1,0,.62,.427,.46,0xbabfc3,1,5)
rock.ring(0,.36,0,.427,.134,.28,0xe4e5de,1,5)

export const hamlet=new Model()
for(const [x,z,k] of [[0,0,1],[.18,.077,.75],[-.11,.153,.68]]){
  const w=.082*k,h=.119*k,r=.042*k
  const wall=0xe9c28e
  hamlet.box(x,-.04,z,w*2,h+.04,r*2,wall)
  for(const sign of [-1,1]) {
    const a=x+sign*w
    hamlet.face([[a,h,z-r],[a,h,z+r],[a,h+.067*k,z]],wall)
    hamlet.face([[x-w*1.18,h-.015,z+sign*r*1.26],[x+w*1.18,h-.015,z+sign*r*1.26],
      [x+w*1.18,h+.067*k,z],[x-w*1.18,h+.067*k,z]],sign===1?0x9f5130:0xe08952)
  }
  hamlet.box(x-w*.45,h,z,.019,h*.72,.023,0x887369)
  hamlet.box(x,.007,z+r,.032*k,.065*k,.012,0x583e2f)
}
export const bridge=new Model()
for(let i=-7;i<=7;i++){
  const y=.065*(1-(i/7)**2)
  bridge.box(i*.066,y,0,.064,.04,.169,0xb88c61)
  for(const sign of [-1,1]){
    if(i%2===0)bridge.box(i*.066,-.2,sign*.071,.026,y+.304,.027,0x77553a)
    bridge.box(i*.066,y+.068,sign*.077,.071,.016,.016,0x916a44)
  }
}
