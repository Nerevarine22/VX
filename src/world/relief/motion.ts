import { DoubleSide, ShaderMaterial } from 'three'
import type { MovingProp, Prop } from './scenery.ts'

// Only tiny moving meshes use these vertex programs. The keep, the mill
// tower and all other static props keep their original, cheaper shader.
const poses:Record<MovingProp,string>={
  flag:`
    float u=clamp(p.x/.51,0.,1.);
    float wave=u*8.8-clock*4.7+seed;
    float gust=.71+.24*sin(clock*1.37+seed);
    p.z+=u*gust*(.102*sin(wave)+.04*sin(wave*1.7));
    p.y+=u*(.033*cos(wave)+.019*sin(wave*1.7));
    p.x-=u*.026*(1.+cos(wave));
    cloth=vec2(position.x,position.y+.049*u);
    vColor=vColor*1.21+vec3(.046);
    vColor*=.94+.2*sin(wave+1.35);
  `,
  rotor:`
    p.xy=turn(-clock*(.85+.11*sin(seed))+.11*sin(clock*.63+seed)+seed)*p.xy;
    p.xz=turn(-.22)*p.xz;
  `,
  stag:`
    float look=smoothstep(-.65,.42,sin(clock*.98+seed)+.3*sin(clock*1.76+seed));
    if(joint>.5) {
      vec2 shoulder=vec2(.108,.196);
      p.xy=shoulder+turn(-1.83*look+.034*sin(clock*6.+seed))* (p.xy-shoulder);
      p.xz=vec2(.108,0.)+turn(.3*cos(clock*1.35+seed)*(1.-look))*(p.xz-vec2(.108,0.));
    }
    p.xz=turn(seed)*p.xz;
  `,
  gull:`
    float t=clock*.245+dye.r*6.283;
    float amplitude=.09+.59*smoothstep(.06,.75,cos(t*4.+dye.g));
    float flap=sin(clock*9.1+dye.g*7.)*amplitude;
    float bend=max(0.,abs(p.z)-.011);
    p.y+=bend*(flap+.21)-max(0.,bend-.15)*.41*cos(clock*9.1+dye.g*7.);
    p.z*=1.-.28*flap*flap;
    p.yz=turn(.21*sin(t*2.)) * p.yz;
    p.xz=turn(atan(1.63*cos(t),-3.67*sin(t)))*p.xz;
    origin+=vec3(3.67*cos(t),.172*sin(2.*t)+.029*sin(clock*9.1),1.63*sin(t));
  `,
  fish:`
    float t=clock*.72+dye.r*6.283+dye.g*.26;
    p.z+=.04*pow(max(0.,.12-p.x)*3.,2.)*sin(clock*8.4+p.x*17.+seed);
    p.xz=turn(atan(.43*cos(t),-.65*sin(t)))*p.xz;
    origin.xz+=vec2(.65*cos(t),.43*sin(t));
    float glint=pow(max(0.,cos(t*3.+dye.g*7.)),14.);
    vColor=mix(vec3(.066,.189,.22),vColor,.42+glint*.52);
  `,
}
export const moves=(kind:Prop):kind is MovingProp=>Object.hasOwn(poses,kind)
export function animation(kind:MovingProp,time:{value:number}){
  return new ShaderMaterial({
    defines:kind==='flag'?{BANNER:1}:{},
    side:DoubleSide,
    uniforms:{clock:time},
    vertexShader:`
      attribute vec4 offset, pigment;
      attribute vec3 dye;
      ${kind==='stag'?'attribute float joint;':''}
      uniform float clock;
      varying vec3 vColor;
      #ifdef BANNER
        varying vec2 cloth;
      #endif
      mat2 turn(float angle){
        float c=cos(angle),s=sin(angle);
        return mat2(c,s,-s,c);
      }
      void main(){
        vec3 p=position,origin=offset.xyz;
        vColor=pigment.rgb*mix(vec3(1.),dye,pigment.a);
        float seed=mod(origin.x*3.567+origin.z*1.35,6.283);
        ${poses[kind]}
        gl_Position=projectionMatrix*modelViewMatrix*vec4(origin+p*offset.w,1.);
      }`,
    fragmentShader:`
      varying vec3 vColor;
      #ifdef BANNER
        varying vec2 cloth;
      #endif
      void main(){
        vec3 ink=vColor*vec3(.773,.812,.93)+vec3(.012,.018,.036);
        #ifdef BANNER
          vec2 point=abs(cloth-vec2(.164,0.));
          float diamond=point.x+point.y;
          float aa=max(.002,fwidth(diamond)*.58);
          float device=1.-smoothstep(.009-aa,.009+aa,abs(diamond-.055));
          float star=min(point.x+point.y*.29,point.y+point.x*.29);
          device=max(device,1.-smoothstep(.023-aa,.023+aa,star));
          float line=abs(abs(cloth.y)-.071);
          ink*=.935+.063*sin(cloth.y*214.+cloth.x*19.);
          ink=mix(ink,vec3(1.,.731,.317),.61*(1.-smoothstep(.002,.002+aa,line)));
          float hem=smoothstep(.082-aa,.082+aa,abs(cloth.y));
          ink=mix(ink,vec3(1.,.87,.55),max(device,hem));
        #endif
        gl_FragColor=vec4(ink,1.);
      }`,
  })
}
