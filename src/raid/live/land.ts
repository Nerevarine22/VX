import { Color, DepthTexture, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderTarget, type Camera, type Texture, type WebGLRenderer } from 'three'
import { generator, seedForField } from './sites.ts'
import { layout, type Site } from './scenery.js'
import { sharedLight, zOf, type Lighting } from './light.ts'
import { meadow } from './meadow.ts'

const noise=/* glsl */`
  float hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1137,.1371));
    q+=dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }
  float fb(vec2 p){
    vec2 f=fract(p),i=floor(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
`
const transforms=/* glsl */`
  attribute vec4 offset,pigment,scaleYaw;
  attribute vec3 dye;
  uniform float time;
  vec3 site(){
    vec3 p=position*scaleYaw.xyz;
    vec2 dir=vec2(cos(scaleYaw.w),sin(scaleYaw.w));
    p.xz=mat2(dir.x,-dir.y,dir.y,dir.x)*p.xz;
    float wind=sin(time*1.92+offset.x*.015+offset.z*.022)+.54*sin(time*3.04+position.y*.97+offset.z);
    p.x+=wind*max(p.y,0.)*offset.w;
    return p+offset.xyz;
  }
`

// Frontier dyes are carried per instance. Forest, campsite and battlements
// take one draw per design rather than one per branch or stone.
function scatter(scene:Scene,material:ShaderMaterial,items:Site[]){
  const batches=new Map<string,Site[]>()
  for(const site of items){
    if(!batches.has(site.kind))batches.set(site.kind,[])
    batches.get(site.kind)!.push(site)
  }
  const color=new Color()
  for(const [kind,places] of batches){
    const {positions,colors,indices}=places[0].design
    const geo=new InstancedBufferGeometry()
    const offsets:number[]=[],hues:number[]=[],sizes:number[]=[]
    const sway=['pine','oak'].includes(kind)?.019:['bush','daisies'].includes(kind)?.124:0
    for(const {x,y,k,height,z,yaw,tint} of places) {
      color.set(tint).convertLinearToSRGB()
      offsets.push(x-768,0,zOf(y),sway)
      sizes.push(k,height,z,yaw)
      hues.push(color.r,color.g,color.b)
    }
    geo.setAttribute('position',new Float32BufferAttribute(positions,3))
    geo.setAttribute('pigment',new Float32BufferAttribute(colors,4))
    geo.setAttribute('offset',new InstancedBufferAttribute(new Float32Array(offsets),4))
    geo.setAttribute('scaleYaw',new InstancedBufferAttribute(new Float32Array(sizes),4))
    geo.setAttribute('dye',new InstancedBufferAttribute(new Float32Array(hues),3))
    geo.setIndex(indices)
    geo.instanceCount=places.length
    const mesh=new Mesh(geo,material)
    mesh.frustumCulled=false
    scene.add(mesh)
  }
}

const surfaceShader=/* glsl */`
  varying vec3 world,tint;
  uniform sampler2D canopy,land,shade;
  void main(){
    vec2 p=world.xz;
    vec2 uv=vec2(.5+p.x/1536.,.5-p.y/1280.);
    vec3 base=tint;
    float shadeDepth=texture2D(sun,atlas(world,1.)).r*340.-world.y;
    float spread=clamp(shadeDepth*.036+1.,1.,7.);
    float shadow=0.,occ=0.;
    vec2 spoke=vec2(1.,0.);
    for(int i=0;i<6;i++){
      float f=(float(i)+.5)/6.;
      float d=texture2D(sun,atlas(world,1.)+spoke*(spread*f/1930.)).r*340.-world.y;
      shadow+=smoothstep(2.,6.,d);
      float reach=4.+34.*f*f;
      float above=texture2D(canopy,atlas(world,0.)+spoke*reach/2000.).r*340.-world.y;
      occ+=smoothstep(.12,1.8,(above-2.)/reach);
      spoke=mat2(-.73737,.67549,-.67549,-.73737)*spoke;
    }
    occ/=6.;
    float direct=1.-shadow/6.;
    #ifdef FLOOR
      base=texture2D(land,uv).rgb;
      float water=smoothstep(.12,.25,base.b-base.r)*smoothstep(-.06,.09,base.b-base.g+.09);
      if(water>0.){
        vec2 q=p*vec2(.036,.215);
        float ripple=fb(q+vec2(.7*time,1.23*time)+fb(p*.063-time*.74));
        float gleam=smoothstep(.63,.94,ripple);
        base=mix(base,vec3(.027,.4,.52)+vec3(.1,.14,.13)*ripple,.37*water);
        base+=water*vec3(.54,.85,1.)*gleam*.69;
      }
      float grain=fb(p*.46);
      base+=.048*(grain-.5)+.026*(hash(floor(p*1.47))-.5);
      vec2 st=p/vec2(1536.,1280.)+.5;
      float silhouette=0.;
      for(int j=0;j<4;j++){
        silhouette+=texture2D(shade,st+spoke*.00104).r;
        spoke=vec2(-spoke.y,spoke.x);
      }
      direct*=1.-silhouette*.18;
    #else
      vec3 n=normalize(cross(dFdx(world),dFdy(world)));
      float l=max(0.,dot(n,normalize(vec3(-1.06,1.,-.67))));
      base*=.74+.31*l+.21*max(0.,n.y);
      base+=vec3(.098,.077,.039)*pow(l,4.);
      base*=.955+.09*fb(p*.14+world.y*.12);
      base*=.81+.19*smoothstep(0.,25.,world.y);
    #endif
    float edge=smoothstep(.37,1.14,length(p/vec2(815.,701.)));
    vec2 leaf=p+vec2(time*2.,sin(time*.76)*6.);
    float clouds=.62*fb(leaf*.0061+vec2(3.,9.))+.30*fb(leaf*.021)+.08*fb(leaf*.072);
    float shaft=fb(vec2(p.x*.009-p.y*.013+time*.033,p.y*.002));
    direct*=1.-smoothstep(.36,.74,clouds+edge*.16)*(.25+.58*edge);
    direct*=.76+.24*smoothstep(.22,.73,shaft);
    vec3 daylight=room<.5?vec3(1.22,1.127,.949):vec3(1.34,1.084,.834);
    vec3 sky=room<.5?vec3(.44,.561,.739):vec3(.52,.49,.74);
    vec3 color=base*mix(sky,daylight,direct)+vec3(.008,.038,.075)*(1.-direct);
    if(room>1.5){
      float value=dot(base,vec3(.23,.6,.17));
      color=mix(base,vec3(value),.44)*vec3(.52,.76,1.04)*(.55+direct*.58);
      color+=vec3(.023,.034,.106);
    }
    color*=1.-vec3(.66,.59,.5)*occ;
    color+=castLight(world)*(.23+.43*base)+fireLight(world)*(.46+.66*base);
    vec2 screen=p-vec2(0.,world.y*.75);
    // Broken light coming through the branches, brightest near the canopy.
    float slant=screen.x-.73*screen.y;
    float mist=fb(vec2(slant*.005+time*.023,1.7))*.73+fb(vec2(slant*.029,2.+time*.021))*.27;
    float beam=smoothstep(.52,.84,mist)*(.16+.84*smoothstep(-343.,620.,-screen.y));
    color+=beam*(room>1.5?vec3(.062,.112,.194):vec3(.22,.18,.085));
    float vignette=smoothstep(.42,1.36,length(screen/vec2(776.,668.)));
    color=mix(color,vec3(.017,.053,.092),.65*vignette*vignette);
    gl_FragColor=vec4(color*1.088-.029,1.);
  }
`

// The Stag arena has a fixed orthographic camera. Cache its color and depth
// once, so foliage, occlusion, mist and directional lighting cost one pass
// per encounter. Moving shadows, spell light and flags stay in world space.
function arenaBackdrop(u:Lighting,width:number) {
  const height=width*2/3
  const buffer=new WebGLRenderTarget(width,height,{depthTexture:new DepthTexture(width,height)})
  const surface=new ShaderMaterial({
    uniforms:{...u,baseMap:{value:buffer.texture},baseDepth:{value:buffer.depthTexture}},
    vertexShader:`
      varying vec2 st;
      void main(){st=uv; gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:sharedLight+`
      varying vec2 st;
      uniform sampler2D baseMap,baseDepth,shade;
      void main(){
        vec3 color=texture2D(baseMap,st).rgb;
        float depth=texture2D(baseDepth,st).r;
        gl_FragDepth=depth;
        // Orthographic near/far 1..4400, eye (0,1600,1200).
        vec2 floorXZ=vec2(st.x-.5,.5-st.y)*vec2(1536.,1280.);
        float y=.8*(1999.-depth*4399.-.6*floorXZ.y);
        vec3 p=vec3(floorXZ.x,y,floorXZ.y+.75*y);
        vec2 uv=p.xz/vec2(1536.,1280.)+.5;
        vec2 tap=vec2(.00082,.00041);
        float s=texture2D(shade,uv+tap).r+texture2D(shade,uv-tap).r;
        tap=vec2(-tap.y,tap.x);
        s+=texture2D(shade,uv+tap).r+texture2D(shade,uv-tap).r;
        color*=1.-.078*s*(1.-smoothstep(1.,16.,y));
        color+=castLight(p)*(.24+.43*color);
        gl_FragColor=vec4(color,1.);
      }
    `,
  })
  const sheet=new Mesh(new PlaneGeometry(2,2),surface)
  sheet.frustumCulled=false
  sheet.renderOrder=-1
  return {buffer,sheet,dispose(){buffer.dispose();sheet.geometry.dispose();surface.dispose()}}
}

export function landscape(renderer:WebGLRenderer,camera:Camera,u:Lighting,land:Texture,stage:number,compact:boolean,cacheWidth=0){
  const scene=new Scene()
  const backdrop=cacheWidth?arenaBackdrop(u,cacheWidth):null
  const live=backdrop?new Scene():scene
  if(backdrop)live.add(backdrop.sheet)
  const props=new ShaderMaterial({
    uniforms:u,side:DoubleSide,
    vertexShader:transforms+`
      varying vec3 world,tint;
      void main(){
        world=site();
        tint=pigment.rgb*mix(vec3(1.),dye,pigment.a);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:sharedLight+noise+surfaceShader,
  })
  scatter(scene,props,layout(stage,generator(seedForField[stage])))
  // Cache two views of the static canopy. Animated fighters cast their own
  // silhouettes every frame, using a much smaller separate render target.
  const depth=new ShaderMaterial({
    uniforms:{slope:{value:1},time:{value:0}},side:DoubleSide,
    vertexShader:transforms+`
      uniform float slope;
      varying float h;
      void main(){
        vec3 p=site();
        h=p.y;
        vec2 uv=(p.xz+p.y*slope*vec2(1.06,.67))/vec2(2050.,1800.);
        gl_Position=vec4(uv*2.,-h/512.,1.);
      }`,
    fragmentShader:'varying float h; void main(){ gl_FragColor=vec4(vec3(max(0.,h)/340.),1.); }',
  })
  const dim=compact?1024:2048
  const sun=new WebGLRenderTarget(dim,dim)
  const canopy=new WebGLRenderTarget(1024,1024)
  u.sun.value=sun.texture
  u.canopy.value=canopy.texture

  const soil=new ShaderMaterial({
    uniforms:{...u,land:{value:land}},defines:{FLOOR:1},
    vertexShader:`
      varying vec3 world,tint;
      void main(){
        tint=vec3(0.);
        world=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:sharedLight+noise+surfaceShader,
  })
  const floor=new Mesh(new PlaneGeometry(1536,1280).rotateX(-Math.PI/2).translate(0,-.05,0),soil)
  floor.renderOrder=1
  const terrain=new Scene()
  terrain.add(floor)
  const foliage=meadow(terrain,stage,u,compact,backdrop?live:terrain)
  function project(){
    scene.overrideMaterial=depth
    for(const target of [sun,canopy]){
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene,camera)
      depth.uniforms.slope.value=0
    }
    renderer.setRenderTarget(null)
    scene.overrideMaterial=null
    scene.add(...terrain.children)
    if(backdrop){
      renderer.setRenderTarget(backdrop.buffer)
      renderer.clear()
      renderer.render(scene,camera)
      renderer.setRenderTarget(null)
    }
  }
  return {
    scene,project,terrain,live,
    dispose(){
      for(const m of [...scene.children,...terrain.children,...(backdrop?live.children:[])])if(m instanceof Mesh&&m!==backdrop?.sheet)m.geometry.dispose()
      backdrop?.dispose()
      for(const res of [sun,canopy,props,soil,depth,...foliage])res.dispose()
    },
  }
}
