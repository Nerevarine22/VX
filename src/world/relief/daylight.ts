import { DataTexture, LinearFilter, RedFormat, RepeatWrapping } from 'three'
import { roll } from '../atlas.ts'

// A periodic field of soft cloud edges. Only 16 KB, shared between the
// moving camera and the parked view. Generate it once, never in a frame.
export function sky(){
  const n=128
  const pixels=new Uint8Array(n*n)
  const ease=(t:number)=>t*t*(3-2*t)
  function octave(x:number,z:number,f:number){
    x*=f/n;z*=f/n
    const i=Math.floor(x),j=Math.floor(z),u=ease(x-i),v=ease(z-j)
    const row=(y:number)=>roll(i+f*(y%f),f)*(1-u)+roll((i+1)%f+f*(y%f),f)*u
    return row(j)*(1-v)+row(j+1)*v
  }
  for(let z=0;z<n;z++)for(let x=0;x<n;x++)
    pixels[z*n+x]=155*octave(x,z,4)+65*octave(x,z,8)+25*octave(x,z,16)+10*octave(x,z,32)
  const texture=new DataTexture(pixels,n,n,RedFormat)
  texture.wrapS=texture.wrapT=RepeatWrapping
  texture.minFilter=texture.magFilter=LinearFilter
  texture.needsUpdate=true
  return texture
}

// Orthographic world coordinates keep the wind and ripples anchored on
// the same tile when rotating, zooming or switching to the cached view.
export const daylight=`
  uniform sampler2D sky, detail;
  uniform float wind, scale;
  vec3 daylight(vec3 ink,vec2 ground,float wet){
    vec2 uv=mat2(.046,.023,-.019,.056)*ground+wind*vec2(-.0048,.0016);
    float shadow=smoothstep(.47,.75,texture2D(sky,uv).r);
    float local=smoothstep(15.,48.,scale);
    ink*=1.+local*mix(vec3(.046,.031,.008),vec3(-.146,-.089,-.014),shadow);
    if(wet>.01&&local>.0){
      vec2 stream=ground*vec2(.167,.267)+wind*vec2(-.012,.024);
      vec3 ripple=textureLod(detail,stream,max(0.,log2(118./scale))).rgb;
      float flash=ripple.b*smoothstep(.34,.66,ripple.g+.16*sin(ground.x*7.+wind*2.25));
      ink+=vec3(.76,.84,.83)*wet*local*(.82*flash+.105*(ripple.g-.5));
    }
    return ink;
  }`
