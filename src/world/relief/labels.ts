import { byId, PITCH, type Territory } from '../../map.ts'
import { roster as realms } from '../roster.ts'
import { avatar, icon, onPhone, raidMarks, region, type RaidMark } from '../../ui.ts'
import { clamp, crowded, ground, locations } from './land.ts'
import { projection, type Size, type View } from './camera.ts'
import { castleHover } from '../../castleHover.ts'

type LabelBox={x:number;y:number;w:number;h:number}
const overlaps=(a:LabelBox,b:LabelBox)=>Math.abs(a.x-b.x)<a.w+b.w+4 && Math.abs(a.y-b.y)<a.h+b.h+3
type Marker={el:HTMLElement;x:number;z:number;height:number;round?:boolean}
// Browsers normalize transform strings, so comparing style.transform to
// the authored text misses even when the rounded position didn't change.
const positions=new WeakMap<HTMLElement,{x:number;y:number}>()
const move=(el:HTMLElement,x:number,y:number)=>{
  x=Math.round(x);y=Math.round(y)
  const last=positions.get(el)
  if(last&&last.x===x&&last.y===y)return
  if(last){last.x=x;last.y=y}
  else positions.set(el,{x,y})
  el.style.transform=`translate3d(${x}px,${y}px,0) translate(-50%,-50%)`
}

export function labels(invalidate:()=>void,signal?:AbortSignal,elevation=ground){
  const banners=region('#banners')
  const refreshHover=castleHover(region('#board'),banners,signal)
  const claims=region('#claims')
  const compass=region('#compass')
  // The sidebar makes the board narrower than the CSS media-query viewport.
  // Measure controls on layout changes, never during a camera gesture.
  let obstacles:LabelBox[]=[]
  let lastView:View|undefined,lastSizes:number[]|undefined,lastWidth=0,lastHeight=0,lastPhone=false
  const resize=new ResizeObserver(()=>{
    lastView=undefined
    obstacles=[]
    for(const el of document.querySelectorAll<HTMLElement>('#compass,#map-tools,#legend,[data-camera=all]')){
      const w=el.offsetWidth/2,h=el.offsetHeight/2
      if(w && h)obstacles.push({x:el.offsetLeft+w,y:el.offsetTop+h,w,h})
    }
    invalidate()
  })
  for(const el of [region('#board'),region('#map-tools'),region('#legend'),compass])resize.observe(el)
  signal?.addEventListener('abort',()=>resize.disconnect(),{once:true})
  let pins:Marker[]=[]
  let primary:number[]=[]
  let order:number[]=[]
  function create(id:number){
    const {home,color,handle}=realms[id]
    const button=document.createElement('button')
    button.className='capital'
    button.dataset.castle=home
    button.dataset.owner=String(id)
    button.style.setProperty('--tone',color)
    button.innerHTML=`<span class="atlas-ring" aria-hidden="true"></span><span class="castle-target"></span><span class="banner"><span class="handle">${handle}</span>
      <span class="land-count">${icon('Hexagon',14)}<b></b></span></span>`
    banners.append(button)
    return {button,portrait:false,banner:button.querySelector('.banner') as HTMLElement,badge:button.querySelector('.castle-target') as HTMLElement}
  }
  const castles=realms.map((_,i)=>create(i))
  let site:string|undefined,resources=false
  function update(territory:Territory,totals:number[],marks:Map<string,RaidMark>,major:number[],seat:number|null,available:Set<number>,siteId?:string,captured:string[]=[],plots?:Map<string,HTMLElement>,practice?:Set<number>){
    lastView=undefined
    site=siteId
    resources=!!plots
    while(castles.length<realms.length)castles.push(create(castles.length))
    while(castles.length>realms.length)castles.pop()!.button.remove()
    primary=major
    order=[...major,...realms.map((_,i)=>i).filter(i=>!major.includes(i))]
    castles.forEach(({button,badge,banner},id)=>{
      const {handle,home}=realms[id]
      button.dataset.castle=home
      button.classList.toggle('close-keeps',crowded(id))
      button.classList.toggle('major',major.includes(id))
      button.classList.toggle('minor',!major.includes(id))
      const state=id===seat?'Your capital':available.has(id)?'Available to raid':practice?.has(id)?'Practice raid':'View castle'
      const desc=`${handle}, ${totals[id]} hexes · ${home} · ${state}`
      button.setAttribute('aria-label',desc)
      banner.querySelector('b')!.textContent=String(totals[id])
      badge.innerHTML=id===seat ? icon('Crown',14) : available.has(id)?icon('Swords',14):practice?.has(id)?icon('Gamepad2',14):''
    })
    claims.replaceChildren()
    if(site){
      const cell=byId[site],x=cell.x/PITCH,z=cell.y/PITCH
      const el=document.createElement('span')
      el.className='claim site-flag'
      el.innerHTML=icon('Castle',20)+'<b>'+site+'</b>'
      claims.append(el)
      pins=[{el,x,z,height:elevation(x,z)}]
      return
    }
    pins=Array.from(marks,([id,mark])=>{
      const el=document.createElement('span')
      el.className='claim '+mark
      if(plots)el.dataset.plot=id
      el.innerHTML=`${icon(raidMarks[mark].icon,20)}<b>${id}</b>`
      claims.append(el)
      const cell=byId[id],x=cell.x/PITCH,z=cell.y/PITCH
      return {el,x,z,height:elevation(x,z)}
    })
    for(const id of captured){
      const owner=territory[id]
      if(owner===undefined||marks.has(id))continue
      const el=document.createElement('span')
      el.className='claim veteran'
      el.style.setProperty('--owner',realms[owner].color)
      el.innerHTML=icon('Flag',15)
      claims.append(el)
      const x=byId[id].x/PITCH,z=byId[id].y/PITCH
      pins.push({el,x,z,height:elevation(x,z)})
    }
    if(plots)for(const [id,el] of plots){
      const x=byId[id].x/PITCH,z=byId[id].y/PITCH
      claims.append(el)
      pins.push({el,x,z,height:elevation(x,z),round:true})
    }
  }

  function position(v:View,size:Size,sizes:number[]){
    const {w,h}=size
    const phone=onPhone.matches
    // Hover and terrain streaming redraw the canvas without changing
    // camera, obstacle placement or castle footprints.
    if(lastView===v&&lastSizes===sizes&&w===lastWidth&&h===lastHeight&&phone===lastPhone)return
    lastView=v;lastSizes=sizes;lastWidth=w;lastHeight=h;lastPhone=phone
    const {screen}=projection(v,size)
    const tight=v.scale<64||phone
    const hide=v.scale<27&&!site,scale=v.scale
    compass.style.transform=`rotate(${v.yaw}rad)`
    if(claims.hidden!==hide)claims.hidden=hide
    claims.classList.toggle('small',tight)
    banners.classList.toggle('compact',tight)
    banners.classList.toggle('regional',hide&&!resources)
    banners.classList.toggle('show-targets',tight && scale>=38)
    const occupied=obstacles.slice()
    if(!hide)for(const {el,x,z,height,round} of pins){
      const p=screen(x,z,height)
      // Resource pins stay on the hex center, even as it passes a control
      // or leaves the viewport. Only raid stakes can slide to stay readable.
      if(round){
        const radius=tight?11:14
        const box={x:p.x,y:p.y,w:radius,h:radius}
        const outside=p.x<radius||p.x>w-radius||p.y<radius||p.y>h-radius||obstacles.some(r=>overlaps(r,box))
        if(el.hidden!==outside)el.hidden=outside
        if(!outside){
          occupied.push(box)
          move(el,p.x,p.y)
        }
        continue
      }
      const hw=tight?15:23,hh=tight?15:22
      const box={x:clamp(p.x,hw+1,w-hw-1),y:clamp(p.y,hh+1,h-hh-1),w:hw,h:hh}
      // When a control covers a stake, slide it just far enough to clear
      // the control. Never let a label migrate into the adjacent tile.
      for(const r of obstacles){
        if(!overlaps(r,box))continue
        const l=r.x-r.w-hw-5,u=r.y-r.h-hh-4,right=r.x+r.w+hw+5,b=r.y+r.h+hh+4
        const dx=right>w-hw||box.x<r.x&&l>=hw?l:right
        const dy=b>h-hh||box.y<r.y&&u>=hh?u:b
        if(Math.abs(dx-p.x)*Math.cos(v.tilt)<Math.abs(dy-p.y))box.x=dx
        else box.y=dy
      }
      const outside=Math.abs(box.x-p.x)>.26*scale||Math.abs(box.y-p.y)>.26*scale*Math.cos(v.tilt)
        ||box.x<hw||box.y<hh||box.x>w-hw||box.y>h-hh
      if(el.hidden!==outside)el.hidden=outside
      if(outside)continue
      occupied.push(box)
      move(el,box.x,box.y)
    }
    const hits=Math.max(scale*1.34,12)
    const width=Math.round(hits)+'px'
    if(banners.style.getPropertyValue('--reach')!==width)banners.style.setProperty('--reach',width)
    // A tilted tower can project well above the square around its footprint.
    const roof=Math.max(0,Math.round(((Math.sin(v.tilt)*1.9-.14)*scale/hits-.5)*100))+'%'
    if(banners.style.getPropertyValue('--roof')!==roof)banners.style.setProperty('--roof',roof)
    // Reserve the strongholds first, then place the names around them. Hide
    // a minor label if none of the candidate positions leaves the front clear.
    const spots=locations.map(p=>screen(p.x,p.z))
    // Keep the shield just above the pennant. When the view rotates, a
    // resource pin can sit directly behind it, so try the shoulders too.
    if(resources&&scale>=38)spots.forEach(({x,y},id)=>{
      const {badge}=castles[id]
      if(!badge.firstChild)return
      const keep=scale*(sizes[id]??1),radius=tight?10:12
      const anchor=y-keep*.306
      const rise=keep*Math.max(.714,Math.sin(v.tilt)*1.62-.103)+radius+2
      const box={x,y:anchor-rise,w:radius,h:radius}
      if(occupied.some(other=>overlaps(other,box))){
        box.y=anchor-keep*.357
        box.x=x-keep*.698
        if(occupied.some(other=>overlaps(other,box)))box.x=x+keep*.698
        if(occupied.some(other=>overlaps(other,box))){
          // At very steep angles leave priority to the tappable plot pins.
          box.x=x
          box.y=anchor
        }
      }
      occupied.push(box)
      move(badge,box.x-x,box.y-anchor)
    })
    if(!hide)spots.forEach(({x,y},i)=>{
      const keep=scale*(sizes[i]??1)
      occupied.push({x,y:y-keep*.355,w:keep*.684,h:keep*.947})
    })
    for(const id of order){
      const {button,banner}=castles[id],p=spots[id]
      const main=primary.includes(id)
      const visible=p.x>=-hits && p.x<=w+hits && p.y>=-hits && p.y<=h+hits*1.7
      if(button.hidden===visible)button.hidden=!visible
      if(!visible)continue
      const factor=sizes[id]??1
      const keep=scale*factor
      const reach=String(Math.min(1.15,Math.max(.72,factor)).toFixed(3))
      if(button.style.getPropertyValue('--extent')!==reach)button.style.setProperty('--extent',reach)
      const anchor=p.y-keep*.306
      move(button,p.x,anchor)
      let show=false
      if(!hide && (main || (!phone && scale>=48))){
        const len=realms[id].handle.length
        const hw=tight?len*3.3+8:main?len*4.05+54:len*3.8+26
        const hh=tight?12:main?17:14
        const down=p.y+keep*.787+hh, up=p.y-keep*(Math.sin(v.tilt)*1.89+.163)-hh
        const offsets=main?[0,-hw*.51,hw*.51]:[0]
        const levels=main?[down,up,down+18,up-18,down+36]:[down,up]
        if(resources) levels.push(down+scale*.42,up-scale*.42,down+scale*.66,up-scale*.66)
        outer:for(const y of levels)for(const dx of offsets){
          const x=clamp(p.x+dx,hw+6,w-hw-6)
          const rect={x,y,w:hw,h:hh}
          if(y<hh+5 || y>h-hh-6 || Math.abs(x-p.x)>hw*.76 || occupied.some(r=>overlaps(r,rect)))continue
          occupied.push(rect)
          move(banner,x-p.x,y-anchor)
          show=true
          break outer
        }
      }
      // The overview needs the keep and its hit target, but no portraits.
      if(show&&!tight&&!castles[id].portrait){
        banner.insertAdjacentHTML('afterbegin',avatar(id))
        castles[id].portrait=true
      }
      if(banner.hidden===show)banner.hidden=!show
    }
    refreshHover()
  }
  return {update,position}
}
