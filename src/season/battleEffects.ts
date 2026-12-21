import type {Point} from '../raid/combat.ts'
import { quality } from '../raid/live/quality.ts'
// Screen-space accents shared by the live rigs and the sprite battlefield.
// All variation is a function of event age, including on a paused frame.
type Pen=CanvasRenderingContext2D
const {sin,cos,PI,min}=Math
const tau=2*PI

function glow(c:Pen,x:number,y:number,r:number,color:string){
  const light=c.createRadialGradient(x,y,0,x,y,r)
  light.addColorStop(0,'#fffef5')
  light.addColorStop(.18,color+'af')
  light.addColorStop(.56,color+'42')
  light.addColorStop(1,color+'00')
  c.fillStyle=light
  c.fillRect(x-r,y-r,2*r,2*r)
}

function shard(c:Pen,x:number,y:number,angle:number,length:number,width:number,color:string){
  const dx=cos(angle),dy=sin(angle)
  c.beginPath()
  c.moveTo(x+dx*length,y+dy*length)
  c.lineTo(x-dy*width,y+dx*width)
  c.lineTo(x-dx*length*.4,y-dy*length*.4)
  c.lineTo(x+dy*width,y-dx*width)
  c.closePath()
  c.fillStyle=color
  c.fill()
}

export function focus(c:Pen,x:number,y:number,f:number,quiet:boolean){
  c.save()
  c.translate(x,y)
  c.globalAlpha*=.38+.62*f
  glow(c,0,0,quiet?21:22+35*f,'#18caff')
  if(!quiet){
    c.rotate(f*2.3)
    const r=18+20*(1-f)
    for(let i=0;i<4;i++){
      c.rotate(PI/2)
      c.beginPath();c.arc(0,0,r,.25,1.27)
      c.lineWidth=1+2*f;c.strokeStyle='#89f5ff';c.stroke()
      shard(c,r,0,0,5+5*f,3,'#ffffff')
    }
  }
  c.restore()
}

export function lightning(c:Pen,x:number,y:number,tx:number,ty:number,f:number,quiet:boolean){
  c.save()
  c.translate(x,y)
  const length=Math.hypot(tx-x,ty-y)
  c.rotate(Math.atan2(ty-y,tx-x))
  // Endpoints stay fixed. Bend the middle of the discharge even at melee range.
  const amplitude=quiet?0:min(42,14+length*.14)*(1-f*.55)
  const bend=(u:number)=>sin(PI*u)*amplitude*(.66+.54*sin(29*u+f*9)+.37*sin(53*u-f*6))
  c.globalAlpha=1-f*f
  c.beginPath()
  c.moveTo(0,0)
  for(let i=1;i<14;i++)c.lineTo(length*i/14,bend(i/14))
  c.lineTo(length,0)
  if(!quiet){
    c.lineWidth=22*(1-f);c.strokeStyle='#157aff66';c.stroke()
    c.lineWidth=10*(1-f);c.strokeStyle='#1be7ffbf';c.stroke()
  }
  c.lineWidth=3;c.strokeStyle='#e6ffff';c.stroke()
  if(!quiet){
    for(let i=1;i<=3;i++){
      const u=i*3/14,h=bend(u),w=amplitude*(i===2?1:-1)
      c.beginPath();c.moveTo(u*length,h)
      c.lineTo(u*length+9,h+w*.64);c.lineTo(u*length+5,h+w*.71)
      c.lineTo(u*length+16,h+w*1.42)
      c.lineWidth=2*(1-f);c.strokeStyle='#c6ffff';c.stroke()
    }
    glow(c,length,0,68*(1-f),'#39baff')
  }
  c.restore()
}

// Side streamers only during actual travel, behind the shoulders. Never
// extend the drawn lane or cover the sidestep hints during preparation.
export function chargeWake(c:Pen,x:number,y:number,dir:number,age:number){
  c.save()
  c.translate(x,y-48);c.scale(1,.8);c.rotate(dir)
  const length=min(174,age*.75)
  for(let s=-1;s<=1;s+=2){
    for(let i=0;i<3;i++){
      const w=s*(60+i*10),d=length*(1-i*.21)
      c.beginPath()
      c.moveTo(11,w);c.quadraticCurveTo(-d*.37,w*1.22,-d,w*1.13)
      c.quadraticCurveTo(-d*.43,w*1.04,11,w)
      c.fillStyle=i===0?'#ff933aaf':'#ffcea575';c.fill()
      c.beginPath();c.moveTo(7,w);c.quadraticCurveTo(-d*.34,w*1.18,-d*.82,w*1.13)
      c.strokeStyle=i?'#ffac558c':'#ffe5a6';c.lineWidth=i?1.5:3;c.stroke()
    }
    for(let i=0;i<8;i++){
      const f=(age/325+.381*i)%1
      shard(c,-length*f,s*(56+23*sin(i*17)+f*27),PI,4+10*f,1.8,i%2?'#ffd075':'#ff7c33')
    }
  }
  c.restore()
}

type Clash='hit'|'guard'|'parry'|'break'
export function contact(c:Pen,x:number,y:number,f:number,tint:string,heavy:boolean,kind:Clash,angle?:number){
  c.save()
  c.translate(x,y)
  const parry=kind==='parry',covered=kind==='guard'
  const strong=heavy||parry
  const low=quality.particles==='low',rich=quality.particles==='high'
  const bearing=angle??-.28
  const spread=1-(1-f)**3
  const flash=Math.max(0,1-f*2.6)
  // A brief white-hot core, then a narrower streak on the plane of contact.
  if(flash>0){
    c.globalAlpha=flash
    glow(c,0,0,(strong?64:42)*(.48+.52*flash),tint)
    if(!low){
      for(let i=0;i<4;i++){
        const a=bearing+i*PI/2
        const reach=(i%2?23:strong?79:42)*flash
        shard(c,0,0,a,reach,3.1*flash,i%2?tint:'#fffde4')
      }
    }
  }
  // A perfect parry echoes the compass sewn onto the player's buckler.
  // A normal block throws steel sparks but never earns this gold star.
  if(parry&&!low){
    const r=16+72*Math.sqrt(f)
    c.globalAlpha=(1-f)**2
    c.strokeStyle='#fff1ba'
    c.lineWidth=1.65
    for(let i=0;i<8;i++){
      const a=i*PI/4
      const d=(i%2?.81:.66)*r
      shard(c,d*cos(a),d*sin(a),a,(i%2?10:24)*(1-f),i%2?2.1:4,i%2?'#64ffe4':'#ffedb2')
      c.beginPath();c.arc(0,0,r*.83,a-.24,a+.24);c.stroke()
    }
  }
  const count=low?(strong?7:4):strong?(rich?24:15):rich?13:9
  for(let i=0;i<count;i++){
    const a=angle===undefined||parry?i*2.4+.29:bearing+sin(i*2.4)*(covered?1.77:1.23)+(i%6===3?PI:0)
    const speed=(covered?58:strong?122:81)*(.45+.55*(.5+.5*sin(i*41.14)))
    const distance=speed*spread
    const fall=39+(i%4)*9
    const sx=distance*cos(a),sy=distance*sin(a)+fall*f*f-18*f
    const v=3*speed*(1-f)**2
    const heading=Math.atan2(v*sin(a)+2*fall*f-18,v*cos(a))
    const len=1.4+(strong?16:10)*(1-f)**2
    c.globalAlpha=(1-f)*(.76+.24*sin(i*1.7+11*f))
    const brass=kind==='break'&&i%3===1
    if(brass){
      shard(c,sx,sy,a+7*f,len*.77,4.1,'#805135')
      shard(c,sx,sy-1,a+7*f,len*.73,2.4,'#ffcf79')
    }else{
      if(rich&&i%3===0&&f<.58)glow(c,sx,sy,10*(1-f),tint)
      shard(c,sx,sy,heading+PI,len,1.1+1.28*(1-f),i%3?(covered?'#bceaff':tint):'#ffbf5c')
      if(!low)shard(c,sx,sy,heading+PI,len*.65,.92,'#ffffed')
    }
  }
  c.restore()
}

export function fracture(c:Pen,x:number,y:number,r:number,f:number){
  c.save()
  c.translate(x,y);c.scale(1,.8)
  const rich=quality.particles!=='low'
  const glowEdge=c.createRadialGradient(0,0,.4*r,0,0,r)
  glowEdge.addColorStop(0,'#ff7e2100')
  glowEdge.addColorStop(.74,'#fd8b2417')
  glowEdge.addColorStop(.96,'#ffd37587')
  glowEdge.addColorStop(1,'#ff7e2100')
  c.globalAlpha=(1-f)**2
  c.fillStyle=glowEdge;c.fillRect(-r,-r,2*r,2*r)
  // Keep the floor detail outside the fighters' silhouettes. All fragments
  // are decorative and stay inside the resolved area.
  const rays=rich?13:7
  for(let i=0;i<rays;i++){
    c.rotate(tau/rays)
    const d=r*(.81+.14*sin(3.92*i))
    const offset=sin(i*8.1+1)*.115*d
    c.globalAlpha=1-f
    c.beginPath()
    c.moveTo(.4*d,0);c.lineTo(d*.59,offset);c.lineTo(d*.73,-offset*.28);c.lineTo(d,offset*1.18)
    if(i%2===0){c.moveTo(d*.59,offset);c.lineTo(d*.76,offset+13)}
    c.lineWidth=4;c.strokeStyle='#261d28';c.stroke()
    c.lineWidth=1.55;c.strokeStyle='#ffbd70';c.stroke()
    const u=d*(.4+.6*(1-(1-f)**3)),v=-127*f*(1-f)
    shard(c,u,0,0,9,3,'#19131ca3')
    shard(c,u,v,i+f*4,11-6*f,6-3*f,'#513840')
    shard(c,u,v-2,i+f*4,7-4*f,3-2*f,'#f6bb78')
    if(rich){
      c.beginPath();c.arc(0,0,r-8,-.14,.14)
      c.lineWidth=2.1;c.strokeStyle='#ffb351';c.stroke()
      shard(c,r-8,0,0,5,3,'#fff8bf')
      if(i%2===0)glow(c,u,v,22*(1-f),'#ff8e2f')
    }
  }
  c.restore()
}

// History is local to one actor and one strike. Taking only one sample per
// tick keeps repeats, hit-stop and paused frames from changing the texture.
export function bladeRibbon(){
  const n=16
  const points=Array.from({length:n},()=>({x:0,y:0,hx:0,hy:0,t:0}))
  let head=0,count=0,stroke=-1
  const at=(i:number)=>points[(head-i+n)%n]
  return (c:Pen,key:number,now:number,tip:Point,hilt:Point,tint:string,power:boolean)=>{
    const last=at(0),life=power?115:89
    if(key!==stroke||now-last.t>life||now<last.t){
      count=0
      stroke=key
    }
    if(!count||now!==last.t){
      head=(head+1)%n
      const p=at(0)
      p.x=tip.x;p.y=tip.y;p.hx=hilt.x;p.hy=hilt.y;p.t=now
      count=min(n,count+1)
    }
    while(count>1&&now-at(count-1).t>=life)count--
    if(count<2)return
    const first=at(0),end=at(count-1)
    const span=Math.hypot(first.x-end.x,first.y-end.y)
    if(span<4)return
    const rich=quality.particles==='high'
    // Two smooth boundaries at different distances down the blade. The
    // trailing edge narrows to the tip as the sample ages.
    function curve(depth:number,reverse=false){
      let x=0,y=0
      for(let i=0;i<count;i++){
        const j=reverse?count-i-1:i,p=at(j)
        const u=depth*(1-(now-p.t)/life)
        const a=p.x+(p.hx-p.x)*u,b=p.y+(p.hy-p.y)*u
        if(!i){
          if(reverse)c.lineTo(a,b)
          else c.moveTo(a,b)
        }else c.quadraticCurveTo(x,y,(x+a)*.5,(y+b)*.5)
        x=a;y=b
      }
      c.lineTo(x,y)
    }
    c.save()
    c.globalAlpha=min(1,span/62)
    const ink=c.createLinearGradient(end.x,end.y,first.x,first.y)
    ink.addColorStop(0,tint+'00')
    ink.addColorStop(.6,tint+'88')
    ink.addColorStop(1,'#fffde5e6')
    c.fillStyle=ink
    c.strokeStyle=ink
    c.lineCap='round'
    const opacity=c.globalAlpha
    c.beginPath();curve(0);curve(.64,true)
    c.globalAlpha=opacity*(power?.49:.37);c.fill()
    c.beginPath();curve(0);curve(.15,true)
    c.globalAlpha=opacity*.67;c.fill()
    c.beginPath();curve(0)
    c.globalAlpha=opacity*.32;c.lineWidth=power?12:8;c.stroke()
    c.globalAlpha=opacity;c.lineWidth=power?3.6:2.4;c.stroke()
    if(rich){
      c.lineWidth=1.25
      c.beginPath();curve(.28);curve(.53);c.stroke()
      c.globalAlpha=opacity*.65
      glow(c,first.x,first.y,power?28:19,tint)
    }
    c.restore()
  }
}

// A strike is instantaneous. Its bevel appears across the whole legal
// sector on the same tick and fades in place, even when the swing misses.
export function imprint(c:Pen,p:Point,dir:number,half:number,r:number,sign:number,f:number,tint:string,power:boolean,quiet:boolean){
  c.save()
  c.translate(p.x,p.y-28);c.scale(1,.8);c.rotate(dir);c.scale(1,-sign)
  const fade=(1-f)**2
  const width=power?39:27
  const wash=c.createRadialGradient(0,0,r-width,0,0,r)
  wash.addColorStop(0,tint+'00')
  wash.addColorStop(.56,tint+'48')
  wash.addColorStop(.87,tint+'db')
  wash.addColorStop(.96,'#fffde3')
  wash.addColorStop(1,tint+'90')
  c.globalAlpha=fade
  c.beginPath()
  c.arc(0,0,r,-half,half)
  for(let i=0;i<=32;i++){
    const u=i/32,theta=half*(1-u*2),d=r-width*sin(u*PI)*(.53+u*.95)
    c.lineTo(cos(theta)*d,sin(theta)*d)
  }
  c.closePath();c.fillStyle=wash;c.fill()
  c.beginPath();c.arc(0,0,r,-half,half)
  c.strokeStyle='#fffbe6';c.lineWidth=power?3:2;c.stroke()
  if(!quiet&&quality.particles!=='low'){
    // Broken engraved lines just inside the rim, with a hot leading point.
    c.strokeStyle=tint
    for(let i=0;i<4;i++){
      c.beginPath()
      c.arc(0,0,r-7-i*5,half*(-.94+i*.18),half*(.69-.26*i))
      c.lineWidth=i?1:2;c.stroke()
    }
    const a=-half*.84
    glow(c,r*cos(a),r*sin(a),power?34:21,tint)
    for(let i=0;i<(power?14:8);i++){
      const angle=sin(i*17.37)*half*.94
      const d=r-9-(8+f*17)*(1+cos(2.4*i))
      shard(c,d*cos(angle),d*sin(angle),angle-PI/2,3+4*(i%3),1.3,i%2?tint:'#fff9de')
    }
  }
  c.restore()
}

// Anchor the wake to actual displacement, including a dash stopped by a wall.
export function dashWake(c:Pen,from:Point,to:Point,age:number,travel:number){
  const dx=to.x-from.x,dy=to.y-from.y
  const length=Math.hypot(dx,dy)
  if(length<10||age>=travel)return
  const f=age/travel,low=quality.particles==='low'
  c.save()
  c.translate(from.x,from.y-36);c.rotate(Math.atan2(dy,dx))
  const wake=c.createLinearGradient(0,0,length,0)
  wake.addColorStop(0,'#1ba89b00')
  wake.addColorStop(.48,'#44fff6bf')
  wake.addColorStop(.88,'#cdfff8')
  wake.addColorStop(1,'#5df3ee00')
  c.fillStyle=c.strokeStyle=wake
  const alpha=min(1,length/55)*(1-f*f)
  for(let i=0;i<(low?2:5);i++){
    const side=i%2?1:-1,w=side*(18+i*4)
    const x=length*(f*.69+.06*i),y=w*(.26+f*.7)
    c.beginPath();c.moveTo(x,y)
    c.quadraticCurveTo((x+length)*.5,w*1.34,length,w*.91)
    c.globalAlpha=alpha*(i<2?.85:.58);c.lineWidth=i<2?2:1.2;c.stroke()
    c.quadraticCurveTo((x+length)*.5,w*.68,x,y)
    c.globalAlpha=alpha*.28;c.fill()
  }
  if(!low)for(let i=0;i<14;i++){
    const u=(i*.618)%1
    c.globalAlpha=alpha*u
    shard(c,length*u,(i%2?1:-1)*(11+19*u+18*f),0,4+8*u,1.4,i%3?'#74fff0':'#ffe2a1')
  }
  c.restore()
}
