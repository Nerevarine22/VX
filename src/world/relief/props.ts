import { BufferAttribute, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedBufferGeometry,
  InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial, type Scene, type Texture } from 'three'
import type { Size, View } from './camera.ts'
import type { detailLimits } from './detail.ts'
import { materials, type Paints } from './paint.ts'
import type { Design } from './model.ts'
import { keepLight, sunProjection } from './keepLight.ts'
import { valleyEffect } from './valley.ts'
import { lanterns } from './lanterns.ts'
import { mast, towerHeights } from './castles.ts'
import { animation, moves } from './motion.ts'
import { designs, type DesignKey } from './models.ts'
import type { Site } from './scenery.ts'

function landscapeMaterial(keep?:Design,paint?:Paints,kind:'trees'|'rocks'|'village'|'keep'|'outpost'='village',yaw=0) {
  const tree=kind==='trees'
  return new ShaderMaterial({
    defines:keep?{FORTRESS:1,TOWERS:1}:kind==='outpost'?{TOWERS:1}:tree?{CROWN:1}:kind==='rocks'?{BOULDER:1}:paint?{VILLAGE:1}:{},
    uniforms:keep?{sunHeight:{value:keepLight(keep)},gate:{value:[Math.cos(yaw),Math.sin(yaw)]},...paint?.earth}:tree?{...paint?.canopy}:{...paint?.earth},
    side:DoubleSide,
    vertexShader:`
      attribute vec4 offset, pigment;
      attribute vec3 dye;
      #ifdef TOWERS
        attribute float corner;
        attribute vec4 lifts;
      #endif
      varying vec3 vColor;
      #ifdef FORTRESS
        varying vec3 sun;
        varying vec4 wall;
      #endif
      #ifdef CROWN
        attribute vec2 foliage;
        varying vec2 leaves;
        varying vec3 palette;
      #endif
      #ifdef VILLAGE
        varying vec3 local;
      #endif
      #ifdef BOULDER
        varying vec3 surface;
      #endif
      void main(){
        #ifdef CROWN
          leaves=foliage;
          if(foliage.x>=0.){
            // Alternate species inside the same batch, leaving the trunks unpainted.
            float flip=step(.5,fract(dot(offset.xz,vec2(17.13,9.739))));
            leaves.x=fract(foliage.x+flip*.5);
          }
          palette=dye;
          // Stretch each stand from its root, not the tip. Keep the base
          // planted and vary even neighbouring trees of the same species.
          float shape=fract(dot(offset.xz,vec2(7.31,13.827)))-.5;
          vec3 treePos=position*vec3(1.-shape*.24,1.+shape*.32,1.+shape*.18);
          treePos.xz+=vec2(.14,-.085)*shape*position.y;
        #endif
        #ifdef VILLAGE
          local=position;
        #endif
        vColor=pigment.rgb * mix(vec3(1.),dye,pigment.a);
        #ifdef FORTRESS
          sun=vec3(${sunProjection},position.y);
          wall=vec4(position,pigment.a);
          vColor*=mix(vec3(.42,.5,.64),vec3(1.045,1.,.987),smoothstep(-.01,.51,position.y));
        #else
          vColor*=mix(vec3(.51,.64,.76),vec3(1.06,1.045,1.),smoothstep(-.19,.36,position.y));
        #endif
        #ifdef TOWERS
          // Extend only the trunk. Preserve the roof pitch, UVs and the
          // existing baked shading of each turret in its own local space.
          vec3 keepPos=position;
          if(corner>.5)keepPos.y+=lifts[int(corner)-1]*smoothstep(.24,.533,position.y);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(keepPos*offset.w+offset.xyz,1.);
        #elif defined(CROWN)
          gl_Position=projectionMatrix*modelViewMatrix*vec4(treePos*offset.w+offset.xyz,1.);
        #elif defined(BOULDER)
          float seed=fract(dot(offset.xz,vec2(2.36,3.419)));
          vec3 slab=position*vec3(.88+.47*seed,1.13-.48*seed,.82+.35*seed);
          slab.y+=slab.z*(seed-.5);
          surface=slab*offset.w+offset.xyz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(surface,1.);
        #else
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position*offset.w+offset.xyz,1.);
        #endif
      }`,
    fragmentShader:`
      varying vec3 vColor;
      #ifdef FORTRESS
        uniform sampler2D sunHeight;
        uniform vec2 gate;
        ${materials}
        varying vec3 sun;
        varying vec4 wall;
        float shade(vec2 delta){
          float top=texture2D(sunHeight,sun.xy+delta).r*2.;
          return smoothstep(.035,.089,top-sun.z);
        }
        // Warm ashlar, cool slate and a sunlit lip along each shingle row.
        // Measure the footprint before staggering or wrapping the pattern.
        vec3 courses(){
          vec3 n=normalize(cross(dFdx(wall.xyz),dFdy(wall.xyz)));
          float slate=wall.w;
          vec3 footprint=fwidth(wall.xyz);
          bool side=abs(n.x)>abs(n.z);
          float rows=mix(15.,24.,slate),cols=mix(8.,14.,slate);
          float row=wall.y*rows;
          float col=(side?wall.z:wall.x)*cols;
          float px=max(footprint.y*rows,(side?footprint.z:footprint.x)*cols);
          col+=.5*mod(floor(row),2.);
          vec2 cell=floor(vec2(col,row)),uv=fract(vec2(col,row));
          float variation=fract(dot(cell,vec2(.373,.716))+.037*cell.x*cell.y)-.5;
          float seam=min(uv.y,uv.x*1.7);
          float joint=1.-smoothstep(0.,max(.115,px),seam);
          float lip=smoothstep(.76,1.,uv.y)*slate;
          float visible=(1.-smoothstep(.23,.58,px))*(1.-smoothstep(.75,.97,abs(n.y)));
          vec3 grain=mix(vec3(.176,.142,.112),vec3(.138,.175,.208),slate);
          vec3 relief=1.+visible*(grain*variation+.115*lip-.191*joint);
          if(hasEarth){
            // Sample masonry in the dominant wall plane. Roof rows always
            // run down from the ridge, including on the conical towers.
            vec2 face=vec2(side?wall.z:wall.x,-wall.y);
            vec2 stoneUV=abs(n.y)>.78?wall.xz:face;
            vec3 rock=swatch(vec2(1.,0.),stoneUV*1.77);
            vec3 tiles=swatch(vec2(1.),face*vec2(1.94,1.58));
            relief+=mix((tone(rock)-.362)*.78-.043,1.72*(tone(tiles)-.351)-.059,slate);
          }
          return relief;
        }
      #endif
      #ifdef CROWN
        varying vec2 leaves;
        varying vec3 palette;
        uniform sampler2D canopy;
        uniform bool hasCanopy;
      #endif
      #ifdef VILLAGE
        varying vec3 local;
        ${materials}
      #endif
      #ifdef BOULDER
        varying vec3 surface;
        ${materials}
      #endif
      void main(){
        vec3 ink=vColor;
        #ifdef CROWN
          if(hasCanopy&&leaves.x>=0.){
            vec4 leaf=texture2D(canopy,leaves);
            if(leaf.a<.41)discard;
            float value=dot(leaf.rgb,vec3(.265,.61,.125));
            float sun=smoothstep(.38,.89,value);
            // Preserve the seasonal canopy hue while applying the painted
            // shadows and warm tips to each separate layer of branches.
            vec3 tint=mix(palette,vec3(.95,.855,.49),sun*.57);
            vec3 lit=mix(ink,tint,.42);
            ink=lit*(.24+1.77*value)+vec3(.008,.032,.058)*(1.-value);
            ink+=vec3(.047,.065,.031)*sun;
          }
        #endif
        #ifdef BOULDER
          vec3 face=normalize(cross(dFdx(surface),dFdy(surface)));
          float sun=clamp(dot(face,vec3(-.616,.734,.286)),0.,1.);
          float peak=smoothstep(.54,1.42,surface.y);
          float silt=1.-smoothstep(.008,.138,surface.y);
          float grain=hasEarth?tone(swatch(vec2(1.,0.),surface.xz*.79+surface.y*vec2(.284,-.83))):.36;
          vec3 stone=mix(ink,vec3(.57,.612,.688),peak*.72);
          stone*=vec3(.69,.748,.857)+.419*sun+(grain-.36)*1.19;
          float ice=.64*peak*smoothstep(.55,.93,face.y+.87*(grain-.36));
          ink=mix(stone,vec3(.753,.797,.857)*(.544+.479*sun+grain*.29),ice);
          ink=mix(ink,vec3(.135,.235,.292)+.191*sun,.43*silt);
        #endif
        #ifdef VILLAGE
          if(hasEarth){
            vec3 n=normalize(cross(dFdx(local),dFdy(local)));
            vec2 uv=abs(n.y)>.79?local.xz:vec2(abs(n.x)>abs(n.z)?local.z:local.x,-local.y);
            vec3 stone=swatch(vec2(1.,0.),uv*1.74);
            float timber=smoothstep(.041,.16,ink.r-ink.b);
            float patina=tone(stone)-.36;
            vec2 roofUV=vec2(abs(n.x)>abs(n.z)?local.z:local.x,-local.y);
            float tiles=tone(swatch(vec2(1.),roofUV*3.1));
            if(timber>.55 && n.y>.21 && n.y<.94)ink*=1.+(tiles-.35)*1.3;
            ink*=vec3(.858,.881,.916)+patina*.97+timber*.048*sin(local.y*166.+local.x*13.);
          }
        #endif
        #ifdef FORTRESS
          vec2 d=vec2(.44)/vec2(textureSize(sunHeight,0));
          float shadow=.25*(shade(d)+shade(-d)+shade(vec2(d.x,-d.y))+shade(vec2(-d.x,d.y)));
          ink=mix(ink,ink*vec3(.505,.634,.783)+vec3(.024,.031,.048),shadow);
          ink*=courses();
          float painted=wall.w;
          vec3 bounce=vec3(.042,.078,.119)*(1.-smoothstep(.13,.61,wall.y));
          ink=ink*mix(vec3(.948,.966,.998),vec3(.897,.887,.94),painted)+bounce;
          ink=mix(ink,vec3(dot(ink,vec3(.27,.62,.11))),.087*painted);
          ink+=painted*vec3(.057,.086,.118)*smoothstep(.18,1.4,wall.y);
          // Steel-blue granite in skylight, with gilt left warm on the trim.
          float gold=smoothstep(.15,.49,ink.r-ink.b)*(1.-painted);
          vec3 granite=mix(vec3(tone(ink)),ink,.52)*vec3(.68,.767,.95);
          vec3 enamel=ink*vec3(.79,.845,.93);
          vec3 stone=mix(granite,enamel,painted)+vec3(.008,.014,.024);
          ink=mix(stone,mix(ink,vec3(tone(ink)),.17)*vec3(.923,.923,.854),gold);
          // Evaluate the pools of light in the keep's local frame. Moving
          // and scaling the whole model also moves its brass lanterns.
          vec2 front=mat2(gate.x,gate.y,-gate.y,gate.x)*wall.xz;
          vec3 p=vec3(abs(front.x),wall.y,front.y);
          vec3 d1=p-vec3(.177,.299,.706),d2=p-vec3(.164,.397,.592);
          float lamp=exp(-73.*dot(d1,d1))+.78*exp(-81.*dot(d2,d2));
          ink+=vec3(1.,.477,.097)*lamp*(.402+.267*shadow);
          if(vColor.r>1.23&&vColor.g>.74&&vColor.b<.51)
            ink=max(ink,vec3(1.,.837,.485));
        #else
          float value=dot(ink,vec3(.28,.57,.15));
          vec3 dusk=mix(vec3(value),ink,.78)*vec3(.717,.762,.92);
          ink=dusk+vec3(.014,.029,.058)*(1.-smoothstep(.15,.52,value));
        #endif
        gl_FragColor=vec4(ink,1.);
      }`,
  })
}
const still=landscapeMaterial()
const outpost=landscapeMaterial(undefined,undefined,'outpost')

// One draw per visible kind, not per chunk or castle. Both resolutions read
// the same compact list of transforms. No uploads on unchanged visibility.
function batch(scene:Group,items:Site[],near:Design,far:Design,material:ShaderMaterial,
    moving:Group,time:{value:number},sky?:{value:Texture},lifts?:number[][]) {
  const stride=lifts?11:7
  const buffer=new InstancedInterleavedBuffer(new Float32Array(items.length*stride),stride)
  buffer.setUsage(DynamicDrawUsage)
  function mesh({positions,colors,indices,joint,foliage,corners}:Design,paint:ShaderMaterial){
    const geo=new InstancedBufferGeometry()
    geo.setAttribute('position',new Float32BufferAttribute(positions,3))
    geo.setAttribute('pigment',new Float32BufferAttribute(colors,4))
    geo.setAttribute('offset',new InterleavedBufferAttribute(buffer,4,0))
    geo.setAttribute('dye',new InterleavedBufferAttribute(buffer,3,4))
    if(corners){
      geo.setAttribute('corner',new BufferAttribute(corners,1))
      geo.setAttribute('lifts',new InterleavedBufferAttribute(buffer,4,7))
    }
    if(foliage)geo.setAttribute('foliage',new Float32BufferAttribute(foliage,2))
    if(joint)geo.setAttribute('joint',new Float32BufferAttribute(joint,1))
    geo.setIndex(indices)
    const m=new Mesh(geo,paint)
    m.frustumCulled=false
    scene.add(m)
    return m
  }
  const full=mesh(near,material),lite=near!==far?mesh(far,lifts?outpost:still):undefined
  const group=items[0].kind,animated=moves(group)
  const effect=sky&&(group==='houses'||group==='bridge')
    ?valleyEffect(group,moving,buffer,time,sky,near.chimney):undefined
  const fort=group==='round'||group==='square'
  const order=new Int32Array(items.length).fill(-1)
  const trees=group==='pine'||group==='oak'
  const scales=fort||group==='flag'
  const bins=new Map<number,number[]>()
  items.forEach((p,i)=>{
    const key=Math.floor(p.x/6)+32*Math.floor(p.z/6)
    if(!bins.has(key))bins.set(key,[])
    bins.get(key)!.push(i)
  })
  return (v:View,{w,h}:Size,detail:ReturnType<typeof detailLimits>)=>{
    const min=group==='flag'?detail.castles:fort?0:trees?7:group==='bridge'?11:
      group==='wheel'||group==='rotor'||group==='tower'?15:
      group==='grove'||animated?Math.max(26,detail.trees):18
    if(v.scale<min){
      effect?.(0,v.scale,detail.trees)
      full.visible=false
      if(lite)lite.visible=false
      return false
    }
    const coarse=v.scale<(fort?detail.castles:group==='stone'?Math.max(42,detail.trees):detail.trees)
    const m=coarse&&lite?lite:full
    const cos=Math.cos(v.yaw),sin=Math.sin(v.yaw),tilt=Math.cos(v.tilt)
    const dx=w*.5/v.scale+(group==='gull'?4.2:fort?1.27:.98)
    const dz=h*.5/v.scale+(group==='gull'?7.9:fort?3.04:1.93)
    let count=0,changed=false
    // The viewport covers more ground along camera depth when tilted.
    // Gather all intersecting bins before testing individual objects.
    const rx=Math.abs(cos)*dx+Math.abs(sin)*dz/tilt,rz=Math.abs(sin)*dx+Math.abs(cos)*dz/tilt
    const lift=Math.sin(v.tilt)
    const step=trees&&v.scale<13?2:1
    for(let z=Math.max(0,Math.floor((v.z-rz)/6));z<=Math.min(12,(v.z+rz)/6);z++)
    for(let x=Math.max(0,Math.floor((v.x-rx)/6));x<=Math.min(17,(v.x+rx)/6);x++){
      const ids=bins.get(x+32*z)
      if(!ids)continue
      for(let j=0;j<ids.length;j+=step){
        const i=ids[j],p=items[i],x=p.x-v.x,z=p.z-v.z
        if(Math.abs(x*cos-z*sin)>dx||Math.abs((x*sin+z*cos)*tilt)>dz)continue
        if(animated){
          const radius=group==='gull'?4.13:group==='fish'?1:group==='stag'?.5:.62
          if(Math.abs(x*cos-z*sin)>w*.5/v.scale+radius||
            Math.abs((x*sin+z*cos)*tilt-(p.y-.235)*lift)>h*.5/v.scale+radius)continue
        }
        if(order[count]!==i||scales&&buffer.array[count*stride+3]!==Math.fround(p.size)){
          changed=true
          order[count]=i
          const index=count*stride
          buffer.array[index]=p.x
          buffer.array[index+1]=p.y
          buffer.array[index+2]=p.z
          buffer.array[index+3]=p.size
          buffer.array[index+4]=(p.tint>>16)/255
          buffer.array[index+5]=(p.tint>>8&255)/255
          buffer.array[index+6]=(p.tint&255)/255
          if(lifts)buffer.array.set(lifts[i],index+7)
        }
        count++
      }
    }
    full.visible=m===full&&count>0
    if(lite)lite.visible=m===lite&&count>0
    m.geometry.instanceCount=count
    if(changed){
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0,count*stride)
      buffer.needsUpdate=true
    }
    return effect?.(count,v.scale,detail.trees)||(animated&&count>0)
  }
}

let cached:ReturnType<typeof designs>|undefined
// Architectural variants share the placement rules of the original keeps.
// The roster index survives a relocation. A patch or bin index would not.
const stone=new Map<DesignKey,ShaderMaterial>()
export function props(scene:Scene,sites:Site[],time:{value:number},paint?:Paints,sky?:{value:Texture}){
  const forest=landscapeMaterial(undefined,paint,'trees')
  const boulder=landscapeMaterial(undefined,paint,'rocks')
  const village=landscapeMaterial(undefined,paint)
  const design=cached??=designs()
  const group=new Group(),moving=new Group()
  scene.add(group,moving)
  const groups=new Map<DesignKey,Site[]>()
  function insert(p:Site,key:DesignKey=p.kind){
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(p)
  }
  const lifts=new Map<Site,number[]>()
  const castles:((size:number)=>void)[]=[]
  for(const p of sites){
    if(p.kind==='round'||p.kind==='square'){
      lifts.set(p,towerHeights(castles.length))
      insert(p,castles.length%4<2?(p.kind==='round'?'spire':'gallery'):p.kind)
      const {mx,mz,yaw,peak}=mast(p.kind==='square')
      const flag:Site={...p,kind:'flag'}
      const dx=mx*Math.cos(yaw)+mz*Math.sin(yaw),dz=mz*Math.cos(yaw)-mx*Math.sin(yaw)
      const resize=(size:number)=>{
        if(p.size===size&&flag.y!==p.y)return
        p.size=flag.size=size
        flag.x=p.x+dx*size
        flag.y=p.y+(peak+.223)*size
        flag.z=p.z+dz*size
      }
      resize(p.size)
      insert(flag)
      castles.push(resize)
    }else if(p.kind==='pine'||p.kind==='oak'){
      // Clumps follow local conditions, independent of site ordering.
      const stand=Math.sin(p.x*1.13+p.z*.78)+Math.cos(p.z*1.56-p.x*.61)
      if(p.kind==='oak'&&stand<-.67)insert({...p,tint:0xacc063},'birch')
      else if(p.kind==='pine'&&stand>.65)insert({...p,tint:0x497574},'cedar')
      else insert(p)
    }else insert(p)
    if(p.kind==='wheel'){
      insert({...p,kind:'rotor',x:p.x+.324*Math.sin(.22),y:p.y+.628,z:p.z+.324*Math.cos(.22)})
    }
  }
  const lamps=lanterns()
  const batches=Array.from(groups,([kind,items])=>{
    const prop=items[0].kind
    const animated=moves(prop)
    const near=design(kind,false)
    if(near.lamps)lamps.add(items,near.lamps)
    if((prop==='round'||prop==='square')&&!stone.has(kind))stone.set(kind,landscapeMaterial(near,paint,'keep',mast(prop==='square').yaw))
    const material=animated?animation(prop,time):near.foliage?forest:prop==='stone'?boulder:stone.get(kind)??village
    return batch(animated?moving:group,items,near,design(kind,true),material,moving,time,sky,near.corners?items.map(p=>lifts.get(p)!):undefined)
  })
  const glow=lamps.build()
  group.add(glow.mesh)
  return {moving,render:(v:View,size:Size,detail:ReturnType<typeof detailLimits>,sizes:number[])=>{
    if(sizes.length===castles.length)castles.forEach((resize,i)=>resize(sizes[i]))
    glow.update(v.scale,detail.castles)
    let active=false
    for(const draw of batches)if(draw(v,size,detail))active=true
    return active
  },dispose:(final=false)=>{
    group.removeFromParent()
    moving.removeFromParent()
    for(const mesh of group.children)if(mesh instanceof Mesh)mesh.geometry.dispose()
    for(const mesh of moving.children)if(mesh instanceof Mesh){mesh.geometry.dispose();mesh.material.dispose()}
    glow.mesh.material.dispose()
    forest.dispose();village.dispose();boulder.dispose()
    if(!final)return
    for(const material of stone.values()){
      material.uniforms.sunHeight.value.dispose()
      material.dispose()
    }
    stone.clear()
    outpost.dispose();still.dispose()
  }}
}
