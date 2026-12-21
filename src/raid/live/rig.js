import { courtRig } from './courtRig.js'
import * as T from 'three'

const { sin,cos,PI,max,abs }=Math
const iron='#465168',dark='#1b273a',shadow='#0a1021',silver='#aec3cf',edge='#fff1cf'
const gold='#f3b046',brass='#ac6531',hide='#673b2b',red='#c62f19',ruby='#771e29'
const sea='#06746e',surf='#40ceaf',jade='#034853',ice='!#72fff4',ember='!#ff4d18'
const cube=new T.BoxGeometry(), sphere=new T.SphereGeometry(1,10,6)
const gem=new T.OctahedronGeometry()
const materials=new Map()
function part(parent,x=0,y=0,z=0) {
  const g=new T.Bone()
  g.position.set(x,y,z)
  parent.add(g)
  return g
}
function mesh(parent,shape,color,x,y,z,a=1,b=1,c=1) {
  if (!materials.has(color)) materials.set(color,color.startsWith('!') ?
    new T.MeshBasicMaterial({color:color.slice(1)}) :
    new T.MeshPhongMaterial({color,flatShading:true,side:T.DoubleSide,
      specular:[silver,iron,gold,brass,edge].includes(color)?'#c4b593':'#302a26',
      shininess:[silver,iron,gold,brass,edge].includes(color)?16:7}))
  const m=new T.Mesh(shape,materials.get(color))
  m.position.set(x,y,z)
  m.scale.set(a,b,c)
  parent.add(m)
  return m
}
const box=(g,c,x,y,z,w,h,d)=>mesh(g,cube,c,x,y,z,w,h,d)
const oval=(g,c,x,y,z,w,h,d)=>mesh(g,sphere,c,x,y,z,w,h,d)
const jewel=(g,c,x,y,z,w,h,d)=>mesh(g,gem,c,x,y,z,w,h,d)
const drum=(g,c,x,y,z,t,b,h,n=10)=>mesh(g,new T.CylinderGeometry(t,b,h,n),c,x,y,z)
function shaft(g,c,from,to,r,t=r,n=7) {
  const a=new T.Vector3(...from),b=new T.Vector3(...to)
  const p=a.clone().lerp(b,.5)
  const m=drum(g,c,p.x,p.y,p.z,t,r,a.distanceTo(b),n)
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.sub(a).normalize())
  return m
}
function crest(parent,paint,z,y) {
  for(const d of [-1,1]) box(parent,paint,d*.061,y,z,.045,.19,.035).rotation.z=-d*.73
  jewel(parent,gold,0,y+.102,z+.01,.056,.084,.043)
}

// A four-point compass in relief. The long north/south points stay legible
// on the back of the mantle.
function compass(g,y,z,sign,r) {
  jewel(g,gold,0,y,z,r*.54,r,.044)
  jewel(g,gold,0,y,z,r*.88,r*.31,.045)
  jewel(g,jade,0,y,z+sign*.027,r*.33,r*.74,.036)
  jewel(g,ice,0,y,z+sign*.052,r*.2,r*.52,.028)
}

function weapon(hand,kind,blade=false) {
  if(kind==='spear'){
    drum(hand,hide,0,.7,0,.047,.045,3.26)
    for(const y of [-.89,-.12,.19,1.78,2.22]) drum(hand,gold,0,y,0,.066,.063,.087)
    jewel(hand,silver,0,2.48,0,.147,.435,.089)
    jewel(hand,edge,0,2.49,.056,.056,.38,.075)
    jewel(hand,brass,0,-.98,0,.072,.171,.072)
    for(const s of [-1,1]){
      shaft(hand,gold,[0,2.15,0],[s*.168,2.41,0],.067,0)
      shaft(hand,'#ad2458',[0,2.08,0],[s*.174,1.59,.115],.104,.011)
      jewel(hand,'!#ffbc71',0,2.474,s*.095,.048,.275,.052)
    }
    return
  }
  if(kind==='archer') {
    // Swept recurve with ivory tips and a taut, pale string.
    hand.rotation.order='YXZ'
    const string=blade?part(hand):hand
    for(const s of [-1,1]) {
      shaft(hand,brass,[0,0,0],[0,s*.36,-.102],.064,.052)
      shaft(hand,gold,[0,s*.36,-.102],[0,s*.68,-.377],.057,.036)
      shaft(hand,edge,[0,s*.68,-.377],[0,s*.789,-.341],.044,.017)
      shaft(string,edge,[0,s*.68,-.377],[0,0,-.49],.016)
    }
    shaft(string,hide,[0,0,-.43],[0,0,.47],.018)
    jewel(string,silver,0,0,.53,.048,.036,.13)
    return string
  }
  if(kind==='hero') {
    drum(hand,brass,0,.13,0,.046,.032,1.51)
    for(const h of [-.62,.21,.34,.71])drum(hand,gold,0,h,0,.062,.064,.066)
    for(const s of [-1,1]) {
      shaft(hand,gold,[0,.71,0],[s*.169,.92,0],.06,.045)
      shaft(hand,edge,[s*.169,.92,0],[s*.188,1.08,0],.045,0)
    }
    jewel(hand,'!#27ffe1',0,1.05,0,.127,.24,.127)
    jewel(hand,'!#f5ffff',0,1.076,0,.076,.143,.155)
    return
  }
  if(kind==='king') {
    drum(hand,brass,0,.24,0,.065,.053,1.68)
    for(const h of [-.58,.62,1.03])drum(hand,gold,0,h,0,.092,.102,.09)
    for(const s of [-1,1]) {
      const blade=part(hand,0,.78)
      blade.scale.x=s
      box(blade,iron,.18,0,0,.39,.27,.12)
      jewel(blade,gold,.28,.02,.066,.18,.066,.042)
      box(blade,silver,.411,.014,0,.117,.473,.105)
      for(const d of [-1,1])shaft(blade,edge,[.39,d*.154,0],[.54,d*.37,0],.11,0,5)
    }
    jewel(hand,'!#ff6228',0,.79,.115,.115,.185,.09)
    return
  }
  drum(hand,hide,0,.024,0,.044,.043,.395)
  oval(hand,gold,0,-.205,0,.07,.07,.07)
  box(hand,gold,0,.217,0,.39,.074,.085)
  box(hand,silver,0,.57,0,.14,.67,.06)
  box(hand,edge,-.057,.571,0,.034,.69,.066)
  drum(hand,silver,0,1,0,0,.102,.225,4)
}

// Small folded panels share continuous edges at the two cloak joints.
// A V-cut gives each role a different silhouette when its back is visible.
function cloak(body,kind,color,trim) {
  const mantle=part(body,0,.545,-.23)
  const flap=part(mantle,0,-.47)
  const hero=kind==='hero',royal=kind==='king'
  const width=royal?.616:kind==='guard'?.348:hero?.544:.414
  function vertex(x,t) {
    const folds=cos(x*PI*2.5)
    const h=t<1?t*.47:.47+(t-1)*(kind==='guard'?.29:.418)
    const tail=t<1?0:(t-1)*(hero?.22*abs(sin(x*PI)):.12*(1-abs(x)))
    return [x*(.239+(width-.239)*t/2),-h-tail,-.058*folds-.033*(1-x*x)]
  }
  for(let n=0;n<14;n++) {
    const l=n/7-1,r=(n+1)/7-1
    for(const [top,bottom] of [[0,1],[1,1.81],[1.81,1.91],[1.91,2]]) {
      const geo=new T.BufferGeometry()
      const positions=[vertex(l,top),vertex(r,top),vertex(l,bottom),vertex(r,bottom)]
      if(top>=1)for(const p of positions)p[1]+=.47
      geo.setAttribute('position',new T.Float32BufferAttribute(positions.flat(),3))
      geo.setIndex([0,1,2,1,3,2])
      geo.computeVertexNormals()
      const stripe=Math.min(n,13-n)
      const paint=top===1.81?trim:stripe===0?(hero||royal?gold:brass):
        hero&&stripe===1?jade:hero&&stripe===2?'#139d96':royal&&stripe===1?'#461e36':color
      mesh(top>=1?flap:mantle,geo,paint,0,0,0)
    }
  }
  if(hero){
    compass(mantle,-.264,-.094,-1,.222)
    for(const s of [-1,1])
      shaft(flap,surf,[s*.066,-.004,-.091],[s*.16,-.455,.014],.029,.004,4)
  }else crest(mantle,edge,-.097,-.277)
  return {mantle,flap}
}

export function assemble(scene,kind,live=false,blade=false,gear) {
  if(blade&&(kind==='hero'||kind==='king'||gear==='shield'))return courtRig(scene,kind)
  const hero=kind==='hero', big=kind==='king', archer=kind==='archer'
  const cloth=hero?sea:big?ruby:gear==='spear'?'#83294c':red,trim=hero?surf:gold,metal=big?dark:hero?edge:silver
  const root=part(scene),body=part(root),head=part(body,0,.878,.026)
  const hips=part(root)
  const width=big?1.27:archer?.89:1
  body.scale.x=width
  drum(body,dark,0,.17,0,.268,.315,.35)
  drum(body,archer?hide:metal,0,.384,0,.365,.264,.39)
  drum(body,cloth,0,.528,0,.293,.383,.164)
  drum(body,hide,0,.131,0,.306,.29,.103)
  box(body,gold,0,.13,.295,.139,.104,.045)
  box(body,cloth,0,-.03,.297,.272,.23,.039)
  box(body,trim,0,-.141,.297,.27,.03,.046)
  jewel(body,gold,0,.437,.369,.129,.17,.057)
  jewel(body,hero?'!#36ffe0':'!#ff6122',0,.437,.397,.074,.106,.049)
  const {mantle,flap}=cloak(body,kind,cloth,trim)
  if(blade) {
    head.scale.setScalar(.917)
    drum(body,iron,0,.599,-.048,.339,.407,.147,12)
    drum(body,brass,0,.648,-.048,.356,.369,.028,12)
    for(const side of [-1,1])shaft(body,brass,[0,.262,.308],[side*.29,.48,.262],.029,.016,5)
  }
  if(hero||archer) {
    const hood=hero?'#088e89':'#b72b21'
    oval(head,hood,0,.044,-.063,.372,.404,.381)
    shaft(head,hood,[0,.197,-.092],[0,.372,-.419],.242,.022)
    oval(head,hero?gold:ruby,0,.015,.144,.329,.33,.205)
    oval(head,shadow,0,.002,.19,.281,.274,.191)
    for(const s of [-1,1])box(head,hero?'!#72fff4':'!#ffb13e',s*.106,.002,.37,.081,.045,.034).rotation.z=s*.221
    oval(head,cloth,0,-.168,.24,.265,.112,.128)
    jewel(head,gold,0,.328,.221,.076,.119,.067)
    if(hero) {
      // An embroidered seam over the hood and swept gold temple guards.
      for(let i=-3;i<=3;i++) {
        const a=i*.325
        box(head,gold,0,.053+.4*cos(a),-.066+.38*sin(a),.039,.024,.141).rotation.x=a
      }
      for(const s of [-1,1]){
        shaft(head,gold,[s*.293,-.031,.168],[s*.384,.111,.063],.081,.063)
        shaft(head,edge,[s*.384,.111,.063],[s*.503,.315,-.225],.08,0,5)
        shaft(head,gold,[s*.336,.061,.056],[s*.479,.129,-.247],.071,0,5)
        jewel(head,ice,s*.383,.102,.094,.046,.066,.053)
        shaft(head,jade,[s*.256,-.08,-.32],[s*.135,.158,-.391],.046,.035,5)
      }
      jewel(head,gold,0,.13,-.421,.098,.147,.051)
      jewel(head,ice,0,.131,-.458,.058,.096,.026)
    }
    if(archer) {
      shaft(head,brass,[.161,.296,-.085],[.297,.473,-.24],.05,.042)
      jewel(head,'#ffd789',.293,.514,-.291,.086,.263,.066).rotation.x=-.841
      jewel(head,red,.229,.493,-.382,.092,.29,.081).rotation.x=-1.17
      const quiver=part(body,-.183,.343,-.293)
      quiver.rotation.z=.502
      drum(quiver,hide,0,0,0,.114,.077,.811)
      drum(quiver,brass,0,.406,0,.122,.116,.062)
      for(let i=-1;i<=1;i++){
        const y=.7+i*.066
        drum(quiver,brass,.068*i,y/2,0,.014,.015,y)
        box(quiver,edge,.068*i,y,0,.055,.168,.044)
      }
    }
  } else {
    const helm=big?dark:iron
    drum(head,helm,0,.016,0,.322,.297,.578,12)
    oval(head,big?iron:silver,0,.239,0,.336,.166,.331)
    drum(head,shadow,0,.046,0,.348,.352,.143,12)
    for(const s of [-1,1]) {
      const angle=s*.33
      box(head,'!#ff3b16',s*.139,.047,.326,.183,.061,.028).rotation.set(0,angle,angle*.16)
      box(head,'!#ffdc7d',s*.125,.049,.347,.118,.023,.025).rotation.y=angle
    }
    drum(head,big?gold:silver,0,.128,0,.361,.342,.067,12)
    for(const s of [-1,1]){
      box(head,big?brass:silver,s*.087,-.121,.295,.025,.139,.03)
    }
    box(head,big?gold:silver,0,.019,.345,.065,.295,.056)
    if(big) {
      drum(head,brass,0,.302,0,.358,.341,.13)
      for(let i=0;i<8;i++){
        const a=i*PI/4
        drum(head,gold,.312*sin(a),.45,.312*cos(a),0,.101,i%2?.304:.42,5)
      }
      drum(head,ruby,0,.374,0,.279,.307,.133,10)
      jewel(head,gold,0,.448,0,.214,.141,.214)
      jewel(head,ember,0,.49,0,.152,.163,.152)
      jewel(head,gold,0,.311,.364,.148,.203,.081)
      jewel(head,ember,0,.311,.408,.091,.14,.067)
      for(const s of [-1,1]){
        const horn=part(head)
        horn.scale.x=s
        // Sweep back, then turn the ivory tines up above the crown.
        shaft(horn,brass,[.237,.189,0],[.654,.42,-.13],.137,.093)
        shaft(horn,gold,[.654,.42,-.13],[.942,.69,-.338],.101,.072)
        shaft(horn,edge,[.942,.69,-.338],[1.005,1.077,-.454],.078,0)
        shaft(horn,gold,[.5,.328,-.079],[.523,.649,-.094],.087,.058)
        shaft(horn,edge,[.523,.649,-.094],[.455,.893,-.151],.061,0)
        shaft(horn,gold,[.784,.534,-.212],[1.224,.651,-.405],.071,0)
        shaft(horn,edge,[.903,.647,-.299],[.764,.966,-.279],.058,0)
      }
    } else {
      drum(head,brass,0,.407,0,.069,.107,.13)
      drum(head,brass,0,-.221,0,.316,.32,.051,12)
      for(let j=0;j<6;j++){
        const a=j*PI/3
        oval(head,gold,.354*sin(a),.132,.354*cos(a),.03,.029,.03)
      }
      if(gear==='spear'){
        shaft(head,gold,[0,.352,0],[0,.738,0],.151,0)
        drum(head,'#8a204f',0,.211,0,.328,.352,.089,12)
        for(const s of [-1,1]){
          shaft(head,gold,[s*.265,.122,0],[s*.47,.397,-.056],.095,.054)
          shaft(head,edge,[s*.47,.397,-.056],[s*.504,.601,-.218],.058,0)
        }
      } else {
        oval(head,red,0,.517,-.155,.114,.147,.344).rotation.x=.33
        oval(head,'#fa612c',0,.571,-.166,.084,.112,.302).rotation.x=.33
        oval(head,ruby,0,.398,-.32,.094,.207,.088).rotation.x=.5
        if(gear==='sword'){
          shaft(head,red,[0,.58,-.249],[0,.31,-.754],.113,.009)
          shaft(head,'#ff953d',[0,.63,-.235],[0,.528,-.716],.068,.006)
          jewel(head,gold,0,.24,.304,.117,.155,.069)
        }
      }
    }
  }
  const limbs=[]
  let string
  for(const s of [-1,1]) {
    const leg=part(hips,s*.153*width,0,0),knee=part(leg,0,-.354),boot=part(knee,0,-.327)
    drum(leg,dark,0,-.203,0,.14,.093,.378)
    drum(knee,hide,0,-.184,0,.125,.099,.294)
    drum(knee,brass,0,-.091,0,.133,.123,.057)
    oval(knee,archer?hide:iron,0,-.01,.064,.138,.129,.092)
    box(boot,dark,0,0,.044,.231,.188,.365)
    box(boot,hero?brass:iron,0,.021,.174,.235,.141,.152)
    const arm=part(body,s*.371,.455),elbow=part(arm,0,-.292),hand=part(elbow,0,-.294)
    drum(arm,hide,0,-.172,0,.123,.104,.27)
    drum(elbow,iron,0,-.138,0,.105,.133,.27)
    drum(elbow,gold,0,-.24,0,.14,.14,.046)
    oval(hand,hide,0,-.021,0,.113,.126,.117)
    drum(arm,big?brass:cloth,0,-.073,0,big?.211:.158,big?.265:.193,.128)
    oval(arm,archer?hide:metal,0,.013,0,big?.274:.196,big?.209:.164,.22)
    drum(arm,archer?ruby:gold,0,-.024,0,big?.268:.201,big?.274:.204,.037,10)
    jewel(arm,hero?'!#0dfaba':big?'!#ff521f':brass,0,.014,.217,.06,.083,.038)
    if(big)for(let i=-1;i<=1;i++)shaft(arm,gold,[0,.144,i*.12],[s*.121,.399-.063*abs(i),i*.179],.092,0)
    const grip=part(hand)
    if(s===-1) {
      if(gear==='spear')weapon(grip,'spear')
      else {
        string=weapon(grip,kind,blade)
        if(gear==='sword')grip.scale.set(1.15,1.47,1.1)
        if(gear==='bow')grip.scale.set(1,1.28,1)
      }
    }
    if(s===1&&kind==='guard'&&!gear) {
      grip.rotation.set(.9,.46,0)
      for(const [r,c,z] of [[.357,brass,.124],[.32,red,.164],[.135,iron,.196],[.077,gold,.226]])
        drum(grip,c,0,0,z,r,r,.061,12).rotation.x=PI/2
      for(let i=0;i<8;i++)oval(grip,gold,.246*cos(i*PI/4),.246*sin(i*PI/4),.2,.027,.027,.03)
    }
    if(live) {
      // Overlapping articulated plates, a chamfered greave and wrist guard.
      for(let j=0;j<2;j++) {
        drum(arm,archer?hide:metal,0,-.117-j*.068,0,.155-j*.015,.173-j*.015,.072)
        drum(knee,hero?sea:big?dark:iron,0,-.14-j*.06,0,.115,.111,.064)
      }
      box(elbow,archer?brass:metal,0,-.135,.097,.153,.176,.042)
      jewel(knee,hero?gold:silver,0,-.038,.162,.079,.128,.034)
      jewel(elbow,gold,0,-.124,.12,.056,.079,.024)
      if(hero||big){
        const tip=big?.45:.33
        shaft(arm,gold,[s*.062,.055,.041],[s*tip,.155,.019],.072,.025)
        shaft(arm,metal,[s*.062,.102,-.05],[s*tip,.241,-.102],.092,.001)
        jewel(arm,gold,s*.088,.136,0,big?.249:.169,.116,big?.23:.18)
        jewel(arm,big?ember:ice,s*.088,.186,0,big?.142:.095,.109,big?.124:.102)
        if(hero)shaft(arm,silver,[s*.108,.062,-.096],[s*.377,.147,-.258],.089,0,5)
      }
    }
    limbs.push({s,leg,knee,boot,arm,elbow,grip})
  }
  return {root,body,head,hips,mantle,flap,limbs,string}
}
