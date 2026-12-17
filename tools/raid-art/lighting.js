import * as T from 'three'

// The depth atlas covers the same patch twice. One view looks down the
// sunlight vector, the other looks straight down for contact occlusion.
const mapping=`
  vec2 atlas(vec3 p,float slope){
    return (p.xz+p.y*slope*vec2(1.06,.67))/vec2(2050.,1800.)+.5;
  }
`

export function illuminate(renderer,camera,geometry,canvas,stage) {
  const scene=new T.Scene()
  const depth=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{slope:{value:1}},
    vertexShader:mapping+`
      uniform float slope;
      varying float y;
      void main() {
        y=position.y;
        gl_Position=vec4(atlas(position,slope)*2.-1.,-y/512.,1.);
      }`,
    fragmentShader:`
      varying float y;
      void main(){gl_FragColor=vec4(vec3(max(y,0.)/340.),1.);}`,
  })
  const props=new T.Mesh(geometry,depth)
  props.frustumCulled=false
  scene.add(props)
  const direct=new T.WebGLRenderTarget(2048,2048)
  const vertical=new T.WebGLRenderTarget(1024,1024)
  renderer.setRenderTarget(direct)
  renderer.render(scene,camera)
  depth.uniforms.slope.value=0
  renderer.setRenderTarget(vertical)
  renderer.render(scene,camera)
  renderer.setRenderTarget(null)

  const map=new T.CanvasTexture(canvas)
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,
    uniforms:{sun:{value:direct.texture},heights:{value:vertical.texture},land:{value:map},stage:{value:stage}},
    vertexShader:`
      attribute vec3 pigment;
      varying vec3 world,albedo;
      void main() {
        world=position;
        albedo=pigment;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:mapping+`
      varying vec3 world,albedo;
      uniform sampler2D sun,heights,land;
      uniform float stage;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1137,.1371));
        q+=dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 f=fract(p),i=floor(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        bool floorTile=albedo.r<0.;
        vec2 uv=vec2(.5+world.x/1536.,.5-world.z/1280.);
        vec3 base=floorTile?texture2D(land,uv).rgb:albedo;
        vec3 normal=normalize(cross(dFdx(world),dFdy(world)));
        vec3 sunNormal=normalize(vec3(-1.06,1.,-.67));
        float incidence=max(dot(normal,sunNormal),0.);
        float occ=0.,shadow=0.;
        vec2 spoke=vec2(1.,0.);
        vec2 coords=atlas(world,1.);
        // Broad penumbra on distant crowns, crisp shadow at each foot.
        float depth=texture2D(sun,coords).r*340.-world.y;
        float radius=clamp(depth*.038+1.15,1.15,8.);
        for(int i=0;i<18;i++){
          float f=(float(i)+.5)/18.;
          vec2 offset=spoke*sqrt(f);
          float d=texture2D(sun,coords+offset*radius/2000.).r*340.-world.y;
          shadow+=smoothstep(2.,5.,d);
          float reach=2.+42.*f*f;
          float above=texture2D(heights,atlas(world,0.)+spoke*reach/2000.).r*340.-world.y;
          occ+=smoothstep(.2,1.8,(above-2.)/reach);
          spoke=mat2(-.73737,.67549,-.67549,-.73737)*spoke;
        }
        occ/=18.;
        shadow/=18.;
        // Cool scattered sky light, warm grazing light on bevels and leaves.
        float fleck=noise(world.xz*.12+world.y*.08);
        float sunlit=1.-shadow;
        vec3 lit=base;
        if(!floorTile){
          lit*=.73+.32*incidence+.18*max(normal.y,0.);
          lit+=vec3(.096,.067,.022)*pow(incidence,4.);
          lit*=.961+.081*fleck;
          lit*=1.-.14*(1.-smoothstep(0.,22.,world.y));
        }
        vec2 p=world.xz;
        float cover=smoothstep(.47,1.1,length(p/vec2(830.,728.)));
        float clusters=noise(p*.0053+vec2(3.,9.))*.65+noise(p*.018)*.25+fleck*.10;
        float sky=smoothstep(.37,.74,clusters+cover*.16);
        sunlit*=1.-sky*(.21+.57*cover);
        float shaft=noise(vec2(p.x*.005-p.y*.009,p.y*.0015));
        sunlit*=.82+.18*smoothstep(.18,.78,shaft);
        vec3 skyColor=vec3(.51,.64,.79);
        vec3 daylight=vec3(1.135,1.085,.965);
        if(stage>.5){
          skyColor=vec3(.54,.53,.74);
          daylight=vec3(1.25,1.055,.886);
        }
        vec3 color=lit*mix(skyColor,daylight,sunlit)+vec3(.012,.04,.068)*(1.-sunlit);
        if(stage>1.5) {
          vec3 moon=vec3(.51,.76,.99);
          color=mix(lit,vec3(dot(lit,vec3(.23,.6,.17))),.38)*moon*(.53+sunlit*.57);
          color+=vec3(.017,.031,.089);
        }
        color*=1.-vec3(.71,.68,.53)*occ;
        color=1.078*color-.028;
        gl_FragColor=vec4(color,1.);
      }`,
  })
  props.material=material
  const plane=new T.PlaneGeometry(1536,1280).rotateX(-Math.PI/2).translate(0,-.05,0)
  const pigment=new T.Float32BufferAttribute(new Float32Array(12).fill(-1),3)
  plane.setAttribute('pigment',pigment)
  scene.add(new T.Mesh(plane,material))
  renderer.render(scene,camera)
  const ctx=canvas.getContext('2d')
  ctx.drawImage(renderer.domElement,0,0,canvas.width,canvas.height)
  for(const res of [plane,direct,vertical,map,material,depth])res.dispose()
}
