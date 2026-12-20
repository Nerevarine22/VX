import { CylinderGeometry, IcosahedronGeometry, PlaneGeometry } from 'three'
import { roll } from '../atlas.ts'
import { model, type Paint } from './model.ts'

const TAU=Math.PI*2
const {sin,cos,abs}=Math
// The two keeps share a scale, but the western round tower and eastern
// square watchtower have distinct rooflines from any approach.
const stone='#a9a492',edgeStone='#d5c8ad',foundation='#625e58',weathered='#867f74'
const oak='#77482f',iron='#262526',brass='#b58745'
const pane=new PlaneGeometry(),boulder=new IcosahedronGeometry()
// Begin with a unit square aligned to the walls. Rotating the roof after
// scaling its width and depth independently would skew the eaves.
const gateRoof=new CylinderGeometry(.38*Math.SQRT1_2,Math.SQRT1_2,1,4,1,false,Math.PI/4).toNonIndexed()
gateRoof.computeVertexNormals()
const gateWidth=.49,gateDepth=.247
export const mast=(square:boolean)=>({
  yaw:square?-.51:.49,peak:square?1.458:1.572,mx:square?.106:-.096,mz:-.125,
})
export function keep(id:number) {
  const {yaw,peak,mx,mz}=mast(!!id)
  const {box,add,cyl,gate,design}=model(yaw)
  let sample=0
  const rng=()=>roll(id,++sample),range=(a:number,b:number)=>a+rng()*(b-a)
  const choose=(arr:string[])=>arr[Math.floor(rng()*arr.length)]
  const ridge=1.29,eave=.45,heraldry=1.56
  const trim=box
  // Ring segments share edges. Only exposed decks and the landing need lids.
  const rings=new Map<string,CylinderGeometry>()
  function ring(x:number,z:number,base:number,top:number,low:number,high:number,c:Paint,n:number,a=0){
    const key=n+':'+high/low
    let mesh=rings.get(key)
    if(!mesh){
      mesh=new CylinderGeometry(high/low,1,1,n,1,true)
      rings.set(key,mesh)
    }
    add(mesh,x,(base+top)*.5,z,[low,top-base,low],c,[0,a,0])
  }
  // Wall inlays are flush quads. Baked candlelight stays warm on shady faces.
  function inlay(x:number,y:number,z:number,w:number,h:number,c:Paint,a=0,lit=false){
    add(pane,x,y,z,[w,h,1],c,[0,a,0],0)
    if(lit)for(let j=design.colors.length-16;j<design.colors.length;j+=4){
      design.colors[j]=1.55
      design.colors[j+1]=.97
      design.colors[j+2]=.415
    }
  }
  // Foot of the curtain wall, built directly onto stone.
  ring(0,0,-.055,.061,.808,.749,foundation,13,.11)
  ring(0,0,.061,.106,.749,.719,weathered,13,.11)
  cyl(0,.113,0,.71,.72,.022,'#817769',13,.11)
  for(let t=0;t<26;t++){
    const a=t*TAU/26,r=range(.704,.786)
    if(sin(a)>.85||rng()<.42)continue
    add(boulder,r*cos(a),.033,r*sin(a),
       [range(.055,.123),range(.052,.096),range(.051,.102)],choose(['#746e65','#948976','#ada993']),[.21,a,.16])
  }
  function apron(x:number,y:number,z:number,w:number,h:number,c:Paint){
    inlay(x,y,z,w,h,c)
    for(const s of [-1,1])inlay(x+s*w*.41,y,z+.003,.006,h,brass)
    inlay(x,y+.013,z+.004,w*.55,.012,'#ffe4a0')
    inlay(x,y,z+.004,.012,h*.54,'#ffe4a0')
  }
  // Deep roof overhangs with a narrow metal drip edge. Keep the tower
  // tips below the pennant so the capital marker can clear the fabric.
  function roofCap(x:number,z:number,y:number,r:number,h:number,square=false){
    const n=square?4:r>.19?12:8, a=square?Math.PI/4:0
    const size=r*(square?1.53:1.16)
    const tip=square?.212:.046
    ring(x,z,y-.01,y+.014,size*.9,size*1.062,eave,n,a)
    ring(x,z,y+.014,y+.032,size*1.062,size*1.034,brass,n,a)
    for(let j=0;j<3;j++){
      const k=1-j*(1-tip)/3,l=k-(1-tip)/3
      const base=y+.032+h*j/3
      // Keep a narrow sunlit lip visible from above the dark underside.
      ring(x,z,base,base+.01,size*k*(j?1:1.034),size*k*1.072,eave,n,a)
      ring(x,z,base+.01,base+.019,size*k*1.072,size*k*1.036,1.29,n,a)
      ring(x,z,base+.019,base+h/3,size*k*1.036,size*l,.92+.084*j,n,a)
    }
    if(square)trim(x,y+h+.041,z,.514*r,.035,.514*r,ridge)
    else ring(x,z,y+h+.026,y+h+.118,.022,0,brass,7)
  }
  function turret(x:number,z:number,r:number,top:number,cap:boolean,principal=false){
    const n=principal?20:12
    ring(x,z,.053,.227,1.16*r,1.046*r,foundation,n)
    ring(x,z,.227,.257,1.046*r,r,edgeStone,n)
    ring(x,z,.257,top-.117,r,.956*r,stone,n)
    ring(x,z,top-.117,top-.057,.956*r,1.095*r,weathered,n)
    ring(x,z,top-.057,top,1.095*r,1.105*r,edgeStone,n)
    for(let i=0;i<(principal?10:6);i++){
      const a=TAU*i/(principal?10:6)
      const w=principal?.052:.029,h=principal?.156:.105,y=top-(principal?.236:.193)
      const slit=(y:number,w:number,h:number,d:number,c:Paint,lit=false)=>inlay(x+d*sin(a),y,z+d*cos(a),w,h,c,a,lit)
      slit(y,w,h,r,iron)
      if(cap&&(principal||i%3===1))slit(y+.005,w*.55,h*.7,r+.002,'#ffd085',true)
      if(principal)slit(y-h/2,.079,.016,r+.002,edgeStone)
      if(!cap)box(x+r*.933*sin(a),top+.034,z+r*.933*cos(a),r*.62,.077,.062,stone,0,a)
      const j=a+.19
      inlay(x+r*sin(j),top-.272-.028*(i%2),z+r*cos(j),r*.35,.028,weathered,j)
    }
    if(principal)for(let i=0;i<19;i++) {
      const a=i*2.53
      inlay(x+r*sin(a),.794-(i%6)*.043,z+r*cos(a),.045+.011*(i%3),.026,i%2?'#a69983':'#d3c6aa',a)
    }
    if(cap)roofCap(x,z,top,r,principal?.43:.392)
    else cyl(x,top-.005,z,r*1.104,r*1.104,.01,'#867760',n)
  }
  for(const s of [-1,1]){
    trim(0,.307,.355*s,1.009,.39,.113,stone)
    trim(0,.507,.355*s,1.039,.057,.15,edgeStone)
    trim(s*.492,.31,0,.109,.406,.73,stone)
    trim(s*.492,.511,0,.139,.053,.75,edgeStone)
    trim(s*.492,.17,0,.156,.126,.73,foundation)
    trim(0,.172,.355*s,1.042,.12,.138,foundation)
    // Buttresses flank a row of arrow slits on the long curtain walls.
    for(const k of [-1,1]){
      trim(s*.553,.293,k*.142,.063,.368,.068,weathered)
      trim(s*.566,.174,k*.142,.079,.135,.087,foundation)
      trim(s*.558,.477,k*.142,.071,.037,.084,edgeStone)
    }
    for(let k=-1;k<=1;k++)
      inlay(s*.55,.352,k*.079,.021,.107,iron,s*Math.PI/2)
    for(let k=-3;k<=3;k++){
      if(s<0||abs(k)>1)trim(k*.132,.574,s*.384,.079,.105,.09,stone)
      if(abs(k)<3)trim(.507*s,.577,k*.122,.086,.106,.071,stone)
      if(k%2===0)inlay(k*.096,.328,s*.415,.071,.024,weathered,s<0?Math.PI:0)
    }
  }
  // A hipped gatehouse picks up the keep's colours above the recessed arch.
  trim(0,.37,.401,.396,.543,.181,stone)
  trim(0,.624,.412,.445,.053,.218,weathered)
  trim(0,.661,.412,.469,.041,.23,edgeStone)
  trim(0,.691,.412,gateWidth,.023,gateDepth,eave)
  add(gateRoof,0,.758,.412,[gateWidth,.123,gateDepth],1.09)
  trim(0,.823,.412,.21,.021,.107,ridge)
  trim(0,.839,.412,.247,.019,.038,brass)
  trim(0,.708,.538,.486,.015,.016,ridge)
  gate(0,.121,.486,.317,.405,edgeStone,.026)
  gate(0,.118,.505,.249,.353,iron,.016)
  gate(0,.121,.52,.207,.318,oak,.009)
  for(let j=-3;j<=3;j++){
    const h=.267-.039*abs(j/3)**3
    inlay(j*.029,.12+h*.5,.533,.008,h,'#4d342a')
  }
  for(const k of [.197,.316])trim(0,k,.537,.201,.019,.012,iron)
  trim(0,.498,.511,.05,.075,.035,weathered)
  add(pane,0,.551,.535,[.062,.062,1],brass,[0,0,Math.PI/4])
  for(const s of [-1,1]){
    trim(.211*s,.369,.475,.059,.518,.087,weathered)
    trim(.211*s,.259,.493,.076,.273,.096,stone)
    trim(.211*s,.392,.493,.083,.025,.106,edgeStone)
    trim(s*.158,.269,.516,.045,.297,.047,edgeStone)
    trim(s*.164,.348,.561,.028,.075,.074,iron)
    trim(s*.164,.396,.579,.031,.052,.032,'#ffce70')
    inlay(s*.164,.396,.597,.027,.048,'#ffce70',0,true)
    trim(s*.164,.429,.579,.042,.011,.041,brass)
    apron(s*.288,.373,.438,.114,.286,heraldry)
  }
  // The walking surface meets a short flight of steps outside the foundation.
  trim(0,.129,.627,.304,.039,.21,stone)
  for(const s of [-1,1]){
    trim(s*.177,.122,.642,.054,.149,.17,weathered)
    trim(s*.177,.201,.642,.061,.026,.178,edgeStone)
  }
  for(let i=0;i<4;i++){
    const h=.129-i*.031
    trim(0,h*.5,.75+.055*i,.307+i*.022,h,.062,weathered)
    trim(0,h,.753+.055*i,.314+i*.022,.017,.061,i%2===0?stone:edgeStone)
  }
  if(id){
    trim(mx,.634,mz,.499,.989,.475,stone)
    trim(mx,.769,mz,.518,.045,.491,weathered)
    trim(mx,1.066,mz,.563,.051,.526,edgeStone)
    for(let i=-1;i<=1;i++)for(const s of [-1,1]){
      const a=s<0?Math.PI:0
      inlay(mx+i*.128,.91,mz+s*.241,.052,.128,iron,a)
      if(i!==0)inlay(mx+i*.128,.918,mz+s*.245,.027,.089,'#ffcf7d',a,true)
      trim(mx+i*.128,.837,mz+s*.24,.067,.021,.026,edgeStone)
      inlay(mx+.253*s,.909,mz+i*.124,.052,.127,iron,s*Math.PI/2)
      if(i===0)inlay(mx+.257*s,.918,mz,.027,.089,'#ffcf7d',s*Math.PI/2,true)
      trim(mx+.25*s,.837,mz+i*.124,.027,.021,.068,edgeStone)
    }
    for(const i of [-1,1])trim(mx+.215*i,.689,mz+.222,.057,.724,.057,edgeStone)
    for(let i=0;i<9;i++)for(const s of [-1,1]){
      const k=.177*sin(4*i),y=.75-.036*(i%5)
      inlay(mx+k,y,mz+s*.241,.05,.022,i%2?'#b4ab96':'#d3c6aa',s<0?Math.PI:0)
      inlay(mx+s*.253,y,mz+k,.05,.022,i%3?'#b4ab96':'#d3c6aa',s*Math.PI/2)
    }
    roofCap(mx,mz,1.11,.27,.309,true)
    turret(-.232,-.029,.145,.962,true)
  }else{
    turret(mx,mz,.252,1.113,true,true)
    trim(.196,.53,.017,.272,.761,.347,stone)
    roofCap(.196,.017,.912,.165,.309,true)
    trim(.196,.796,.194,.039,.088,.024,iron)
  }
  turret(-.477,-.321,.153,id?.748:.909,!id)
  turret(.477,-.319,.153,id?.895:.802,true)
  turret(-.484,.321,.14,id?.684:.61,!!id)
  turret(.484,.321,.14,id?.61:.684,!id)
  cyl(mx,peak+.142,mz,.009,.013,.357,iron,9)
  add(boulder,mx,peak+.338,mz,[.024,.034,.024],brass)
  return design
}

// Keep the same silhouette in a small, independent mesh at world scale.
export function outpost(square:boolean){
  const {yaw,peak,mx,mz}=mast(square)
  const {cyl,box,add,design}=model(yaw)
  cyl(0,.027,0,.72,.811,.163,foundation,9)
  box(0,.32,0,1.03,.44,.779,stone)
  const drum=new CylinderGeometry(.94,1,1,7,1,true)
  const cone=new CylinderGeometry(0,1,1,7,1,true)
  function corner(x:number,z:number,y:number,roof:boolean){
    if(!roof){
      cyl(x,y/2,z,.161,.17,y,edgeStone,7)
      return
    }
    add(drum,x,y/2,z,[.17,y,.17],edgeStone)
    add(cone,x,y+.178,z,[.202,.356,.202],1.17)
  }
  corner(-.477,-.321,square?.79:.88,!square)
  corner(.477,-.319,square?.872:.76,true)
  corner(-.484,.321,square?.655:.65,square)
  corner(.484,.321,square?.638:.65,!square)
  if(square)box(mx,.772,mz,.557,.72,.528,stone)
  else cyl(mx,.776,mz,.284,.287,.707,stone,9)
  const eaves=1.119
  cyl(mx,(eaves+peak)/2,mz,square?.121:0,square?.462:.34,peak-eaves,1.08,square?4:9,Math.PI/4)
  box(0,.38,.4,.407,.57,.178,edgeStone)
  add(gateRoof,0,.737,.412,[gateWidth,.156,gateDepth],1.09)
  add(pane,0,.3,.495,[.23,.36,1],iron)
  box(mx,peak+.142,mz,.038,.37,.033,iron)
  box(mx+.177,peak+.276,mz,.354,.163,.048,1.34)
  return design
}
