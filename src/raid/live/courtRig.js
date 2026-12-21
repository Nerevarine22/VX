// The three court fighters share the animation skeleton and weapon sockets.
// All panels are rigid attachments to a joint and compile into one skin per role.
import {Bone, BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  MeshPhongMaterial, OctahedronGeometry, SphereGeometry, Vector3} from 'three'
import {tipHeight} from '../poses.ts'

const {cos,sin,PI,abs,pow}=Math
const sides=[-1,1],tau=PI*2
const gold='#dbab61',bronze='#926032',pale='#f2d89b',iron='#4d6279',blue='#243546',
  steel='#899fae',silver='#c6d3d8',coal='#151d29',black='#080e16',
  hide='#603e2d',leather='#85503a',wine='#711d26',red='#a33129',
  teal='#096563',sea='#159088',pine='#073e45',ice='!#7dfff4',ember='!#ffa541'
const plate=new Set([gold,bronze,pale,steel,silver,iron,blue])
const palette=new Map()
const gem=new OctahedronGeometry(),round=new SphereGeometry(1,8,5)
function joint(parent,x=0,y=0,z=0){
  const node=new Bone()
  parent.add(node)
  node.position.set(x,y,z)
  return node
}
function mesh(parent,geometry,tone,tile){
  const key=tone+(tile??'')
  let material=palette.get(key)
  if(!material){
    material=tone[0]==='!'?new MeshBasicMaterial({color:tone.slice(1)}):
      new MeshPhongMaterial({color:tone,side:DoubleSide,shininess:plate.has(tone)||tile===3?21:4})
    material.userData.heraldry=tile!==undefined
    palette.set(key,material)
  }
  const part=new Mesh(geometry,material)
  parent.add(part)
  return part
}
function detail(parent,tone,x,y,z,w,h,d,shape=gem){
  const part=mesh(parent,shape,tone)
  part.position.set(x,y,z)
  part.scale.set(w,h,d)
  return part
}
// The atlas is shared between the runtime skin and the offline sprite bake.
// u and v on the pattern run left to right and top to bottom.
function panel(parent,tone,cols,rows,point,tile){
  const pos=[],uv=[],tri=[]
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const u=i/cols,v=j/rows
    const [x,y,z,s=u,t=v]=point(u,v,i,j)
    pos.push(x,y,z)
    if(tile!==undefined)uv.push(((tile&1)+.012+.976*s)/2,1-((tile>>1)+.012+.976*t)/2)
    if(!i||!j)continue
    const k=j*(cols+1)+i,a=k-cols-2
    tri.push(a,a+1,k,a,k,k-1)
  }
  const geo=new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(pos,3))
  if(uv.length)geo.setAttribute('uv',new Float32BufferAttribute(uv,2))
  geo.setIndex(tri)
  geo.computeVertexNormals()
  return mesh(parent,geo,tone,tile)
}
// Each horizontal section specifies height, half width, depth, forward offset
// and the amount of the dip in the front edge.
function shell(parent,tone,sections,n=12){
  return panel(parent,tone,n,sections.length-1,(u,v,i,j)=>{
    const [y,w,d=w,z=0,dip=0]=sections[j],a=tau*u
    return [w*sin(a),y-dip*pow(Math.max(0,cos(a)),4),z+d*cos(a)]
  })
}
// Parallel-transport a small cross section along a horn, rim or stitched edge.
function sweep(parent,tone,path,n=5){
  const points=path.map(([x,y,z])=>new Vector3(x,y,z))
  const side=new Vector3(0,0,1)
  const sections=points.map((p,j)=>{
    const dir=new Vector3().subVectors(points[j+1]??p,points[j-1]??p).normalize()
    if(abs(dir.dot(side))>.98)side.set(1,0,0)
    const a=new Vector3().crossVectors(dir,side).normalize()
    const b=side.crossVectors(a,dir).normalize().clone()
    return [p,a,b,path[j][3]??.012]
  })
  return panel(parent,tone,n,path.length-1,(u,v,i,j)=>{
    const [p,a,b,r]=sections[j]
    const q=p.clone().addScaledVector(a,cos(u*tau)*r).addScaledVector(b,sin(u*tau)*r)
    return [q.x,q.y,q.z]
  })
}

function cape(body,hero,king){
  const mantle=joint(body,0,.545,-.249)
  const flap=joint(mantle,0,-.405,-.072)
  const span=hero?.589:king?.681:.416,drop=king?.749:hero?.694:.507
  const color=hero?teal:wine
  // Keep the break under a short overlapping yoke. The lower panel carries
  // the entire crest, so it never breaks apart during a dash or a slash.
  function cut(u,t){
    const x=u*2-1
    const width=.318+(span-.318)*t
    const fold=.059*cos(PI*x*3)+.019*sin(PI*x*6)
    const scallop=hero?.19*abs(x)**2+.052*cos(x*PI*2):.12*abs(x)**3
    return [x*width,-drop*t+scallop*t**3+.056*(1-t),-.012-fold*(.35+t*.65)+x*x*.038]
  }
  panel(flap,'#ffffff',18,7,(u,t)=>cut(u,t),hero?0:king?2:1)
  function yoke(u,t){
    const x=u*2-1
    const edge=.412+.096*(1-abs(x))+.019*cos(3*PI*x)
    return [x*(.314+.077*t),-edge*t,-.085-.035*cos(3*PI*x)-.061*t]
  }
  panel(mantle,color,18,4,yoke)
  for(const side of sides){
    const path=[]
    for(let i=0;i<=7;i++)path.push([...cut(side===1?1:0,i/7),.013])
    sweep(flap,gold,path,4)
    sweep(mantle,gold,[[side*.33,-.066,-.146],[side*.17,-.226,-.136],[0,-.324,-.179]],4)
  }
  for(const [t,tone] of [[.86,hero?sea:red],[.98,gold]]){
    const border=[]
    for(let i=0;i<=18;i++)border.push([...yoke(i/18,t),.012])
    sweep(mantle,tone,border,4)
  }
  detail(mantle,gold,0,-.254,-.177,.096,.136,.033)
  detail(mantle,hero?ice:ember,0,-.254,-.202,.047,.078,.021)
  return {mantle,flap}
}

function sword(grip,hero,king){
  const length=tipHeight(king?'king':hero?undefined:'shield')
  const w=king?.152:hero?.095:.081
  const h=king?.258:.21
  shell(grip,hide,[[-h*1.37,.047],[h,.048]],7)
  for(let i=-2;i<=2;i++)shell(grip,i===-2?gold:bronze,[[i*.088,.05],[i*.088+.016,.051]],7)
  detail(grip,gold,0,-h*1.38,0,.082,.119,.082)
  detail(grip,hero?ice:king?ember:wine,0,-h*1.39,.047,.046,.07,.04)
  for(const d of sides){
    const wing=king?.37:hero?.214:.184
    sweep(grip,gold,[[0,h,0,.067],[d*wing*.72,h+.035,0,.043],[d*wing,h+.137,0,.009]],6)
    sweep(grip,pale,[[d*wing*.58,h+.053,0,.029],[d*wing*1.12,h+.026,-.05,.003]],5)
    // Sharpened facets on both sides of a dark fuller. Point is exactly
    // tipHeight(gear) in the animated hand's basis.
    for(const face of sides){
      const rows=[[h,w*.77],[h+.135,w],[length*.81,w*.71],[length,.001]]
      for(const [l,r,tone,z,z2] of [[0,.27,blue,.045,.051],[.27,.81,steel,.051,.019],[.81,1,silver,.019,.002]]){
        panel(grip,tone,1,3,(u,v,i,j)=>{
          const [y,radius]=rows[j]
          return [d*radius*(i?r:l),y,face*(i?z2:z)*radius/w]
        })
      }
    }
    if(hero||king){
      const glow=hero?'!#61f0e5':'!#ff9041'
      sweep(grip,glow,[[0,h+.08,d*.043,.013],[0,h+.19,d*.052,.019],[0,length*.77,d*.038,.006]],4)
      detail(grip,gold,0,h,d*.047,w*.96,.158,.047)
      detail(grip,glow,0,h,d*.096,w*.55,.093,.024)
    }
  }
}

function shield(grip,hero){
  // A convex round buckler and a tall, tapered heater with a raised brass rim.
  const w=hero?.355:.46,h=hero?.357:.656
  const face=(u,v,scale=1,depth=0)=>{
    let x=2*u-1,y=1-2*v
    if(hero){
      x*=Math.sqrt(1-y*y*.5)
      y*=Math.sqrt(1-(2*u-1)**2*.5)
    }else{
      y+=.055*(1-x*x)*(1-v)+.38*x*x*v*v
      x*=1-.22*v**3
    }
    return [x*w*scale,y*h*scale+(hero?0:.03),(hero?.26:.37)-x*x*.105-y*y*.036+depth]
  }
  // Riveted leather straps are visible inside the shield when facing away.
  panel(grip,hide,8,6,(u,v)=>face(u,v,1,-.087))
  for(const u of [.29,.71]){
    panel(grip,leather,1,4,(x,y)=>face(u+.085*(x-.5),y*.82+.09,1,-.098))
    for(const v of [.14,.86])detail(grip,bronze,...face(u,v,1,-.109),.033,.033,.023)
    sweep(grip,blue,[[0,0,0,.051],[...face(u,.47,1,-.084),.035]])
  }
  panel(grip,'#ffffff',12,10,(u,v)=>face(u,v,.895),hero?0:1)
  for(let i=0;i<4;i++){
    const edge=(t,s,d)=>face(i%2?i===1?1:0:t,i%2?t:i===2?1:0,s,d)
    const rim=[[.88,.003],[.91,.025],[.979,.024],[1,.006],[1,-.087]]
    for(let j=0;j<4;j++)panel(grip,[bronze,gold,pale,iron][j],10,1,(u,v)=>edge(u,...rim[j+v]))
    for(let k=0;k<3;k++)detail(grip,pale,...edge((k+.5)/3,.941,.03),.017,.018,.014)
  }
}

function hood(head){
  // A peaked hood wraps around the mask, leaving the face deeply recessed.
  const rows=[
    [-.3,.316,.269,.204],[-.125,.319,.304,.262],[.091,.32,.341,.328],
    [.226,.269,.302,.366],[.331,.158,.238,.351],[.4,.022,.13,.313]
  ]
  panel(head,teal,20,rows.length-1,(u,v,i,j)=>{
    const [y,w,d,lip]=rows[j],a=.73+u*(tau-1.46)
    const point=pow(abs(2*u-1),4)
    return [sin(a)*w,y-.049*cos(a*4)*pow(1-v,3),-d+(d+lip)*pow((cos(a)+1)/1.746,.84)+.037*point-.07*pow(v,3)]
  })
  detail(head,pine,0,.048,-.043,.249,.315,.256,round)
  detail(head,black,0,.032,.153,.224,.285,.169,round)
  for(const side of sides){
    const edge=rows.map(([y,w,d,z],i)=>[side*w*.667,y+.048*(1-i/5)**3,z+.037-.07*(i/5)**3,.015])
    sweep(head,gold,edge)
    sweep(head,sea,[[side*.28,-.183,.05,.058],[side*.29,.017,.002,.044],[side*.232,.231,-.14,.027],[0,.385,-.227,.004]])
    sweep(head,ice,[[side*.045,.028,.319,.009],[side*.104,.049,.311,.024],[side*.156,.081,.281,.003]],5)
    sweep(head,bronze,[[side*.197,-.191,.212,.024],[side*.116,-.04,.295,.021],[0,-.023,.337,.014]])
  }
  shell(head,pine,[[-.282,.22,.21,.059],[-.181,.244,.234,.086],[-.074,.221,.257,.085,-.038]])
  sweep(head,gold,[[0,.397,.315,.019],[0,.407,.078,.017],[0,.361,-.216,.016],[0,.232,-.325,.017],[0,.046,-.36,.012]])
  for(const side of sides){
    sweep(head,sea,[[side*.278,.047,-.161,.016],[side*.18,.16,-.279,.02],[0,.246,-.342,.013]])
    sweep(head,bronze,[[side*.215,-.105,-.244,.012],[side*.14,-.029,-.317,.013],[0,.058,-.357,.016]])
  }
  detail(head,gold,0,.255,-.343,.092,.135,.03)
  detail(head,ice,0,.253,-.37,.052,.076,.028)
  detail(head,gold,0,.323,.363,.063,.091,.043)
}

function antlers(head){
  for(const s of sides){
    const rack=joint(head)
    rack.userData.antler=true
    const tine=(tone,points)=>sweep(rack,tone,points.map(([x,y,z,r])=>[s*x,y,z,r]),7)
    // Taper the main beam and stagger the smaller tines in depth.
    tine(bronze,[[.24,.152,0,.107],[.393,.193,-.045,.108],[.561,.244,-.119,.088],[.738,.36,-.164,.077]])
    tine(gold,[[.54,.24,-.11,.09],[.736,.36,-.164,.076],[.887,.561,-.203,.061],[.934,.76,-.203,.048],[.873,.946,-.168,.027],[.796,1.019,-.116,.004]])
    tine(pale,[[.888,.557,-.197,.055],[1.028,.693,-.247,.046],[1.094,.886,-.308,.027],[1.093,1.067,-.322,.003]])
    tine(gold,[[.415,.199,-.063,.07],[.51,.358,.016,.058],[.523,.564,.014,.032],[.469,.694,.058,.003]])
    tine(pale,[[.657,.294,-.133,.059],[.688,.541,-.065,.036],[.645,.749,.002,.003]])
    tine(pale,[[.746,.359,-.17,.059],[.934,.385,-.215,.04],[1.112,.451,-.315,.021],[1.239,.591,-.399,.003]])
    tine(gold,[[.966,.399,-.23,.029],[1.004,.517,-.242,.003]])
    for(const [x,y,z,r] of [[.333,.175,-.03,.123],[.414,.196,-.059,.11],[.573,.252,-.116,.092]]){
      tine(pale,[[x,y,z,r],[x+.023,y+.01,z,r]])
    }
  }
}
function helm(head,king){
  // Gothic sallet with recessed eyes and a pointed, ventilated bevor.
  const trim=king?gold:bronze,base=king?blue:iron
  shell(head,base,[[-.27,.214,.221],[-.148,.28,.284],[.063,.314,.309],[.188,.311,.305],[.297,.255,.276],[.39,.093,.139],[.399,.005,.005]],16)
  shell(head,black,[[-.065,.31,.334],[.075,.33,.344],[.126,.315,.34]],16)
  // Articulated nape lames close the rear half of the visor.
  for(let j=0;j<2;j++){
    const guard=(u,v)=>{
      const a=1.29+u*(tau-2.58),r=.329+.03*v-.008*j
      return [sin(a)*r,.162-.119*j-.137*v+.058*cos(a),cos(a)*(r+.013)]
    }
    panel(head,j?blue:iron,12,1,(u,v)=>guard(u,.83*v))
    panel(head,trim,12,1,(u,v)=>guard(u,.83+v*.17))
    for(const u of [.22,.5,.78])detail(head,trim,...guard(u,.53),.021,.021,.021)
  }
  for(const s of sides){
    sweep(head,king?'!#ff672b':'!#fbb262',[[s*.036,.017,.36,.018],[s*.121,.038,.341,.035],[s*.209,.079,.293,.007]],5)
    panel(head,base,6,3,(u,v)=>{
      const a=u*1.81
      return [s*(.311-.101*v)*sin(a),-.011+.089*u-.298*v+.072*u*v,(.395-.106*v)*cos(a)-.042*sin(a*2)]
    })
    for(let i=1;i<5;i++){
      const a=i*.233
      sweep(head,coal,[[s*.311*sin(a),-.046+.042*a,.399*cos(a)-.042*sin(a*2),.012],
        [s*.257*sin(a),-.193+.042*a,.341*cos(a)-.042*sin(a*2),.009]],4)
    }
    sweep(head,trim,[[0,.046,.377,.031],[s*.169,.101,.321,.025],[s*.312,.175,.124,.037],[s*.292,.21,-.118,.024]])
    sweep(head,trim,[[0,-.305,.303,.018],[s*.15,-.239,.182,.017],[s*.239,-.173,.051,.015]])
    detail(head,trim,s*.301,.013,.017,.042,.109,.114)
  }
  sweep(head,trim,[[0,-.293,.306,.009],[0,.043,.386,.033],[0,.196,.334,.056],[0,.341,.22,.033],[0,.395,0,.019]],6)
  if(king){
    antlers(head)
    shell(head,wine,[[.197,.291],[.371,.279],[.473,.176],[.492,0]],16)
    shell(head,bronze,[[.127,.321],[.166,.35],[.246,.326],[.31,.338]],16)
    shell(head,pale,[[.235,.343],[.262,.344]],16)
    for(let i=0;i<8;i++){
      const a=i*PI/4
      const spike=joint(head,.302*sin(a),.248,.302*cos(a))
      spike.rotation.y=a
      const top=i%2?.257:.376
      detail(spike,gold,0,.072,.01,.128,top*.74,.071)
      detail(spike,bronze,0,.062,.071,.067,top*.42,.022)
      detail(spike,'!#ff6232',0,.061,.09,.043,.079,.017)
    }
    detail(head,gold,0,.479,0,.094,.078,.111)
  }else{
    shell(head,steel,[[.128,.356,.334],[.189,.321,.32],[.276,.284,.28],[.356,.19,.18],[.394,.042,.044]],14)
    shell(head,gold,[[.123,.352,.342],[.144,.366,.35]],14)
    sweep(head,bronze,[[0,.207,.303,.032],[0,.364,.14,.046],[0,.408,0,.038],[0,.348,-.151,.037],[0,.141,-.3,.032]],6)
    for(let i=-2;i<=2;i++){
      const k=abs(i)*.042
      sweep(head,i%2?wine:red,[[0,.362,.089,.045],[i*.033,.539-k,.018,.061],[i*.043,.556-k,-.234,.072],
        [i*.052,.46-k,-.39,.057],[i*.037,.289-k,-.48,.043],[i*.049,.177-k,-.563,.003]])
    }
  }
}

// Smooth sides with a flattened root and a tapered, swept tip.
const lock=new BufferGeometry()
lock.setAttribute('position',new Float32BufferAttribute([
  0,.72,0, -1,.19,0, 0,.19,-1, 1,.19,0, 0,.19,1, .22,-1.14,0
],3))
lock.setIndex([0,2,1, 0,3,2, 0,4,3, 0,1,4, 5,1,2, 5,2,3, 5,3,4, 5,4,1])
lock.computeVertexNormals()
function stole(body,royal){
  // Grouped tufts follow the collar arc, with longer tips on the shoulders.
  const shades=royal?['#806353','#947866','#b39b80','#d5bf9c']:['#536267','#647576','#83918b','#b8b5a0']
  // One continuous pelt below the tips keeps the neckline closed as the
  // head rotates, without drawing a hidden sphere under every tuft.
  panel(body,shades[0],32,5,(u,v)=>{
    const a=tau*u,r=cos(v*tau)*.105
    return [(.405+r)*sin(a),.56+.076*abs(sin(a))+.11*sin(v*tau),(.38+r)*cos(a)]
  })
  for(const side of sides){
    for(let i=0;i<15;i++){
      const a=.23+i*.195,q=sin(a),t=i*42.45
      const x=side*.411*q,z=.384*cos(a)
      const y=.56+.079*q+.017*sin(t)
      for(let j=0;j<3;j++){
        const d=.078*j
        detail(body,shades[j===0?2+i%2:1+(i+j)%2],x*(1.02+d)+.028*sin(t+j),y+.077-d,z*(1.09+d),
          .083-.012*j,.11+.041*q+.035*cos(t+j),.095-.015*j,lock)
          .rotation.set(-cos(a)*.57,.35*sin(t),side*(.27+.29*q)+.17*sin(t))
      }
    }
  }
}

function cuirass(body,hero,king){
  const fabric=hero?pine:wine
  shell(body,coal,[[-.08,.25,.18],[.21,.232,.19],[.48,.328,.229],[.62,.244,.213]])
  // Curved breastplate, with an embossed center panel and a rolled gold lip.
  panel(body,'#ffffff',12,6,(u,v)=>{
    const x=u*2-1
    return [( .319-.092*v)*x,.61-.41*v+.092*x*x*v,
      (.317+.044*sin(v*PI))*(1-.56*x*x)-.032*v]
  },3)
  for(const s of sides){
    sweep(body,gold,[[0,.201,.29,.019],[s*.193,.258,.193,.02],[s*.269,.311,.063,.015]])
    for(let i=0;i<3;i++){
      const x=s*(.134+i*.132),d=.198-.09*i
      const plate=joint(body,x,.122,d)
      plate.rotation.z=s*(.059+.077*i)
      plate.rotation.y=s*i*.53
      panel(plate,i%2?iron:blue,6,3,(u,v)=>[(u-.5)*.25*(1+v*.16),-.363*v+.067*abs(2*u-1)*v,.04+.043*v-.023*(2*u-1)**2])
      sweep(plate,bronze,[[-.135,-.284,.062],[0,-.36,.085],[.135,-.284,.062]],4)
      detail(plate,gold,0,-.225,.084,.039,.073,.012)
    }
  }
  panel(body,'#ffffff',6,5,(u,v)=>[(u-.5)*(.235+.063*v),.121-.547*v+.088*abs(u*2-1)*v,.269+.069*v],hero?0:1)
  shell(body,hide,[[.087,.327,.289],[.171,.32,.285]])
  for(const y of [.084,.173])shell(body,bronze,[[y,.331,.292],[y+.016,.331,.292]])
  detail(body,gold,0,.136,.303,.109,.077,.03)
  detail(body,coal,0,.136,.322,.061,.042,.019)
  for(const s of sides){
    sweep(body,leather,[[s*.287,.607,.189,.042],[s*.19,.437,.302,.037],[0,.319,.344,.029]])
    detail(body,gold,s*.212,.464,.287,.064,.068,.034)
  }
  detail(body,gold,0,.342,.35,.083,.121,.025)
  detail(body,hero?ice:king?ember:wine,0,.336,.369,.047,.081,.019)
  shell(body,fabric,[[.561,.281,.279],[.617,.334,.294],[.694,.25,.248]])
  if(hero||king)stole(body,king)
}

function pauldron(arm,s,king,hero){
  const w=king?.275:hero?.217:.198
  const trim=king||hero?gold:bronze
  // Each overlapping steel lame covers the upper edge of the next.
  for(let i=0;i<3;i++){
    const r=w*(1-i*.085),y=.021-.092*i
    shell(arm,i===0?blue:iron,[[y-.073,r,r*.93,0,.041],[y+.013,r*.96,r*.87],[y+.116,r*.67,r*.66]],10)
    shell(arm,i===0?trim:bronze,[[y-.078,r*1.01,r*.941,0,.04],[y-.051,r*1.025,r*.95,0,.04]],10)
  }
  panel(arm,'#ffffff',10,6,(u,v)=>{
    const a=(u-.5)*PI,t=(v-.5)*2,k=Math.sqrt(1-.87*t*t)
    return [w*1.09*sin(a)*k+s*.029,.062+w*.74*cos(a)*k,w*.9*t]
  },3)
  for(const d of sides){
    sweep(arm,trim,[[s*.044,.19,d*w*.6,.015],[s*(w+.024),.092,d*w*.49,.022],[s*(w+.033),-.04,d*w*.351,.017]])
  }
  detail(arm,trim,s*(w+.028),.054,0,.044,.104,.108)
  detail(arm,hero?ice:king?ember:wine,s*(w+.061),.058,0,.024,.063,.051)
}

function legArmor(hips,s,width){
  const leg=joint(hips,s*.153*width,0,0),knee=joint(leg,0,-.354),boot=joint(knee,0,-.327)
  shell(leg,coal,[[0,.13,.111],[-.259,.097],[-.372,.095]],9)
  shell(knee,iron,[[.01,.111,.118],[-.147,.111,.133],[-.298,.082,.105]],9)
  shell(knee,bronze,[[-.073,.12,.128],[-.104,.122,.134]],9)
  detail(knee,steel,0,-.039,.115,.112,.149,.055)
  detail(knee,gold,0,-.039,.172,.031,.103,.017)
  shell(boot,hide,[[-.087,.11,.211,.074],[-.027,.121,.209,.084],[.083,.11,.112]],10)
  shell(boot,blue,[[-.076,.123,.121,.191],[-.029,.121,.124,.188],[.035,.09,.064,.131]],10)
  shell(boot,bronze,[[-.066,.123,.122,.194],[-.048,.125,.129,.191]],10)
  return {leg,knee,boot}
}

export function courtRig(scene,kind){
  const hero=kind==='hero',king=kind==='king'
  const root=joint(scene),body=joint(root),head=joint(body,0,.878,.026),hips=joint(root)
  const width=king?1.27:hero?1:1.12
  body.scale.x=width
  // Shoulder spacing, limb lengths and grip origins are the gameplay rig's.
  // Only the mesh profile changes around the joints.
  const {mantle,flap}=cape(body,hero,king)
  cuirass(body,hero,king)
  if(hero)hood(head)
  else helm(head,king)
  const limbs=sides.map(s=>{
    const arm=joint(body,s*.371,.455),elbow=joint(arm,0,-.292),hand=joint(elbow,0,-.294)
    const grip=joint(hand)
    shell(arm,hide,[[.032,.102],[-.278,.092]],8)
    pauldron(arm,s,king,hero)
    shell(elbow,blue,[[.017,.098],[-.068,.127],[-.235,.087]],9)
    for(const [y,r] of [[-.063,.132],[-.218,.101]])shell(elbow,bronze,[[y,r],[y-.028,r]],9)
    detail(elbow,iron,0,-.149,.108,.089,.153,.037)
    detail(elbow,gold,0,-.112,.14,.026,.082,.014)
    detail(hand,hide,0,-.013,0,.109,.119,.11,round)
    for(let i=0;i<3;i++)detail(hand,steel,s*.066,-.07+.041*i,.028,.056,.032,.085)
    if(s<0){
      if(hero)grip.scale.set(1.16,1.15,1)
      sword(grip,hero,king)
    }else if(!king)shield(grip,hero)
    return {s,...legArmor(hips,s,width),arm,elbow,grip}
  })
  return {root,body,head,hips,mantle,flap,limbs}
}
