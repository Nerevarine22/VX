import { AdditiveBlending, DoubleSide, Float32BufferAttribute, InstancedBufferGeometry,
  Mesh, NormalBlending, ShaderMaterial, type Group, type InstancedInterleavedBuffer,
  InterleavedBufferAttribute, type Texture } from 'three'

// Share the structure's visible instance buffer. Depth from the parked view
// still occludes the base of the plume and cuts the glints off at the banks.
export function valleyEffect(kind:'bridge'|'houses',moving:Group,buffer:InstancedInterleavedBuffer,
    time:{value:number},sky:{value:Texture},chimney?:number[]){
  const smoke=kind==='houses'
  const geo=new InstancedBufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute([-1,0,0,1,0,0,1,1,0,-1,1,0],3))
  geo.setAttribute('offset',new InterleavedBufferAttribute(buffer,4,0))
  geo.setIndex([0,1,2,0,2,3])
  const gain={value:0}
  const mesh=new Mesh(geo,new ShaderMaterial({
    uniforms:{clock:time,sky,gain,chimney:{value:chimney}},
    transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,
    blending:smoke?NormalBlending:AdditiveBlending,
    vertexShader:`
      attribute vec4 offset;
      uniform vec3 chimney;
      varying vec2 coord;
      varying float seed;
      void main(){
        seed=fract(dot(offset.xz,vec2(.341,.719)));
        coord=position.xy;
        ${smoke?`
          // Project the rising centreline in world space. Only the width
          // faces the viewer. The wind blows east at every camera bearing.
          float h=coord.y;
          vec3 rise=vec3(.265,.81+seed*.21,-.073)*h;
          vec4 p=modelViewMatrix*vec4(offset.xyz+(chimney+rise)*offset.w,1.);
          p.x+=coord.x*.274*offset.w;
          gl_Position=projectionMatrix*p;`:`
          coord.y=2.*coord.y-1.;
          vec2 water=offset.xz+coord*vec2(.548,.95)*offset.w;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(water.x,.002,water.y,1.);`}
      }`,
    fragmentShader:`
      uniform sampler2D sky;
      uniform float clock,gain;
      varying vec2 coord;
      varying float seed;
      void main(){
        float t=clock+seed*73.;
        ${smoke?`
          float h=coord.y;
          vec2 uv=vec2(coord.x*.153+seed,h*.47-t*.086);
          float curl=texture2D(sky,uv).r-.5;
          float roll=texture2D(sky,uv*2.17+vec2(.018*t,.06*t)).r;
          float width=.131+.697*h+.265*curl;
          float x=coord.x+.167*sin(h*10.-t*1.7)*h+curl*(.29+.74*h);
          float opacity=(1.-smoothstep(.0,max(.08,width),abs(x)))*
            (1.-smoothstep(.16,.976,h))*smoothstep(.0,.063,h);
          vec3 tint=mix(vec3(.89,.755,.621),vec3(.681,.773,.826),smoothstep(.0,.31,h));
          gl_FragColor=vec4(tint,gain*opacity*(.238+.607*roll));`:`
          // Two broken amber trails on each side of the bridge. The dark
          // centre stays clear, so a crossing never hides the river course.
          float z=abs(coord.y);
          float r=texture2D(sky,vec2(.72*coord.x+seed,coord.y*2.3-t*.089)).r;
          float fleck=texture2D(sky,vec2(coord.x*1.85+.04*t,coord.y*5.9+.19*t+.27*r)).r;
          float width=.29+z*.196;
          float x=(abs(coord.x)-.538+(r-.5)*.426+.12*z)/width;
          float wash=exp2(-2.8*x*x)*smoothstep(.095,.266,z)*(1.-smoothstep(.236,.96,z));
          float crest=smoothstep(.472,.75,.5*r+.5*fleck+.125*sin(coord.y*151.+fleck*9.-t*2.8));
          vec3 glow=vec3(.332,.107,.015)+vec3(.96,.631,.225)*crest;
          gl_FragColor=vec4(glow,gain*wash*(.409+.65*crest));`}
      }`,
  }))
  mesh.frustumCulled=false
  moving.add(mesh)
  return (count:number,scale:number,detail:number)=>{
    const start=Math.max(smoke?46:34,detail*1.9)
    gain.value=Math.min(1,Math.max(0,(scale-start)/49))
    geo.instanceCount=count
    mesh.visible=count>0&&gain.value>0
    return mesh.visible
  }
}
