import { CircleGeometry, CylinderGeometry, IcosahedronGeometry, PlaneGeometry, RingGeometry, Shape, ShapeGeometry } from 'three'
import { roll } from '../atlas.ts'
import { model, type Design, type Paint } from './model.ts'

const TAU=Math.PI*2
const {sin,cos,abs}=Math
// The two keeps share a scale, but the western round tower and eastern
// square watchtower have distinct rooflines from any approach.
const stone='#cec0a3',edgeStone='#f8e6bd',foundation='#655e61',weathered='#928372'
const oak='#af5c2b',iron='#211e2c',brass='#df983c',gilt='#ffdc83'
const pane=new PlaneGeometry(),boulder=new IcosahedronGeometry()
// Flat cut-outs go into the keep's existing indexed mesh. The arch stones
// have a small mortar gap, and the central keystone stands slightly proud.
const fan=new CircleGeometry(.5,12,0,Math.PI)
const smallFan=new CircleGeometry(.5,5,0,Math.PI)
const archStone=new RingGeometry(.121,.165,2,1,-.161,.322)
const cloth=new Shape()
cloth.moveTo(-.5,.5)
cloth.lineTo(-.5,-.32)
cloth.lineTo(0,-.5)
cloth.lineTo(.5,-.32)
cloth.lineTo(.5,.5)
const banner=new ShapeGeometry(cloth)
// Begin with a unit square aligned to the walls. Rotating the roof after
// scaling its width and depth independently would skew the eaves.
const gateRoof=new CylinderGeometry(.38*Math.SQRT1_2,Math.SQRT1_2,1,4,1,false,Math.PI/4).toNonIndexed()
gateRoof.computeVertexNormals()
// The north hall's triangular end walls meet the underside of its pitched roof.
const gable=new Shape()
gable.moveTo(-.258,0)
gable.lineTo(.258,0)
gable.lineTo(0,.33)
const pediment=new ShapeGeometry(gable)
const gateWidth=.49,gateDepth=.247
export const mast=(square:boolean)=>({
  yaw:square?-.51:.49,peak:square?1.458:1.572,mx:square?.106:-.096,mz:-.125,
})
// A byte per vertex identifies each corner tower in both resolutions.
// The shared hall, mast, gate and perimeter stay fixed during variation.
function tagCorners(design:Design,ends:number[]){
  const tags=new Uint8Array(design.positions.length/3)
  for(let i=1;i<=4;i++)tags.fill(i,ends[i-1]/3,ends[i]/3)
  design.corners=tags
}

// Four halls x twelve arrangements for the 48 founding keeps. Values are
// local height increments. They follow the roster through moves and growth.
export function towerHeights(index:number){
  const n=Math.floor(index/4)%12
  const back=n%3,front=Math.floor(n/3)
  return [back===1?.24:0,back===2?.24:0,front&1?.186:0,front&2?.186:0]
}

export function keep(id:number,citadel=false) {
  const {yaw,peak,mx,mz}=mast(!!id)
  const {box,add,cyl,lamp,design}=model(yaw)
  let sample=0
  const rng=()=>roll(id,++sample),range=(a:number,b:number)=>a+rng()*(b-a)
  const choose=(arr:string[])=>arr[Math.floor(rng()*arr.length)]
  const ridge=1.48,eave=.38,heraldry=1.72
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
  // A cut stone apron ties the walk and the towers into the same base.
  ring(0,0,.084,.118,.744,.738,edgeStone,13,.11)
  for(let i=0;i<26;i++){
    const a=TAU*i/26
    if(cos(a)>.95)continue
    trim(.683*sin(a),.125,.683*cos(a),.158,.021,.093,i%3?weathered:stone,0,a)
  }
  for(let t=0;t<26;t++){
    const a=t*TAU/26,r=range(.704,.786)
    if(sin(a)>.85||rng()<.42)continue
    add(boulder,r*cos(a),.033,r*sin(a),
       [range(.055,.123),range(.052,.096),range(.051,.102)],choose(['#746e65','#948976','#ada993']),[.21,a,.16])
  }
  // The local normal keeps the field and lozenge flush on the return walls.
  function standard(x:number,y:number,z:number,w:number,h:number,a=0){
    const sx=sin(a),sz=cos(a)
    add(banner,x,y,z,[w,h,1],brass,[0,a,0])
    add(banner,x+.004*sx,y+.006,z+.004*sz,[w*.86,h-.024,1],heraldry,[0,a,0])
    for(const k of [1,.46]){
      const d=k===1?.008:.011
      add(pane,x+d*sx,y+.012,z+d*sz,[w*.46*k,w*.46*k,1],k===1?'#fff1bf':.78,[0,a,Math.PI/4],0)
    }
    inlay(x+.009*sx,y+h*.49,z+.009*sz,1.11*w,.018,gilt,a)
  }
  // Deep roof overhangs with a narrow metal drip edge. Keep the tower
  // tips below the pennant so the capital marker can clear the fabric.
  function roofCap(x:number,z:number,y:number,r:number,h:number,square=false){
    const n=square?4:r>.19?12:8, a=square?Math.PI/4:0
    const size=r*(square?1.57:1.21)
    const tip=square?.212:.046
    ring(x,z,y-.01,y+.014,size*.9,size*1.062,eave,n,a)
    ring(x,z,y+.014,y+.032,size*1.062,size*1.034,brass,n,a)
    for(let j=0;j<3;j++){
      const k=1-j*(1-tip)/3,l=k-(1-tip)/3
      const base=y+.032+h*j/3
      // Keep a narrow sunlit lip visible from above the dark underside.
      ring(x,z,base,base+.01,size*k*(j?1:1.034),size*k*1.072,eave,n,a)
      ring(x,z,base+.01,base+.024,size*k*1.072,size*k*1.036,j===2||citadel&&j===0?brass:1.57,n,a)
      ring(x,z,base+.024,base+h/3,size*k*1.036,size*l,.97+.17*j,n,a)
    }
    if(square)trim(x,y+h+.041,z,.514*r,.035,.514*r,brass)
    else {
      ring(x,z,y+h+.026,y+h+.14,.028,0,brass,7)
      add(boulder,x,y+h+.071,z,[.026,.035,.026],gilt)
    }
    if(r>.19)for(let i=0;i<(square?4:8);i++){
      const angle=i*TAU/(square?4:8),dist=size*(square?.749:1.035)
      add(boulder,x+dist*sin(angle),y+.036,z+dist*cos(angle),[.023,.037,.023],gilt)
    }
    // Folded metal ribs follow the rake of the main roof, clear of the slates.
    if(citadel&&r>.18)for(let i=0;i<n;i+=square?1:2){
      const bearing=a+TAU*i/n
      const foot=size*1.066,run=foot-size*tip,mid=foot-run/2
      trim(x+mid*sin(bearing),y+.053+h/2,z+mid*cos(bearing),.016,Math.hypot(h,run),.016,
        gilt,0,bearing-Math.PI/2,Math.atan2(run,h))
    }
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
      if(principal){
        slit(y-h/2,.079,.016,r+.002,edgeStone)
        slit(y+.017,.036,.009,r+.005,iron)
      }
      if(!cap)box(x+r*.933*sin(a),top+.034,z+r*.933*cos(a),r*.62,.077,.062,stone,0,a)
      const j=a+.19
      inlay(x+r*sin(j),top-.272-.028*(i%2),z+r*cos(j),r*.35,.028,weathered,j)
    }
    if(principal)for(let i=0;i<19;i++) {
      const a=i*2.53
      inlay(x+r*sin(a),.794-(i%6)*.043,z+r*cos(a),.045+.011*(i%3),.026,i%2?'#a69983':'#d3c6aa',a)
    }
    if(principal&&!citadel){
      // A ring of battlements around a recessed octagonal command room.
      cyl(x,top+.078,z,.296,.263,.156,.98,12)
      ring(x,z,top+.139,top+.169,.305,.308,brass,12)
      ring(x,z,top+.169,top+.287,.297,.298,stone,12)
      ring(x,z,top+.277,top+.313,.328,.335,edgeStone,12)
      cyl(x,top+.318,z,.322,.334,.018,weathered,12)
      cyl(x,top+.374,z,.154,.16,.095,iron,8)
      cyl(x,top+.436,z,.047,.201,.094,1.26,8)
      for(let i=0;i<12;i++){
        const a=TAU*i/12,u=sin(a),v=cos(a)
        trim(x+.289*u,top+.354,z+.289*v,.09,.091,.068,stone,0,a)
        trim(x+.289*u,top+.401,z+.289*v,.098,.017,.073,brass,0,a)
        inlay(x+.301*u,top+.222,z+.301*v,.032,.074,iron,a)
        if(i%2)inlay(x+.303*u,top+.221,z+.303*v,.017,.058,gilt,a,true)
      }
    }else if(cap)roofCap(x,z,top,r,principal?.43:citadel?.484:.342)
    else {
      // The drum already supplies the sides. Set the timber walk slightly
      // inside the parapet and leave a pale coping between the merlons.
      add(new CircleGeometry(r*.826,n),x,top-.022,z,[1,1,1],'#6b4c35',[-Math.PI/2,0,0],0)
      add(new RingGeometry(r*.806,r*1.105,n),x,top,z,[1,1,1],edgeStone,[-Math.PI/2,0,0],0)
      ring(x,z,top-.024,top,r*.81,r*.81,weathered,n)
    }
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
    standard(s*.567,.371,0,.152,.283,s*Math.PI/2)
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
  // An inset shield above the gate shares the roof dye and flag motif.
  if(citadel){
    trim(0,.666,.546,.328,.041,.05,brass)
    standard(0,.605,.578,.155,.196)
    for(const s of [-1,1]){
      trim(.157*s,.56,.551,.036,.159,.039,iron)
      inlay(.157*s,.56,.574,.021,.12,gilt,0,true)
      trim(.157*s,.656,.558,.054,.042,.056,edgeStone)
    }
  }
  // A recessed double door. Only the front of the fan is visible behind
  // the dress stones, so the layers do not need closed cylinder backs.
  function portal(z:number,w:number,c:Paint){
    inlay(0,.233,z,w,.23,c)
    add(fan,0,.347,z,[w,w,1],c)
  }
  portal(.505,.326,weathered)
  portal(.516,.25,iron)
  portal(.523,.208,oak)
  for(let j=-4;j<=4;j++){
    const k=j===0?1.1:1
    add(archStone,0,.347,j===0?.543:.531,[k,k,1],j===0?gilt:j%2?edgeStone:'#bcad91',[0,0,Math.PI/2+j*Math.PI/9])
  }
  for(let j=-3;j<=3;j++){
    const h=.227+Math.sqrt(.104**2-(j*.029)**2)
    inlay(j*.029,.12+h*.5,.533,j===0?.012:.005,h,'#482e26')
  }
  for(const k of [.193,.323]){
    inlay(0,k,.538,.207,.019,iron)
    for(const s of [-1,1])inlay(s*.081,k,.542,.011,.011,brass)
  }
  add(pane,0,.558,.535,[.062,.062,1],brass,[0,0,Math.PI/4])
  add(pane,0,.558,.539,[.033,.033,1],heraldry,[0,0,Math.PI/4])
  for(const s of [-1,1]){
    inlay(s*.025,.264,.538,.014,.033,gilt)
    trim(.211*s,.369,.475,.059,.518,.087,weathered)
    trim(.211*s,.259,.493,.076,.273,.096,stone)
    trim(.211*s,.392,.493,.083,.025,.106,edgeStone)
    trim(s*.158,.269,.516,.045,.297,.047,edgeStone)
    trim(s*.164,.348,.561,.028,.075,.074,iron)
    trim(s*.164,.396,.579,.031,.052,.032,'#ffce70')
    inlay(s*.164,.396,.597,.027,.048,'#ffce70',0,true)
    lamp(s*.164,.396,.597,.152)
    trim(s*.164,.429,.579,.042,.011,.041,brass)
    standard(s*.295,.373,.446,.124,.307)
  }
  // The walking surface meets a short flight of steps outside the foundation.
  trim(0,.129,.627,.304,.039,.21,stone)
  for(const s of [-1,1]){
    trim(s*.177,.122,.642,.054,.149,.17,weathered)
    trim(s*.177,.201,.642,.061,.026,.178,edgeStone)
    // Paired iron lanterns on the landing. Keep their tops clear of the
    // little heraldic shields and the sightline down the gatehouse.
    const x=s*.177
    ring(x,.697,.214,.239,.041,.031,iron,6)
    ring(x,.697,.239,.257,.031,.044,brass,6)
    cyl(x,.296,.697,.03,.029,.081,'#ffb947',6)
    ring(x,.697,.335,.35,.047,.043,iron,6)
    ring(x,.697,.35,.395,.043,.005,brass,6)
    for(const k of [-1,1])trim(x+.026*k,.297,.709,.006,.086,.008,iron)
    inlay(x,.296,.727,.033,.071,gilt,0,true)
    lamp(x,.296,.709,.255)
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
      if(i!==0)inlay(mx+i*.128,.935,mz+s*.249,.034,.009,iron,a)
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
    if(citadel){
      // Two hipped roofs with a lantern gallery. Keep the old mast socket.
      add(gateRoof,mx,1.154,mz,[.713,.167,.674],1.16)
      trim(mx,1.075,mz,.719,.026,.68,brass)
      trim(mx,1.237,mz,.342,.122,.34,iron)
      for(const s of [-1,1])for(const dx of [-.106,0,.106]){
        inlay(mx+dx,1.249,mz+s*.172,.048,.061,gilt,s<0?Math.PI:0,true)
        inlay(mx+.173*s,1.249,mz+dx,.048,.061,gilt,s*Math.PI/2,true)
      }
      // Lantern hall, with a deep double cornice and four gilded finials.
      trim(mx,1.282,mz,.511,.021,.501,brass)
      roofCap(mx,mz,1.293,.222,.13,true)
      for(const i of [-1,1])for(const j of [-1,1]){
        const x=mx+i*.322,z=mz+j*.305
        trim(x,1.109,z,.044,.12,.044,brass)
        add(boulder,x,1.189,z,[.039,.071,.039],gilt)
        trim(mx+i*.165,1.245,mz+j*.165,.023,.112,.023,brass)
      }
    }else{
      // Northern hall. Copper bargeboards frame a circular gold light.
      for(const sign of [-1,1]){
        const face=mz+sign*.256
        add(pediment,mx,1.105,face,[1,1,1],stone,[0,sign<0?Math.PI:0,0])
        add(fan,mx,1.221,face+.006*sign,[.167,.167,1],iron)
        add(fan,mx,1.221,face+.006*sign,[.167,.167,1],iron,[0,0,Math.PI])
        add(pane,mx,1.221,face+.01*sign,[.094,.094,1],gilt,[0,0,Math.PI/4])
        trim(mx,1.221,face+.017*sign,.018,.16,.016,brass)
        trim(mx,1.221,face+.017*sign,.16,.017,.016,brass)
        trim(mx+sign*.145,1.257,mz,.483,.052,.627,1.15,0,0,-sign*.904)
        for(const side of [-1,1])
          trim(mx+sign*.145,1.257,mz+.315*side,.49,.043,.019,brass,0,0,-sign*.904)
        trim(mx+sign*.294,1.075,mz,.056,.061,.64,eave)
        trim(mx,1.452,mz+sign*.316,.038,.144,.037,gilt,0,0,sign*.24)
      }
      trim(mx,1.457,mz,.067,.041,.676,brass)
    }
    turret(-.232,-.029,.145,.962,true)
  }else{
    turret(mx,mz,.252,1.113,true,true)
    if(citadel){
      // Three high pinnacles set into the shoulders of the main spire.
      for(let j=0;j<3;j++){
        const a=TAU*j/3,x=mx+.277*sin(a),z=mz+.277*cos(a)
        ring(x,z,.831,1.068,.023,.081,weathered,7)
        ring(x,z,1.068,1.227,.081,.076,edgeStone,7)
        inlay(x+.081*sin(a),1.153,z+.081*cos(a),.027,.084,iron,a)
        ring(x,z,1.226,1.25,.097,.093,brass,7)
        ring(x,z,1.25,1.494,.093,.004,1.46,7)
        add(boulder,x,1.494,z,[.021,.037,.021],gilt)
      }
    }
    trim(.196,.53,.017,.272,.761,.347,stone)
    roofCap(.196,.017,.912,.165,.309,true)
    trim(.196,.796,.194,.039,.088,.024,iron)
  }
  const ends=[design.positions.length]
  turret(-.477,-.321,.153,citadel?.95:id?.748:.909,citadel||!id)
  ends.push(design.positions.length)
  turret(.477,-.319,.153,citadel?.826:id?.895:.802,true)
  ends.push(design.positions.length)
  turret(-.484,.321,.14,citadel?.71:id?.684:.61,citadel||!!id)
  ends.push(design.positions.length)
  turret(.484,.321,.14,citadel?.71:id?.61:.684,citadel||!id)
  ends.push(design.positions.length)
  cyl(mx,peak+.142,mz,.009,.013,.357,iron,9)
  add(boulder,mx,peak+.338,mz,[.024,.034,.024],brass)
  tagCorners(design,ends)
  return design
}

// Keep the same silhouette in a small, independent mesh at world scale.
export function outpost(square:boolean,citadel=false){
  const {yaw,peak,mx,mz}=mast(square)
  const {cyl,box,add,design}=model(yaw)
  // Omit the buried undersides of the plinth and turrets in the overview.
  const plinth=new CylinderGeometry(.72,.811,.163,9,1,true)
  add(plinth,0,.027,0,[1,1,1],foundation)
  add(new CircleGeometry(.72,9,-Math.PI/2),0,.1085,0,[1,1,1],foundation,[-Math.PI/2,0,0],0)
  box(0,.32,0,1.03,.44,.779,stone)
  const drum=new CylinderGeometry(.94,1,1,7,1,true)
  const cone=new CylinderGeometry(0,1,1,7,1,true)
  const deck=new CircleGeometry(.17*.94,7,-Math.PI/2)
  function corner(x:number,z:number,y:number,roof:boolean){
    add(drum,x,y/2,z,[.17,y,.17],edgeStone)
    if(roof)add(cone,x,y+(citadel?.26:.178),z,[.213,citadel?.52:.356,.213],1.34)
    else add(deck,x,y,z,[1,1,1],edgeStone,[-Math.PI/2,0,0],0)
  }
  const ends=[design.positions.length]
  corner(-.477,-.321,citadel?.95:square?.79:.88,citadel||!square)
  ends.push(design.positions.length)
  corner(.477,-.319,citadel?.826:square?.872:.76,true)
  ends.push(design.positions.length)
  corner(-.484,.321,citadel?.71:.65,citadel||square)
  ends.push(design.positions.length)
  corner(.484,.321,citadel?.71:.65,citadel||!square)
  ends.push(design.positions.length)
  if(square)box(mx,.772,mz,.557,.72,.528,stone)
  else cyl(mx,.776,mz,.284,.287,.707,stone,9)
  const eaves=1.119
  if(!citadel&&!square){
    cyl(mx,1.267,mz,.333,.289,.299,1.11,8)
    cyl(mx,1.443,mz,.325,.352,.111,edgeStone,8)
    cyl(mx,1.52,mz,.059,.202,.131,1.31,8)
  }else if(!citadel){
    for(const sign of [-1,1])box(mx+sign*.145,1.257,mz,.484,.069,.638,1.27,0,0,-sign*.904)
    box(mx,1.465,mz,.064,.047,.69,brass)
  }else if(square){
    add(gateRoof,mx,1.154,mz,[.713,.167,.674],1.16)
    box(mx,1.245,mz,.345,.127,.341,brass)
    cyl(mx,1.369,mz,.059,.347,.173,1.31,4,Math.PI/4)
  }else{
    cyl(mx,(eaves+peak)/2,mz,0,.34,peak-eaves,1.08,9)
    for(let j=0;j<3;j++)add(cone,mx+.277*sin(j*TAU/3),1.253,mz+.277*cos(j*TAU/3),[.116,.47,.116],1.43)
  }
  box(0,.38,.4,.407,.57,.178,edgeStone)
  add(gateRoof,0,.737,.412,[gateWidth,.156,gateDepth],1.09)
  add(pane,0,.25,.495,[.245,.26,1],iron)
  add(smallFan,0,.38,.495,[.245,.245,1],iron)
  for(const s of [-1,1])add(banner,s*.294,.362,.415,[.122,.316,1],1.51)
  box(mx,peak+.142,mz,.038,.37,.033,iron)
  box(mx+.177,peak+.276,mz,.354,.163,.048,1.34)
  tagCorners(design,ends)
  return design
}
