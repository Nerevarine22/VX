// Inlaid stones are painted into the walkable layer before the sun pass.
// The three crests echo the gate, mountain path and the Stag King's crown.
export function paving(c,stage,rand) {
  const {sin,cos,PI}=Math
  const boss=stage===2
  const sand=boss?['#788281','#78807b','#70767b','#697471','#8e9081']:
    ['#b19a74','#aa946f','#b6a17d','#b7a17a','#c2a682']
  const metal=boss?'#d1b577':'#d1ae68'
  const face=boss?'#707572':'#9b835e'
  const line=boss?'#353d40':'#67593e'
  const pt=(r,a)=>[r*sin(a),-r*cos(a)]
  const path=points=>{
    c.beginPath()
    c.moveTo(...points[0])
    for(const p of points.slice(1))c.lineTo(...p)
    c.closePath()
  }
  const hex=r=>Array.from({length:6},(_,i)=>pt(r,(i+.5)*PI/3))
  function inset(points,tone,trim=1){
    path(points)
    c.lineJoin='round'
    c.strokeStyle=line
    c.lineWidth=trim*2
    c.stroke()
    c.fillStyle=tone
    c.fill()
    c.beginPath()
    c.moveTo(...points[0])
    for(const p of points.slice(1,3))c.lineTo(...p)
    c.strokeStyle='#fff2c263'
    c.lineWidth=trim
    c.stroke()
  }
  const diamond=(x,y,w,h)=>[[x,y-h],[x+w,y],[x,y+h],[x-w,y]]
  function ring(radius,width,count,wear) {
    for(let i=0;i<count;i++){
      const l=i*2*PI/count+.003,r=(i+1)*2*PI/count-.003
      const a=radius+rand()*2,b=radius+width-3*rand()
      if(rand()<wear)continue
      c.globalAlpha=.84-rand()*.23
      inset([pt(a,l),pt(b-4,l),pt(b,l+.012),pt(b,r-.017),pt(b-3,r),pt(a+2,r),pt(a,r-.024)],sand[i%5],1.5)
      if(i%4===0){
        c.save()
        c.rotate((l+r)*.5)
        inset(diamond(0,-.5*(a+b),6,width*.3),metal,1.2)
        c.restore()
      }
    }
  }
  c.save()
  c.translate(768,532)
  c.scale(1,.8)
  if(boss) {
    ring(470,38,72,.06)
    ring(426,39,72,.33)
    ring(302,24,60,.13)
    ring(292,7,32,.19)
    for(let i=0;i<8;i++){
      c.rotate(PI/4)
      c.globalAlpha=.49
      inset([[0,-369],[11,-316],[0,-251],[-11,-316]],face,2)
      inset(diamond(0,-314,7,23),metal,1)
    }
    c.scale(1.35,1.35)
  }
  // Chipped flagstones, six sectors with a narrow brass key.
  c.globalAlpha=.48
  inset(hex(127),line,2)
  for(let i=0;i<6;i++){
    c.rotate(PI/3)
    c.globalAlpha=.79
    const h=125*Math.sqrt(3)/2
    for(const s of [-1,1]){
      c.save()
      c.scale(s,1)
      inset([[1,-h],[58,-h],[62,-h+3],[50,-86],[3,-86],[1,-89]],sand[(i+s+1)%5],1.4)
      c.restore()
    }
    inset([[0,-115],[11,-97],[0,-79],[-11,-97]],face,1.5)
    inset(diamond(0,-97,5,10),metal,.8)
  }
  c.globalAlpha=.64
  inset(hex(95),metal,1.2)
  inset(hex(90),face,1)
  path(hex(79))
  c.lineWidth=1.7
  c.strokeStyle=metal
  c.stroke()
  if(stage===0) {
    const wall=[[-41,-33],[-25,-33],[-25,-20],[-11,-20],[-11,-42],[11,-42],
      [11,-20],[25,-20],[25,-33],[41,-33],[41,0],[32,9],[32,30],[0,49],
      [-32,30],[-32,9],[-41,0]]
    inset(wall,'#e0c590',2.7)
    inset([[0,-6],[10,1],[10,27],[0,33],[-10,27],[-10,1]],face,2.2)
  } else if(stage===1) {
    for(let i=0;i<8;i++){
      c.rotate(PI/4)
      inset([[0,i%2?-61:-39],[10,-10],[0,0],[-10,-10]],metal,1.6)
    }
    inset(diamond(0,0,13,13),face,2.3)
  } else {
    for(const d of [-1,1]){
      c.save()
      c.scale(d,1)
      inset([[10,6],[11,-9],[29,-19],[30,-39],[35,-22],[46,-31],[53,-50],
        [53,-25],[38,-11],[57,-17],[49,-8],[21,0]],'#d0ba8f',1.6)
      inset([[4,52],[9,16],[34,5],[21,24]],metal,1.3)
      c.restore()
    }
    inset(diamond(0,-21,9,21),metal,1.5)
  }
  c.restore()
}
