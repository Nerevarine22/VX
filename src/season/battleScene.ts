import { createCombat, type BladePose, type Combat, type Enemy, type Point, type Warning } from '../raid/combat.ts'
import { prepareBlades, backdrops } from '../raid/art.ts'
import { follow, indicator, view } from '../raid/camera.ts'
import { draw } from '../raid/draw.ts'
import type { Battlefield } from '../raid/live/scene.ts'
import { touchScreen } from '../ui.ts'
import { attackFor, dot, stag, technique, usesDuelControls, usesKingCombat, touchesBlade, toward, type Battle, type Effect, type Role, type Zone } from './stag.ts'
import { duelReach, shieldBash, thrusting } from './duel.ts'

type Settings={hints:boolean,zones:boolean,reduced:boolean,numbers:boolean}
type Pen=CanvasRenderingContext2D
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const {cos,sin,atan2,PI,min,max}=Math
const tau=2*PI, teal='#7affe4', gold='#ffe09a'
const angle=(p:Point)=>atan2(p.y,p.x)
const clamp=(x:number)=>max(0,min(1,x))
const C=stag.combat
// Rotate in the simulation's ground plane and only then foreshorten Z.
// The camera never feeds its decorative shake back into the mouse ray.
const scaleX=50,scaleY=scaleX*.8
const X=(x:number)=>768+scaleX*x
const Y=(y:number)=>538+scaleY*y
function project(point:Point,p:Point,before=p,alpha=1){
  point.x=X(before.x+(p.x-before.x)*alpha)
  point.y=Y(before.y+(p.y-before.y)*alpha)
}
function actor(id:number,gear:Role):Enemy{
  return {id,kind:gear==='king'?'king':gear==='bow'?'archer':'guard',
    pose:{gear,wind:0,block:false,tip:{x:0,y:0},crown:{x:0,y:0}},
    x:768,y:538,max:1,hp:1,delay:0,direction:0,stride:0,flash:0,turns:0,windup:[],recoil:0,spawned:0}
}
const visual=()=>{
  const s=createCombat('Standard',{room:2,hp:100,seconds:0,kills:0})
  s.blade={wind:0,block:false,tip:{x:0,y:0}}
  s.enemies=(['king','shield','sword','spear','bow'] as const).map((gear,i)=>actor(i,gear))
  return s
}

let cpuRenderer=false
async function load() {
  const canvas=document.createElement('canvas')
  const controller=new AbortController()
  let field:Battlefield|null=null
  try {
    const {open}=await import('../raid/live/scene.ts')
    const initial=visual()
    field=await open(canvas,touchScreen.matches,controller.signal,initial,reduced.matches)
    field?.render(initial,touchScreen.matches?1440:1536,reduced.matches)
    // Let the GPU finish the arena bake before requesting a timed raid.
    // compileAsync alone does not cover texture uploads or the first draw.
    const gl=field&&canvas.getContext('webgl2')
    if(gl){
      const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
      if(fence){
        gl.flush()
        const until=performance.now()+2000
        while(performance.now()<until&&gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED)
          await new Promise(resolve=>setTimeout(resolve,12))
        gl.deleteSync(fence)
      }
    }
  } catch (error) {
    console.warn('Using sprite battlefield',error)
    controller.abort()
    field=null
  }
  cpuRenderer=!field
  if (!field) await prepareBlades()
  return {field,canvas,controller}
}

// Load terrain, build rigs and compile shaders before the server starts the
// clock. Abandon an unclaimed scene if the reservation was refused.
let cached:ReturnType<typeof load>|undefined
let expiry=0
export async function prepareBattle() {
  const pending=cached??=load()
  const scene=await pending
  if(pending!==cached)return
  window.clearTimeout(expiry)
  expiry=window.setTimeout(()=>{
    if (pending!==cached) return
    cached=undefined
    scene.controller.abort()
  },60000)
}

function warning(a:Warning,z:Zone,time:number){
  project(a,z)
  a.shape=z.shape==='lane'?'ray':z.shape
  a.angle=angle(z.aim)
  a.half=z.shape==='lane'?(z.width??0)*scaleX/2:z.half
  a.radius=z.radius*scaleX
  a.duration=max(1,z.impact-z.start)
  a.left=max(0,z.impact-time)
  a.floor=z.kind==='charge'||z.kind==='bow'||z.kind==='spear'?z.kind:z.shape==='circle'?'slam':'arc'
  a.locked=time>=z.lock
  return a
}

type Particle={event:Effect,start:number,label:string,screen:Point,impulse:number,stop:number,knock?:number}
const chainEnabled=(b:Battle)=>usesDuelControls(b.setup)
const readyWeight=(remaining:number)=>clamp(remaining/190)

// One clock drives the three poses, including hit-stop. Wait in the previous
// cut's exit pose only on a confirmed hit. A miss or a shield returns to idle.
function linkCuts(b:Battle,h:BladePose,clip:NonNullable<BladePose['chain']>,pause:number){
  const m=b.action,t=b.time
  h.chain=undefined
  if(m?.kind==='light'){
    const after=t>=m.impact
    const beat=m.stage
    const phase=after?1+clamp((t-m.impact-pause)/(m.end-m.impact-pause)):
      clamp((t-m.start)/(m.impact-m.start))
    const entry=beat===1?0:readyWeight(b.comboUntil-m.start)
    clip.beat=beat
    clip.phase=phase
    clip.weight=after?(beat===3||!b.combo?clamp((2-phase)*2.25):1):
      entry+(1-entry)*clamp(phase*3)
    h.chain=clip
  }else if(!m&&b.combo&&b.comboUntil>t&&!h.block){
    clip.beat=b.combo
    clip.phase=2
    clip.weight=readyWeight(b.comboUntil-t)
    h.chain=clip
  }
}
function projection(b:Battle){
  const duel=usesKingCombat(b.setup)
  const combo=chainEnabled(b)
  const clip={beat:1,phase:0,weight:0}
  const s=visual()
  if(combo)s.blade!.palm={x:0,y:0}
  const cast=b.foes.map(f=>actor(f.id,f.role))
  const tells=b.foes.map(():Warning=>({shape:'sector',angle:0,x:0,y:0,half:0,radius:0,left:0,duration:1,damage:0,label:''}))
  const particles:Particle[]=[],free:Particle[]=[]
  const motes:Combat['fx']=[]
  let shake=0
  b.effect=event=>{
    if(event.kind==='cost'||event.kind==='swing'||event.kind==='tell'||event.kind==='miss')return
    const p=free.pop()??{event,start:0,label:'',screen:{x:0,y:0},impulse:0,stop:0}
    const k=event.kind
    const hit=k==='hit'||k==='critical'||k==='counter'||k==='shield'||k==='bash'||duel&&k==='trample'
    const strong=event.heavy||k==='critical'||k==='counter'||k==='trample'||combo&&event.stage===3
    if(duel){
      const from=k==='hurt'||k==='block'?b.foes[event.source!]:k==='trample'?b.foes[0]:b.player
      p.knock=from?atan2(event.y-from.y,event.x-from.x):0
    }
    p.impulse=k==='wall'||(strong&&hit)?3:k==='parry'||k==='hurt'?2:hit?1:0
    p.stop=k==='parry'||(strong&&hit)?(b.setup.quick?48:75):hit?(b.setup.quick?24:40):0
    if(combo&&k==='hit'&&(event.stage===1||event.stage===2))p.stop=20
    if(b.setup.quick)p.impulse*=.5
    if(k==='spell'&&event.target!==undefined){
      const victim=b.foes[event.target]
      p.event={...event,origin:{x:event.x,y:event.y},x:victim.x,y:victim.y}
    }else p.event=event
    p.start=b.time
    project(p.screen,p.event)
    const amount=event.amount===undefined?'':String(Math.round(event.amount*10)/10)
    p.label=k==='shield'||k==='break'?'':k==='critical'?amount+'!':k==='parry'?'+'+C.parryGain:
      k==='evade'?'+'+C.perfectRefund:k==='block'?'−'+amount:k==='hurt'?'−'+amount:k==='revive'?'+'+amount:amount
    particles.push(p)
  }
  function update(alpha:number,quiet:boolean){
    const t=b.time,m=b.action,h=s.blade!
    project(s.player,b.player,b.prev,alpha)
    s.hp=b.hp
    s.seconds=s.roomTime=s.stride=(t-(1-alpha)*stag.stepMs)/1000
    h.quick=b.setup.quick
    h.duel=!!combo
    h.flinch=0
    h.queued=!!b.queue?.direction
    h.finisher=m?.stage===3
    // Keep the blade aligned through contact, then turn with the walk even
    // while the weapon is still recovering.
    const freeAim=m?.stage&&t>m.impact+125
    const jab=b.bash&&thrusting(b)?b.bash:undefined
    const elapsed=jab?t-jab.start:0
    h.bash=jab?min(.42+elapsed/70,1,clamp((shieldBash.thrust-elapsed)/130)):0
    s.face=angle(jab&&(!m||freeAim)?jab.direction:freeAim?b.face:m?.direction??b.face)
    h.block=b.blocking||b.parryEnd>t
    h.heavy=m?.kind==='heavy'||m?.kind==='counter'
    h.counter=m?.kind==='counter'
    h.reverse=m?.stage===2
    h.bounce=0
    h.holdUntil=0
    h.roll=m?.kind==='dodge'?(t-m.start)/C.rollMs:0
    s.invulnerable=Number(m?.kind==='dodge'&&t-m.start<C.invulnerableMs)
    s.dashTime=m?.kind==='dodge'?.21*(1-h.roll):0
    if(s.dashTime)s.dashAngle=s.face
    h.wind=m&&m.kind!=='dodge'&&m.impact>t?clamp((t-m.start)/(m.impact-m.start)):0
    s.flash=0
    s.enemies.length=0
    for(let i=0;i<b.foes.length;i++){
      const f=b.foes[i],e=cast[i],p=e.pose!,z=f.windup
      if(!f.hp){project(e,f);continue}
      project(e,f,f.prev,alpha)
      e.hp=f.hp
      e.max=f.max
      e.bonus=f.elite?'Momentum':undefined
      e.stride=s.seconds
      e.direction=angle(z?.aim??f.face)
      e.flash=e.recoil=0
      p.holdUntil=0
      p.open=f.openUntil>t
      p.broken=f.brokenUntil>t||p.open
      p.quick=b.setup.quick
      p.duel=duel
      p.flinch=0
      p.buckle=duel&&p.broken?clamp((max(f.openUntil,f.brokenUntil)-t)/180)*(f.role==='king'?.78:.56):0
      p.fury=e.kind==='king'&&b.phase===2
      p.slam=z?.kind==='slam'
      p.charge=z?.kind==='charge'
      p.roar=z?.kind==='roar'
      p.glint=!!z&&(z.shape==='sector'&&t>=z.lock||duel&&z.kind==='spear'&&t>=z.impact-C.parryMs)
      // Default anchors for the sprite fallback. Three replaces them with
      // the animated hilt and head on each live render.
      p.tip!.x=e.x+sin(e.direction)*(e.kind==='king'?-102:-54)
      p.tip!.y=e.y-(e.kind==='king'?90:60)
      p.crown!.x=e.x
      p.crown!.y=e.y-(e.kind==='king'?106:60)
      p.reverse=z?.index===1
      p.wind=z?max(.001,clamp((t-z.start)/max(1,z.impact-z.start))):0
      e.windup.length=0
      if(z&&!p.roar){
        const tell=warning(tells[i],z,t)
        // The trail behind a charging stag can no longer hurt anyone.
        if(duel&&z.kind==='charge'&&t>=z.impact){
          tell.radius=max(0,tell.radius-Math.hypot(e.x-tell.x,(e.y-tell.y)/.8))
          tell.x=e.x;tell.y=e.y
        }
        e.windup.push(tell)
      }
      s.enemies.push(e)
    }
    s.bolts.length=b.arrows.length
    for(let i=0;i<b.arrows.length;i++){
      const a=b.arrows[i]
      const bolt=s.bolts[i]??={x:0,y:0,damage:0,direction:0,hostile:true,life:1}
      project(bolt,a)
      bolt.direction=atan2(a.aim.y*.8,a.aim.x)
    }
    s.fx.length=0
    let pause=0
    shake=0
    while(particles.length&&t-particles[0].start>=800)free.push(particles.shift()!)
    for(const p of particles){
      const a=t-p.start,k=p.event.kind
      const {source,target,attack,zone}=p.event
      if(a<120&&!quiet)shake=max(shake,p.impulse*(1-a/120))
      if(a<620&&(k==='death'||k==='roll'||k==='evade')){
        const fx=motes[s.fx.length]??={kind:'dash',x:0,y:0,age:0}
        fx.kind=k==='death'?'death':'dash'
        fx.x=p.screen.x
        fx.y=p.screen.y
        fx.age=a/1000
        s.fx.push(fx)
      }
      if(a>490)continue
      const foe=s.enemies.find(e=>e.id===(source??target))
      if(duel&&!quiet&&(k==='hit'||k==='counter'||k==='critical'||k==='shield'||k==='bash'||k==='trample'||k==='hurt'||k==='block')){
        const victim=k==='hurt'||k==='block'?h:foe?.pose
        const power=k==='trample'?1.38:k==='bash'?1.18:p.event.heavy||p.event.stage===3||k==='critical'||k==='counter'?1:k==='block'||k==='shield'?.32:.56
        const amount=power*clamp(1-max(0,a-p.stop)/(k==='trample'?390:k==='bash'?300:200))
        if(victim&&amount>(victim.flinch??0)){
          victim.knockAngle=p.knock
          victim.flinch=amount
        }
      }
      if(!quiet&&a<p.stop){
        if(k==='parry'||m?.impact===p.start)h.holdUntil=p.start+p.stop
        if(foe?.pose)foe.pose.holdUntil=p.start+p.stop
      }
      if(k==='parry'&&a<75&&!m)h.block=true
      if(k==='evade'&&!quiet&&a<200){
        // Slow and catch up the decorative clock without retiming the roll.
        s.seconds-=min(a,200-a)*.00068
      }
      if(foe&&(k==='impact'||k==='shot'||k==='parry')){
        const pose=foe.pose!
        pose.slam=attack==='slam'||zone?.kind==='slam'
        foe.recoil=.28*clamp(1-max(0,a-(quiet?0:p.stop))/(pose.slam?480:325))
        if(!pose.wind)pose.reverse=zone?.index===1
      }
      if(k==='hurt')s.flash=.12*clamp(1-a/106)
      if(k==='shield')h.bounce=sin(PI*clamp(a/260))
      if(k==='critical'||k==='hit'||k==='counter'||k==='shield'||duel&&k==='trample'){
        if(m&&p.start===m.impact&&!quiet)pause=max(pause,p.stop)
        if(foe&&k!=='shield')foe.flash=.118*clamp(1-a/(p.event.heavy?100:60))
      }
    }
    // Clamp only the pose clock at impact. The world, timers and every
    // unrelated tell keep advancing on the fixed simulation clock.
    const recovery=h.quick?(h.heavy?315:h.finisher?285:218):(h.heavy?460:315)
    if(combo)linkCuts(b,h,clip,pause)
    s.cast=m&&m.kind!=='dodge'&&t>=m.impact?.55*clamp(1-max(0,t-m.impact-pause)/recovery):0
    return {s,cast,particles,shake}
  }
  return {update}
}

function arc(c:Pen,x:number,y:number,r:number,dir:number,half:number,width:number,color:string,flat=1){
  c.beginPath()
  c.ellipse(x,y,r,r*flat,0,dir-half,dir+half)
  c.lineWidth=width
  c.strokeStyle=color
  c.stroke()
}

function badge(c:Pen,x:number,y:number,size:number,kind:'break'|'shield'|'pierce'|'sword',fraction=1){
  c.save()
  c.translate(x,y)
  c.scale(size,size)
  c.beginPath()
  c.arc(0,0,20,0,tau)
  c.fillStyle='#101620ed'
  c.fill()
  const hot=kind==='pierce'?'#ff9659':kind==='shield'?'#b4e8ff':gold
  arc(c,0,0,20,0,PI,3,'#493b33')
  arc(c,0,0,20,(fraction-.5)*PI,PI*fraction,3,hot)
  c.lineWidth=2.75
  c.strokeStyle=hot
  c.fillStyle=hot
  c.beginPath()
  if(kind==='sword'){
    c.moveTo(-5,5);c.lineTo(4,-10);c.lineTo(12,-12);c.lineTo(10,-4);c.lineTo(-5,5);c.fill()
    c.moveTo(-11,11);c.lineTo(-4,4);c.moveTo(-11,-1);c.lineTo(1,11)
  }else{
    for(const sign of [-1,1]){
      const d=kind==='break'?sign*2:0
      c.moveTo(d+sign,-11);c.lineTo(d+sign*10,-8);c.quadraticCurveTo(d+sign*11,6,d,12)
      if(d){c.lineTo(d+3,1);c.lineTo(d-1,-1);c.lineTo(d+sign,-11);c.closePath()}
    }
  }
  c.stroke()
  if(kind==='pierce'){
    c.beginPath();c.moveTo(-12,-12);c.lineTo(12,12)
    c.lineWidth=6;c.strokeStyle='#101620';c.stroke()
    c.lineWidth=3;c.strokeStyle='#ff835c';c.stroke()
  }
  c.restore()
}

function star(c:Pen,p:Point,r:number,color:string){
  c.save()
  c.translate(p.x,p.y)
  c.rotate(.34)
  c.fillStyle=color
  c.beginPath()
  for(let i=0;i<4;i++){ c.lineTo(r,0);c.lineTo(.14*r,.14*r);c.rotate(PI/2) }
  c.closePath();c.fill()
  c.restore()
}

// In the duel the whole contact resolves together. Show the complete arc
// immediately and only fade it; no moving edge after the damage frame.
function imprint(c:Pen,p:Point,dir:number,half:number,r:number,sign:number,f:number,tint:string,heavy:boolean){
  c.save()
  c.translate(p.x,p.y-28)
  c.scale(1,.8)
  c.rotate(dir)
  c.scale(1,-sign)
  const opacity=(1-f)**2
  const width=heavy?29:18
  c.beginPath()
  c.arc(0,0,r,-half,half)
  for(let i=0;i<=20;i++){
    const u=i/20,angle=half*(1-u*2),d=r-width*sin(u*PI)*(.76+.64*u)
    c.lineTo(cos(angle)*d,sin(angle)*d)
  }
  c.closePath()
  c.globalAlpha=.82*opacity
  c.fillStyle=tint;c.fill()
  c.globalAlpha=opacity
  arc(c,0,0,r,0,half,heavy?5:3,'#fffbe6')
  arc(c,0,0,r-width-4,-half*.13,half*.56,heavy?3:1.7,tint)
  c.restore()
}

// A taper follows the side the sword actually leaves on the contact frame.
function slash(c:Pen,p:Point,dir:number,half:number,r:number,sign:number,f:number,tint:string,wide:boolean){
  c.save()
  c.translate(p.x,p.y-34)
  c.scale(1,.8)
  c.rotate(dir)
  c.scale(1,sign)
  c.globalAlpha=(1-f)**1.6
  const a=half*min(1,.14+f*4),start=half*(1.3*f-1)
  c.beginPath()
  c.arc(0,0,r,start,a)
  const thickness=wide?31:17
  for(let i=0;i<=14;i++){
    const u=i/14,v=a+(start-a)*u,d=r-thickness*(1-u)
    c.lineTo(cos(v)*d,sin(v)*d)
  }
  c.closePath()
  c.fillStyle=tint
  c.fill()
  arc(c,0,0,r,(start+a)/2,(a-start)/2,wide?5:3,'#ffffeb')
  if(wide)arc(c,0,0,r-35,(start+a)/2,(a-start)/2,2,tint)
  c.restore()
}

function particles(c:Pen,b:Battle,s:Combat,list:Particle[],size:number,opts:Settings,top:number){
  const quiet=opts.reduced
  const duel=usesKingCombat(b.setup)
  const chain=chainEnabled(b)
  const swing=chain?imprint:slash
  let hits=0
  for(const p of list){
    const e=p.event,k=e.kind,x=p.screen.x,y=p.screen.y
    const age=b.time-p.start
    const finisher=chain&&e.stage===3
    const parry=k==='parry',heavy=e.heavy||k==='counter'||k==='critical'||duel&&k==='trample'||finisher,wall=k==='wall'
    const hero=k==='block'||k==='hurt'
    const foe=s.enemies.find(v=>v.id===e.source)
    const dir=e.direction?angle(e.direction):foe?atan2((foe.y-y)/.8,foe.x-x):s.face
    const tint=wall?'#d5b59a':parry||k==='bash'?teal:hero?'#ff8257':k==='shield'?'#bbe7ff':heavy?gold:'#ffedc8'
    c.save()
    if(k==='strike'&&age<280&&e.stage){
      const hit=attackFor(b.setup,e.stage)
      const finish=b.setup.quick&&e.stage===3
      const span=chain?(finish||heavy?175:130):b.setup.quick?(finish||heavy?230:160):280
      if(age<span){
        const reach=hit.radius*scaleX
        swing(c,p.screen,dir,!duel&&e.stage===5?.31:hit.angle*PI/360,reach,e.stage===2?-1:1,age/span,
          heavy||e.empowered?gold:finish?'#e6ffec':chain&&e.stage===2?'#a2deff':teal,!!heavy||!!finish)
        if(finisher&&!quiet){
          // The chop lands down the centreline. The outer arc is still the
          // complete damage area, with no delayed or second impact.
          const dx=cos(dir)*reach,dy=sin(dir)*reach*.8
          c.globalAlpha=(1-age/span)**2
          c.beginPath()
          c.moveTo(x+dx*.32,y+dy*.32-116)
          c.quadraticCurveTo(x+dx,y+dy-99,x+dx,y+dy-28)
          c.lineWidth=12;c.strokeStyle='#ffbf549e';c.stroke()
          c.lineWidth=4;c.strokeStyle='#ffffdc';c.stroke()
          star(c,{x:x+dx,y:y+dy-28},26,gold)
        }
      }
    }
    if(k==='impact'&&age<300&&e.zone&&!list.some(q=>p.start===q.start&&q.event.kind==='parry')){
      const z=e.zone,f=age/300
      if(z.shape==='sector')swing(c,p.screen,angle(z.aim),z.half,z.radius*scaleX,z.index===1?-1:1,f,'#ff8e49',false)
      else if(z.shape==='circle'){
        c.globalAlpha=1-f
        arc(c,x,y,z.radius*scaleX*(duel?1:.72+.28*Math.sqrt(f)),0,PI,10*(1-f)+1,gold,.8)
      }
    }
    if(k==='spell'&&e.origin&&age<350){
      c.globalAlpha=1-age/350
      c.beginPath()
      c.moveTo(X(e.origin.x),Y(e.origin.y)-53);c.lineTo(x,y-43)
      c.lineWidth=17;c.strokeStyle='#34e3ff77';c.stroke()
      c.lineWidth=4;c.strokeStyle='#ebffff';c.stroke()
    }
    if(k==='roar'&&age<570){
      const f=age/570
      c.globalAlpha=1-f
      arc(c,x,y-108,quiet?60:39+360*f,0,PI,5,gold,.8)
    }
    if(k==='evade'&&age<160&&!quiet){
      c.globalAlpha=1-age/160
      for(let i=-1;i<=1;i++){
        c.beginPath();c.moveTo(x,y-37+14*i);c.lineTo(s.player.x,s.player.y-39+i*21)
        c.strokeStyle=teal;c.lineWidth=5;c.stroke()
      }
    }
    if(k==='bash'&&age<245){
      const f=age/245,r=quiet?51:24+52*(1-(1-f)**3)
      const cx=x-64*cos(dir),cy=y-42-51*sin(dir)
      c.globalAlpha=1-f*f
      arc(c,cx,cy,r,dir,.88,11*(1-f)+1,teal,.8)
      arc(c,cx,cy,r-9,dir,.62,4*(1-f)+1,'#ecfffc',.8)
      if(!quiet&&f<.6)star(c,{x:x-18*cos(dir),y:y-42-14*sin(dir)},32*(1-f/.6),'#e4fff7')
    }
    if((hero||parry||wall||k==='bash'||k==='hit'||k==='counter'||k==='critical'||k==='shield'||k==='trample')&&age<(wall?620:360)){
      const f=age/(wall?620:360),a=parry?x+39*cos(dir):x,d=wall?y-5:parry?y-41+sin(dir)*31:y-40
      c.globalAlpha=1-f
      if(hero)arc(c,s.player.x,s.player.y,65,dir,.32,7,k==='hurt'?'#ff612a':'#afdeff',.8)
      if(parry||wall)arc(c,a,d,quiet?35:16+72*Math.sqrt(f),0,PI,6-5*f,tint,wall?.8:1)
      if(!quiet){
        if(parry&&f<.48)star(c,{x:a,y:d},52*(1-f*1.9),'#fffedf')
        const count=wall?23:heavy||parry?18:7
        for(let i=0;i<count;i++){
          const fan=duel&&p.knock!==undefined&&(k==='hit'||k==='critical'||k==='counter'||k==='trample'||k==='bash')
          const u=fan?p.knock!+sin(i*2.4)*1.36:i*2.4+.29,v=(1-(1-f)**3)*(heavy||parry||wall?112:59)*(.49+(i%4)*.16)
          const sx=a+v*cos(u),sy=d+v*sin(u)+(wall?16:32)*f*f,tail=14*(1-f)
          if(wall){
            c.fillStyle=i%3?'#c4a8868c':'#ffe6c198'
            c.beginPath();c.arc(sx,sy-36*f,6+16*f,0,tau);c.fill()
          }else{
            c.beginPath();c.moveTo(sx,sy);c.lineTo(sx+cos(u)*tail,sy+sin(u)*tail)
            c.strokeStyle=i%3?tint:'#ffffe4';c.lineWidth=1+3*(1-f);c.stroke()
          }
        }
      }
    }
    c.globalAlpha=clamp((800-age)/230)
    if(!duel&&(k==='shield'||k==='break'||k==='block'))badge(c,x-31,y-64,size*.84,k==='break'?'break':'shield')
    if(duel&&(k==='shield'||k==='block')&&age<420){
      c.globalAlpha=clamp((420-age)/105)
      badge(c,x-62*size,y-65,size*.84,'shield')
      c.globalAlpha=1
    }
    if(opts.numbers&&p.label){
      const critical=k==='critical'
      const shift=chain&&e.target!==undefined?(b.foes[e.target].role==='king'?171:144):116
      // A charge shoves the player sideways; don't print the damage on the hood.
      const tx=duel&&hero?s.player.x+72*size:k==='trample'&&duel?x-62*size:x+(hero?54:parry?61:0)
      const rise=y-(hero?53+28*hits++:parry?51:shift)-(quiet?0:age*.082)
      const ty=duel?max(top+38*size,rise):rise
      c.font='800 '+(critical?39:heavy?32:25)*size+'px Inter, sans-serif'
      c.lineWidth=6*size
      c.strokeStyle='#100f14';c.strokeText(p.label,tx,ty)
      c.fillStyle=k==='hurt'?'#ff977c':heavy?gold:k==='poison'?'#caff87':k==='revive'||k==='evade'||parry?teal:'#fffbef'
      c.fillText(p.label,tx,ty)
    }
    c.restore()
  }
}

// Count damage confirmations, never button presses or the number of enemies
// struck by one cut. A pending follow-up keeps the preceding hits visible.
function comboMarks(c:Pen,b:Battle,q:Point,effects:Particle[],size:number,quiet:boolean,bottom:number){
  const t=b.time,m=b.action
  const active=m?.kind==='light'&&t<m.impact
  let hits=active?m.stage-1:t<=b.comboUntil?b.combo:0
  let elapsed=Infinity
  for(let i=effects.length-1;i>=0;i--){
    const {event,start}=effects[i]
    if(event.stage&&(event.kind==='hit'||event.kind==='critical')){
      elapsed=t-start
      if(event.stage===3&&elapsed<470)hits=3
      break
    }
  }
  if(!hits)return
  const last=hits===3
  const fade=last?(470-elapsed)/115:active?1:(b.comboUntil-t)/130
  const pulse=quiet?0:clamp(1-elapsed/155)
  c.save()
  if(q.y+32+40*size>bottom)c.translate(q.x+(q.x>768?-54:54)*size,q.y-25*size)
  else c.translate(q.x,q.y+32+13*size)
  c.scale(size,size)
  c.globalAlpha=clamp(fade)
  c.lineWidth=4;c.strokeStyle='#0b1e28'
  c.beginPath();c.moveTo(-28,0);c.lineTo(28,0);c.stroke()
  for(let i=1;i<=3;i++){
    const x=(i-2)*17,r=6+(i===hits?2.5*pulse:0)
    c.beginPath()
    c.moveTo(x-r,0);c.lineTo(x,-r);c.lineTo(x+r,0);c.lineTo(x,r);c.closePath()
    c.stroke()
    c.fillStyle=i>hits?'#435260':last?gold:teal
    c.fill()
    if(i===hits&&!quiet)star(c,{x,y:0},7*pulse,'#fff')
  }
  if(last){
    c.font='800 14px Inter,system-ui'
    c.fillStyle=gold
    c.strokeText('3 HITS',0,22)
    c.fillText('3 HITS',0,22)
  }
  c.restore()
}
function overlay(c:Pen,b:Battle,s:Combat,cast:Enemy[],effects:Particle[],scale:number,opts:Settings,bars:number[],top:number,bottom:number,previewAim?:Point){
  const size=max(1,.61/scale),q=s.player,m=b.action,t=b.time
  c.save()
  c.textAlign='center'
  c.lineJoin='round'
  c.lineCap='round'
  if(s.blade!.block)arc(c,q.x,q.y,55,s.face,80*PI/180,7,b.parryEnd>t?teal:gold,.8)
  if(b.shieldEnd>t)arc(c,q.x,q.y,61,0,PI,3,'#9dd0ff',.8)
  if(b.perfectEnd>t)badge(c,q.x+44,q.y-67,.76*size,'sword',(b.perfectEnd-t)/C.perfectBonusMs)
  const duel=usesKingCombat(b.setup)
  const ready=!m&&!b.blocking&&t>=b.attackReady
  const preview=opts.zones&&(b.setup.mode==='targets'||duel)&&ready
  const blade=m?.stage&&m.impact>=t?m:undefined
  const stage=blade?.stage??(b.comboUntil>=t?b.combo+1:1)
  const reach=opts.zones&&(preview||blade)?attackFor(b.setup,stage):undefined
  const bearing=blade?.direction??previewAim??b.face
  const predicted=chainEnabled(b)&&ready&&(opts.zones||opts.hints)?duelReach(b,bearing,stage,b.duelMove):undefined
  if(opts.zones){
    arc(c,768,538,stag.arenaRadius*scaleX,0,PI,3,'#ffe0a49e',.8)
    arc(c,q.x,q.y,stag.hero.radius*scaleX,0,PI,2,teal,.8)
    if(reach){
      const r=reach.radius*scaleX,dir=angle(bearing),half=reach.angle*PI/360
      c.save()
      if(predicted)c.translate(X(predicted.origin.x),Y(predicted.origin.y))
      else c.translate(q.x,q.y)
      c.scale(1,.8)
      c.rotate(dir)
      c.beginPath()
      c.arc(0,0,r,-half,half)
      c.arc(0,0,stag.hero.radius*scaleX,half,-half,true)
      c.closePath()
      c.fillStyle=preview?'#61efcd16':'#61efcd30'
      c.fill()
      c.lineWidth=preview?2:3
      c.strokeStyle=preview?'#a8ffedd9':teal
      c.stroke()
      c.restore()
    }
  }
  for(let i=0;i<cast.length;i++){
    const f=b.foes[i],e=cast[i],p=e.pose!,z=f.windup
    if(!f.hp)continue
    const king=f.role==='king'
    if(opts.zones){
      const contact=predicted?predicted.targets.includes(f):reach&&touchesBlade(b.player,bearing,reach.radius,reach.angle,f)
      arc(c,e.x,e.y,scaleX*f.radius,0,PI,contact?4:2,contact?teal:'#ffc286',.8)
    }else if(predicted?.targets.includes(f)){
      // Flank the target's feet. A full ring would cut across the hero's face
      // when closing from below. Gold warns a light strike will bounce.
      const guarded=f.role==='shield'&&!p.broken&&dot(toward(f,predicted.origin),f.face)>=cos(technique.shieldAngle*PI/360)-1e-9
      const r=king?67:48
      for(let side=0;side<=1;side++){
        arc(c,e.x,e.y,r,side*PI,.44,9,'#0e1825',.68)
        arc(c,e.x,e.y,r,side*PI,.44,4.4,guarded?gold:teal,.68)
      }
    }
    if(f.poisonNext)arc(c,e.x,e.y,king?62:42,0,PI,4,'#c6f674',.8)
    if(f.role==='shield'&&!p.broken){
      const r=duel?49:43
      if(duel){
        c.save()
        c.beginPath()
        c.rect(0,0,1536,1024)
        c.moveTo(q.x+31,q.y-57)
        c.ellipse(q.x,q.y-57,31,57,0,0,tau)
        c.clip('evenodd')
        arc(c,e.x,e.y,r,e.direction,PI/3,7,'#19253a',.8)
      }
      arc(c,e.x,e.y,r,e.direction,PI/3,4,'#c0dfff',.8)
      if(duel)c.restore()
    }
    if(p.glint){
      star(c,p.tip!,opts.reduced?17:34,'#ffa438')
      star(c,p.tip!,opts.reduced?12:26,'#fffdd4')
    }
    if(!king){
      const w=62*size,h=6*size,x=e.x-w/2
      let y=max(top+6,e.y-(duel?126:111))
      for(let j=0;j<i;j++){
        if(b.foes[j].hp&&b.foes[j].role!=='king'&&Math.abs(cast[j].x-e.x)<w+6&&Math.abs(y-bars[j])<h+8){
          y=bars[j]+h+9
          j=-1
        }
      }
      bars[i]=y
      c.fillStyle='#13141b';c.fillRect(x-2,y-2,w+4,h+4)
      c.fillStyle=b.roarEnd>t?'#ffbb40':f.elite?'#98c5ff':'#ff825d'
      c.fillRect(x,y,w*e.hp/e.max,h)
      c.fillStyle='#fff1cb9e';c.fillRect(x,y,w*e.hp/e.max,1.4)
      if(duel&&f.role==='shield'&&f.brokenUntil>t&&!p.open)
        badge(c,x-23*size,y+h/2,.84*size,'break',clamp((f.brokenUntil-t)/technique.breakMs))
    }
    const y=max(top+23*size,e.y-(king?p.open?144:189:145))
    if(p.open&&!f.counterSpent)badge(c,e.x,y,size,'break',clamp((f.openUntil-t)/C.openingMs))
    if(z){
      const progress=clamp((t-z.start)/(z.impact-z.start))
      if(z.kind==='charge'||z.kind==='slam'||z.kind==='signal')
        badge(c,e.x+(z.kind==='slam'?72:0),y,size,'pierce',1-progress)
      if(z.kind==='roar'){
        const head=p.crown!
        arc(c,head.x,head.y,opts.reduced?53:27+78*((progress*3)%1),0,PI,4,gold,.8)
        badge(c,e.x,y,size,'sword',1-progress)
      }
      if(opts.hints&&z.shape==='sector'){
        const color=t>=z.lock?'#fff8b9':'#ffa573'
        arc(c,e.x,e.y,king?63:41,PI*(1+progress*.5),PI*progress*.5,4,color,.62)
      }
    }
  }
  particles(c,b,s,effects,size,opts,top)
  if(chainEnabled(b))comboMarks(c,b,q,effects,max(1,.8/scale),opts.reduced,bottom)
  c.restore()
}

export function battleScene(root:HTMLElement,b:Battle,signal:AbortSignal,
  opts:Settings={hints:true,zones:false,reduced:reduced.matches,numbers:true}) {
  const stage=root.querySelector<HTMLElement>('.sb-stage')!
  const area=root.querySelector<HTMLElement>('.sb-frame')!
  const compass=root.querySelector<HTMLElement>('.sb-compass')!
  const canvas=stage.querySelector('canvas')!
  // Avoid sending every individual stroke through a software GL device.
  const c=canvas.getContext('2d',{willReadFrequently:cpuRenderer})!
  const {update}=projection(b)
  const cursor={x:0,y:0},bars:number[]=[]
  // Sample the live sword bone. A short fading edge follows the actual swing
  // and is independent of the floor telegraph and the simulation.
  const edge=Array.from({length:14},()=>({x:0,y:0,hx:0,hy:0,t:0}))
  let head=0,count=0,stroke=-1
  function bladeTrail(visual:Combat){
    const a=b.action,tip=visual.blade?.tip
    const duel=usesKingCombat(b.setup)
    const palm=visual.blade?.chain&&visual.blade.palm
    const fade=palm?a?.stage===3?100:78:duel?55:105
    if(!b.setup.quick||!field||opts.reduced||!a?.stage||!tip||b.time>a.impact+(palm?176:duel?55:160))return
    if(palm&&b.time<a.start+(a.impact-a.start)*.34)return
    if(a.start!==stroke){head=count=0;stroke=a.start}
    const n=edge.length,prev=edge[(head+n-1)%n]
    if(!count||prev.t!==b.time){
      const p=edge[head]
      p.x=tip.x;p.y=tip.y;p.t=b.time
      if(palm){p.hx=palm.x;p.hy=palm.y}
      head=(head+1)%n
      count=Math.min(n,count+1)
    }
    c.save()
    c.lineCap='round'
    c.beginPath()
    for(let i=1;i<count;i++){
      const p=edge[(head+n-i)%n],q=edge[(head+n-1-i)%n]
      const weight=1-(b.time-q.t)/fade
      if(weight<=0)break
      const color=a.stage>=3?gold:palm&&a.stage===2?'#a2deff':teal
      if(palm){
        c.beginPath()
        c.moveTo(p.x,p.y);c.lineTo(q.x,q.y)
        c.lineTo(q.hx+(q.x-q.hx)*.36,q.hy+(q.y-q.hy)*.36)
        c.lineTo(p.hx+(p.x-p.hx)*.36,p.hy+(p.y-p.hy)*.36)
        c.globalAlpha=weight*(a.stage===3?.46:.31)
        c.fillStyle=color;c.fill()
      }
      c.beginPath()
      c.moveTo(p.x,p.y);c.lineTo(q.x,q.y)
      c.globalAlpha=.44*weight
      c.strokeStyle=color;c.lineWidth=weight*8
      c.stroke()
      c.globalAlpha=.9*weight
      c.strokeStyle='#fffff0';c.lineWidth=weight*2.2;c.stroke()
    }
    c.restore()
  }
  const resource=cached??load()
  cached=undefined
  window.clearTimeout(expiry)
  let field:Battlefield|null=null
  let width=0,height=0,quality=1,slow=0,samples=0,offset={x:0,y:0},zoom=1
  let viewport:ReturnType<typeof view>
  let last=0
  function measure() {
    width=root.clientWidth
    height=root.clientHeight
    const top=area.offsetTop, bottom=height-area.offsetHeight-top
    const phone=touchScreen.matches, portrait=width<height
    const fieldWidth=Math.round(portrait
      ? Math.max(width*1.68,Math.min(area.offsetHeight*1.96,width*2.55))
      : Math.min(height*2.1,Math.max(width,Math.min(area.offsetHeight*1.8,width*1.25))))
    viewport=view(width,height,fieldWidth,top,bottom)
    stage.style.width=fieldWidth+'px'
    const targetWidth=Math.min(canvas.dataset.renderer==='canvas'?1056:phone?1440:1536,fieldWidth*Math.min(devicePixelRatio,phone?1.8:1.4))
    const pixels=Math.max(690,Math.round(targetWidth*quality/3)*3)
    if (pixels!==canvas.width) {
      canvas.width=pixels
      canvas.height=pixels*2/3
      c.setTransform(pixels/1536,0,0,pixels/1536,0,0)
    }
  }
  const resize=new ResizeObserver(measure)
  resize.observe(root)
  resize.observe(area)
  signal.addEventListener('abort',()=>{resize.disconnect();b.effect=undefined},{once:true})
  measure()
  function fallback() {
    if (signal.aborted) return
    field?.dispose()
    field=null
    stage.querySelector('.sb-live')?.remove()
    canvas.dataset.renderer='canvas'
    stage.classList.add('sb-software')
    measure()
    stage.style.backgroundImage='url('+backdrops[2]+')'
    void prepareBlades()
  }
  void resource.then(({canvas:world,field:live,controller})=>{
    if (signal.aborted) {controller.abort(); return}
    signal.addEventListener('abort',()=>controller.abort(),{once:true})
    field=live
    if (!field || world.getContext('webgl2')?.isContextLost()) { fallback(); return }
    world.className='sb-live'
    world.setAttribute('aria-hidden','true')
    world.addEventListener('webglcontextlost',fallback,{signal})
    canvas.before(world)
    canvas.dataset.renderer='three'
  })
  function paint(mouse:Point|null,alpha=1,paused=false) {
    if (!width || !height) return
    const stamp=performance.now()
    if (!paused && quality>.56 && last) {
      const ms=stamp-last
      if (ms>27) slow++
      // Do not wait for 80 slow frames to reduce the pixel load. Ignore
      // a single hitch (shader warm-up, resize, returning to the tab).
      if (++samples>=18 || (ms>64&&slow>=4)) {
        if (slow>=7 || (ms>64&&slow>=4)) {quality=quality===1&&ms<80?.76:.56;measure()}
        slow=samples=0
      }
    }
    last=paused?0:stamp
    const {s,cast,particles,shake}=update(alpha,opts.reduced)
    // In landscape, briefly frame the whole party before the melee closes.
    // Scale the overlay, click projection and field together with one transform.
    const room=viewport.bottom-viewport.top
    const compact=usesKingCombat(b.setup)&&width>height&&room<350
    const fit=Math.min(1,room/((compact?606:usesKingCombat(b.setup)?584:670)*viewport.scale))
    const t=opts.reduced||b.setup.quick||b.setup.mode==='charge'||b.setup.mode==='targets'?0:Math.min(1,b.time/2600)
    const intro=width>height && room<740 && fit<1 ? 1-t*t*(3-2*t) : 0
    zoom=1-(1-fit)*intro
    const camera={...viewport,scale:viewport.scale*zoom}
    offset=follow(camera,s.player)
    offset.y+=Math.round(intro*Math.min(Math.max(0,viewport.top-160*camera.scale-offset.y),
      Math.max(0,viewport.bottom-(s.player.y+40)*camera.scale-offset.y)))
    // Keep both the hood and the timing ring clear of the HUD at the walls.
    const top=Math.round(viewport.top+35-(s.player.y-139)*camera.scale)
    // Put the combo beside the player on short screens so the opening
    // formation and crown have room above the hero and potion belt.
    const clearance=compact?48:chainEnabled(b)?32+42*max(1,.8/camera.scale):60
    const bottom=Math.round(viewport.bottom-(s.player.y+clearance)*camera.scale)
    if(usesKingCombat(b.setup)&&b.foes[0].hp){
      // Leave the stagger at the south wall above the buttons. Keep the
      // scale fixed and only pan at the edges; the hero always has priority.
      const king=cast[0]
      const y1=Math.round(viewport.top-(king.y-(compact?202:170))*camera.scale)
      const y2=Math.round(viewport.bottom-(king.y+82)*camera.scale)
      offset.y=max(y1,min(y2,offset.y))
    }
    offset.y=Math.max(top,Math.min(offset.y,bottom))
    const dx=shake*cos(b.time*.16),dy=shake*sin(b.time*.16)
    stage.style.transform='translate3d('+(offset.x+dx)+'px,'+(offset.y+dy)+'px,0) scale('+zoom+')'
    let used=0
    for (const e of s.enemies) {
      const point=indicator(camera,offset,e)
      if (!point) continue
      const marker=(compass.children[used++] as HTMLElement)??compass.appendChild(document.createElement('i'))
      marker.style.transform='translate('+point.left+'px,'+point.top+'px) rotate('+point.angle+'rad)'
    }
    while (compass.childElementCount>used) compass.lastElementChild!.remove()
    try { field?.render(s,canvas.width,opts.reduced) }
    catch(error) { console.warn('Using sprite battlefield',error);fallback() }
    if(mouse)project(cursor,mouse)
    draw(c,s,cursor,opts.reduced,mouse?'mouse':'idle',!!field)
    bladeTrail(s)
    // Hover previews the same ground bearing that a click would commit.
    // This never changes the simulation's walking or guarding direction.
    const aim=chainEnabled(b)&&mouse?toward(b.player,anchor(mouse)):undefined
    overlay(c,b,s,cast,particles,camera.scale,opts,bars,(viewport.top-offset.y)/camera.scale,(viewport.bottom-offset.y)/camera.scale,aim)
    return aim
  }
  const pointer=(x:number,y:number)=>({
    x:((x-offset.x)/(viewport.scale*zoom)-768)/scaleX,
    y:((y-offset.y)/(viewport.scale*zoom)-538)/scaleY,
  })
  // A click on an upright model refers to its feet on the arena plane.
  // Otherwise a nearby enemy below the player can project behind the hero.
  // Only correct the bearing. Reach, walls and damage stay in the simulation.
  function aimAt(x:number,y:number){return anchor(pointer(x,y))}
  function anchor(floor:Point){
    let best=1,point=floor
    for(const foe of b.foes){
      if(!foe.hp)continue
      const king=foe.role==='king'
      const height=(king?67:44)*(b.setup.quick?(king?.85:.93):1)
      const dx=(floor.x-foe.x)*scaleX/(king?42:25)
      const dy=((floor.y-foe.y)*scaleY+height)/height
      const distance=dx*dx+dy*dy
      if(distance<best){best=distance;point=foe}
    }
    return point
  }
  return {paint,pointer,aimAt,canvas}
}
