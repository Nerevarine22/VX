import { quality } from './quality.ts'
import { Bone, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshPhongMaterial, MeshBasicMaterial, Scene,
  ShaderMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Matrix3, Vector3, WebGLRenderTarget,
  type Camera, type WebGLRenderer } from 'three'
import type { BladePose, Combat, Point } from '../combat.ts'
import { tipHeight, type Role } from '../poses.ts'
import { assemble } from './rig.js'
import { animate, motion } from './motion.ts'
import { heading, sharedLight, zOf, type Lighting } from './light.ts'

// Convert the articulated model into one skin. Armor follows its own joint
// rigidly. Skin vertices are expressed in the undeformed rig's bind space.
function buildRig(kind:Role,existing?:BufferGeometry,blade=false,gear?:BladePose['gear']) {
  const scene=new Group()
  const rig=assemble(scene,kind,true,blade,gear)
  const bones:Bone[]=[]
  const parts:Mesh<BufferGeometry, MeshPhongMaterial|MeshBasicMaterial>[]=[]
  rig.root.traverse(node=>{
    if(node instanceof Bone)bones.push(node)
    if(node instanceof Mesh)parts.push(node)
  })
  scene.updateMatrixWorld(true)
  const skeleton=new Skeleton(bones)
  const geo=existing??new BufferGeometry()
  if(!existing){
    const normals:number[]=[],normalMatrix=new Matrix3()
    const uv:number[]=[],xyz:number[]=[],rgb:number[]=[],indices:number[]=[],weights:number[]=[],joints:number[]=[]
    const v=new Vector3()
    for(const part of parts){
      const base=xyz.length/3
      normalMatrix.getNormalMatrix(part.matrixWorld)
      const a=part.geometry.attributes.position
      const material=part.material
      const tint=material.color.clone().convertLinearToSRGB()
      const bone=bones.indexOf(part.parent as Bone)
      const antler=part.parent?.userData.antler
      const sheen=antler?3:material instanceof MeshBasicMaterial?2:material.shininess>10?1:0
      for(let i=0;i<a.count;i++){
        v.fromBufferAttribute(a,i).applyMatrix4(part.matrixWorld)
        xyz.push(v.x,v.y,v.z)
        v.fromBufferAttribute(part.geometry.attributes.normal,i).applyNormalMatrix(normalMatrix)
        normals.push(v.x,v.y,v.z)
        const map=part.geometry.attributes.uv
        if(material.userData.heraldry)uv.push(map.getX(i),map.getY(i))
        else uv.push(-1,-1)
        rgb.push(tint.r,tint.g,tint.b,sheen)
        joints.push(bone,0,0,0)
        weights.push(1,0,0,0)
      }
      if(part.geometry.index)for(const k of part.geometry.index.array)indices.push(base+k)
      else for(let k=0;k<a.count;k++)indices.push(base+k)
    }
    geo.setIndex(indices)
    geo.setAttribute('position',new Float32BufferAttribute(xyz,3))
    geo.setAttribute('normal',new Float32BufferAttribute(normals,3))
    geo.setAttribute('uv',new Float32BufferAttribute(uv,2))
    geo.setAttribute('dye',new Float32BufferAttribute(rgb,4))
    geo.setAttribute('skinIndex',new Uint16BufferAttribute(joints,4))
    geo.setAttribute('skinWeight',new Float32BufferAttribute(weights,4))
  }
  for(const part of parts)part.removeFromParent()
  return {rig,skeleton,geo}
}

// Each vertex belongs to a single joint, so one matrix fetch is enough in
// both the shaded and depth passes. The rig's root transform is in the bones.
const skin=/* glsl */`
  #include <skinning_pars_vertex>
  vec3 vertexWorld() {
    return (getBoneMatrix(skinIndex.x)*vec4(position,1.)).xyz;
  }
`

const character=/* glsl */`
  varying vec3 world, surfaceNormal;
  varying vec4 paint;
  uniform float flash,evade,team,fade,fury,tell;
  varying vec2 embroidery;
  varying vec3 restPosition;
  uniform sampler2D heraldry;
  uniform bool opponent;
  uniform vec4 hero;
  void main(){
    vec3 facet=normalize(cross(dFdx(world),dFdy(world)));
    vec3 curved=normalize(surfaceNormal);
    vec3 n=normalize(mix(facet,curved*sign(dot(curved,facet)),.71));
    // Let the turquoise hood show through the front rank in a tight melee.
    if(opponent && world.z>hero.z+8.){
      vec2 p=vec2(world.x-hero.x,.8*(world.z-hero.z)-.6*world.y+54.);
      if(length(p/vec2(30.,51.))<1. && mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y),3.)!=0.)discard;
    }
    vec3 eye=vec3(0.,.8,.6);
    vec3 ray=normalize(vec3(-.85,1.,-.38));
    vec3 pigment=paint.rgb;
    float metal=step(.5,paint.a);
    // Patterns belong to the moving surface. Never sample them in screen space.
    if(embroidery.x>=0.){
      pigment=texture2D(heraldry,embroidery).rgb*paint.rgb;
      float gilding=smoothstep(.08,.31,pigment.r-pigment.b)*smoothstep(.16,.39,pigment.g);
      metal=max(metal,gilding);
      pigment=pigment*1.19+gilding*vec3(.23,.18,.085);
    }
    // Broad temper and fine directional brush marks in the bind pose. Fade
    // the scratches at game distance so motion doesn't turn them into noise.
    vec3 local=restPosition;
    float brush=dot(local,vec3(32.,138.,17.));
    float grain=.5+.5*sin(brush+sin(local.x*61.));
    float patina=sin(17.*local.x+sin(local.y*25.))*cos(local.z*24.+local.y*12.);
    float fine=(grain-.5)*(1.-smoothstep(1.,3.2,fwidth(brush)));
    pigment*=1.+.064*patina+.085*fine;
    float glint=pow(max(0.,dot(n,normalize(eye+ray))),mix(7.,31.,metal));
    float lit=.34+.66*sunlight(world);
    float rim=pow(1.-clamp(dot(eye,n),0.,1.),2.5);
    float warm=max(dot(n,ray),0.);
    float cool=max(dot(n,normalize(vec3(.73,.49,-.9))),0.);
    vec3 gold=vec3(1.,.78,.4);
    vec3 sunHue=room>1.5 ? vec3(1.07,.98,.84) : vec3(1.13,.99,.79);
    vec3 bounce=vec3(.364,.405,.482)+.085*n.y;
    vec3 color=pigment*(bounce+.75*warm*sunHue*lit+.52*cool*vec3(.69,.84,1.));
    if(embroidery.x>=0.)color+=pigment*.185;
    color+=glint*mix(.046,.42,metal)*sunHue+(metal*.14+.085)*pow(cool,5.)*gold;
    vec3 tint=mix(vec3(1.,.56,.24),vec3(.29,1.,.94),team);
    color+=rim*(.14+metal*.14)*tint;
    color+=metal*vec3(.09,.085,.075)*smoothstep(.6,.97,n.y)*(.7+.3*patina);
    color+=.08*pigment*max(-n.z,0.);
    color*=.92+.08*smoothstep(-.1,.28,n.y);
    // Cool sky reflection on upward-facing bevels, dark lower edges between
    // overlapping plates. Leave enamel, eyes and the blade inlay emissive.
    color+=metal*vec3(.11,.16,.21)*smoothstep(.52,.93,n.y)*lit;
    color*=.83+.17*smoothstep(-.25,.42,n.y);
    // Plate catches a narrow blue horizon. Compress bright edges to retain
    // gold and steel color even where fire, glint and rim light coincide.
    color+=vec3(.091,.138,.172)*metal*pow(max(0.,1.-abs(n.y-.34)),6.);
    color*=.84+.16*smoothstep(0.,56.,world.y);
    color=min(color,vec3(.72))+.32*(1.-exp(-max(vec3(0.),color-.72)*3.));
    if(paint.a>2.5)color=mix(color,vec3(1.35,.39,.1)+.62*paint.rgb,fury);
    else if(paint.a>1.5)color=paint.rgb*1.16;
    color+=vec3(1.,.31,.036)*tell*(.092+.84*rim);
    color+=(castLight(world)*.26+fireLight(world)*.57)*(.39+pigment);
    color=mix(color,vec3(.22,1.,.92),evade*(.095+.49*rim));
    color=mix(color,vec3(1.,.95,.81),flash*(.43+.57*rim));
    color+=flash*(.34*metal+.46*rim)*vec3(1.,.68,.28);
    if(fade>0.) {
      float grain=fract(dot(floor(world/5.),vec3(.137,.669,.483)));
      float level=world.y/204.+grain*.34-fade*1.53;
      if(level<0.)discard;
      color=mix(vec3(1.,.61,.19),color,smoothstep(.06,.24,level));
    }
    gl_FragColor=vec4(color,1.);
  }
`

function actor(kind:Role,uniforms:Lighting,geometry?:BufferGeometry,blade=false,gear?:BladePose['gear']) {
  const {rig,skeleton,geo}=buildRig(kind,geometry,blade,gear)
  const state={fade:{value:0},flash:{value:0},evade:{value:0},team:{value:Number(kind==='hero')},fury:{value:0},tell:{value:0}}
  const material=new ShaderMaterial({
    uniforms:{...uniforms,...state,opponent:{value:blade&&kind!=='hero'}},side:DoubleSide,
    vertexShader:skin+`
      attribute vec4 dye;
      varying vec4 paint;
      varying vec3 world,surfaceNormal,restPosition;
      varying vec2 embroidery;
      void main(){
        mat4 joint=getBoneMatrix(skinIndex.x);
        world=(joint*vec4(position,1.)).xyz;
        // Cofactor transform preserves normals through the stretched vertical axis.
        mat3 m=mat3(joint);
        surfaceNormal=mat3(cross(m[1],m[2]),cross(m[2],m[0]),cross(m[0],m[1]))*normal;
        paint=dye;
        embroidery=uv;
        restPosition=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:sharedLight+character,
  })
  const mesh=new SkinnedMesh(geo,material)
  mesh.add(rig.root)
  mesh.bind(skeleton)
  mesh.frustumCulled=false
  return {kind,gear,mesh,state,rig,owner:null as Point|null,motion:motion({x:0,y:0},0),holdUntil:0}
}

const scale={hero:56,guard:48,archer:49,king:74}

export function company(uniforms:Lighting,compact:boolean,blade=false) {
  const actors=new Scene()
  const pool:ReturnType<typeof actor>[]=[]
  const shapes=new Map<string,BufferGeometry>()
  const anchor=new Vector3()
  const depth=new ShaderMaterial({
    side:DoubleSide,
    vertexShader:skin+`
      void main(){
        vec3 p=vertexWorld();
        vec2 coord=(p.xz+p.y*vec2(1.06,.67))/vec2(1536.,1280.);
        gl_Position=vec4(2.*coord,-p.y/440.,1.);
      }`,
    fragmentShader:'void main(){gl_FragColor=vec4(1.);}',
  })
  const mask=new WebGLRenderTarget(compact?768:1280,compact?640:1056,{depthBuffer:false})
  uniforms.shade.value=mask.texture
  const crystal=new Vector3()
  const trails:{x:number;z:number;stride:number;heading:number}[]=[]
  function allocate(kind:Role,gear?:BladePose['gear']) {
    const key=gear??kind
    const a=actor(kind,uniforms,shapes.get(key),blade,gear)
    shapes.set(key,a.mesh.geometry)
    actors.add(a.mesh)
    pool.push(a)
    return a
  }
  function update(s:Combat,reduced:boolean) {
    for(const a of pool){
      a.mesh.visible=false
      // Transfer the warmed-up rigs to the live cast on the first frame.
      if(blade&&a.owner&&a.owner!==s.player&&!s.enemies.some(e=>e===a.owner)
        &&!s.fx.some(f=>f.kind==='death'&&f.x===a.owner!.x&&f.y===a.owner!.y))a.owner=null
    }
    let running=0
    const place=(p:Point,role:Role,direction:number,hit:number,wind:number,release:number,dash:number,growth:number,pose?:BladePose)=>{
      let a=pool.find(it=>it.owner===p)
      const angle=blade?direction:heading(direction)
      if(!a){
        a=pool.find(it=>it.kind===role&&it.gear===pose?.gear&&!it.owner)??allocate(role,pose?.gear)
        a.owner=p
        a.motion=motion(p,angle)
        a.holdUntil=0
      }
      const k=scale[role]*growth*(pose?.duel&&pose.gear==='shield'?.96:
        blade?(role==='hero'?.93:role==='king'?.85:.84):1)
      a.mesh.visible=true
      a.mesh.rotation.y=0
      a.mesh.position.set(p.x-768,0,zOf(p.y+(blade?0:role==='king'?27:14)))
      a.mesh.scale.set(k,k*1.55,k)
      a.state.fade.value=0
      a.state.fury.value=Number(!!pose?.fury)
      a.state.tell.value=pose?.gear&&pose.wind>0?.45+.55*pose.wind:0
      a.state.flash.value=reduced?0:Math.min(pose?.duel?.38:.87,hit*7.4)
      a.state.evade.value=!reduced&&role==='hero'&&s.invulnerable>0?1:0
      // Sample the first impact pose once. Hold only that skeleton, leaving
      // the warning mesh, root motion and all non-participants independent.
      const hold=pose?.holdUntil??0
      if(!hold||hold!==a.holdUntil)
        animate(a.rig,a.motion,role,p,angle,s.seconds,wind,release,dash,hit,reduced,pose)
      a.holdUntil=hold
      if(pose?.tip&&(pose.glint||role==='hero'||pose.palm&&pose.wind>.7)){
        anchor.set(0,tipHeight(pose.gear),0)
        a.rig.limbs[0].grip.localToWorld(anchor)
        pose.tip.x=768+anchor.x
        pose.tip.y=512+anchor.z*.8-anchor.y*.6
        if(pose.palm){
          anchor.set(0,.22,0)
          a.rig.limbs[0].grip.localToWorld(anchor)
          pose.palm.x=768+anchor.x
          pose.palm.y=512+anchor.z*.8-anchor.y*.6
        }
      }
      if(pose?.crown){
        anchor.set(0,.1,.16)
        a.rig.head.localToWorld(anchor)
        pose.crown.x=768+anchor.x
        pose.crown.y=512+anchor.z*.8-anchor.y*.6
      }
      if(a.motion.mix>.25&&!reduced){
        const trail=trails[running]??={x:0,z:0,stride:0,heading:0}
        trail.x=a.mesh.position.x
        trail.z=a.mesh.position.z
        trail.stride=a.motion.cycle
        trail.heading=a.motion.pace
        running++
      }
      if(role==='hero'){
        crystal.set(0,1.06,0)
        a.rig.limbs[0].grip.localToWorld(crystal)
      }
    }
    place(s.player,'hero',s.dashTime?s.dashAngle:s.face,s.flash,s.blade?.wind??0,s.cast/.55,s.dashTime,1,s.blade)
    for(const e of s.enemies){
      const tell=e.windup[0]
      const growth=e.spawned&&!reduced?Math.min(1,.32+4.8*(s.roomTime-e.spawned)):1
      const elite=blade && e.bonus==='Momentum'
      place(e,e.kind,e.direction,e.flash,e.pose?.wind??(tell?1-tell.left/tell.duration:0),e.recoil/.28,0,growth*(elite?1.15:1),e.pose)
    }
    trails.length=running
    for(const a of pool){
      if(a.mesh.visible||!a.owner)continue
      // A removed enemy no longer has a target or attack. Keep only its
      // last skeletal pose briefly as the armor dissolves into the sparks.
      const old=a.owner
      const impact=!reduced&&s.fx.find(fx=>fx.kind==='death' && fx.age<.34 && fx.x===old.x && fx.y===old.y)
      if(!impact){a.owner=null;continue}
      const f=impact.age/.34
      a.mesh.visible=true
      a.mesh.position.y=18*f
      a.mesh.rotation.y=.19*f
      a.state.fade.value=f
      a.state.flash.value=.78*Math.max(0,1-4*f)
    }
  }
  function shadows(renderer:WebGLRenderer,camera:Camera){
    if(blade){
      if(quality.shadows==='low')return // Projected contact ellipses remain in marks.ts.
      const w=quality.shadows==='high'?1296:720
      if(mask.width!==w)mask.setSize(w,w*5/6)
    }
    renderer.setRenderTarget(mask)
    renderer.clear()
    for(const a of pool)if(a.state.fade.value>0)a.mesh.visible=false
    actors.overrideMaterial=depth
    renderer.render(actors,camera)
    actors.overrideMaterial=null
    for(const a of pool)if(a.owner)a.mesh.visible=true
    renderer.setRenderTarget(null)
  }
  function dispose() {
    for(const {mesh} of pool){mesh.material.dispose(); mesh.skeleton.dispose()}
    for(const geo of shapes.values())geo.dispose()
    mask.dispose()
    depth.dispose()
  }
  return {update,shadows,actors,crystal,trails,dispose}
}
