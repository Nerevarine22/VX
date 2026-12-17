import { DodecahedronGeometry, PlaneGeometry } from 'three'
import { roll } from '../atlas.ts'
import { model, type Paint } from './model.ts'

const TAU=Math.PI*2
const {sin,cos,max,abs}=Math
// The two keeps share a scale, but the western round tower and eastern
// square watchtower have distinct rooflines from any approach.
const stone='#c2b69e',edgeStone='#ded1af',foundation='#837b70',weathered='#a79b85'
const oak='#835138',iron='#403a34',brass='#ca984b'
export function keep(id:number) {
  const yaw=id?-.51:.49
  const {box,add,ball,cyl,gate,design}=model(yaw)
  let sample=0
  const rng=()=>roll(id,++sample),range=(a:number,b:number)=>a+rng()*(b-a)
  const choose=(arr:string[])=>arr[Math.floor(rng()*arr.length)]
  const face=1.12,roof=1,ridge=1.38,eave=.64,heraldry=1.06
  const trim=(a:number,b:number,c:number,w:number,h:number,d:number,t:Paint)=>box(a,b,c,w,h,d,t,.006)
  // Foot of the curtain wall, built directly onto stone.
  cyl(0,.003,0,.749,.808,.116,foundation,13,.11)
  cyl(0,.074,0,.719,.755,.064,weathered,13,.11)
  cyl(0,.113,0,.71,.72,.022,'#ad9570',13,.11)
  for(let t=0;t<26;t++){
    const a=t*TAU/26,r=range(.704,.786)
    if(sin(a)>.85||rng()<.42)continue
    add(new DodecahedronGeometry(1),r*cos(a),.033,r*sin(a),
       [range(.055,.123),range(.052,.096),range(.051,.102)],choose(['#847868','#a89b82','#b2aa90']),[.21,a,.16])
  }
  function apron(x:number,y:number,z:number,w:number,h:number,c:Paint){
    trim(x,y,z,w,h,.012,c)
    for(const s of [-1,1])trim(x+s*w*.41,y,z+.008,.006,h-.002,.005,'#deb46b')
    trim(x,y+.013,z+.01,w*.55,.011,.008,'#f4da98')
    trim(x,y,z+.01,.011,h*.54,.008,'#f3db9e')
  }
  // A low stepped roof, with the low, wide eaves catching the light.
  function roofCap(x:number,z:number,y:number,r:number,h:number,square=false){
    const n=square?4:16, a=square?Math.PI/4:0
    const size=r*(square?1.56:1.17)
    const tip=square?.28:.025
    cyl(x,y+.014,z,size,size,.043,eave,n,a)
    for(let j=0;j<3;j++){
      const k=1-j*(1-tip)/3,l=k-(1-tip)/3
      cyl(x,y+.03+h*(j+.5)/3,z,l*size,k*size*1.035,h/3+.009,roof,n,a)
      cyl(x,y+.034+h*j/3,z,k*size*1.019,k*size*1.054,.018,j===0?ridge:face,n,a)
    }
    if(square)trim(x,y+h+.041,z,.65*r,.051,.65*r,ridge)
    else cyl(x,y+h+.054,z,.004,.036,.109,brass,8)
  }
  function turret(x:number,z:number,r:number,top:number,cap:boolean,principal=false){
    const n=principal?20:14
    cyl(x,(top+.073)/2,z,r*.95,r,top-.064,stone,n)
    cyl(x,.154,z,r*1.05,r*1.16,.202,foundation,n)
    cyl(x,.263,z,r*.995,r*1.08,.033,weathered,n)
    cyl(x,top-.083,z,r*1.097,r*.956,.067,weathered,n)
    cyl(x,top-.027,z,r*1.105,r*1.094,.06,edgeStone,n)
    for(let i=0;i<(principal?10:6);i++){
      const a=TAU*i/(principal?10:6)
      const slit=(y:number,w:number,h:number,r1:number,c:Paint)=>box(x+r1*sin(a),y,z+r1*cos(a),w,h,.019,c,0,a)
      if(i%2===1||cap)slit(top-(principal?.247:.174),principal?.043:.032,principal?.126:.089,r*.956,iron)
      else slit(top-.178,.029,.088,r*.956,iron)
      if(principal)slit(top-.316,.069,.015,r*.982,edgeStone)
      if(!cap)box(x+r*.933*sin(a),top+.039,z+r*.933*cos(a),r*.443,.096,.073,edgeStone,.006,a)
      const j=a+.19
      box(x+r*.99*sin(j),top-.272-.028*(i%2),z+r*.99*cos(j),r*.35,.029,.014,weathered,0,j)
    }
    if(principal)for(let i=0;i<19;i++) {
      const a=i*2.53,r1=.975*r
      box(x+r1*sin(a),.813-(i%6)*.043,z+r1*cos(a),.045+.011*(i%3),.026,.012,i%2?'#b4ab96':'#d3c6aa',0,a)
    }
    if(cap)roofCap(x,z,top,r,principal?.43:.265)
    else cyl(x,top+.005,z,r*.86,r*.86,.012,'#8d8066',n)
  }
  for(const s of [-1,1]){
    trim(0,.307,.355*s,1.009,.39,.113,stone)
    trim(0,.507,.355*s,1.039,.057,.15,edgeStone)
    trim(s*.492,.31,0,.109,.406,.73,stone)
    trim(s*.492,.511,0,.139,.053,.75,edgeStone)
    trim(s*.492,.17,0,.156,.126,.73,foundation)
    trim(0,.172,.355*s,1.042,.12,.138,foundation)
    for(let k=-3;k<=3;k++){
      if(s<0||abs(k)>1)trim(k*.132,.574,s*.384,.079,.105,.09,stone)
      if(abs(k)<3)trim(.507*s,.577,k*.122,.086,.106,.071,stone)
      if(k%2===0)trim(k*.096,.328,s*.41,.071,.024,.011,weathered)
      trim(s*.546,.315+(k%3)*.039,k*.066,.012,.027,.049,k%2===0?weathered:edgeStone)
    }
  }
  // Thin entrance hall, dark recessed arch with a wooden studded gate.
  trim(0,.37,.401,.396,.543,.181,stone)
  trim(0,.624,.412,.445,.053,.218,weathered)
  trim(0,.661,.412,.469,.041,.23,edgeStone)
  for(let i=-1;i<=1;i++)trim(.151*i,.719,.474,.084,.084,.087,stone)
  gate(0,.121,.486,.317,.405,edgeStone,.026)
  gate(0,.118,.505,.249,.353,iron,.016)
  gate(0,.121,.52,.207,.318,oak,.009)
  for(let j=-3;j<=3;j++){
    const h=.267-.039*abs(j/3)**3
    trim(j*.029,.12+h*.5,.533,.008,h,.009,'#4d342a')
  }
  for(const k of [.197,.316])trim(0,k,.537,.201,.019,.012,iron)
  trim(0,.498,.511,.05,.075,.035,weathered)
  for(const s of [-1,1]){
    trim(s*.158,.269,.516,.045,.297,.047,edgeStone)
    apron(s*.271,.395,.425,.098,.229,heraldry)
  }
  // The walking surface meets a short flight of steps outside the foundation.
  trim(0,.129,.627,.304,.039,.21,stone)
  for(let i=0;i<4;i++){
    const h=.129-i*.031
    trim(0,h*.5,.75+.055*i,.307+i*.022,h,.062,weathered)
    trim(0,h,.753+.055*i,.314+i*.022,.017,.061,i%2===0?stone:edgeStone)
  }
  const peak=id?1.458:1.572
  const mx=id?.106:-.096,mz=-.125
  if(id){
    trim(mx,.634,mz,.499,.989,.475,stone)
    trim(mx,.769,mz,.518,.045,.491,weathered)
    trim(mx,1.066,mz,.563,.051,.526,edgeStone)
    for(let i=-1;i<=1;i++)for(const s of [-1,1]){
      trim(mx+i*.128,.91,mz+s*.237,.042,.128,.014,iron)
      trim(mx+i*.128,.837,mz+s*.24,.067,.021,.026,edgeStone)
      trim(mx+.25*s,.909,mz+i*.124,.016,.127,.04,iron)
      trim(mx+.25*s,.837,mz+i*.124,.027,.021,.068,edgeStone)
    }
    for(const i of [-1,1])trim(mx+.215*i,.689,mz+.222,.057,.724,.057,edgeStone)
    for(let i=0;i<9;i++)for(const s of [-1,1]){
      const k=.177*sin(4*i),y=.75-.036*(i%5)
      trim(mx+k,y,mz+s*.238,.05,.022,.008,i%2?'#b4ab96':'#d3c6aa')
      trim(mx+s*.251,y,mz+k,.008,.022,.05,i%3?'#b4ab96':'#d3c6aa')
    }
    roofCap(mx,mz,1.11,.27,.309,true)
    turret(-.22,-.018,.163,.934,true)
  }else{
    turret(mx,mz,.252,1.113,true,true)
    trim(.196,.53,.017,.272,.761,.347,stone)
    roofCap(.196,.017,.912,.165,.225,true)
    trim(.196,.796,.194,.039,.088,.024,iron)
  }
  turret(-.477,-.321,.162,id?.72:.88,!id)
  turret(.477,-.319,.159,id?.872:.76,true)
  turret(-.484,.321,.146,id?.655:.58,!!id)
  turret(.484,.321,.146,id?.568:.65,!id)
  cyl(mx,peak+.142,mz,.009,.013,.357,iron,9)
  ball(mx,peak+.338,mz,.024,.034,.024,brass)
  const flag=new PlaneGeometry(.412,.157,12,2),v=flag.attributes.position
  for(let j=0;j<v.count;j++){
    const t=v.getX(j)/.412+.5,off=v.getY(j)
    v.setXYZ(j,.41*t-max(0,(t-.67)*.34)*(1-abs(off)/.0785),off+sin(t*4.76)*.029-.041*t,.047*sin(t*TAU*1.21))
  }
  flag.computeVertexNormals()
  add(flag,mx,peak+.221,mz,[1,1,1],heraldry,[0,-yaw,0])
  return design
}

// Keep the same silhouette in a small, independent mesh at world scale.
export function outpost(square:boolean){
  const {cyl,box,design}=model(square?-.51:.49)
  cyl(0,.027,0,.72,.811,.163,foundation,9)
  box(0,.32,0,1.03,.44,.779,stone)
  for(const x of [-.47,.47])for(const z of [-.32,.32]){
    cyl(x,.415,z,.16,.175,.674,edgeStone,7)
    cyl(x,.84,z,.005,.207,.257,1.13,7)
  }
  if(square)box(0,.772,-.1,.557,.72,.528,stone)
  else cyl(0,.776,-.116,.284,.287,.707,stone,9)
  cyl(0,1.293,-.103,square?.121:.004,square?.462:.364,.403,1,square?4:9,Math.PI/4)
  box(0,.3,.392,.209,.35,.025,iron)
  box(0,1.562,-.1,.038,.37,.033,iron)
  box(.177,1.696,-.1,.354,.163,.048,1.34)
  return design
}
