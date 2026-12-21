import { DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, PlaneGeometry, ShaderMaterial, type Scene } from 'three'
import type { Combat, Warning } from '../combat.ts'
import { GATE } from '../combat.ts'
import type { Lighting } from './light.ts'

// One pass for all attack tells, contact shadows and selection rings.
// Evaluate distances in simulation coordinates, even on a foreshortened
// battlefield. The model depth buffer hides only what is under actual feet.
export function markings(scene:Scene,uniforms:Lighting) {
  const count=64
  const base=new PlaneGeometry(2,2)
  const geo=new InstancedBufferGeometry()
  geo.setAttribute('position',base.attributes.position)
  geo.setIndex(base.index)
  const frame=new InstancedBufferAttribute(new Float32Array(4*count),4).setUsage(DynamicDrawUsage)
  const data=new InstancedBufferAttribute(new Float32Array(4*count),4).setUsage(DynamicDrawUsage)
  geo.setAttribute('frame',frame)
  geo.setAttribute('info',data)
  const mat=new ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec4 frame,info;
      varying vec4 mark;
      varying vec2 q,p;
      varying float radius;
      void main(){
        mark=info;
        radius=frame.z;
        q=position.xy*(radius+9.);
        if(info.x==1.) q=vec2((position.x+1.)*.5*radius,position.y*16.);
        if(info.x>=12.){
          float cap=info.y+5.;
          q=vec2(position.x*(radius*.5+cap)+radius*.5,position.y*cap);
        }
        vec2 ground=q;
        if(info.x>=3. && info.x<10.) ground.y*=.62;
        float c=cos(frame.w),s=sin(frame.w);
        ground=mat2(c,s,-s,c)*ground;
        if(info.x>=10.)ground.y*=.8;
        p=frame.xy+ground;
        gl_Position=projectionMatrix*viewMatrix*vec4(p.x-768.,info.x>=10.?.3:2.,(p.y-512.)/.8,1.);
      }`,
    fragmentShader:`
      uniform float room,time;
      varying vec4 mark;
      varying vec2 q,p;
      varying float radius;
      const vec3 ivory=vec3(1.,.929,.716);
      const vec3 mint=vec3(.42,1.,.892);
      float stroke(float d,float w){return 1.-smoothstep(w-.74,w+.74,abs(d));}
      void main(){
        float k=mark.x;
        float f=mark.z;
        float d=length(q);
        float a=atan(q.y,q.x);
        float aa=abs(a);
        float rim=d-radius;
        if(k>=3. && k<10.){
          if(k==9.){
            // Short-lived stone scuff. The center is dark, with an irregular
            // pale lip. It is drawn before every gameplay marker.
            float nick=sin(a*7.+1.)*.07+sin(a*12.)*.09+cos(a*3.)*.1;
            float ring=d/radius+nick;
            float edge=stroke((ring-.74)*radius,1.3);
            gl_FragColor=vec4(mix(vec3(.048,.039,.056),vec3(.87,.67,.41),edge),
              (1.-f)*(.49*(1.-smoothstep(.28,.83,ring))+.28*edge));
            return;
          }
          if(k==3.){
            float shade=max(0.,1.-d/radius);
            gl_FragColor=vec4(.025,.041,.074,.84*sqrt(shade));
            return;
          }
          vec3 tone=k==4.?mint:k==5.?vec3(1.,.48,.22):k==6.?vec3(.64,.84,1.):k==7.?vec3(.77,1.,.9):vec3(1.,.81,.54);
          float edge=stroke(rim,1.65);
          float outer=0.;
          if(k==4.){
            outer=stroke(rim-6.,1.1)*smoothstep(.2,.43,abs(sin(a*2.)));
            outer+=1.-smoothstep(3.2,5.,abs(rim-5.)+radius*.5*abs(sin(a*2.)));
          }
          vec3 base=k==4.?vec3(.01,.209,.213):vec3(.166,.07,.043);
          float detail=max(edge,outer);
          gl_FragColor=vec4(mix(base,tone,detail),max(max(detail,.73*stroke(rim,3.5)),.22*step(d,radius)));
          return;
        }
        float x=abs(p.x-768.);
        if(room<.5 && (x>519.||p.y<181.||p.y>850.))discard;
        if(room>.5&&room<1.5&&(x>250.+.36*(p.y-166.)||p.y<166.||p.y>938.))discard;
        if(room>1.5 && length((p-vec2(768.,538.))/vec2(495.,422.))>1.)discard;
        vec3 orange=vec3(1.,.42,.129);
        if(k>=10. && length((p-vec2(768.,538.))/vec2(450.,360.))>1.)discard;
        if(k>=12.){
          // Signed distance in the attacker's basis. Spears use a box,
          // rams and arrows sweep a circle out to the wall.
          float r=mark.y;
          float limit=k==13.?max(abs(q.y)-r,max(-q.x,q.x-radius)):
            length(vec2(q.x-clamp(q.x,0.,radius),q.y))-r;
          if(limit>2.)discard;
          bool locked=mark.w>.5;
          float edge=stroke(limit,2.);
          float inlay=stroke(limit+7.,1.25);
          float stripe=stroke(mod(q.x-90.*f+abs(q.y)*.72,73.)-33.,2.7)*step(abs(q.y),r*.55);
          float load=stroke(q.x-radius*f,2.);
          float spark=max(max(stripe,load),inlay*float(locked));
          vec3 tone=mix(vec3(.73,.063,.012),locked?ivory:orange,edge);
          if(k==12.){
            // Engraved brass rail inside the capsule. The outside stroke
            // and the moving load bar still use the exact lane distances.
            float crossbar=abs(mod(q.x+26.,52.)-26.);
            float stud=1.-smoothstep(4.,5.6,crossbar+abs(limit+8.));
            float hair=stroke(limit+12.,.82)*step(8.,crossbar);
            float bright=exp(-.106*abs(limit+2.));
            float line=mod(q.x-90.*f+abs(q.y)*.72,73.)-33.;
            float wing=1.-smoothstep(r*.28,r*.57,abs(q.y));
            float tip=stroke(line,1.1+wing*1.3)*wing;
            float echo=stroke(line+9.,.95)*wing;
            float gems=max(stud,.56*hair);
            float glint=max(load,max(tip,max(locked?inlay:0.,gems)));
            vec3 enamel=mix(vec3(.46,.024,.032),vec3(.99,.215,.048),bright+.18*wing);
            enamel+=vec3(.21,.073,.008)*(echo+hair);
            enamel=mix(enamel,locked?ivory:orange,edge);
            enamel=mix(enamel,mix(vec3(1.,.59,.18),ivory,max(tip,load)),glint);
            float alpha=(locked?.52:.37)+.24*bright+.09*wing+.17*echo;
            gl_FragColor=vec4(enamel,max(max(edge,glint),alpha));
            return;
          }
          if(k==14.){
            float dash=step(mod(q.x,25.),14.);
            spark=stroke(q.y,1.87)*dash;
            edge*=.43*dash;
          }
          float opacity=k==14.?.15:locked?.69:.45;
          gl_FragColor=vec4(mix(tone,ivory,spark),max(opacity,max(edge,spark)));
          return;
        }
        if(k==1.){
          float trail=stroke(q.y,1.87);
          float arrow=stroke(mod(q.x-101.*f,101.)+abs(q.y)-30.,1.25)*step(abs(q.y),8.);
          float edge=stroke(abs(q.y)-12.,.95);
          vec3 color=mix(vec3(.74,.089,.031),ivory,max(arrow,trail*step(q.x,radius*f)));
          gl_FragColor=vec4(color,max(max(trail,arrow),.32+.29*edge));
          return;
        }
        bool signal=mark.w<0.;
        float side=k==0.||k==10.?d*(aa-mark.y):-1000.;
        if(max(rim,side)>3.)discard;
        vec3 hot=signal?vec3(.945,.56,1.):vec3(1.,.579,.289);
        vec3 dark=signal?vec3(.37,.089,.536):vec3(.631,.076,.017);
        float limit=max(rim,side);
        float border=stroke(limit,1.86);
        float inner=stroke(rim+10.,.99);
        float tick=abs(fract((a+.26)*1.91)-.5);
        float jewel=1.-smoothstep(4.,6.,abs(rim+10.)+tick*radius*.5);
        float load=stroke(d-radius*f,1.58);
        float stripes=step(.948,fract((q.x-q.y)/24.));
        float core=step(d,radius*f);
        if(k==10.||k==11.){
          float sweep=exp(-abs(d-radius*f)*.095);
          float lip=exp(-abs(limit)*.12);
          float notch=stroke(rim+16.,1.1)*step(.27,abs(sin(a*16.)));
          float studs=1.-smoothstep(3.,5.5,abs(rim+10.)+.46*radius*abs(sin(a*8.)));
          float trim=max(load,max(studs,inner*.82));
          vec3 face=mix(vec3(.49,.024,.039),orange,.29*lip+.24*sweep+.24*notch+.1*core);
          face=mix(face,mark.w>.5?ivory:hot,border);
          face=mix(face,mix(vec3(1.,.62,.29),ivory,max(load,studs)),trim);
          gl_FragColor=vec4(face,max(max(border,trim),.38+.12*core+.19*lip+.12*sweep+.09*notch));
          return;
        }
        vec3 tint=mix(dark,hot,.22*core+.11*stripes+.24*pow(max(0.,d/radius),9.));
        tint=mix(tint,dark,step(-3.,limit));
        tint=mix(tint,k>=10.&&mark.w>.5?ivory:hot,border);
        float spark=max(max(jewel,load),inner);
        tint=mix(tint,signal?vec3(1.,.845,1.):ivory,spark);
        float alpha=max(max(border,spark),mix(.412+.123*core+.11*stripes,.89,step(-3.,limit)));
        if(abs(mark.w)>1.) {
          alpha*=clamp(abs(mark.w)-1.,0.,1.);
          tint=mix(tint,orange,.44);
        }
        gl_FragColor=vec4(tint,alpha);
      }`,
  })
  const plane=new Mesh(geo,mat)
  plane.frustumCulled=false
  scene.add(plane)
  let index=0
  function add(x:number,y:number,r:number,angle:number,kind:number,half=0,f=0,extra=0) {
    if(index>=count)return
    frame.setXYZW(index,x,y,r,angle)
    data.setXYZW(index++,kind,half,f,extra)
  }
  function tell(a:Warning,fade=0){
    if(a.floor){
      const kind=a.floor==='arc'?10:a.floor==='slam'?11:a.floor==='charge'?12:a.floor==='spear'?13:14
      add(a.x,a.y,a.radius,a.angle,kind,a.half,Math.min(1,1-a.left/a.duration),Number(!!a.locked))
      return
    }
    add(a.x,a.y,a.radius,a.angle,a.shape==='sector'?0:a.shape==='ray'?1:2,a.half,
      Math.min(1,1-a.left/a.duration),(a.label==='Signal burst'?-1:1)*(1+fade))
  }
  function update(s:Combat) {
    index=0
    for(const fx of s.fx)if(fx.kind==='debris'&&index<4)add(fx.x,fx.y,68,0,9,0,fx.age/.62)
    for(const a of s.signal)tell(a)
    for(const e of s.enemies)for(const a of e.windup)tell(a)
    for(const fx of s.fx)if(fx.area&&fx.age<.35)tell(fx.area,1-fx.age/.35)
    if(s.phase==='exit')add(GATE.x,GATE.y,97,0,7)
    for(const e of s.enemies){
      const boss=e.kind==='king'
      const y=e.y+(s.blade?0:boss?21:10)
      add(e.x,y,boss?74:41,0,3)
      if(s.blade){
        if(e.pose?.wind)add(e.x,y,boss?60:39,0,5)
      }else if(boss)add(e.x,y,66,0,5)
      if(e.bonus)add(e.x,y,39,0,e.bonus==='Momentum'?6:e.bonus==='Reach'?7:8)
    }
    add(s.player.x,s.player.y+(s.blade?0:10),49,0,3)
    add(s.player.x,s.player.y+(s.blade?0:10),43,0,4)
    geo.instanceCount=index
    frame.needsUpdate=data.needsUpdate=true
  }
  return {update,dispose(){base.dispose();geo.dispose();mat.dispose()}}
}
