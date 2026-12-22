// Offline bake. The main board keeps its authored grid and IDs. The surrounding
// continent is display-only and does not allocate per-hex objects at runtime.
import {worldCells} from '../../src/map.ts'
import {north,height,setMainland} from '../../src/world/relief/land.ts'
import {spans} from '../../src/world/coast.ts'
import sharp from 'sharp'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
const out=fileURLToPath(new URL('../../src/world/relief/chart/',import.meta.url))
fs.mkdirSync(out,{recursive:true})
process.chdir(out)
setMainland(true)
let seed=18204
const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
const {sin,cos,sqrt,abs,max,min,floor,round}=Math
const W=816,H=640,step=Math.sqrt(.75),scale=4,D=W*scale,E=2*round(H*step*scale/2),X=415,Y=279
const clamp=v=>max(0,min(1,v)),smooth=t=>t*t*(3-2*t),ss=(a,b,v)=>smooth(clamp((v-a)/(b-a)))
const noiseMap=Float32Array.from({length:1048576},()=>rnd()*2-1)
function n(x,y,m=1023){
 const i=floor(x),j=floor(y),a=smooth(x-i),b=smooth(y-j)
 const p=(j&m)*1024,q=((j+1)&m)*1024,k=i&m,l=(i+1)&m
 return (noiseMap[p+k]*(1-a)+noiseMap[p+l]*a)*(1-b)+(noiseMap[q+k]*(1-a)+noiseMap[q+l]*a)*b
}
function fb(x,y){return n(x,y)*.54+n(y*2.13,x*2.13)*.26+n(x*4.26,y*4.26)*.13+n(y*8.43,x*8.43)*.07}
const F=new Float32Array(102*80)
for(let r=0;r<80;r++)for(let i=0;i<spans[r].length;i+=2)for(let c=spans[r][i]-1;c<spans[r][i+1]-1;c++)F[c+r*102]=1
let field=F
for(let pass=0;pass<10;pass++){
 const A=field.slice();for(let y=1;y<79;y++)for(let x=1;x<101;x++){let i=x+y*102;A[i]=field[i]*.44+.14*(field[i-1]+field[i+1]+field[i-102]+field[i+102])}
 field=A
}
function value(x,y){
 const xx=x/8-.5,yy=y/(8*step)-.5,i=floor(xx),j=floor(yy),a=xx-i,b=yy-j,t=i+j*102
 if(i<0||j<0||i>=101||j>=79)return 0
 return (field[t]*(1-a)+field[t+1]*a)*(1-b)+(field[t+102]*(1-a)+field[t+103]*a)*b
}
function channel(x,y){
 let v=392+11*sin((y-215)*.053)+14*sin(y*.031+2.7)+4*sin(y*.119)+n(y*.2,23)*1.9
 const river=abs(x-v)-(2.86+1.1*sin(y*.018)+ss(301,355,y)*3)
 const delta=abs(y-317-.38*(x-402)-5*sin(x*.083)-1.69*sin(x*.189))-3.8
 return min(max(river,139-y,y-446),max(delta,403-x,x-569))
}
const ox=363.5,oz=282.5*step-north
// Keep the established spacing and identities of outposts when the terrain
// changes. This clearance is ONLY used to place keeps, never to carve water.
function clearance(x,y){
 const dx=abs(x-ox-51.5),dy=abs(y-oz-34.65)
 const arc=Math.hypot(dx*.715,dy)-45.5
 const inlets=16*fb(x*.042-7,y*.041)+5*fb(y*.16,x*.157)
 const shoals=4+10*fb(x*.065,y*.063)+4*fb(y*.17,x*.19)
 const safe=max(dx-55,dy-38)-max(0,shoals)
 return min(safe,arc+inlets)
}
function dist(x,y){
 const w=fb(x*.041+3,y*.041),t=fb(y*.038,x*.038+7)
 const u=x+19*w+3.2*n(x*.17,y*.17),v=y+21*t+3.7*n(x*.196,y*.19)
 const raw=(value(u,v)-.48)*35
 const d=raw+fb(y*.23,x*.23)*2.2
 const isle=4-abs(16-sqrt((x-538)**2+(y-332)**2))+w*6
 const lake= sqrt(((x-322)*.65)**2+((y-241)*1.32)**2)-6+w*5
 return min(max(d,isle),channel(x,y)+.55*n(x*.54,y*.54),lake)
}
const N=W*H
const xs=i=>i%W+.5+.5*((i/W|0)&1),ys=i=>(floor(i/W)+.5)*step
const local=new Set(worldCells.map(({c,r})=>(r+282)*W+363+c))
// Distance in hex pitches from the actual, irregular playable frontier.
// The same falloff extends plains across the old strait, joins the mountains
// in the color chart and keeps the outer 3D mesh level under the seam.
const margin=18
const fromHome=new Float32Array(N).fill(margin)
for(const i of local){
 const x=xs(i),y=ys(i)
 for(let b=-21;b<=21;b++)for(let a=-18;a<=18;a++){
  const j=i+a+b*W
  const dx=xs(j)-x,dy=ys(j)-y,d=dx*dx+dy*dy
  if(d<fromHome[j]**2)fromHome[j]=sqrt(d)
 }
}
function distance(x,y){
 const a=x-.5,b=y/step-.5,j=floor(b)
 if(a<340||a>490||j<255||j>387)return margin
 function sample(row){
   const u=a-.5*(row&1),col=floor(u),i=col+W*row
   return fromHome[i]*(1-(u-col))+fromHome[i+1]*(u-col)
 }
 return sample(j)*(1-(b-j))+sample(j+1)*(b-j)
}
const extend=(d,x,y,range)=>range>=margin?d:max(d,9-range+3*fb(x*.073,y*.079))
const coast=Float32Array.from({length:N},(_,i)=>extend(dist(xs(i),ys(i)),xs(i),ys(i),fromHome[i]))
const limit=coast.slice().sort()[N-322560]
const reveal=(x,y)=>sqrt(((x-X)*.88)**2+((y-Y)*1.15)**2)+15*fb(x*.033,y*.033)+26*n(y*.011+5,x*.011)+6*fb(y*.13,x*.13)
const palette=['55a795','bb7155','8e9d56','668ab0','ba934b','97698d','4e908b','a45856','7899a3','87905e','c3846b','6677a2']
const names=('Crownhold Highwatch Merrow Oakfell Elmsford Bracken Greyford Longbarrow Asterholt Rowan Alderwyn Dunmere Westwick Osprey Skeld Ironmere Rivenhold Flint Torren Evershore Valen Mistfall Moorhaven Cairn Thorne Sable Rockford Lorn Vesper Highmark Winterfellows Windscar Farrow Blackmere Willowfell Thornwall Estmere Flintmoor Stormwatch Galehaven Lysmere Saltfield Redvale Stonehelm Oldmarch Kelwyn').split(' ')
const prefixes=['','North','Elder','West']
// Freeze the original suitability cutoff independently of the land budget.
const siteScore=(x,y)=>min(clearance(x,y),dist(x,y))+2.2694292
const lords=[{x:X,y:Y,name:'Crownhold'}]
for(let j=-6;j<=6;j++)for(let i=-8;i<=8;i++){
 if(i===0&&j===0)continue
 const x=X+i*59+(Math.abs(j)%2)*27+(rnd()-.5)*24,y=Y+j*50+(rnd()-.5)*19
 if(x<3||x>W-3||y<3||y>H*step-3)continue
 let a=x,b=y
 for(let k=0;k<62 && siteScore(a,b)<2;k++){a=x+sin(k*2.4)*k*.57;b=y+cos(k*2.4)*k*.57}
 if(siteScore(a,b)<1||lords.some(t=>Math.hypot(t.x-a,t.y-b)<35))continue
 lords.push({x:a,y:b})
}
lords.sort((a,b)=>reveal(a.x,a.y)-reveal(b.x,b.y))
for(const [i,t] of lords.entries()){
 const row=round(t.y/step-.5),x=round(t.x-.5-(row&1)*.5)
 t.y=(row+.5)*step;t.x=x+.5+(row&1)*.5
 t.name=(prefixes[floor(i/names.length)]?prefixes[floor(i/names.length)]+' ':'')+names[i%names.length]
 t.hexes=0
 t.rank=round(reveal(t.x,t.y))
 t.ink=i?floor(rnd()*palette.length):0
 while(lords.slice(0,i).some(p=>p.ink===t.ink&&Math.hypot(t.x-p.x,t.y-p.y)<92))t.ink=(t.ink+1)%palette.length
 t.color=palette[t.ink]
}
const status=new Uint8Array(N*4),owner=new Uint16Array(N)
const opening=[0,112,161,228,295,570]
const counts=opening.map(()=>0)
for(let i=0;i<N;i++){
 const x=xs(i),y=ys(i),r=reveal(x,y)
 status[4*i+2]=round(clamp((r+40)/650)*255)
 status[4*i+3]=255
 if(coast[i]<limit)continue
 const u=x+10*fb(x*.042,y*.042)+2*n(y*.174,x*.174),v=y+11*fb(y*.041+151,x*.041)+2*n(x*.18,y*.18)
 const inside=local.has(i)
 let d=Infinity,jj=0
 for(let j=inside?0:1;j<(inside?1:lords.length);j++){
   const t=lords[j],s=(t.x-u)**2+(t.y-v)**2
   if(s<d){d=s;jj=j}
 }
 const t=lords[jj];t.hexes++;owner[i]=jj+1
 for(let j=1;j<opening.length;j++)if(r<opening[j])counts[j]++
 status[4*i]=jj+1
}
for(let y=0;y<H;y++){
 const a=y&1,dirs=[1,W+a,W+a-1,-1,-W+a-1,-W+a]
 for(let x=0;x<W;x++){
  const i=x+y*W;if(!owner[i])continue
  for(let j=0;j<6;j++)if(owner[i]!==owner[i+dirs[j]]&&owner[i+dirs[j]])status[4*i+1]|=1<<j
 }
}
if(counts.at(-1)!==322560||lords[0].hexes!==5040)throw Error("Incorrect extent")
console.log({limit,counts,territories:lords.length,origin:lords[0]})
fs.writeFileSync('world.json',JSON.stringify({X,Y,W,H,step,ox,oz,counts,opening,lords},null,2)+'\n')
await sharp(status,{raw:{width:W,height:H,channels:4}}).png().toFile('regions.png')
const heights=new Float32Array(D*E),edge=heights.slice(),detail=heights.slice(),peaks=heights.slice()
const pixels=Buffer.alloc(D*E*3)
console.time('terrain')
for(let b=0;b<E;b++)for(let a=0;a<D;a++){
 const x=(a+.5)/scale,y=(b+.5)/scale,i=b*D+a
 const range=distance(x,y),join=ss(.38,5.4,range)
 if(join<1){
  const h=height(x-ox,y-oz)
  edge[i]=h*10
  detail[i]=ss(.1,.52,fb(x*.13,y*.14)+fb(x*.068,y*.077)*.35)
  heights[i]=max(0,h)*2
  peaks[i]=max(0,h-.45)*.32
  if(!join)continue
 }
 const d=extend(dist(x,y),x,y,range)-limit
 edge[i]+=(d-edge[i])*join
 if(d<0)continue
 const u=x+11*fb(y*.052,x*.052),v=y+12*fb(x*.042,y*.042)
 const ridges=min(abs(v-198-(u-394)*.35-11*sin(u*.048)),abs(v-332+(u-356)*.58-15*sin(u*.032)),abs(u-517+(v-189)*.41-8*sin(v*.058)))
 const mass=max((1-ss(1,35,ridges))*ss(155,277,x)*(1-ss(576,680,x)),.78*ss(.08,.63,fb(x/75,y/75)))
 const ridge=(a,b)=>1-abs(n(a,b))
 const erode=(ridge(u*.084,v*.084)*.55+ridge(x*.19,y*.19)*.27+ridge(y*.44,x*.44)*.13+ridge(y*1.01,x*1.01)*.05)
 const r=mass*erode*erode*ss(-1,8,d)
 const rough=fb(4+x*.123,y*.134)*.5+.5
 const forest=ss(.40,.68,rough+fb(x*.04,y*.04)*.54)*(1-ss(.12,.41,r))
 const g=(rnd()-.5)*.038
 detail[i]+=(forest-detail[i])*join
 peaks[i]+=(r-peaks[i])*join
 const outer=ss(0,5,d)*(.47+rough*.45+g+(forest*.52)*(.42+.5*n(x*1.3,y*1.3)+.5*rnd()))+r*13
 heights[i]+=(outer-heights[i])*join
}
const light=new Float32Array(D)
for(let b=0;b<E;b++){
 for(let a=D-1;a>=0;a--){
  const i=b*D+a,x=a/scale,y=b/scale,d=edge[i],h=heights[i]
  const ray=(a>0?light[a-1]:0)-.21
  light[a]=max(ray,h)
  let R,G,B
  const mix=(r,g,b,q)=>{R+=(r-R)*q;G+=(g-G)*q;B+=(b-B)*q}
  if(d<0){
   const s=ss(-14,0,d+fb(x*.23,y*.23)*2)
   const rip=(rnd()-.5)*8+fb(x*.36,y*1.1)*18+sin(6*sqrt(-d))*(6*s)
   R=18+rip;G=60+1.2*rip;B=81+rip
   mix(43,146,152,s*.82)
   mix(196,223,202,.68*ss(-.9,0,d))
  }else{
   const f=detail[i],m=peaks[i],g=fb(x*.078,y*.068),w=fb(y*.014,x*.014)
   R=139+44*w+32*g;G=159+18*g;B=99+12*g
   mix(48,106,80,.88*f)
   mix(178,153,110,ss(.09,.31,m))
   mix(158,156,150,ss(.18,.43,m))
   mix(242,243,227,ss(.34,.55,m+g*.087))
   mix(225,207,144,.91*(1-ss(0,1.9,d)))
   const l=(heights[i-1]||0)-(heights[i+1]||0),t=(heights[i-D]||0)-(heights[i+D]||0)
   const lum=(.63+.9*l+1.02*t)/sqrt(.46+l*l+t*t)
   const shade=.71+.38*lum+(rnd()-.5)*.092
   R*=shade;G*=shade;B*=shade
   const shadow=ss(.0,1.85,ray-h)
   mix(27,45,64,shadow*.58)
  }
  pixels[3*i]=round(clamp(R/255)*255);pixels[3*i+1]=round(clamp(G/255)*255);pixels[3*i+2]=round(clamp(B/255)*255)
 }
}
console.timeEnd('terrain')
// Per-half-hex elevation for the view-relative 3D grid. Flatten small
// terraces under outlying keeps so their bases never intersect a slope.
const elevation=Buffer.alloc(D/2*E/2)
for(let y=0;y<E/2;y++)for(let x=0;x<D/2;x++){
 const i=2*y*D+2*x
 const range=distance((x+.5)/2,(y+.5)/2)
 const h=min(255,max(0,heights[i]+heights[i+1]+heights[i+D]+heights[i+D+1])*6)
 // A narrow, flat overlap sits just below the detailed edge at 16/68.
 const collar=ss(0,.85,range)*(1-ss(3.2,6.5,range))
 elevation[y*D/2+x]=round(h+(15-h)*collar)
}
for(const p of lords.slice(1)){
 const u=p.x*2-.5,v=p.y*2-.5
 for(let j=round(v)-12;j<=round(v)+12;j++)for(let i=round(u)-12;i<=round(u)+12;i++){
  const f=ss(4.8,11,Math.hypot(i-u,j-v)),k=j*D/2+i
  elevation[k]=round(16*(1-f)+elevation[k]*f)
 }
}
await sharp(elevation,{raw:{width:D/2,height:E/2,channels:1}}).toColourspace('b-w').png().toFile('elevation.png')
await sharp(pixels,{raw:{width:D,height:E,channels:3}}).webp({quality:82}).toFile('valleys.webp')
const L=1024
const noise=Buffer.alloc(L*L*3),h=new Float32Array(L*L)
function octave(x,y){
 let z=0,g=.51
 for(let k=4;k<1024;k*=2){z+=n(x*k,y*k,k-1)*g;g*=.61}
 return z
}
for(let j=0;j<L;j++)for(let i=0;i<L;i++){
 const x=i/L,y=j/L
 const s=octave(x,y),u=octave(y+.145,x+.35)
 const f=octave(x+u*.039,y+s*.04)
 h[i+j*L]=clamp(.53+f*.65)
}
const get=(x,y)=>h[(x&1023)+(y&1023)*1024]
for(let j=0;j<L;j++)for(let i=0;i<L;i++){
 let a=0,shadow=0
 for(const k of [2,4,8,16,32,64]){
   a+=(get(i+k,j+k)-get(i-k,j-k))*1.06
   shadow=max(shadow,get(i-k,j-k)-get(i,j)-k*.0008)
 }
 const p=(j*L+i)*3
 noise[p]=round(255*get(i,j))
 noise[p+1]=round(255*clamp(.56+.43*Math.tanh(a)-shadow*1.1))
 noise[p+2]=round(255*get(i,j))
}
await sharp(noise,{raw:{width:L,height:L,channels:3}}).webp({quality:91,smartSubsample:true}).toFile('sky.webp')
