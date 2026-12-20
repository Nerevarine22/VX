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
    if(stone)colors.push(.77*light,.721*light+.033,.57*light+.156,1)
    else colors.push(light*(.58+.33*light),light,.23+.656*light,1)
  }
  function crown(x:number,y:number,z:number,r:number,h:number,gain:number,turn:number,n:number,fir=false){
    const start=positions.length/3
    const steps=far&&fir?1:2
    const bottom=start+1+n*steps
    point(x-.16*r,y+h,z+.064*r,gain*1.29)
    for(let row=0;row<steps;row++)for(let i=0;i<n;i++){
      const a=turn+i*2*Math.PI/n+row*.193
      const c=Math.cos(a),s=Math.sin(a),sun=.5-.43*c+.21*s
      const rim=row===steps-1
      const tooth=fir&&i%2===0
      // Irregular skirts make the lower branches visible between tiers.
      const fork=Math.cos(3*a+turn)+.48*Math.sin(5*a)
      const width=fir?(rim?(tooth?1.13:.71):.4):(rim?.9:.82)
      const d=r*width*(1+.156*fork)
      const level=fir?(rim?(tooth?-.307:-.04):.46):(rim?-.46:.5)
      const shade=(rim?.32:.636)+sun*.62+(tooth?.13:0)+.087*fork
      point(x+c*d,y+h*(level+.145*Math.sin(3*a)),z+s*d*.91,shade*gain)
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
      crown(x-.026*t*k,(.257+t*.557)*k,z,(.296-t*.146)*k,.374*k,
        .813+.454*t,i*1.239+x*7,segments,true)
    }
  }
  if(kind==='pine')fir(0,0,1,far?3:4,far?5:12)
  if(kind==='oak'){
    trunk(0,0,1)
    if(far)crown(0,.548,0,.355,.379,1,0,5)
    else {
      for(let i=0;i<5;i++){
        const a=i*1.257,r=.175+.034*Math.cos(a*3)
        crown(.174*Math.cos(a),.482+.117*Math.sin(a*2),.161*Math.sin(a),
          r,r*1.24,.894-.168*Math.cos(a),a,7)
      }
      crown(-.034,.693,.022,.201,.237,1.11,.36,8)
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
  const {box,add,design}=model(-.255)
  const gable=new CylinderGeometry(1,1,1,3)
  for(const [x,z,k] of [[0,0,1],[.223,.147,.75],[-.218,.139,.643]]){
    const wall='#c4b293',timber='#5e4335'
    box(x,.054*k,z,.226*k,.229*k,.209*k,wall)
    add(gable,x,.213*k,z,[.132*k,.21*k,.091*k],wall,[-Math.PI/2,0,0])
    box(x,.166*k,z,.241*k,.023*k,.218*k,timber)
    box(x,.089*k,z+.108*k,.045*k,.141*k,.009,timber)
    for(const s of [-1,1]){
      box(x+s*.071*k,.231*k,z,.217*k,.021*k,.256*k,k===1?'#924730':'#67453b',0,0,-s*.814)
      box(x+s*.073*k,.109*k,z+.11*k,.033*k,.059*k,.008,timber)
    }
    box(x+.077*k,.262*k,z,.038*k,.167*k,.044*k,'#988171')
    box(x+.077*k,.342*k,z,.051*k,.024*k,.054*k,'#59493e')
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
