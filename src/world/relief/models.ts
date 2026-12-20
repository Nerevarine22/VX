import { CylinderGeometry, DodecahedronGeometry, PlaneGeometry, SphereGeometry } from 'three'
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
    else colors.push(light*(.52+.38*light),light,.37+.536*light,1)
  }
  function crown(x:number,y:number,z:number,r:number,h:number,gain:number,turn:number,n:number,fir=false){
    const start=positions.length/3
    const steps=far&&fir?1:2
    const bottom=start+1+n*steps
    point(x-.12*r,y+h,z+.064*r,gain*(fir?1.32:1.39))
    for(let row=0;row<steps;row++)for(let i=0;i<n;i++){
      const a=turn+i*2*Math.PI/n+row*(fir?.075:.24)
      const c=Math.cos(a),s=Math.sin(a),sun=.5-.43*c+.21*s
      const rim=row===steps-1
      const tooth=fir&&i%2===0
      // Irregular skirts make the lower branches visible between tiers.
      const fork=Math.cos(3*a+turn)+.48*Math.sin(5*a)
      const width=fir?(rim?(tooth?1.1:.70):(tooth?.47:.33)):(rim?.9:.82)
      const d=r*width*(1+(fir?.11:.156)*fork)
      const level=fir?(rim?(tooth?-.215:.02):.45):(rim?-.46:.5)
      // A warmer leading needle and a dark folded edge make each bough
      // distinct from the one below it without extra geometry or normals.
      const shade=fir
        ?(tooth?.60:.29)+sun*(tooth?.78:.56)+(rim?.06:-.19)+.085*fork
        :(rim?.32:.636)+sun*.62+.087*fork
      point(x+c*d,y+h*(level+(fir?.105:.145)*Math.sin(3*a+turn)),z+s*d*.91,shade*gain)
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
      crown(x-.032*t*k,(.254+t*.53)*k,z,(.297-t*.14)*k,(.31+.089*t)*k,
        .79+.418*t,i*1.739+x*7,i===layers-1&&segments===12?10:segments,true)
    }
  }
  if(kind==='pine')fir(0,0,1,far?3:4,far?5:12)
  if(kind==='oak'){
    trunk(0,0,1)
    if(far)crown(0,.548,0,.355,.379,1,0,5)
    else {
      // A skewed, spreading silhouette with several crowns catching the
      // light. Keep the smaller shaded clusters under the outer branches.
      for(let i=0;i<5;i++){
        const a=i*1.257,r=.171+.033*Math.cos(a*3)
        crown(.184*Math.cos(a),.463+.092*Math.sin(a*2),.164*Math.sin(a),
          r,r*1.06,.81-.172*Math.cos(a),a,6)
      }
      crown(.092,.627,-.058,.179,.182,.97,.83,5)
      crown(-.096,.695,.006,.214,.211,1.12,.36,6)
      crown(.003,.614,.167,.122,.137,1.03,.64,4)
    }
  }
  if(kind==='grove'){
    fir(-.077,-.06,.64,3,6)
    crown(.118,.146,.07,.169,.177,1.05,.45,5)
    crown(-.085,.099,.12,.126,.113,1.19,.13,5)
    // Crossed tufts of pale seed heads at the edge of each thicket.
    for(let i=0;i<6;i++){
      const a=i*2.4,dx=Math.cos(a),dz=Math.sin(a),j=positions.length/3
      const x=.035+dx*.062,z=.162+dz*.053
      point(x-.035,-.017,z+.011,.53)
      point(x+.035,-.017,z-.011,.61)
      point(x+.07*dx,.109+.041*(i%3),z+.041*dz,1.5)
      indices.push(j,j+1,j+2)
    }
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
function bridge(map=false){
  const {box,design}=model()
  const stone='#b8a88e',oak='#75442e'
  for(const s of [-1,1]){
    box(.423*s,-.126,0,.172,.318,.384,stone)
    box(.436*s,.024,0,.171,.042,.427,'#decda5')
    box(.554*s,-.049,0,.126,.12,.338,'#a09375',0,0,-s*.345)
    for(const k of [-1,1]){
      box(.419*s,.063,.177*k,.068,.18,.08,'#ccbfa2')
      if(map){
        box(.419*s,.136,.177*k,.072,.033,.086,'#644738')
        box(.419*s,.168,.177*k,.094,.036,.105,'#ebd4a4')
        box(.359*s,-.022,.177*k,.077,.167,.077,'#827869')
      }
    }
  }
  for(let i=-7;i<=7;i++){
    const x=i*.063,y=.046+.079*(1-(i/7)**2)
    const plank=map?['#b98558','#c79663','#a97550','#d3a06c'][Math.abs(i)%4]:i%3?'#aa7951':'#bb8b62'
    box(x,y,0,.063,.034,.321,plank,0,0,-x*.82)
    if(map)continue
    for(const s of [-1,1]){
      const z=.169*s
      if(i%3===0)box(x,y+.024,z,.033,.147,.033,oak)
      box(x,y-.035,z,.072,.047,.042,'#6e4b38',0,0,-x*.82)
      box(x,y+.088,z,.074,.024,.029,oak,0,0,-x*.82)
    }
  }
  // Use continuous beams between the stanchions instead of repeating
  // a short section at every plank. Spend the savings on stone piers.
  if(map)for(const s of [-1,1]){
    const z=s*.169
    for(let i=-3;i<=3;i++){
      const x=.14*i,y=.125-.405*x*x
      if(i!==-3 && i!==3){
        box(x,y+.027,z,.035,.171,.04,oak)
        box(x,y+.11,z,.045,.023,.05,'#deb479')
      }
      if(i===3)continue
      const u=x+.07,h=.123-.405*u*u
      box(u,h-.042,z,.155,.063,.044,'#624333',0,0,-.806*u)
      box(u,h+.087,z,.155,.024,.035,'#a5673d',0,0,-.806*u)
    }
  }
  return design
}
function cottages(){
  const {box,add,design}=model(-.255)
  const gable=new CylinderGeometry(1,1,1,3)
  const pane=new PlaneGeometry()
  // Timber-framed longhouse and two outbuildings around a little yard.
  // The walls meet the triangular gables at y=.169, the ridge at .301.
  for(const [x,z,k] of [[0,-.045,1.08],[.246,.123,.729],[-.233,.14,.64]]){
    const wall='#dfc99e',timber='#5b392a',main=k>1
    const roof=main?'#af5234':x<0?'#784b39':'#805947'
    const front=(u:number,v:number,w:number,h:number,paint:string,d=.107)=>
      add(pane,x+u*k,v*k,z+d*k,[w*k,h*k,1],paint)
    box(x,.046*k,z,.226*k,.246*k,.21*k,wall)
    add(gable,x,.213*k,z,[.131*k,.21*k,.088*k],wall,[-Math.PI/2,0,0])
    box(x,.159*k,z,.239*k,.022*k,.221*k,timber)
    box(x,.302*k,z,.03*k,.029*k,.269*k,main?'#dd8754':'#a1694a')
    front(0,.064,.054,.134,timber)
    front(0,.211,.039,.055,timber)
    front(0,.211,.022,.043,'#ffca66',.109)
    for(const s of [-1,1]){
      box(x+s*.066*k,.224*k,z,.209*k,.02*k,.256*k,roof,0,0,-s*.858)
      front(s*.102,.076,.016,.159,timber)
      front(s*.064,.095,.042,.068,timber)
      front(s*.064,.095,.026,.046,'#efbe6f',.109)
      add(pane,x+s*.114*k,.091*k,z,[.054*k,.068*k,1],timber,[0,s*Math.PI/2,0])
    }
    if(main){
      box(x,.013,z,.26,.064,.237,'#968574')
      box(x+.074,.282,z-.043,.047,.187,.045,'#a58169')
      box(x+.074,.371,z-.043,.067,.023,.06,'#614535')
    }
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
  cyl(0,h*.45,0,.144,.206,h*1.16,'#edd7b1')
  cyl(0,.057,0,.205,.224,.21,'#8a7e6b')
  cyl(0,.162,0,.216,.214,.035,'#bcaa8c')
  cyl(0,h,0,.205,.18,.054,'#674536')
  box(0,.111,.194,.104,.245,.053,'#5b382a')
  box(0,.231,.194,.143,.027,.081,'#a26642')
  // Set the openings in the plaster, clear of the rotating sail plane.
  for(let i=0;i<5;i++){
    const a=i*2*Math.PI/5,c=Math.cos(a),s=Math.sin(a)
    box(.165*s,.366,.165*c,.068,.114,.031,'#543b31',0,a)
    box(.183*s,.369,.183*c,.038,.081,.012,'#ffd979',0,a)
  }
  if(beacon){
    cyl(0,h+.117,0,.111,.117,.183,'#f4c26b',8)
    for(let i=0;i<6;i++)box(.11*Math.cos(i*1.047),h+.119,.11*Math.sin(i*1.047),.017,.19,.019,'#5d4532')
    cyl(0,h+.269,0,.018,.181,.147,'#90422e',8)
    cyl(0,h+.197,0,.176,.185,.025,'#70452c',8)
    cyl(0,.548,0,.166,.177,.121,'#9d4834')
  }else{
    cyl(0,h-.067,0,.185,.156,.087,'#864632')
    cyl(0,h+.069,0,.178,.241,.092,'#873922',10)
    cyl(0,h+.182,0,.029,.197,.164,'#b45937',10)
    box(0,h,.206,.091,.091,.241,'#704531')
    box(0,h,.298,.097,.097,.055,'#573d29')
  }
  cyl(0,h+(beacon?.365:.296),0,.005,.039,.127,'#d2974b',6)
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
  const close={...movingDesigns(),round:keep(0),square:keep(1),bridge:bridge(true),
    grove:forest('grove'),pine:forest('pine'),oak:forest('oak'),stone:forest('stone'),
    houses:cottages(),fence:fence(),wheel:landmark(false),tower:landmark(true),sail:sailboat()}
  const far={round:outpost(false),square:outpost(true),pine:forest('pine',true),oak:forest('oak',true)}
  return (kind:Prop,small:boolean)=>small&&kind in far?far[kind as keyof typeof far]:close[kind]
}
