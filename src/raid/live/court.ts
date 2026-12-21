import {DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh,
  PlaneGeometry, Scene, ShaderMaterial, Sphere, Vector3, type Texture} from 'three'
import {sharedLight, type Lighting} from './light.ts'
import {generator} from './sites.ts'
import {quality} from './quality.ts'

// A baked orthographic environment and relief map replace the static shadow,
// canopy, depth and scene color targets. Live shadows still use world XZ.
// The plane writes actual floor depth, including under attack markers.
const ground=/* glsl */`
  varying vec2 uv0;
  uniform sampler2D stone, relief, shade;
  uniform float shadowQuality, grade;
  float occlusion(vec2 p){
    if(shadowQuality<.5)return 0.;
    vec2 uv=p/vec2(1536.,1280.)+.5;
    vec2 stepUV=vec2(1.65,2.)/vec2(1536.,1280.);
    float a=0.;
    vec2 tap=vec2(.84,.55);
    for(int i=0;i<4;i++){
      a+=texture2D(shade,uv+stepUV*tap).r;
      tap=vec2(tap.y,-tap.x);
    }
    if(shadowQuality>1.5){
      for(int i=0;i<4;i++){
        a+=texture2D(shade,uv+stepUV*tap*2.36).r;
        tap=vec2(tap.y,-tap.x);
      }
      a*=.5;
    }
    return a*.25;
  }
  void main(){
    vec2 p=(uv0-.5)*vec2(1536.,-1280.);
    vec3 point=vec3(p.x,0.,p.y);
    vec3 packedMap=texture2D(relief,uv0).rgb;
    float wet=smoothstep(.51,.88,packedMap.b);
    vec2 uv=uv0;
    float shine=0.;
    if(wet>.01){
      float wave=sin(p.y*.39+p.x*.041+time*2.2)+.54*sin(p.y*.173-p.x*.056+time*3.4);
      uv+=wet*vec2(.00143*wave,.00091*cos(.13*p.y+time*2.27+wave));
      shine=wet*smoothstep(.92,1.48,wave);
    }
    vec3 color=texture2D(stone,uv).rgb;
    color+=vec3(.077,.136,.17)*shine;
    vec2 normalXY=(packedMap.rg-.502)*vec2(.72,-.72);
    vec3 n=normalize(vec3(normalXY.x,1.,normalXY.y));
    float roughness=clamp(packedMap.b*2.+.11,.18,1.);
    vec3 sunDir=normalize(vec3(-1.,1.35,-.7));
    float reliefLight=dot(n,sunDir)-sunDir.y;
    float dampGlint=pow(max(0.,dot(n,normalize(sunDir+vec3(0.,.8,.6)))),28.)*(1.-roughness);
    color*=vec3(.9,.966,1.06)+reliefLight*.55;
    color+=vec3(.085,.093,.098)*dampGlint;
    float shadow=occlusion(p);
    color*=1.-vec3(.44,.397,.324)*shadow;
    // Named braziers use the same coordinates as the flame instances.
    for(int i=0;i<4;i++){
      vec2 delta=p-fires[i].xz;
      float falloff=max(0.,1.-dot(delta,delta)/29900.);
      color+=vec3(.18,.075,.014)*fires[i].w*falloff*falloff;
    }
    color+=castLight(point)*(.27+.44*color);
    if(grade>.5){
      // Thin shafts of dusty evening light, in the same pass as the grade.
      float sun=sin(.012*(p.x-.75*p.y)+time*.12)*.5+.5;
      float haze=smoothstep(180.,670.,-p.y);
      float dapple=sin(.044*(p.x-.72*p.y)+time*.084);
      vec3 veil=mix(vec3(.053,.084,.11),vec3(.115,.102,.062),sun*sun);
      color+=haze*veil*(.8+.2*dapple);
      color=1.052*color-.013;
      if(grade>1.5){
        color+=vec3(.064,.045,.013)*sun*sun*sun*(.42+.34*dapple)*smoothstep(-500.,420.,-p.y);
        color=mix(color,vec3(.017,.043,.071),.23*smoothstep(.66,1.26,length((uv0-.5)*2.)));
      }
    }
    gl_FragColor=vec4(color,1.);
  }
`

// Tapered, folded grass blades grow in clusters between the masonry and
// river. A stable prefix keeps placement coherent when changing density.
function verge(u:Lighting){
  const geo=new InstancedBufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute([-1,0,0,1,0,0,0,.48,.7,0,1,0],3))
  geo.setIndex([0,1,2,0,2,3,2,1,3])
  const rng=generator(154942)
  const place=[],traits=[]
  for(let i=0;i<245;i++){
    const theta=rng()*Math.PI*2,dx=Math.sin(theta),dz=Math.cos(theta)
    const r=510+85*rng()
    const x=r*dx,z=r*dz+32.5
    if((Math.abs(x)>418&&z<0&&z>-376)||(Math.abs(x)<188&&z<0)||(Math.abs(x)<82&&z>0)||Math.abs(z+34)<71)continue
    for(let j=0;j<9;j++){
      const a=rng()*Math.PI*2
      place.push(x+11*rng(),z+12*rng(),6+13*rng(),a)
      traits.push(1.4+rng()*1.7,rng(),rng(),i%7?0:1)
    }
  }
  geo.setAttribute('site',new InstancedBufferAttribute(new Float32Array(place),4))
  geo.setAttribute('trait',new InstancedBufferAttribute(new Float32Array(traits),4))
  geo.boundingSphere=new Sphere(new Vector3(),670)
  const mat=new ShaderMaterial({
    uniforms:u,side:DoubleSide,
    vertexShader:`
      attribute vec4 site,trait;
      varying vec3 tint;
      uniform float time;
      void main(){
        float h=position.y;
        float bend=sin(time*1.95+site.x*.034+site.y*.023);
        vec2 axis=vec2(cos(site.w),sin(site.w));
        vec2 p=site.xy+axis*(position.x*trait.x+.3*position.z);
        p+=vec2(axis.y,-axis.x)*h*h*(trait.z*12.+2.);
        p.x+=h*h*3.3*bend;
        vec3 top=mix(vec3(.31,.391,.274),vec3(.61,.62,.33),trait.y);
        if(trait.w>.5)top=vec3(.68,.38,.135);
        tint=mix(vec3(.131,.164,.135),top,h);
        gl_Position=projectionMatrix*viewMatrix*vec4(p.x,h*site.z,p.y,1.);
      }`,
    fragmentShader:'varying vec3 tint; void main(){ gl_FragColor=vec4(tint,1.); }'
  })
  const mesh=new Mesh(geo,mat)
  const total=place.length/4
  const counts={low:Math.floor(total*.12),medium:Math.floor(total*.54),high:total}
  mesh.onBeforeRender=()=>{geo.instanceCount=counts[quality.vegetation]}
  return mesh
}

export function court(u:Lighting,stone:Texture,relief:Texture){
  const live=new Scene()
  const mat=new ShaderMaterial({
    uniforms:{...u,stone:{value:stone},relief:{value:relief}},
    vertexShader:`
      varying vec2 uv0;
      void main(){
        uv0=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:sharedLight+ground,
  })
  const floor=new Mesh(new PlaneGeometry(1536,1280).rotateX(-Math.PI/2).translate(0,-.05,0),mat)
  const grass=verge(u)
  floor.renderOrder=-1
  live.add(floor,grass)
  return {scene:live,live,terrain:live,project(){},dispose(){
    floor.geometry.dispose();mat.dispose()
    grass.geometry.dispose();grass.material.dispose()
  }}
}
