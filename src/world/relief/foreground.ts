import { AlwaysDepth, Color, DepthTexture, Matrix4, Mesh, NearestFilter, PlaneGeometry, Scene, ShaderMaterial,
  WebGLRenderTarget, type Camera, type Group, type WebGLRenderer } from 'three'
import { daylight } from './daylight.ts'
import type { surfaces } from './surface.ts'

// For a parked camera, keep a single color + depth image of the static
// world. Restoring depth keeps fish behind banks and deer behind trees.
// Camera gestures bypass this pass and draw the scene directly.
export function foreground(renderer:WebGLRenderer,camera:Camera,scene:Scene,floor:ReturnType<typeof surfaces>){
  const layer=new Scene()
  const time=floor.wind
  const toWorld=new Matrix4()
  // Terrain shaders write display-space colors. Match the default canvas
  // clear color when rendering the open sea into a linear target.
  const ocean=(scene.background as Color).clone().convertLinearToSRGB()
  const surface=new ShaderMaterial({
    depthFunc:AlwaysDepth,
    uniforms:{...floor.weather,toWorld:{value:toWorld},image:{value:null},depthImage:{value:null}},
    vertexShader:`
      varying vec2 screen;
      void main(){screen=position.xy;gl_Position=vec4(screen,0.,1.);}`,
    fragmentShader:`
      ${daylight}
      uniform mat4 toWorld;
      varying vec2 screen;
      uniform sampler2D image, depthImage;
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy);
        vec4 base=texelFetch(image,p,0);
        float depth=texelFetch(depthImage,p,0).r;
        vec3 ground=(toWorld*vec4(screen,2.*depth-1.,1.)).xyz;
        float mask=2.*(1.-base.a);
        vec3 lit=daylight(base.rgb,ground,max(0.,mask-1.));
        gl_FragColor=vec4(mix(base.rgb,lit,min(mask,1.)),1.);
        gl_FragDepth=depth;
      }`,
  })
  const quad=new Mesh(new PlaneGeometry(2,2),surface)
  quad.frustumCulled=false
  quad.renderOrder=-10
  layer.add(quad)
  let target:WebGLRenderTarget|undefined
  let retire=0
  function release(){
    clearTimeout(retire)
    retire=0
    target?.dispose()
    target=undefined
    surface.uniforms.image.value=surface.uniforms.depthImage.value=null
  }
  function paint(group:Group|undefined,cache:boolean,seconds:number){
    time.value=seconds
    floor.cacheView.value=!!group&&cache
    if(!group||!cache){
      // Avoid reallocating full-size color and depth attachments when a
      // gesture briefly crosses the regional / local detail boundary.
      if(target&&!retire)retire=window.setTimeout(release,1800)
      if(group&&group.parent!==scene)scene.add(group)
      renderer.render(scene,camera)
      return
    }
    clearTimeout(retire)
    retire=0
    const {width,height}=renderer.domElement
    if(!target||target.width!==width||target.height!==height){
      release()
      target=new WebGLRenderTarget(width,height,{minFilter:NearestFilter,magFilter:NearestFilter,
        depthTexture:new DepthTexture(width,height)})
      surface.uniforms.image.value=target.texture
      surface.uniforms.depthImage.value=target.depthTexture
    }
    if(group.parent!==layer)layer.add(group)
    renderer.setRenderTarget(target)
    const original=scene.background
    scene.background=ocean
    renderer.render(scene,camera)
    toWorld.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse)
    scene.background=original
    renderer.setRenderTarget(null)
    renderer.render(layer,camera)
  }
  function animate(seconds:number){
    if(!target)return
    time.value=seconds
    renderer.render(layer,camera)
  }
  return {time,paint,animate,release,dispose:()=>{
    release()
    quad.geometry.dispose()
    surface.dispose()
  }}
}
