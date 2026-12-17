import { CylinderGeometry, DodecahedronGeometry, SphereGeometry } from 'three'
import { model } from './model.ts'
import { movingDesigns } from './wildlife.ts'
import { keep, outpost } from './castles.ts'
import type { Prop } from './scenery.ts'

function tree(pine:boolean,small=false) {
  const {add,cyl,design}=model()
  if(small){
    // Preserve the trunk and the outline when thinning distant woods.
    cyl(0,.197,0,.029,.043,.4,'#6a5037',4)
    if(pine){
      for(let i=0;i<3;i++)cyl(0,.33+i*.226,0,0,.29-i*.061,.431,.85+i*.17,7,i*.34)
    }else{
      const crown=new SphereGeometry(1,5,3)
      add(crown,0,.518,0,[.335,.353,.317],.97)
      add(crown,-.105,.643,.053,[.21,.264,.221],1.12)
      add(crown,.18,.53,.051,[.167,.229,.197],1.03)
    }
    return design
  }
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
    box(x,.064*k,z,.242*k,.238*k,.175*k,'#d8c4a2')
    cyl(x,.232*k,z,.076*k,.186*k,.11*k,'#984732',4,Math.PI/4)
    box(x,.075*k,z+.089*k,.039*k,.1*k,.007,'#51382a')
    box(x+.076*k,.248*k,z,.034,.132,.042,'#a88873')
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
  const close={...movingDesigns(),round:keep(0),square:keep(1),...woodland(),
    houses:cottages(),fence:fence(),wheel:landmark(false),tower:landmark(true),sail:sailboat()}
  const far={round:outpost(false),square:outpost(true),pine:tree(true,true),oak:tree(false,true)}
  return (kind:Prop,small:boolean)=>small&&kind in far?far[kind as keyof typeof far]:close[kind]
}
