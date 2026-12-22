precision highp float;
precision highp int;
in vec2 st;
uniform vec2 size,origin;
uniform float px,perspective,tilt,lift,clock,mode;
uniform sampler2D terrain,realms,cloud,field;
uniform float mist;
out vec4 frag;
const vec2 world=vec2(816.,554.25626);
uniform sampler2D palette,estates;
uniform vec2 yaw;
uniform float centerY,opacity;
float ss(float x,float y,float v){return smoothstep(x,y,v);}
float hash(vec2 a){
 vec3 p=fract(a.xyx*.1031);
 p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
vec2 nearCell(vec2 p){
 p-=vec2(.5,.4330127);
 vec2 s=vec2(1.,1.7320508);
 vec2 a=round(p/s)*s,b=round(p/s-.5)*s+.5*s;
 return dot(p-a,p-a)<dot(p-b,p-b)?a:b;
}
// The close cloud bank is tied to the land, independently of the overview's
// discovery curtain. Leave headroom for the roofs when the view is tilted.
float distanceToDetail(vec2 pos){
 vec2 f=textureLod(field,pos/world,0.).rg;
 float unlock=f.g*765.;
 return mix(6.,f.r*6.,ss(unlock-8.,unlock,lift));
}
vec4 closeClouds(vec2 pos,float grain){
 vec2 back=vec2(yaw.y,yaw.x)*tan(tilt);
 float d=min(distanceToDetail(pos),distanceToDetail(pos+back*1.55)+.16);
 if(d<.91)return vec4(0.);
 vec2 drift=clock*vec2(-.0041,.0014);
 vec2 flow=textureLod(cloud,pos/33.+drift*.51,.7).rg-.5;
 vec2 p=mat2(.8,.6,-.6,.8)*pos/16.+flow*.18;
 vec2 base=textureLod(cloud,p+drift,.4).rg;
 vec2 wisp=textureLod(cloud,p.yx*2.63+drift.yx*1.94,1.).rg;
 vec2 lace=textureLod(cloud,p*6.7+drift*3.6,1.65).rg;
 vec2 vapor=base*.56+wisp*.31+lace*.13;
 float rim=d+clamp((vapor.x-.5)*3.6+flow.x*.86,-1.,1.)*ss(.91,1.84,d);
 float density=ss(.91,3.54,rim);
 float light=clamp(.49+(vapor.y-.5)*.77+(vapor.x-.5)*.81+flow.y*.18,0.,1.);
 vec3 silver=mix(vec3(.326,.416,.476),vec3(.967,.961,.889),light);
 silver+=.03*(1.-st.y)+.013*(grain-.5);
 // Cool translucent wisps give way to full cover over empty land.
 vec3 ink=mix(vec3(.172,.259,.302),silver,ss(.05,.83,density));
 return vec4(ink,density);
}
void main(){
 float dep=1.+(st.y-centerY)*perspective;
 vec2 plane=(st-vec2(.5,centerY))*size/(px*dep);
 plane.y/=cos(tilt);
 vec2 pos=origin+mat2(yaw.x,-yaw.y,yaw.y,yaw.x)*plane;
 vec2 uv=pos/world;
 float grain=hash(floor(gl_FragCoord.xy));
 vec4 bankCloud=mist>0.?closeClouds(pos,grain):vec4(0.);
 // Once in 3D only the cloud surface is needed. Skip the entire atlas,
 // including the hex borders, palette, water and discovery shader.
 if(opacity==0.){
   frag=bankCloud;
   return;
 }
 float spread=clamp(max(abs(uv.x-.5),abs(uv.y-.5))*2.,.0,1.5);
 float level=clamp(log2(4./max(.035,px*dep))-.18,0.,7.);
 vec3 soil=textureLod(terrain,uv,level).rgb;
 vec2 tide=pos*.0065;
 float water=textureLod(cloud,tide+vec2(.0,clock*.00028),level+.6).x;
 soil=mix(soil,vec3(.044,.151,.217)+vec3(.028,.072,.076)*water,ss(.96,1.012,spread));
 vec2 c=nearCell(pos);vec2 diff=pos-vec2(.5,.4330127)-c;
 int row=int(round(c.y/.8660254));
 ivec2 ij=ivec2(int(round(c.x-.5*float(row&1))),row);
 ivec4 info=ivec4(0);
 if(all(greaterThanEqual(ij,ivec2(0)))&&all(lessThan(ij,ivec2(816,640))))
  info=ivec4(round(texelFetch(realms,ij,0)*255.));
 float r=textureLod(realms,uv,0.).z*650.-40.;
 r+=length(pos-clamp(pos,vec2(0.),world));
 vec2 wind=clock*vec2(-.0017,.00075);
 vec2 curl=textureLod(cloud,vec2(pos.x+pos.y*.34,pos.y-pos.x*.44)/475.+wind*.39,level).rg-.5;
 vec2 chunk=(pos+vec2(15.,-12.))/166.+.24*curl;
 chunk=mat2(.927,.376,-.376,.927)*chunk;
 vec3 low=textureLod(cloud,chunk+wind,level+.5).rgb;
 vec3 high=textureLod(cloud,chunk.yx*2.42+wind*1.32,level+1.2).rgb;
 vec3 rim=textureLod(cloud,chunk*5.8+wind*1.8,level+2.).rgb;
 float body=.63*low.r+.25*high.r+.12*rim.r;
 float cloudD=r-lift;
 float bank=cloudD+(body-.5)*43.;
 float locked=ss(-9.,9.,bank);
 float shadow=ss(-34.,8.,bank)*(1.-ss(1.01,1.21,spread));
 float shade=1.-.12*ss(.54,.82,body);
 float sun=1.02+.08*(1.-st.x);
 vec3 color=soil;
 if(info.x>0 && locked<.99){
   vec3 dye=texelFetch(palette,ivec2(info.x,0),0).rgb;
   float political=mode;
   if(info.x==1){
     vec4 estate=texelFetch(estates,ij-ivec2(364,282),0);
     float show=ss(4.,10.,px);
     if(estate.a>0.){
        dye=mix(dye,estate.rgb,show);
        if(show>.15)info.y=int(round(estate.a*255.))-1;
     }else political*=1.-show;
   }
   float border=0.,grid=0.;
   float antialias=max(.3,px*dep*.87);
   for(int j=0;j<6;j++){
     float theta=float(j)*1.04719755;
     float d=(.5-dot(diff,vec2(cos(theta),sin(theta))))*antialias;
     float ink=1.-ss(.05,1.35,d);
     if((info.y&(1<<j))!=0)border=max(border,ink);
     grid=max(grid,ink);
   }

   float v=dot(soil,vec3(.25,.6,.15));
   float wet=ss(.012,.16,soil.b-soil.r);
   float zone=(1.-.84*wet)*(1.-.55*ss(.63,.95,v));
   vec3 tint=dye*(.48+1.10*v)+.06*soil;
   color=mix(soil,tint,political*zone*(.52-.25*ss(5.,15.,px)));
   color*=1.-grid*mode*.12*ss(6.,14.,px);
   color=mix(color,vec3(.158,.128,.093),border*.71*political);
   color+=vec3(.65,.575,.39)*ss(.64,.94,border)*.79*political;
 }
 color*=shade*sun;
 color=mix(color,vec3(.12,.21,.24),shadow*.32);

 // Soft daylight haze grows with viewing distance. The deeper cloud bank
 // masks undiscovered land; it never brightens the playable near camera.
 float horizon=1.-ss(-.10,.54,st.y);
 float light=.62*low.g+.28*high.g+.10*rim.g;
 float pearl=clamp(.48+.36*(light-.5)+.36*(body-.48),0.,1.);
 vec3 vapor=mix(vec3(.526,.603,.617),vec3(.985,.965,.888),pearl);
 vapor+=vec3(.098,.077,.044)*horizon;
 vapor+=vec3(.047,.039,.027)*(1.-st.x);
 float fog=locked*(1.-ss(410.,563.,lift))*(1.-mist);
 float distanceMist=(.028+.365*horizon)*ss(.0,.37,perspective);
 color=mix(color,vec3(.894,.891,.8),distanceMist);
 color=mix(color,vapor,fog);
 color*=1.-.20*dot(st-.5,st-.5);
 color+=.012*(grain-.5);
 float cover=mist*bankCloud.a;
 float alpha=mix(fog,1.,opacity);
 float total=mix(alpha,1.,cover);
 vec3 ink=mix(vapor,color,opacity);
 frag=vec4(mix(ink*alpha,bankCloud.rgb,cover)/max(.0001,total),total);
}
