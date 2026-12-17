import { CylinderGeometry, DodecahedronGeometry, SphereGeometry } from 'three'
import { model, type Design } from './model.ts'
import { movingDesigns } from './wildlife.ts'
import { keep, outpost } from './castles.ts'
import type { Prop } from './scenery.ts'

function tree(pine:boolean) {
  const {add,cyl,design}=model()
  cyl(0,.244,0,.029,.049,.53,'#6a5037',6)
  if(pine){
    for(let i=0;i<4;i++){
      const r=.291-.044*i
      const cone=new CylinderGeometry(.004,r,.429,14,2)
      const p=cone.attributes.position
      for(let j=0;j<p.count;j++){
        const a=Math.atan2(p.getX(j),p.getZ(j))
        const point=.5+.5*Math.cos(7*a),variation=.063*Math.sin(a*3+i*2.19)
        const s=p.getY(j)<-.1?.82+point*.274+variation:.826+point*.081+variation
        if(p.getY(j)<-.1)p.setY(j,p.getY(j)+r*(.11-.198*point+variation))
        p.setX(j,p.getX(j)*s);p.setZ(j,p.getZ(j)*s)
      }
      cone.computeVertexNormals()
      add(cone,0,.329+i*.163,0,[1,1,1],.819+i*.134,[0,i*.69,0],.214)
    }
  }else{
    const leaf=new SphereGeometry(1,7,4)
    add(leaf,0,.523,0,[.287,.34,.27],1.08)
    for(let j=0;j<8;j++){
      const a=Math.PI*j*.25,r=.151+.031*Math.sin(a*3)
      add(leaf,.164*Math.sin(a),.504+.098*Math.cos(a*3),.166*Math.cos(a),[r,r*1.23,r*.93],
        .91+.115*Math.sin(a),[.12,a,-.22],.291)
    }
    add(leaf,-.034,.704,.061,[.193,.211,.187],1.146)
  }
  return design
}

// Indexed rings keep the map crowns inexpensive even in a dense valley.
// Vary the lower hem and rotate each tier so the silhouette breaks in
// several directions. Sunlit tips are warmer, shaded boughs bluer.
function forest(kind:'pine'|'oak'|'grove'|'stone',far=false){
  const design:Design={positions:[],colors:[],indices:[]}
  const {positions,colors,indices}=design
  const stone=kind==='stone'
  // Omit the caps hidden in the ground and inside the crown.
  function trunk(x:number,z:number,k:number){
    const n=far?3:5
    for(let i=0;i<n;i++){
      const a=i*Math.PI*2/n,c=Math.cos(a),s=Math.sin(a)
      const p=positions.length/3,q=i===n-1?p+2-2*n:p+2
      const light=.74-.25*c+.12*s
      positions.push(x+.05*c*k,-.04*k,z+.05*s*k,x+.028*c*k,.42*k,z+.028*s*k)
      colors.push(.46*light,.31*light,.2*light,0,.31*light,.23*light,.16*light,0)
      indices.push(p,p+1,q,q,p+1,q+1)
    }
  }
  function point(x:number,y:number,z:number,light:number){
    positions.push(x,y,z)
    if(stone)colors.push(.77*light,.68*light+.034,.51*light+.145,1)
    else colors.push(light*(.67+.29*light),light,.17+.69*light,1)
  }
  function crown(x:number,y:number,z:number,r:number,h:number,gain:number,turn:number,n:number,fir=false){
    const start=positions.length/3
    const steps=far&&fir?1:2
    const bottom=start+1+n*steps
    point(x-.13*r,y+h,z+.05*r,gain*1.21)
    for(let row=0;row<steps;row++)for(let i=0;i<n;i++){
      const a=turn+i*2*Math.PI/n+row*.193
      const c=Math.cos(a),s=Math.sin(a),sun=.5-.43*c+.21*s
      const rim=row===steps-1
      const tooth=fir&&i%2===0
      const width=fir?(rim?(tooth?1.09:.79):.41):(rim?.93:.81)
      const d=r*width*(1+.108*Math.cos(3*a+turn))
      const level=fir?(rim?(tooth?-.23:-.029):.37):(rim?-.45:.48)
      const shade=(rim?.414:.65)+sun*.51+(tooth?.123:0)
      point(x+c*d,y+h*(level+.117*Math.sin(3*a)),z+s*d*.91,shade*gain)
      const from=start+1+row*n,l=from+i,b=from+(i+1)%n
      if(row===0)indices.push(start,b,l)
      else indices.push(l-n,b-n,l,l,b-n,b)
      if(rim)indices.push(l,b,bottom)
    }
    point(x,y-h*(fir?.24:.96),z,gain*.4)
  }
  function fir(x:number,z:number,k:number,layers:number,segments:number){
    trunk(x,z,k)
    for(let i=0;i<layers;i++){
      const t=i/(layers-1)
      crown(x-.031*t*k,(.244+t*.48)*k,z,(.29-t*.135)*k,.338*k,
        .802+.402*t,i*1.239+x*7,segments,true)
    }
  }
  if(kind==='pine')fir(0,0,1,far?3:4,far?5:12)
  if(kind==='oak'){
    trunk(0,0,1)
    if(far)crown(0,.529,0,.354,.354,1,0,5)
    else {
      for(let i=0;i<5;i++){
        const a=i*1.257,r=.18+.045*Math.cos(a*3)
        crown(.18*Math.cos(a),.473+.073*Math.sin(a*2),.169*Math.sin(a),
          r,r*1.14,.889-.125*Math.cos(a),a,7)
      }
      crown(-.042,.672,.014,.229,.215,1.07,.36,8)
    }
  }
  if(kind==='grove'){
    fir(-.077,-.06,.64,3,6)
    crown(.109,.172,.079,.174,.168,.94,.45,6)
    crown(.063,.231,.085,.123,.163,1.13,.94,5)
    crown(-.095,.083,.107,.104,.101,1.22,.13,5)
  }
  if(stone){
    crown(0,.074,0,.208,.153,1,.48,6)
    crown(-.165,.041,.066,.114,.092,.96,1.32,5)
    crown(.152,.037,.113,.089,.061,1.11,.24,4)
  }
  return design
}
function rocks(){
  const {add,design}=model()
  const stone=new DodecahedronGeometry()
  add(stone,0,.061,0,[.216,.173,.15],'#9f9884',[.23,.71,.44])
  add(stone,-.162,.048,.04,[.1,.085,.083],'#b1a58b',[.51,.22,-.3])
  return design
}
function bridge(){
  const {box,design}=model()
  const stone='#b8a88e',oak='#75442e'
  for(const s of [-1,1]){
    box(.423*s,-.126,0,.172,.318,.384,stone)
    box(.436*s,.024,0,.171,.042,.427,'#decda5')
    box(.554*s,-.049,0,.126,.12,.338,'#a09375',0,0,-s*.345)
    for(const k of [-1,1])box(.419*s,.063,.177*k,.068,.18,.08,'#ccbfa2')
  }
  for(let i=-7;i<=7;i++){
    const x=i*.063,y=.046+.079*(1-(i/7)**2)
    box(x,y,0,.063,.034,.321,i%3?'#aa7951':'#bb8b62',0,0,-x*.82)
    for(const s of [-1,1]){
      const z=.169*s
      if(i%3===0)box(x,y+.024,z,.033,.147,.033,oak)
      box(x,y-.035,z,.072,.047,.042,'#6e4b38',0,0,-x*.82)
      box(x,y+.088,z,.074,.024,.029,oak,0,0,-x*.82)
    }
  }
  return design
}
function cottages(){
  const {box,cyl,design}=model(-.255)
  for(const [x,z,k] of [[0,0,1],[.223,.147,.75],[-.218,.139,.643]]){
    box(x,.064*k,z,.242*k,.238*k,.175*k,'#e3cd9f')
    box(x,.18*k,z,.259*k,.033*k,.205*k,'#633921')
    cyl(x,.245*k,z,.072*k,.19*k,.12*k,k===1?'#b55531':'#984732',4,Math.PI/4)
    box(x,.075*k,z+.089*k,.045*k,.117*k,.007,'#432f27')
    for(const s of [-1,1]){
      box(x+s*.071*k,.108*k,z+.089*k,.036*k,.048*k,.008,'#64462c')
      box(x+s*.071*k,.112*k,z+.095*k,.021*k,.034*k,.006,'#ffc16f')
    }
    box(x+.077*k,.252*k,z,.038,.142,.044,'#b5a18c')
    box(x+.077*k,.323*k,z,.051,.024,.054,'#716054')
  }
  return design
}
function fence(){
  const {box,design}=model(-.258)
  for(const y of [.065,.135])box(0,y,0,.757,.028,.036,'#a5794e')
  for(const s of [-3,-1,1,3])box(s*.124,.071,0,.042,.236,.043,'#755338',0,0,.026*s)
  return design
}
function landmark(beacon:boolean){
  const {box,cyl,design}=model(.22)
  const h=beacon?.784:.628
  cyl(0,h*.45,0,.144,.206,h*1.16,'#d6c7aa')
  cyl(0,.103,0,.21,.224,.219,'#968771')
  cyl(0,h,0,.182,.177,.051,'#75533c')
  box(0,.164,.183,.095,.254,.035,'#694638')
  if(beacon){
    cyl(0,h+.117,0,.111,.117,.183,'#f4c26b',8)
    for(let i=0;i<6;i++)box(.11*Math.cos(i*1.047),h+.119,.11*Math.sin(i*1.047),.017,.19,.019,'#5d4532')
    cyl(0,h+.269,0,.018,.166,.147,'#90422e',8)
    cyl(0,.548,0,.166,.177,.121,'#9d4834')
  }else{
    cyl(0,h+.126,0,.032,.222,.206,'#8f4732',9)
    box(0,h,.206,.091,.091,.241,'#704531')
    box(0,h,.298,.097,.097,.055,'#573d29')
  }
  return design
}
function sailboat(){
  const {cyl,box,add,design}=model(.49)
  box(0,.222,0,.019,.45,.021,'#75492f')
  const hull=new CylinderGeometry(.274,.183,.112,8)
  add(hull,0,.046,0,[1,1,.364],'#935d3d')
  for(const s of [1,-1]){
    const sail=new CylinderGeometry(0,.125,.31,3)
    add(sail,.087*s,s>0?.256:.302,0,[.74,1,.21],s>0?'#d3af78':'#fff0ce',[0,.3,s*.274])
  }
  cyl(0,.485,0,.005,.02,.039,'#be814c',5)
  return design
}

// Combat only needs a handful of the Frontier models. Keep the atlas
// castles and moving wildlife out of the raid's first frame.
export function woodland(){
  return {bridge:bridge(),oak:tree(false),pine:tree(true),stone:rocks()}
}

export function designs(){
  const close={...movingDesigns(),round:keep(0),square:keep(1),bridge:bridge(),
    grove:forest('grove'),pine:forest('pine'),oak:forest('oak'),stone:forest('stone'),
    houses:cottages(),fence:fence(),wheel:landmark(false),tower:landmark(true),sail:sailboat()}
  const far={round:outpost(false),square:outpost(true),pine:forest('pine',true),oak:forest('oak',true)}
  return (kind:Prop,small:boolean)=>small&&kind in far?far[kind as keyof typeof far]:close[kind]
}
