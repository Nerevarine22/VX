import { BufferAttribute, BufferGeometry, DodecahedronGeometry, PlaneGeometry } from 'three'
import { model } from './model.ts'

// All moving parts have their own local origin. Scale, livery and the
// world-space attachment point come from the same instances as the scenery.
function pennant(){
  const {add,design}=model()
  const fabric=new PlaneGeometry(.51,.196,16,4)
  const p=fabric.attributes.position
  for(let i=0;i<p.count;i++){
    const u=p.getX(i)/.51+.5,y=p.getY(i)
    const notch=Math.max(0,(u-.69)*.45)*(1-Math.abs(y)/.098)
    p.setXYZ(i,.51*u-notch,y-.049*u,.012*u)
  }
  fabric.computeVertexNormals()
  add(fabric,0,0,0,[1,1,1],1.48)
  return design
}

function rotor(){
  const {box,ball,design}=model()
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2
    const arm=(r:number,s:number,w:number,h:number,d:number,c:string)=>
      box(r*Math.cos(a)-s*Math.sin(a),r*Math.sin(a)+s*Math.cos(a),d,w,h,.019,c,0,0,a)
    arm(.321,.047,.341,.083,0,'#f1deb0')
    arm(.247,0,.505,.024,.008,'#794321')
    arm(.326,.093,.354,.011,.006,'#be8d54')
    for(let j=0;j<5;j++)arm(.157+j*.082,.045,.012,.107,.011,'#98683c')
  }
  ball(0,0,.024,.06,.06,.053,'#633820')
  ball(0,0,.059,.032,.032,.027,'#dfb370')
  return design
}

const pebble=new DodecahedronGeometry(1)
function fin(points:number[]){
  const geo=new BufferGeometry()
  geo.setAttribute('position',new BufferAttribute(new Float32Array(points),3))
  geo.setIndex([0,2,1,1,2,3])
  geo.computeVertexNormals()
  return geo
}

function gull(){
  const {add,design}=model()
  const white='#e5e0d1'
  add(pebble,0,0,0,[.114,.029,.032],white)
  add(pebble,.089,.013,0,[.035,.031,.031],'#fff6d8')
  add(pebble,.131,.011,0,[.03,.01,.012],'#d39843')
  add(fin([-.145,.014,-.042,-.145,.014,.042,-.07,0,-.023,-.07,0,.023]),0,0,0,[1,1,1],'#bbbdb8')
  for(const side of [-1,1]){
    const piece=(x:number,y:number,z:number,w:number)=>[x-w,y,z*side,x+w,y,z*side]
    const root=piece(.004,0,.012,.053),elbow=piece(.047,.043,.164,.048)
    const wrist=piece(-.003,.042,.252,.029),tip=piece(-.079,.027,.339,.003)
    for(const [a,b,tone] of [[root,elbow,'#e4e6de'],[elbow,wrist,'#c6cfd1'],[wrist,tip,'#344856']] as const){
      const wing=fin([...a,...b])
      if(side<0)wing.attributes.normal.array.forEach((n,i,arr)=>{arr[i]=-n})
      add(wing,0,0,0,[1,1,1],tone)
    }
  }
  return design
}

function fish(){
  const {add,design}=model()
  add(pebble,0,0,0,[.154,.033,.044],'#397881')
  add(pebble,.016,.024,-.012,[.104,.008,.017],'#8ab5aa')
  add(fin([-.203,0,-.066,-.203,0,.066,-.108,0,-.009,-.108,0,.009]),0,0,0,[1,1,1],'#4e8b92')
  for(const side of [-1,1])add(pebble,-.014,0,side*.04,[.034,.005,.014],'#4e8b92',[0,side*.52,0])
  return design
}

// The shoulder is the hinge for the neck and head. Feet stay planted
// while the stag lowers its muzzle to forage and looks up again.
function stag(){
  const {add,box,design}=model()
  const coat='#a66439',shade='#704225',cream='#f4dfb5',charcoal='#332721'
  for(const side of [-1,1])for(const end of [-1,1]){
    const x=end*.105+side*.012,z=side*.045
    add(pebble,x,.158,z,[end<0?.043:.029,.076,.026],coat,[0,0,end*.17])
    box(x-end*.008,.096,z,.023,.084,.022,shade,0,0,end*.12)
    box(x,.037,z,.016,.075,.017,shade,0,0,-end*.12)
    box(x+end*.006,.012,z,.024,.028,.021,charcoal)
  }
  add(pebble,0,.194,0,[.164,.078,.068],coat)
  add(pebble,.012,.165,0,[.118,.053,.056],cream)
  add(pebble,-.15,.218,0,[.038,.04,.041],cream,[0,0,-.4])
  const head=design.positions.length/3
  add(pebble,.139,.262,0,[.049,.115,.048],coat,[0,0,-.42])
  add(pebble,.177,.35,0,[.064,.045,.04],coat,[0,0,-.29])
  add(pebble,.222,.331,0,[.037,.024,.029],shade)
  add(pebble,.251,.326,0,[.013,.015,.019],charcoal)
  for(const s of [-1,1]){
    add(pebble,.198,.361,.034*s,[.008,.008,.007],charcoal)
    add(pebble,.146,.386,.044*s,[.016,.042,.018],coat,[s*.82,0,.55])
    add(pebble,.16,.416,.044*s,[.009,.066,.009],cream,[s*.42,0,.29])
    add(pebble,.164,.454,.063*s,[.007,.042,.007],cream,[s*.33,0,-.58])
    add(pebble,.131,.475,.073*s,[.006,.029,.006],cream,[s*.21,0,.36])
  }
  const joint=Array.from({length:design.positions.length/3},(_,i)=>Number(i>=head))
  return {...design,joint}
}
export function movingDesigns(){
  return {rotor:rotor(),flag:pennant(),gull:gull(),fish:fish(),stag:stag()}
}
