import { bladeSprites, shadow, sprites } from './art.ts'
import { GATE, warded } from './combat.ts'
import type { BladePose, Combat, Point, Warning } from './combat.ts'
import rects from './art/rects.json'
import bladeRects from './art/stag-rects.json'
import { anchor, pose, stagFrames } from './poses.ts'
import type { Role } from './poses.ts'
import { braziers, channel, standards } from './field.ts'

type Pen = CanvasRenderingContext2D
const TAU = Math.PI*2
const teal = '#63ffe1'
const flame = '#ff754a'
function ellipse(c: Pen,x:number,y:number,rx:number,ry:number,fill:string) {
  c.beginPath()
  c.ellipse(x,y,rx,ry,0,0,TAU)
  c.fillStyle = fill
  c.fill()
}

// Reuse small textures instead of filtering a live canvas and rasterizing
// dozens of radial gradients every frame (notably during hit feedback).
const glows = new Map<string,HTMLCanvasElement>()
function light(c: Pen, x:number, y:number, r:number, color:string) {
  let texture=glows.get(color)
  if (!texture) {
    texture=document.createElement('canvas')
    texture.width=texture.height=144
    const ctx=texture.getContext('2d')!
    const grad=ctx.createRadialGradient(72,72,0,72,72,72)
    grad.addColorStop(0,color)
    grad.addColorStop(1,color.slice(0,7)+'00')
    ctx.fillStyle=grad
    ctx.fillRect(0,0,144,144)
    glows.set(color,texture)
  }
  c.drawImage(texture,x-r,y-r,2*r,2*r)
}

// Cloth, sparks and current move independently of the cached landscape.
function outdoors(c:Pen,s:Combat,reduced:boolean) {
  const t=reduced?0:s.seconds
  c.save()
  for(const [x,y] of standards[s.room]) {
    const wave=t*3.8+x
    const color=s.phase==='exit'?'#027c73':'#aa301d'
    const point=(u:number,v:number)=>{
      const rise=u*(5*Math.sin(wave-5*u)+4)
      return [x+3+u*64-14*Math.max(0,1-Math.abs(v-.5)*2)*u**7,
        y-77+v*35+rise] as const
    }
    const strip=(left:number,right:number,top:number,bottom:number,dye:string)=>{
      c.beginPath()
      c.moveTo(...point(left,top))
      c.lineTo(...point(right,top))
      c.lineTo(...point(right,bottom))
      c.lineTo(...point(left,bottom))
      c.fillStyle=dye
      c.fill()
    }
    for(let i=0;i<10;i++){
      const u=i/10
      strip(u,u+.113,0,1,'#ffc56d')
      strip(u,u+.113,.072,.928,color)
      c.globalAlpha=.28+.22*Math.sin(5*u-wave)
      strip(u,u+.113,0,1,'#4d1520')
      c.globalAlpha=1
    }
    c.save()
    c.translate(...point(.31,.5))
    c.rotate(Math.PI/4)
    c.fillStyle='#ffe4aa'
    c.fillRect(-6,-6,12,12)
    c.fillStyle=color
    c.fillRect(-3,-3,6,6)
    c.restore()
  }
  if(s.room===2)for(const {x,y,scale} of braziers){
    const cy=y-104*scale
    light(c,x,cy,69,'#ff762180')
    for(let j=0;j<8;j++) {
      const f=(j/8+t*(.74+j*.066))%1
      const dx=Math.sin(4*t+j*61+x)*10+6*f
      ellipse(c,x+dx,cy-38*f,9*(1-f),14*(1-f),j%3?'#ff9232':'#ffd464')
    }
    ellipse(c,x,cy-4,10,8,'#fff18f')
  }
  if(!reduced) {
    for(let i=0;i<49;i++) {
      const y=i*20.8+11*Math.sin(t*.7+i*11)
      if(s.room===0 && Math.abs(y-528)<53 || s.room===1 && Math.abs(y-294)<67) continue
      const x=channel(s.room,y)+Math.sin(i*119)*39
      c.fillStyle='rgba(217,255,245,'+(.32+.29*Math.sin(t*2+i*39))+')'
      c.fillRect(x,y,6+8*Math.cos(i+t),1.9)
    }
    for(let i=0;i<25;i++){
      const x=(i*383+t*(34+i%4*12))%1656-60
      const y=36+i*41+17*Math.sin(t+i*7)
      c.save()
      c.translate(x,y)
      c.rotate(t*2+i)
      ellipse(c,0,0,4.5,1.7+.8*Math.cos(i+t*5),i%2?'#ffcf61aa':'#fff2b5bd')
      c.restore()
    }
  }
  c.restore()
}

// Render precisely the same shapes (in world units) used by inZone.
function warning(c: Pen, a: Warning, burst = false) {
  const f = 1-a.left/a.duration
  c.save()
  c.translate(a.x,a.y)
  if(a.floor)c.scale(1,.8)
  c.rotate(a.angle)
  if(a.floor&&a.shape==='ray'){
    const h=a.half,r=a.radius,bow=a.floor==='bow',spear=a.floor==='spear'
    const lane=(inset:number)=>{
      c.beginPath()
      c.roundRect(spear?inset:inset-h,inset-h,r+(spear?0:2*h)-inset*2,2*(h-inset),spear?0:h-inset)
    }
    lane(0)
    c.fillStyle=bow?'#a1241829':'#b7151282'
    c.fill()
    c.strokeStyle=a.locked?'#fff4bb':'#ff8639'
    if(bow)c.setLineDash([14,11])
    c.lineWidth=4
    c.stroke()
    if(a.locked&&!bow){lane(7); c.lineWidth=2; c.stroke()}
    c.beginPath()
    c.strokeStyle='#fff5c8'
    if(bow){c.moveTo(0,0);c.lineTo(r,0)}
    else for(let x=0;x<r;x+=73){
      const head=x+(f*90)%73
      if(head>r)break
      c.moveTo(head-h*.39,-h*.55);c.lineTo(head,0);c.lineTo(head-h*.39,h*.55)
    }
    c.lineWidth=4
    c.stroke()
  } else if (a.shape === 'ray') {
    c.fillStyle = '#b3181363'
    c.fillRect(0,-13,a.radius,26)
    c.fillStyle = '#bc321f'
    c.fillRect(0,-1.5,a.radius,3)
    c.fillStyle = '#ffe2b8'
    c.fillRect(0,-2,a.radius*f,4)
    for (let i=0;i<10;i++) {
      const x = ((i+f)*101)%a.radius
      c.beginPath(); c.moveTo(x,-7); c.lineTo(x+9,0); c.lineTo(x,7)
      c.lineWidth=2; c.strokeStyle='#fff3d8'; c.stroke()
    }
  } else {
    const circle = a.shape === 'circle'
    const half = circle ? Math.PI : a.half
    const arc = (radius:number) => {
      c.beginPath()
      if (!circle) c.moveTo(0,0)
      c.arc(0,0,radius,-half,half)
      c.closePath()
    }
    arc(a.radius)
    const signal=a.label==='Signal burst'
    c.fillStyle = burst ? '#ffbb7ba6' : signal ? '#79399892' : '#af20166b'
    c.fill()
    c.lineWidth=7
    c.strokeStyle=signal?'#471f63':'#952419'
    c.stroke()
    c.lineWidth = 3.5
    c.strokeStyle = a.locked?'#fff5c8':signal ? '#f5b3ff' : '#ff9560'
    c.stroke()
    c.save()
    c.clip()
    c.lineWidth = 1.3; c.strokeStyle = '#ffb27d45'
    c.beginPath()
    for (let i=-a.radius*2;i<a.radius*2;i+=22) {
      c.moveTo(i-a.radius,-a.radius); c.lineTo(i+a.radius,a.radius)
    }
    c.stroke()
    c.restore()
    arc(a.radius*f)
    c.fillStyle = signal ? '#bf63ed59' : '#ff684738'
    c.fill()
    c.strokeStyle = signal?'#f6d4ff':'#ffcc99'
    c.lineWidth = 2.6
    c.stroke()
    c.lineWidth = 2
    c.strokeStyle = signal?'#f5c6ff':'#ffe7ad'
    c.beginPath(); c.arc(0,0,a.radius-11,-half,half); c.stroke()
    const n = circle ? 12 : 6
    for (let i=0;i<n;i++) {
      c.save()
      c.rotate(-half+(i+.5)*2*half/n)
      c.translate(a.radius-11,0); c.rotate(Math.PI/4)
      c.fillStyle = '#ffc693'; c.fillRect(-3.6,-3.6,7.2,7.2)
      c.restore()
    }
  }
  c.restore()
}

function ring(c:Pen, p:Point, r:number, color:string) {
  c.beginPath(); c.ellipse(p.x,p.y,r,r*.59,0,0,TAU)
  c.strokeStyle='#0e2428a6'; c.lineWidth=6; c.stroke()
  c.strokeStyle=color; c.lineWidth=2.8; c.stroke()
}

// Only the current animation frame needs a tinted copy on impact.
const flash=document.createElement('canvas')
flash.width=flash.height=272
const fx=flash.getContext('2d')!

function figure(c:Pen,p:Point,kind:Role,bearing:number,stride:number,hit:number,
                wind:number,release:number,dash:number,t:number,reduced:boolean,blade?:BladePose) {
  const hero=kind==='hero',king=kind==='king'
  const gear=blade?.gear??'hero'
  const art=bladeRects[gear]
  const size=blade?art.span*(hero?52:king?63:40):king?324:hero?216:kind==='guard'?182:190
  const sample=pose(p,kind,bearing,stride,t,wind,release,dash,reduced)
  const {moving,cycle,travel}=sample
  let {frame,row}=sample
  if(blade){
    row=(Math.round((Math.PI/2-bearing)*4/Math.PI)+8)%8
    if(frame>=17)frame-=16
    if(hero&&blade.bash)frame=30
    else if(hero&&blade.block)frame=29
    else if(hero&&blade.channel)frame=stagFrames.channel
    else if(hero&&dash>0&&!reduced)frame=stagFrames.dash+(dash>.15?0:dash>.08?1:2)
    else if(hero&&blade.counter&&(wind||release))frame=stagFrames.counter+(wind?0:release>.79?1:2)
    else if(king&&blade.charge)frame=blade.rush?stagFrames.rush:stagFrames.brace
    else if(king&&(blade.deflect??0)>.25)frame=stagFrames.deflect
    else if(king&&blade.slam&&(wind||release))frame=stagFrames.slam+(wind?wind<.37?0:1:release>.55?2:3)
    else if(hero&&blade.chain){
      const {beat,phase}=blade.chain
      frame=17+(beat-1)*4+(phase<.83?0:phase<1.15?1:phase<1.6?2:3)
    }
  }
  const foot=p.y+(blade?0:king?28:16)
  const radius=king?68:hero?41:34
  c.save()
  c.translate(p.x,foot)
  const sprite=blade?bladeSprites[gear]:sprites[kind],sheet=blade?art:rects[kind]
  const [x,y,w,h,l,top]=sheet.frames[row*sheet.columns+frame]
  const scale=size/sheet.size
  if(blade?.tip&&(hero?blade.channel:blade.glint)){
    const [tx,ty]=art.tips[hero?row:2*row+Number(frame!==0)]
    blade.tip.x=p.x+tx*scale
    blade.tip.y=foot+ty*scale
  }
  const left=scale*l-size/2,dy=scale*top-size*(blade?art.anchor:anchor)
  if(!blade&&shadow.naturalWidth && sprite?.naturalWidth){
    const ratio=shadow.naturalWidth/sprite.naturalWidth
    c.save()
    c.globalAlpha*=.42
    c.transform(.94,0,-.845,-.418,0,-4)
    c.drawImage(shadow,x*ratio,rects[kind].shadowY+y*ratio,w*ratio,h*ratio,left,dy,w*scale,h*scale)
    c.restore()
  }
  ellipse(c,0,-4,radius*.91,radius*.445,'#12162383')
  ellipse(c,0,-3,radius*.64,radius*.265,'#10111e7c')
  if (hero || king) {
    ellipse(c,0,-5,radius,radius*.59,hero?'#00595654':'#691e1180')
    ring(c,{x:0,y:-5},radius,hero?'#78f9d7':'#ff8252')
    if(hero){
      c.save()
      c.translate(0,-5)
      c.scale(1,.59)
      for(let i=0;i<4;i++){
        c.rotate(Math.PI*.5)
        c.beginPath()
        c.arc(0,0,radius+6,.19,1.38)
        c.strokeStyle='#94ffedb0'
        c.lineWidth=2.3
        c.stroke()
        c.save()
        c.translate(radius+5,0)
        c.rotate(Math.PI/4)
        c.fillStyle='#c8fff5'
        c.fillRect(-3,-3,6,6)
        c.restore()
      }
      c.restore()
    }
  }
  if (moving && !reduced) {
    for(let i=0;i<4;i++){
      const age=(cycle*2+i*.28)%1
      const d=age*radius*1.3+10
      const x=-Math.cos(travel)*d+Math.sin(travel)*(i-1.5)*8
      const y=-Math.sin(travel)*d-15*age
      ellipse(c,x,y,3+age*7,2+age*6,'rgba(249,221,162,'+(.56*(1-age))+')')
    }
  }
  const kick=reduced?0:Math.sin(Math.PI*Math.max(0,(release-.48)/.52))*(king?15:7)
  const idle=reduced || moving || wind || dash ? 0 : Math.sin(t*3.35+p.x)*1.6
  c.translate(Math.cos(bearing)*kick,Math.sin(bearing)*kick-idle)
  if (sprite?.naturalWidth) {
    if(hit>0 && !reduced) {
      fx.clearRect(0,0,w,h)
      fx.drawImage(sprite,x,y,w,h,0,0,w,h)
      fx.globalCompositeOperation='source-atop'
      fx.fillStyle='#fff9d8a8'
      fx.fillRect(0,0,w,h)
      fx.globalCompositeOperation='source-over'
      c.drawImage(flash,0,0,w,h,left,dy,w*scale,h*scale)
    } else c.drawImage(sprite,x,y,w,h,left,dy,w*scale,h*scale)
  } else ellipse(c,0,-size*.25,size*.16,size*.21,hero?teal:flame)
  if(hero && release>.66 && !reduced) {
    light(c,Math.cos(bearing)*43,-48+Math.sin(bearing)*36,52,'#49ffe7bd')
  }
  c.restore()
}

function sparks(c: Pen, p:Point, age:number, color:string, size:number) {
  const f = age/.62
  c.save()
  c.globalAlpha=1-f
  for (let i=0;i<13;i++) {
    const r = size*(1-(1-f)**3)*(.5+(i%4)*.21)
    const a = i*2.409
    const x = p.x+Math.cos(a)*r, y = p.y-31+Math.sin(a)*r+32*f*f
    c.strokeStyle = i%2 ? '#ffecd3' : color
    c.lineWidth = 1+3*(1-f)
    c.beginPath(); c.moveTo(x,y); c.lineTo(x+Math.cos(a)*9,y+Math.sin(a)*9); c.stroke()
  }
  c.restore()
}

// Follow the bolt's actual bearing and leading edge. The long, tapered
// wake sits behind the collision point so the tip remains easy to dodge.
function projectile(c:Pen,b:Combat['bolts'][number],t:number,reduced:boolean) {
  c.save()
  c.translate(b.x,b.y-16)
  c.rotate(b.direction)
  const ember=b.hostile
  light(c,-6,0,ember?44:51,ember?'#ff570abd':'#08f4daad')
  c.beginPath()
  c.moveTo(-71,0)
  c.quadraticCurveTo(-36,-3,-11,-10)
  c.lineTo(ember?12:8,0)
  c.lineTo(-11,10)
  c.quadraticCurveTo(-36,3,-71,0)
  c.fillStyle=ember?'#de3b15':'#009b9e'
  c.fill()
  if (ember) {
    c.beginPath()
    c.moveTo(-42,0); c.lineTo(4,0)
    c.strokeStyle='#ffeb98'
    c.lineWidth=3
    c.stroke()
    c.beginPath()
    c.moveTo(12,0); c.lineTo(-10,-8); c.lineTo(-4,0); c.lineTo(-10,8)
    c.fillStyle='#fff4ce'
    c.fill()
  } else {
    ellipse(c,-3,0,13,9,'#4effee')
    ellipse(c,-1,0,9,6,'#eeffff')
    for (let i=0;i<2;i++) {
      const d=(i?1:-1)*Math.sin(t*21)
      c.beginPath()
      c.moveTo(-59,0)
      c.bezierCurveTo(-50,11*d,-27,-15*d,-7,-4*d)
      c.lineWidth=2
      c.strokeStyle='#d3fff5'
      c.stroke()
    }
  }
  if (!reduced) for(let i=0;i<7;i++){
    const f=(t*3+i*.17)%1
    ellipse(c,-10-68*f,(6+f*8)*Math.sin(i*7+t*11),2.1-f,1.9-f,ember?'#ffbe50':teal)
  }
  c.restore()
}

function impact(c:Pen,a:Warning,age:number) {
  const f=age/.35
  c.save()
  c.translate(a.x,a.y)
  c.rotate(a.angle)
  if(a.shape==='sector'){
    const r=Math.min(a.radius*.95,254)
    // The cutting edge crosses the sector as the attack releases.
    const end=a.half*Math.min(1,f*4-1)
    const start=Math.max(-a.half,end-a.half*1.43)
    c.beginPath()
    c.arc(0,0,r,start,end)
    c.arc(0,0,r-9-12*f,end,start,true)
    c.closePath()
    c.fillStyle='#ff9d4f'
    c.fill()
    c.beginPath()
    c.arc(0,0,r,start,end)
    c.strokeStyle='#fff5ce'
    c.lineWidth=5
    c.stroke()
  } else {
    const magic=a.label==='Signal burst'
    light(c,0,0,a.radius,magic?'#ee90ffbf':'#ff913bab')
    c.beginPath()
    c.arc(0,0,a.radius*(.35+.65*Math.sqrt(f)),0,TAU)
    c.lineWidth=8*(1-f)
    c.strokeStyle=magic?'#f7bcff':'#ffecad'
    c.stroke()
  }
  c.restore()
}

function ward(c:Pen,x:number,y:number,t:number){
  c.save()
  c.translate(x,y-53)
  ellipse(c,0,0,116,116,'#ffc25e17')
  c.beginPath()
  c.arc(0,0,116,0,TAU)
  c.strokeStyle='#ffda9285'
  c.lineWidth=2
  c.stroke()
  c.rotate(.32*t)
  for(let i=0;i<6;i++){
    c.rotate(TAU/6)
    c.beginPath()
    c.arc(0,0,112,.09,.96)
    c.lineWidth=3.5
    c.strokeStyle='#ffdf92'
    c.stroke()
    c.beginPath()
    c.moveTo(103,0); c.lineTo(113,-6); c.lineTo(123,0); c.lineTo(113,6)
    c.closePath()
    c.fillStyle='#ffd36d'
    c.fill()
    ellipse(c,113,0,3,3,'#fff9d7')
  }
  c.restore()
}

export function draw(c: Pen, s: Combat, pointer: Point, reduced: boolean, reticle:'idle'|'aim'|'mouse'='mouse', live=false) {
  c.clearRect(0,0,1536,1024)
  if(!live&&!s.blade)outdoors(c,s,reduced)
  const t = reduced ? 0 : s.seconds
  if (s.phase === 'exit') {
    ellipse(c,GATE.x,GATE.y,97,58,'#07473dc2')
    light(c,GATE.x,GATE.y,151,'#41ffc473')
    ring(c,GATE,97,teal)
    ring(c,GATE,75+Math.sin(t*4)*9,'#b6ffec')
    for (let j=0;j<3;j++) {
      const y = 215+j*19+Math.sin(4*t)*7
      c.lineWidth=5; c.strokeStyle='#d3ffed'
      c.beginPath(); c.moveTo(743,y); c.lineTo(768,y-13); c.lineTo(793,y); c.stroke()
    }
  }
  c.save()
  c.beginPath()
  if (s.room === 2) c.ellipse(768,538,s.blade?450:495,s.blade?360:422,0,0,TAU)
  else if (s.room === 0) c.rect(249,181,1038,669)
  else {
    c.moveTo(518,166); c.lineTo(1018,166); c.lineTo(1296,938); c.lineTo(240,938)
    c.closePath()
  }
  c.clip()
  if(!live){
    for (const marker of s.signal) warning(c,marker)
    for (const e of s.enemies) for (const a of e.windup) warning(c,a)
  }
  for (const fx of s.fx) {
    if (fx.kind === 'blast' && fx.age < .35) {
      c.globalAlpha = 1-fx.age/.35
      if(!live)warning(c,fx.area!,true)
      if(!reduced)impact(c,fx.area!,fx.age)
      c.globalAlpha = 1
    }
    if (!live && fx.kind === 'dash' && fx.age < .36 && !reduced) {
      c.globalAlpha = 1-fx.age/.36
      light(c,fx.x,fx.y-19,45,'#6ffff481')
      c.globalAlpha = 1
    }
  }
  c.restore()
  if(!live)drawSprites(c,s,reduced,t)
  if(reticle!=='idle') {
    c.save(); c.translate(s.player.x,s.player.y-13)
    c.rotate(s.blade?Math.atan2(.8*Math.sin(s.face),Math.cos(s.face)):s.face)
    c.translate(41*Math.max(0,-Math.sin(s.face))**3,0)
    c.fillStyle = teal; c.beginPath(); c.moveTo(78,0); c.lineTo(62,-7); c.lineTo(65,0); c.lineTo(62,7); c.closePath()
    c.strokeStyle='#122f31'; c.lineWidth=3; c.stroke(); c.fill()
    c.restore()
  }
  for (const b of s.bolts) if(!live||b.hostile)projectile(c,b,t,reduced)
  for (const fx of s.fx) {
    if (fx.kind === 'dash' || fx.kind === 'blast') continue
    if (!live && !reduced) sparks(c,fx,fx.age,fx.kind === 'spark' ? teal : flame,fx.kind === 'death' ? 91 : 47)
    if (fx.kind === 'wound' || fx.kind === 'block') {
      c.save()
      c.textAlign='center'; c.font='bold 28px Inter'
      c.globalAlpha=Math.min(1,(.62-fx.age)*4); c.fillStyle='#fff1d9'
      c.shadowColor='#360800'; c.shadowBlur=7
      c.fillText(fx.kind === 'block' ? 'Warded' : '−'+fx.amount,fx.x,fx.y-93-fx.age*82)
      c.restore()
    }
  }
  if (s.flash > 0 && !reduced) {
    c.strokeStyle='rgba(240,60,28,'+s.flash*2+')'
    c.lineWidth=36; c.strokeRect(0,0,1536,1024)
  }
  // A reticle remains legible over the floor, bosses and every warning color.
  if (reticle==='idle') return
  c.save()
  if (reticle==='aim') {
    c.beginPath()
    c.moveTo(s.player.x,s.player.y-10)
    c.lineTo(pointer.x,pointer.y)
    c.setLineDash([8,12])
    c.lineWidth=3
    c.strokeStyle='#a0ffe0a6'
    c.stroke()
    c.setLineDash([])
  }
  c.translate(pointer.x,pointer.y)
  if (reticle==='aim') c.scale(1.8,1.8)
  c.beginPath(); c.arc(0,0,13,0,TAU)
  c.lineWidth=5; c.strokeStyle='#152728'; c.stroke()
  c.lineWidth=2; c.strokeStyle='#bcfff3'; c.stroke()
  for (let i=0;i<4;i++) { c.rotate(Math.PI/2); c.fillStyle='#152728'; c.fillRect(-2,9,4,13); c.fillStyle=teal; c.fillRect(-1,10,2,11) }
  ellipse(c,0,0,2,2,teal)
  c.restore()
}

function drawSprites(c:Pen,s:Combat,reduced:boolean,t:number){
  const faces = [
    ...s.enemies.map(e => ({ y:e.y, paint() {
      if (e.bonus) ring(c,{x:e.x,y:e.y+7},40,e.bonus==='Momentum'?'#92baff':e.bonus==='Reach'?'#92efd7':'#ffb28c')
      const f = e.spawned===0 || reduced ? 1 : Math.min(1,(s.roomTime-e.spawned)*6)
      c.globalAlpha = f
      const tell=e.windup[0]
      const wind=tell?Math.max(.001,1-tell.left/tell.duration):0
      figure(c,e,e.kind,e.direction,e.stride,e.flash,wind,e.recoil/.28,0,t,reduced,e.pose)
      c.globalAlpha = 1
      if(e.kind==='king' && warded(s))ward(c,e.x,e.y,t)
    }})),
    {y:s.player.y,paint() {
      if (s.invulnerable>0 && !s.flash && !reduced) c.globalAlpha=.67
      figure(c,s.player,'hero',s.dashTime?s.dashAngle:s.face,s.stride,s.flash,s.blade?.wind??0,s.cast/.55,s.dashTime,t,reduced,s.blade)
      c.globalAlpha=1
    }},
  ]
  faces.sort((a,b) => a.y-b.y).forEach(f => f.paint())
}
