import { sprites } from './art.ts'
import { GATE, warded } from './combat.ts'
import type { Combat, Point, Warning, EnemyKind } from './combat.ts'

type Pen = CanvasRenderingContext2D
const TAU = Math.PI*2
const teal = '#63ffe1'
const flame = '#ff754a'
const candles = [
  [[188,354],[1348,354],[158,637],[1377,637],[600,84],[937,84]],
  [[464,200],[1072,200],[414,317],[1122,317],[351,470],[1183,470],[275,679],[1258,679]],
  [[425,201],[1108,201],[232,520],[1301,520],[380,851],[1154,851]],
]
const frames = {
  hero:[0,0,627,627, .40], guard:[628,0,625,627, .49],
  archer:[0,630,584,624, .44], king:[586,627,668,627, .45],
}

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

type Texture=HTMLCanvasElement|ImageBitmap
const atlas=new Map<string,Texture>()

// Resize off the main thread when supported. Use the small result again for
// hit feedback so no full-resolution image is resampled inside a raid.
async function resizeSprite(x:number,y:number,w:number,h:number,width:number,height:number):Promise<Texture> {
  if (typeof createImageBitmap==='function') {
    try {
      return await createImageBitmap(sprites,x,y,w,h,{resizeWidth:width,resizeHeight:height,resizeQuality:'high'})
    } catch { /* Support browsers without bitmap crop and resize. */ }
  }
  const sprite=document.createElement('canvas')
  sprite.width=width
  sprite.height=height
  sprite.getContext('2d')!.drawImage(sprites,x,y,w,h,0,0,width,height)
  return sprite
}

export async function warmSprites() {
  if (!sprites.naturalWidth) return
  await Promise.all(Object.entries(frames).map(async ([kind,[x,y,w,h]])=>{
    const width=kind==='king'?400:224
    const height=Math.round(width*h/w)
    const sprite=await resizeSprite(x,y,w,h,width,height)
    atlas.set(kind,sprite)
    const flash=document.createElement('canvas')
    flash.width=width
    flash.height=height
    const pen=flash.getContext('2d')!
    pen.drawImage(sprite,0,0,width,height)
    pen.globalCompositeOperation='source-atop'
    pen.fillStyle='#fff7cf88'
    pen.fillRect(0,0,width,height)
    atlas.set(kind+'-hit',flash)
  }))
}

function torchlight(c: Pen, s: Combat, reduced:boolean) {
  const t = reduced ? 0 : s.seconds
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (const [x,y] of candles[s.room]) {
    const flicker = .87 + Math.sin(9*t+x)*.12 + Math.sin(21*t+y)*.065
    light(c,x,y,125*flicker,'#ff691529')
    light(c,x,y-5,46*flicker,'#ff911b5c')
    for (let j=0;j<7;j++) {
      const f = (j/7+t*(.44 + j*.02))%1
      const offset = Math.sin(x+j*61+f*4)*(8+f*20)
      ellipse(c,x+offset,y-80*f,1.5*(1-f)+.4,2*(1-f)+.6,'#ffc05c')
    }
  }
  c.restore()
}

// Render precisely the same shapes (in world units) used by inZone.
function warning(c: Pen, a: Warning, burst = false) {
  const f = 1-a.left/a.duration
  c.save()
  c.translate(a.x,a.y)
  c.rotate(a.angle)
  if (a.shape === 'ray') {
    c.fillStyle = '#ff523233'
    c.fillRect(0,-13,a.radius,26)
    c.fillStyle = '#ff875e'
    c.fillRect(0,-1.5,a.radius,3)
    c.fillStyle = '#ffe2b8'
    c.fillRect(0,-2,a.radius*f,4)
    for (let i=0;i<10;i++) {
      const x = ((i+f)*101)%a.radius
      c.beginPath(); c.moveTo(x,-7); c.lineTo(x+9,0); c.lineTo(x,7)
      c.lineWidth=2; c.strokeStyle='#ffb786'; c.stroke()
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
    c.fillStyle = burst ? '#ffbb7ba6' : signal ? '#b649dd78' : '#c92d2759'
    c.fill()
    c.lineWidth = 3.5
    c.strokeStyle = signal ? '#f5b3ff' : '#ff7d59'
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
    c.fillStyle = '#ff684738'
    c.fill()
    c.strokeStyle = '#ffcc99'
    c.lineWidth = 2.6
    c.stroke()
    c.lineWidth = 2
    c.strokeStyle = '#ff9978'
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
  c.strokeStyle=color; c.lineWidth=2.8; c.stroke()
}

function figure(c: Pen, p: Point, kind: EnemyKind|'hero', bearing: number, stride:number,
  hit:number, action:number, t:number, reduced:boolean) {
  const king = kind === 'king', hero = kind === 'hero'
  const size = king ? 217 : hero ? 121 : kind === 'guard' ? 108 : 103
  const [,,w,h,anchor] = frames[kind]
  const walking = reduced ? 0 : Math.abs(Math.sin(stride))
  const kick = reduced ? 0 : Math.sin(Math.PI*action)*(king ? 23 : 11)
  const foot = p.y + size*.16
  ellipse(c,p.x,foot-8,size*.38,size*.13,'#0408126e')
  ellipse(c,p.x,foot-8,size*.26,size*.085,'#02050abf')
  if (hero || king) {
    light(c,p.x,p.y-18,size*.89,hero?'#27f6d43c':'#f342142d')
    ring(c,{x:p.x,y:foot-7},size*.38,hero?'#78f9d7':'#ff7856')
  }
  c.save()
  const hop = 5*walking + (reduced ? 0 : 1.7*Math.sin(3*t+p.x))
  c.translate(p.x + Math.cos(bearing)*kick, foot-hop + Math.sin(bearing)*kick)
  if (Math.cos(bearing) > 0) c.scale(-1,1)
  const sprite=atlas.get(kind+(hit>0?'-hit':''))
  if (sprite) c.drawImage(sprite,-anchor*size,-size*h/w,size,size*h/w)
  else ellipse(c,0,-size*.37,size*.34,size*.38,hero?teal:flame)
  if (hero) light(c,-size*.23,-size*.71,34,'#41ffc985')
  if (king) {
    light(c,-size*.34,-size*.39,43,'#ff831565')
    light(c,size*.24,-size*.4,43,'#ff831565')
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

export function draw(c: Pen, s: Combat, pointer: Point, reduced: boolean, reticle:'idle'|'aim'|'mouse'='mouse') {
  c.clearRect(0,0,1536,1024)
  torchlight(c,s,reduced)
  const t = reduced ? 0 : s.seconds
  if (s.phase === 'exit') {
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
  if (s.room === 2) c.ellipse(768,538,495,422,0,0,TAU)
  else if (s.room === 0) c.rect(249,181,1038,669)
  else {
    c.moveTo(518,166); c.lineTo(1018,166); c.lineTo(1325,1024); c.lineTo(211,1024)
    c.closePath()
  }
  c.clip()
  for (const marker of s.signal) warning(c,marker)
  for (const e of s.enemies) for (const a of e.windup) warning(c,a)
  for (const fx of s.fx) {
    if (fx.kind === 'blast' && fx.age < .35) {
      c.globalAlpha = 1-fx.age/.35
      warning(c,fx.area!,true)
      c.globalAlpha = 1
    }
    if (fx.kind === 'dash' && fx.age < .36 && !reduced) {
      c.globalAlpha = 1-fx.age/.36
      light(c,fx.x,fx.y-19,45,'#6ffff481')
      c.globalAlpha = 1
    }
  }
  c.restore()
  const faces = [
    ...s.enemies.map(e => ({ y:e.y, paint() {
      if (e.bonus) ring(c,{x:e.x,y:e.y+7},40,e.bonus==='Momentum'?'#92baff':e.bonus==='Reach'?'#92efd7':'#ffb28c')
      const f = reticle!=='mouse' && e.spawned===0 ? 1 : Math.min(1,(s.roomTime-e.spawned)*3.5)
      c.globalAlpha = f
      figure(c,e,e.kind,e.direction,e.stride,e.flash,e.recoil/.28,t,reduced)
      c.globalAlpha = 1
      if (e.kind === 'king' && warded(s)) {
        c.lineWidth = 4; c.strokeStyle = '#ffcf97'; c.fillStyle = '#ff974523'
        c.beginPath(); c.arc(e.x,e.y-60,114,0,TAU); c.fill(); c.stroke()
      }
    }})),
    {y:s.player.y,paint() {
      if (s.invulnerable>0 && !s.flash && !reduced) c.globalAlpha=.67
      figure(c,s.player,'hero',s.face,s.stride,s.flash,Math.max(0,(s.cast-.31)/.24),t,reduced)
      c.globalAlpha=1
      c.save(); c.translate(s.player.x,s.player.y-13); c.rotate(s.face)
      c.fillStyle = teal; c.beginPath(); c.moveTo(82,0); c.lineTo(66,-7); c.lineTo(69,0); c.lineTo(66,7); c.fill()
      c.restore()
    }},
  ]
  faces.sort((a,b) => a.y-b.y).forEach(f => f.paint())
  for (const b of s.bolts) {
    c.save()
    c.translate(b.x,b.y-18); c.rotate(b.direction)
    const tint = b.hostile ? flame : teal
    light(c,0,0,42,tint+'9c')
    c.fillStyle=tint
    c.beginPath(); c.moveTo(-62,0); c.lineTo(0,-10); c.lineTo(9,0); c.lineTo(0,10); c.fill()
    ellipse(c,0,0,10,10,tint)
    ellipse(c,0,0,8,5,'#fffbe9')
    if (!reduced) for (let i=1; i<7; i++) ellipse(c,-9*i,8*Math.sin(t*15+i*7),2,2,tint)
    c.restore()
  }
  for (const fx of s.fx) {
    if (fx.kind === 'dash' || fx.kind === 'blast') continue
    if (!reduced) sparks(c,fx,fx.age,fx.kind === 'spark' ? teal : flame,fx.kind === 'death' ? 91 : 47)
    if (fx.kind === 'wound' || fx.kind === 'block') {
      c.save()
      c.textAlign='center'; c.font='bold 28px Inter'
      c.globalAlpha=Math.min(1,(.62-fx.age)*4); c.fillStyle='#fff1d9'
      c.shadowColor='#360800'; c.shadowBlur=7
      c.fillText(fx.kind === 'block' ? 'Warded' : '−'+fx.amount,fx.x,fx.y-93-fx.age*82)
      c.restore()
    }
  }
  if (s.flash > 0) {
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
  c.lineWidth=2; c.strokeStyle='#bcfff3'; c.lineJoin='round'
  c.beginPath(); c.arc(0,0,13,0,TAU); c.stroke()
  for (let i=0;i<4;i++) { c.rotate(Math.PI/2); c.fillStyle=teal; c.fillRect(-1,10,2,11) }
  ellipse(c,0,0,2,2,teal)
  c.restore()
}
