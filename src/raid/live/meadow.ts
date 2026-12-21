import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, PlaneGeometry, ShaderMaterial, type Scene } from 'three'
import { standards, channel } from '../field.ts'
import { sharedLight, zOf, type Lighting } from './light.ts'
import { generator } from './sites.ts'

// Thin triangular blades in clumps leave the trail and all three insignia
// clear. Only the tips catch wind. A runner parts nearby stems.
function grasses(stage:number,compact:boolean){
  const {sin,cos,abs,hypot,max,sqrt}=Math
  const rand=generator(stage*333+193)
  const positions:number[]=[],dyes:number[]=[],bend:number[]=[],faces:number[]=[]
  const grass=stage===1?['#b88432','#c07429','#a7903c','#dbb945','#c9a64b']:
    ['#639e44','#4f8f4b','#a0bd4e','#89a939','#a3c459']
  const colors=grass.map(c=>new Color(c).convertLinearToSRGB())
  const bloom=['#fff4c7','#f1c060','#ae96ed','#fffcea'].map(c=>new Color(c).convertLinearToSRGB())
  for(let i=0;i<(compact?1800:3400);i++){
    const y=rand()*1024,x=rand()*1536
    const r=hypot(x-768,(y-532)*1.2)
    const width=stage===2?sqrt(max(0,510**2-((y-538)*1.15)**2)):stage===1?255+.36*(y-210):514
    const margin=max(abs(x-768)-width,170-y,y-(stage===0?844:926))
    const rim=margin>-44
    if(r<150||stage===2&&r<435||margin>167||abs(x-channel(stage,y))<86)continue
    const mid=768+(stage===1?-47*sin(y/103):70*sin((y-190)/142)-27*sin(y/89))
    if(abs(x-mid)<109+rand()*37||stage===0&&abs(y-487-66*sin(x/175+.3))+.264*max(0,x-757)<59)continue
    if(!rim&&rand()<.51)continue
    const height=(rim?18:7)*(.56+rand()*.92)
    const color=colors[Math.floor(rand()*colors.length)]
    const flowers=rim&&rand()<.18?bloom[Math.floor(rand()*bloom.length)]:null
    for(let j=0;j<(rim?17:9);j++) {
      const a=j*2.4,rad=rand()*23
      const px=x-768+cos(a)*rad,pz=zOf(y)+sin(a)*rad
      const h=height*(.56+rand()*.6),w=1+h*.087
      const dx=cos(a)*h*.42,dz=sin(a)*h*.42
      const start=bend.length
      positions.push(px-w,0,pz,px+w,0,pz,px+dx,h,pz+dz)
      for(const v of [.49,.68,1.26])dyes.push(color.r*v,color.g*v,color.b*v)
      bend.push(0,0,h)
      faces.push(start,start+1,start+2)
      if(flowers && j%4===0) {
        const k=h*.175+1
        for(let n=0;n<4;n++){
          positions.push(px+dx+cos(n*1.57)*k,h+sin(n*1.57)*k,pz+dz+sin(n*1.57)*k*.44)
          dyes.push(flowers.r,flowers.g,flowers.b)
          bend.push(h)
        }
        faces.push(start+3,start+4,start+5,start+5,start+6,start+3)
      }
    }
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('tint',new Float32BufferAttribute(dyes,3))
  geometry.setAttribute('bend',new Float32BufferAttribute(bend,1))
  geometry.setIndex(faces)
  return geometry
}

export function meadow(scene:Scene,stage:number,u:Lighting,compact:boolean,flags=scene) {
  const leaves=new ShaderMaterial({
    side:DoubleSide,uniforms:u,
    vertexShader:sharedLight+`
      attribute vec3 tint;
      attribute float bend;
      uniform vec4 hero;
      varying vec3 tone;
      void main(){
        vec3 p=position;
        vec2 d=p.xz-hero.xz;
        float wind=sin(time*3.14+p.x*.022+p.z*.026)+.47*sin(p.z*.13+time*4.);
        p.x+=bend*(.16+.22*wind);
        float reach=max(0.,1.-length(d)/(68.+hero.w*54.));
        p.xz+=d*(reach*.019*bend);
        p.y*=1.-reach*.84;
        float edge=smoothstep(.32,1.17,length(p.xz/vec2(786.,662.)));
        vec3 light=room>1.5?vec3(.39,.55,.87):room>.5?vec3(1.19,.99,.74):vec3(1.1,1.09,.84);
        tone=tint*light*(.57+sunlight(p)*.47)*(1.-.45*edge)+vec3(.009,.022,.058);
        tone+=(castLight(p)+fireLight(p))*.34;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:'varying vec3 tone; void main(){ gl_FragColor=vec4(tone,1.); }',
  })
  const g=new Mesh(grasses(stage,compact),leaves)
  g.renderOrder=2
  scene.add(g)
  const silk=new ShaderMaterial({
    side:DoubleSide,uniforms:u,
    vertexShader:`
      uniform float time;
      varying vec2 cloth;
      varying float fold;
      void main(){
        vec3 p=position;
        cloth=uv;
        float a=time*4.-uv.x*7.+modelMatrix[3].x;
        fold=cos(a);
        p.z=uv.x*(8.*sin(a)+3.*uv.y);
        p.x-=11.*pow(uv.x,6.)*(1.-abs(2.*uv.y-1.));
        p.y-=uv.x*(3.*sin(a+.3)-4.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 cloth;
      varying float fold;
      uniform float cleared;
      void main(){
        vec2 q=abs(cloth-.5);
        float d=dot(abs(cloth-vec2(.33,.5)),vec2(1.63,1.));
        float edge=max(q.y,.74*q.x);
        float crest=max(step(.431,edge),step(.129,d)-step(.224,d));
        vec3 field=mix(vec3(.74,.131,.058),vec3(.014,.54,.45),cleared);
        vec3 color=mix(field,vec3(1.09,.836,.49),crest);
        gl_FragColor=vec4(color*(.92+fold*.154),1.);
      }`,
  })
  const cloth=new PlaneGeometry(74,57,20,6).translate(40,99,1)
  for(const [x,y] of standards[stage]){
    const flag=new Mesh(cloth,silk)
    flag.position.set(x-768,0,zOf(y))
    flags.add(flag)
  }
  return [leaves,silk]
}
