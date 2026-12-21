import { TextureLoader, type Texture } from 'three'

// One set of texture uniforms per map, shared by all chunks and instances.
// The vertex palette works while images stream and if an image is missing.
export function paints(invalidate:()=>void){
  const loader=new TextureLoader()
  let disposed=false
  function sheet(url:string){
    const value:{value:Texture|null}={value:null}
    const ready={value:false}
    loader.load(url,texture=>{
      if(disposed){texture.dispose();return}
      value.value=texture
      ready.value=true
      invalidate()
    })
    return {texture:value,ready}
  }
  const soil=sheet(new URL('./art/earth.webp',import.meta.url).href)
  const forest=sheet(new URL('./art/canopy.webp',import.meta.url).href)
  return {
    earth:{earth:soil.texture,hasEarth:soil.ready},
    canopy:{canopy:forest.texture,hasCanopy:forest.ready},
    dispose(){
      disposed=true
      soil.texture.value?.dispose()
      forest.texture.value?.dispose()
    }
  }
}

export type Paints=ReturnType<typeof paints>

// Fold at tile boundaries so the painterly details meet with no hard seam.
// Derivatives are taken before folding. Keep the mip footprint inside its
// own quadrant, particularly for a road seen at a grazing angle.
export const materials=`
  uniform sampler2D earth;
  uniform bool hasEarth;
  vec3 swatch(vec2 tile,vec2 raw){
    vec2 dx=dFdx(raw),dy=dFdy(raw);
    vec2 inset=clamp((abs(dx)+abs(dy))*.9,vec2(.006),vec2(.18));
    vec2 uv=clamp(1.-abs(mod(raw,2.)-1.),inset,1.-inset);
    return textureGrad(earth,vec2(tile.x+uv.x,2.-tile.y-uv.y)*.5,dx*.5,dy*.5).rgb;
  }
  float tone(vec3 c){return dot(c,vec3(.27,.58,.15));}
`
