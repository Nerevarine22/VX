import { DodecahedronGeometry, CylinderGeometry, Euler, Quaternion, Vector3 } from 'three'
import { model } from '../../world/relief/model.ts'
import { woodland } from '../../world/relief/models.ts'
import { standards,channel,braziers } from '../field.ts'

const { sin,cos,abs,PI }=Math
const timber='#77482d', oak='#ad7248', pale='#ecd39f', foundation='#797368', stone='#c8baa1'
const iron='#40414a',brick='#b84629',gold='#e9ad4d'
const library=woodland()

function turret() {
  const {box,cyl,design}=model()
  cyl(0,35,0,52,61,73,foundation,12)
  cyl(0,89,0,50,53,112,stone,12)
  cyl(0,49,0,53,59,12,pale,12)
  cyl(0,134,0,60,51,21,'#9e8f7b',12)
  cyl(0,153,0,61,60,21,stone,12)
  for(let i=0;i<12;i++){
    const a=i*PI/6
    const band=(r,y,w,h,c)=>box(r*sin(a),y,r*cos(a),w,h,5,c,0,a)
    if(i%2===0){
      band(50,101,9,30,iron)
      band(52,85,14,4,'#ac9379')
      band(53,117,15,5,pale)
    }
    for(let j=0;j<3;j++) {
      band(56-j,15+j*11,24,10,(j+i)%3?'#7e776b':'#918a76')
    }
    band(56,175,17,29,pale)
    band(49,75+i%3*11,17,7,'#ac9f8a')
  }
  for(let i=0;i<4;i++){
    const r=54-i*13
    cyl(0,181+i*19,0,r-16,r,21,i%2?'#a73824':brick,12)
    cyl(0,171+i*19,0,r,r+1,3,'#da7643',12)
  }
  cyl(0,257,0,1,6,21,gold,8)
  return design
}
function entrance() {
  const {box,gate,design}=model()
  box(0,68,-19,175,144,48,stone)
  box(0,142,-16,185,19,64,foundation)
  box(0,154,-16,182,12,59,pale)
  for(let i=-3;i<=3;i++)box(i*26,169,9,15,23,14,stone)
  gate(0,0,5,121,136,foundation,10)
  gate(0,0,15,108,126,pale,7)
  gate(0,0,22,96,121,'#342825',6)
  for(let i=-5;i<=5;i++) {
    const a=PI*i/11
    box(sin(a)*58,73+cos(a)*58,23,15,15,9,i%2?'#beab8c':'#e0cdaa',.7,0,-a)
  }
  for(let i=-5;i<=5;i++)box(i*8,70-(i/5)**2*9,29,4,95,5,timber)
  for(const y of [32,62,92])box(0,y,30,94,5,6,iron)
  for(const s of [-1,1]){
    box(s*68,88,12,16,95,9,brick)
    box(s*68,58,18,18,6,4,gold)
    box(s*68,90,17,8,8,5,pale,0,0,PI/4)
    for(let i=0;i<5;i++)box(s*55,6+i*14,21,15,13,12,i%2?stone:pale)
    box(s*71,52,29,12,12,30,timber)
    box(s*71,70,42,16,22,12,'#ffb32e')
    box(s*71,82,42,20,5,16,iron)
    for(const d of [-1,1])box(s*71+d*7,69,49,2,22,2,iron)
  }
  return design
}
function chest() {
  const {box,design}=model()
  box(0,14,0,33,28,30,timber)
  for(const d of [-1,1]){
    box(d*14,14,0,5,31,33,oak)
    box(0,14+d*12,0,35,5,33,oak)
  }
  box(0,14,16,35,5,3,pale,0,0,.63)
  box(0,29,0,34,4,5,oak,0,.7)
  return design
}
function supplies() {
  const {cyl,design}=model()
  cyl(0,11,0,17,14,23,oak,10)
  cyl(0,30,0,14,17,17,timber,10)
  for(const y of [4,17,35])cyl(0,y,0,17,17,4,iron,10)
  cyl(0,39,0,13,14,3,'#be925b',10)
  return design
}
function pavilion() {
  const {add,box,cyl,design}=model()
  cyl(0,31,0,70,91,69,pale,10)
  cyl(0,8,0,87,92,9,brick,10)
  cyl(0,112,0,8,89,106,brick,10)
  cyl(0,65,0,83,91,12,'#903325',10)
  for(let i=0;i<10;i++){
    const a=i*PI/5
    const axis=new Vector3(-sin(a)*81,106,-cos(a)*81)
    const q=new Quaternion().setFromUnitVectors(new Vector3(0,1,0),axis.clone().normalize())
    const e=new Euler().setFromQuaternion(q)
    add(new CylinderGeometry(1.5,4,axis.length(),5),sin(a)*49,112,cos(a)*49,[1,1,1],pale,[e.x,e.y,e.z])
    box(sin(a)*80,53,cos(a)*80,23,23,5,brick,0,a,PI/4)
  }
  cyl(0,165,0,3,9,29,gold,7)
  box(0,29,80,42,62,15,'#412b29')
  for(const d of [-1,1])box(28*d,28,83,18,73,13,'#e5bc78',0,0,.13*d)
  return design
}
function ruins() {
  const {box,cyl,design}=model()
  box(0,10,0,73,18,68,foundation)
  box(0,22,0,65,13,62,stone)
  for(let i=0;i<4;i++)cyl(0,35+i*25,0,24,25,24,i%2?stone:'#b3a489',9)
  box(0,131,0,55,10,55,foundation)
  box(0,141,0,61,11,61,stone)
  cyl(0,155,0,23,15,19,'#795039',8)
  cyl(0,166,0,26,27,8,'#b27846',8)
  cyl(0,171,0,23,21,5,iron,8)
  cyl(0,174,0,18,17,3,'#e8592f',8)
  return design
}

// Low clusters soften the transition from the field to the forest.
// Unequal heights keep their shadows off the middle of the arena.
function undergrowth(flowers) {
  const {add,cyl,ball,design}=model()
  const leaf=new DodecahedronGeometry()
  for(let i=0;i<12;i++){
    const a=i*2.4,h=10+6*cos(i*3.7)
    const x=sin(a)*13,z=cos(a)*12
    add(leaf,x,h*.6,z,[7,h,5],.85+.21*cos(i*1.7),[cos(a)*.86,0,-sin(a)*.74])
    if(flowers && i%3===0){
      cyl(x,h,0,1.1,1,2*h,'#617335',4)
      for(let j=0;j<5;j++){
        const angle=j*PI*.4
        ball(x+3*sin(angle),2*h+2,3*cos(angle),2.3,1.6,2.3,'#fff4c8')
      }
      ball(x,h*2+3,0,2.4,1.9,2.4,'#e8a537')
    }
  }
  return design
}

const parts={bush:undergrowth(false),daisies:undergrowth(true),turret:turret(),gate:entrance(),barrel:supplies(),box:chest(),tent:pavilion(),column:ruins()}
const post=model()
post.cyl(0,62,0,3.1,4.4,143,timber,7)
post.cyl(0,138,0,1,6,17,gold,6)
post.cyl(0,8,0,9,13,21,foundation,7)
post.cyl(0,108,0,4,4,23,gold,7)
parts.post=post.design
const slab=model()
slab.cyl(0,-1,0,1,1.07,9,foundation,7)
slab.cyl(0,4,0,.96,1,4,1,7)
parts.slab=slab.design
const fence=model()
for(const d of [-1,1]){
  fence.box(49*d,20,0,11,57,11,timber)
  fence.box(0,23+d*11,0,103,9,8,oak)
  fence.cyl(49*d,50,0,1,8,10,pale,4,PI/4)
}
parts.rail=fence.design

export function layout(stage,rand) {
  const sites=[]
  const between=(a,b)=>a+rand()*(b-a)
  const pick=a=>a[Math.floor(rand()*a.length)]
  const place=(kind,x,y,k=1,yaw=0,tint='#ffffff',ao=0,z=k,height=k)=>{
    sites.push({kind,design:parts[kind]??library[kind],x,y,k,z,height,yaw,tint,ao})
  }
  const rock=(x,y,k)=>place('stone',x,y,k,rand()*6,'#fff',k*.189)
  const tree=(x,y,k)=>{
    const pine=rand()<(stage===1?.36:.62)
    const palette=pine?['#326455','#20483e','#3c684a','#36604c']:
      stage===1?['#b0642d','#db8f36','#a94722','#bea440']:['#849544','#597b42','#b68333','#849038']
    place(pine?'pine':'oak',x,y,k,rand()*6,pick(palette),k*.244)
  }
  const stoneway=(x,y,k,yaw,stretch=1)=>{
    place('slab',x,y,k,yaw,pick(['#978775','#b1a182','#b1a585','#9d8a72']),0,k*stretch,.24)
  }
  const camp=(x,y,k=1)=>{
    place('tent',x,y,k,-.43,'#fff',79*k)
    place('box',x-64*k,y+61*k,k,-.2,'#fff',21*k)
    for(let j=0;j<3;j++)place('barrel',x+(j===2?85:52+j*34)*k,y+(j===2?38:72)*k,.94*k,0,'#fff',18*k)
  }
  const line=(x,y,dx,dy,n)=>{
    const yaw=-Math.atan2(dy/.8,dx)
    for(let j=0;j<n;j++)place('rail',x+dx*j,y+dy*j,1,yaw,'#fff',0,1,between(.88,1.06))
  }
  // A continuous bank of trees beyond the walkable area. Leave the
  // approach open where a near canopy could hide the player's feet.
  for(let y=-13;y<1250;y+=75)for(let x=-45;x<1640;x+=84) {
    const a=x+rand()*65,b=y+rand()*57,d=abs(a-768)
    if(abs(a-channel(stage,b))<91)continue
    if(d<153&&(b<286||b>839))continue
    const lim=stage===0?587:stage===1?334+.36*(b-210):Math.sqrt(maxSquare(587,(b-620)*1.18))
    if(b>109 && b<(stage===0?1062:1175) && d<lim)continue
    if(stage===0 && a>1260 && b>305 && b<732)continue
    if(stage===1 && a<414 && b>275 && b<693)continue
    if(stage===2 && a>1280 && b>158 && b<484)continue
    if(stage===2 && braziers.some(p=>Math.hypot(p.x-a,p.y-b+66)<122))continue
    if(rand()<.22)rock(a,b,between(128,345))
    else tree(a,b,between(116,259))
  }
  for(let i=0;i<57;i++){
    const y=rand()*1075
    rock(channel(stage,y)+pick([-1,1])*between(52,100),y,between(42,154))
  }
  for(const s of [-1,1]){
    if(stage===0){
      for(let i=0;i<4;i++)line(768+s*539,222+i*174,0,78,2)
      line(768+s*242,152,s*98,0,3)
      line(768+s*206,921,s*98,0,4)
      for(let j=0;j<14;j++) {
        const x=768+s*between(192,539)
        rock(x,between(878,918),between(41,160))
        rock(x,between(142,169),between(61,161))
      }
      for(let j=0;j<22;j++)rock(768+s*between(530,561),between(182,879),between(54,148))
    } else if(stage===1) {
      for(let j=0;j<41;j++) {
        const y=between(156,1012)
        rock(768+s*(308+between(1,52)+.36*(y-210)),y,between(115,336))
      }
      for(let j=0;j<3;j++)line(768+s*(280+j*100),226+278*j,s*27,75,3)
      for(let j=0;j<8;j++)tree(768+s*between(326,539),between(65,253),between(133,244))
    } else {
      for(let j=0;j<48;j++){
        const a=rand()*PI
        if(sin(a)<.29)continue
        rock(768+s*sin(a)*between(518,557),538+cos(a)*between(456,491),between(78,235))
      }
      for(const {x,y,scale} of braziers)if(Math.sign(x-768)===s)
        place('column',x,y,1,rand()-.5,'#fff',33,1,scale)
    }
    for(let j=0;j<42;j++){
      const y=between(178,922)
      const w=stage===0?512:stage===1?254+.36*(y-210):Math.sqrt(maxSquare(486,(y-538)*1.16))
      rock(768+s*(w+between(-17,35)),y,between(20,86))
    }
  }
  if(stage===0) {
    place('bridge',90,529,222,-.052)
    camp(1420,469)
    tree(1434,672,126)
    tree(57,780,161)
    tree(1288,151,162)
    for(const x of [393,566,984,1179])tree(x,1044,between(113,169))
  }
  if(stage===1) {
    camp(253,376,1.13)
    camp(96,536,.84)
    place('bridge',1307,298,243,-.274)
  }
  for(const [x,y] of standards[stage])place('post',x,y)
  if(stage===1) {
    place('bridge',768,25,368,PI/2,'#fff',0,440,183)
    for(const s of [-1,1])for(let i=0;i<3;i++)rock(768+s*(99+i*36),103+i*4,184)
  }
  if(stage===0){
    place('gate',768,118)
    for(const s of [-1,1]) {
      place('turret',768+s*135,114,1,0,'#fff',61)
      place('barrel',768+s*183,146,.94,0,'#fff',17)
      place('box',768+s*217,136,1.3,s*.3,'#fff',24)
    }
    for(let j=0;j<5;j++)for(let i=-2;i<=2;i++){
      if(j>1&&rand()<.38)continue
      stoneway(768+i*31+rand()*7,139+j*21,between(13,22),rand(),.76)
    }
  }
  if(stage===2){
    for(let i=-3;i<=3;i++)place('column',768+i*68,66,1,0,'#fff',24,1,between(.51,1.046))
    camp(1412,308,1.02)
  }
  const leaves=stage===1?['#ad7624','#bd4820','#818135']:['#89ac3b','#547e30','#9aaa3a','#36754e']
  for(let i=0;i<270;i++){
    const s=rand()>.5?1:-1
    const y=between(123,999)
    const w=stage===0?522:stage===1?268+.36*(y-210):Math.sqrt(maxSquare(535,(y-548)*1.18))
    const x=768+s*(w+between(-22,128))
    if(abs(x-channel(stage,y))<70 || abs(x-768)<106)continue
    const k=between(.32,1.18)
    place(rand()<.22?'daisies':'bush',x,y,k,rand()*6,pick(leaves),k*22)
  }
  if(stage!==2){
    for(let i=0;i<67;i++){
      const x=between(265,1271)
      if(abs(x-768)<122)continue
      const y=rand()>.49?between(158,204):between(863,944)+(stage?67:0)
      const k=between(.29,1.18)
      place(i%4===1?'daisies':'bush',x,y,k,rand()*6,pick(leaves),k*17)
    }
  }
  return sites
}

function maxSquare(r,b) {return Math.max(0,r*r-b*b)}
