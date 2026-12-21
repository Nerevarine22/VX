import { levels,quality } from './quality.ts'
import { Vector4 } from 'three'
import type { Combat } from '../combat.ts'
import { braziers } from '../field.ts'

// All distances use the same units as the fight. Z is foreshortened by
// the orthographic camera so screen hits stay exact at every zoom level.
export const zOf=(y:number)=>(y-512)/.8
export const heading=(a:number)=>Math.atan2(Math.sin(a)/.8,Math.cos(a))

// Bases of the flames in the projected painting. Eight uniform slots are
// shared with the legacy lighting program. Inactive slots have zero power.
export const courtFires=[[645,120],[895,120],[286,311],[1243,311]]
export function lights(duel=false){
  const pulses=Array.from({length:6},()=>new Vector4(0,0,0,0))
  const torches=braziers.map(b=>new Vector4(b.x-768,175*b.scale,zOf(b.y),1))
  if(duel)for(let i=0;i<torches.length;i++){
    const fire=courtFires[i]
    if(fire)torches[i].set(fire[0]-768,65,zOf(fire[1]+39),1)
    else torches[i].set(0,0,0,0)
  }
  const uniforms={
    grade:{value:0},shadowQuality:{value:0},pulseCount:{value:0},
    heraldry:{value:null as null|import('three').Texture},
    sun:{value:null as null|import('three').Texture},
    canopy:{value:null as null|import('three').Texture},
    shade:{value:null as null|import('three').Texture},
    time:{value:0},room:{value:0},cleared:{value:0},
    fires:{value:torches},pulses:{value:pulses},
    hero:{value:new Vector4()},
  }
  function update(s:Combat,reduced:boolean) {
    const t=reduced?0:s.seconds
    uniforms.time.value=t
    uniforms.room.value=s.room
    uniforms.cleared.value=Number(s.phase==='exit')
    uniforms.hero.value.set(s.player.x-768,0,zOf(s.player.y),s.dashTime>0?1:0)
    uniforms.shadowQuality.value=levels.indexOf(quality.shadows)
    uniforms.grade.value=levels.indexOf(quality.post)
    for(let i=0;i<(duel?courtFires.length:torches.length);i++)torches[i].w=.9+.091*Math.sin(t*9+i*23)+.056*Math.sin(t*19-i)
    let used=0
    const pulse=(x:number,y:number,r:number,power:number)=>{
      if(used<pulses.length)pulses[used++].set(x-768,zOf(y),1/(r*r),power)
    }
    if(s.phase==='exit')pulse(768,228,189,.77)
    for(const b of s.bolts)pulse(b.x,b.y,b.hostile?114:136,b.hostile?-.54:.46)
    if(!reduced){
      if(s.blade?.duel){
        if(s.dashTime)pulse(s.player.x,s.player.y,113,.44*s.dashTime/.21)
        if(s.flash)pulse(s.player.x,s.player.y,114,-3.2*s.flash)
        for(const fx of s.fx)if(fx.kind==='debris'&&fx.age<.23)
          pulse(fx.x,fx.y,169,-.78*(1-fx.age/.23)**2)
      }
      if(s.blade?.channel)pulse(s.player.x,s.player.y,158,.56*s.blade.channel)
      for(const e of s.enemies){
        if(e.pose?.rush)pulse(e.x,e.y,130,-.54*e.pose.rush)
        else if(e.pose&&e.flash>0)pulse(e.x,e.y,124,.43*e.flash/.118)
      }
      for(const fx of s.fx) {
        if(fx.age>.29||fx.kind==='dash'||fx.kind==='debris')continue
        pulse(fx.x,fx.y,fx.kind==='blast'?210:118,(1-fx.age/.29)*(fx.kind==='spark'?.71:-.86))
      }
      if(s.cast>.33){
        const reach=s.blade?.duel?67:0
        pulse(s.player.x+reach*Math.cos(s.face),s.player.y+.8*reach*Math.sin(s.face),120,
          (s.cast-.33)*(s.blade?.heavy||s.blade?.finisher?-2.1:1.8))
      }
    }
    uniforms.pulseCount.value=used
  }
  return {uniforms,update}
}

export type Lighting=ReturnType<typeof lights>['uniforms']

// The Frontier model palette and terrain paintings are display referred.
// Keep the same response curve on armor, foliage and the playable surface.
export const sharedLight=/* glsl */`
  uniform float room,time;
  uniform int pulseCount;
  uniform vec4 pulses[6], fires[8];
  uniform sampler2D sun;
  vec2 atlas(vec3 p,float slope){
    return (p.xz+p.y*slope*vec2(1.06,.67))/vec2(2050.,1800.)+.5;
  }
  float sunlight(vec3 p) {
    return 1.-smoothstep(3.,11.,texture2D(sun,atlas(p,1.)).r*340.-p.y);
  }
  vec3 castLight(vec3 p){
    vec3 glow=vec3(0.);
    for(int i=0;i<pulseCount;i++){
      vec4 lamp=pulses[i];
      vec2 v=p.xz-lamp.xy;
      float fall=max(0.,1.-dot(v,v)*lamp.z);
      glow+=(lamp.w<0.?vec3(1.,.274,.053):vec3(.023,.94,.83))*abs(lamp.w)*fall*fall*fall;
    }
    return glow;
  }
  vec3 fireLight(vec3 p){
    float fire=0.;
    if(room>1.5){
      for(int i=0;i<8;i++){
        vec3 d=p-fires[i].xyz;
        d.y*=.51;
        float f=max(0.,1.-dot(d,d)/58600.);
        fire+=fires[i].w*f*f*f;
      }
    }else if(room<.5){
      vec3 d=vec3(abs(p.x)-71.,(p.y-70.)*.65,p.z+450.);
      fire=pow(max(0.,1.-dot(d,d)/12100.),2.);
    }
    return fire*vec3(.65,.217,.042);
  }
`
