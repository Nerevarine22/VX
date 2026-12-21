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
  vec3 daylight(vec3 ink,vec3 world,float wet){
    vec2 ground=world.xz;
    vec2 uv=mat2(.046,.023,-.019,.056)*ground+wind*vec2(-.0048,.0016);
    float cloud=texture2D(sky,uv).r;
    float shadow=smoothstep(.47,.75,cloud);
    float local=smoothstep(15.,48.,scale);
    ink*=1.+local*mix(vec3(.071,.047,.014),vec3(-.177,-.126,-.044),shadow);
    if(wet>.01&&local>.0){
      vec2 stream=ground*vec2(.167,.267)+wind*vec2(-.012,.024);
      vec3 ripple=textureLod(detail,stream,max(0.,log2(118./scale))).rgb;
      float flash=ripple.b*smoothstep(.34,.66,ripple.g+.16*sin(ground.x*7.+wind*2.25));
      vec2 curl=ground*vec2(.133,.327)-wind*vec2(.019,.011);
      float light=texture2D(sky,curl+vec2(.04*ripple.g,0.)).r;
      float spark=smoothstep(.59,.77,light)*smoothstep(.54,.79,ripple.r+ripple.b*.21);
      ink+=vec3(.54,.709,.858)*wet*local*(.77*flash+.106*(ripple.g-.5)+.56*spark);
      ink+=vec3(.06,.097,.079)*wet*local*(light-.5);
    }
    // Use the actual terrain height, also recovered from cached depth.
    // Low ribbons pool below the keeps and drift along the river meanders.
    float hollow=(1.-.47*wet)*local*(1.-smoothstep(.093,.295,world.y));
    if(hollow>.01){
      vec2 drift=mat2(.086,.066,-.024,.283)*ground-vec2(.009,.003)*wind;
      float curl=textureLod(sky,drift+vec2(.0,.149*cloud),0.).r;
      float ribbon=smoothstep(.412,.796,curl*.8+cloud*.42);
      ink=mix(ink,vec3(.609,.73,.824),hollow*(.03+.263*ribbon));
    }
    return ink;
  }`
