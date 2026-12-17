import { byId, PITCH, realms, type Territory } from '../../map.ts'
import { avatar, icon, onPhone, raidMarks, region, type RaidMark } from '../../ui.ts'
import { clamp, ground, locations } from './land.ts'
import { projection, type Size, type View } from './camera.ts'

type LabelBox={x:number;y:number;w:number;h:number}
const overlaps=(a:LabelBox,b:LabelBox)=>Math.abs(a.x-b.x)<a.w+b.w+4 && Math.abs(a.y-b.y)<a.h+b.h+3
type Marker={el:HTMLElement;x:number;z:number;height:number}
const move=(el:HTMLElement,x:number,y:number)=>{
  const transform=`translate3d(${Math.round(x)}px,${Math.round(y)}px,0) translate(-50%,-50%)`
  if(el.style.transform!==transform)el.style.transform=transform
}

export function labels(invalidate:()=>void){
  const banners=region('#banners')
  const claims=region('#claims')
  const compass=region('#compass')
  // The sidebar makes the board narrower than the CSS media-query viewport.
  // Measure controls on layout changes, never during a camera gesture.
  let obstacles:LabelBox[]=[]
  const resize=new ResizeObserver(()=>{
    obstacles=[]
    for(const el of document.querySelectorAll<HTMLElement>('#compass,#map-tools,#legend,[data-camera=all]')){
      const w=el.offsetWidth/2,h=el.offsetHeight/2
      if(w && h)obstacles.push({x:el.offsetLeft+w,y:el.offsetTop+h,w,h})
    }
    invalidate()
  })
  for(const el of [region('#board'),region('#map-tools'),region('#legend'),compass])resize.observe(el)
  let pins:Marker[]=[]
  let primary:number[]=[]
  let order:number[]=[]
  const castles=realms.map(({home,color,handle},id)=>{
    const button=document.createElement('button')
    button.className='capital'
    button.dataset.castle=home
    button.dataset.owner=String(id)
    button.style.setProperty('--tone',color)
    button.innerHTML=`<span class="castle-target"></span><span class="banner">${avatar(id)}<span class="handle">${handle}</span>
      <span class="land-count">${icon('Hexagon',14)}<b></b></span></span>`
    banners.append(button)
    return {button,banner:button.querySelector('.banner') as HTMLElement,badge:button.querySelector('.castle-target') as HTMLElement}
  })
  function update(territory:Territory,marks:Map<string,RaidMark>,major:number[],seat:number|null,available:Set<number>){
    primary=major
    order=[...major,...realms.map((_,i)=>i).filter(i=>!major.includes(i))]
    const totals=realms.map(()=>0)
    for(const id of Object.values(territory))if(id!==undefined)totals[id]++
    castles.forEach(({button,badge,banner},id)=>{
      const {handle,home}=realms[id]
      button.classList.toggle('major',major.includes(id))
      button.classList.toggle('minor',!major.includes(id))
      const state=id===seat?'Your capital':available.has(id)?'Available to raid':'View castle'
      const desc=`${handle}, ${totals[id]} hexes · ${home} · ${state}`
      button.setAttribute('aria-label',desc)
      button.title=desc
      banner.querySelector('b')!.textContent=String(totals[id])
      badge.innerHTML=id===seat ? icon('Crown',14) : available.has(id)?icon('Swords',14):''
    })
    claims.replaceChildren()
    pins=Array.from(marks,([id,mark])=>{
      const el=document.createElement('span')
      el.className='claim '+mark
      el.innerHTML=`${icon(raidMarks[mark].icon,20)}<b>${id}</b>`
      claims.append(el)
      const cell=byId[id],x=cell.x/PITCH,z=cell.y/PITCH
      return {el,x,z,height:ground(x,z)}
    })
  }

  function position(v:View,size:Size){
    const {w,h}=size
    const phone=onPhone.matches, {screen}=projection(v,size)
    const tight=v.scale<52||phone
    const hide=v.scale<27,scale=v.scale
    compass.style.transform=`rotate(${v.yaw}rad)`
    if(claims.hidden!==hide)claims.hidden=hide
    claims.classList.toggle('small',tight)
    banners.classList.toggle('compact',tight)
    const occupied=obstacles.slice()
    for(const {el,x,z,height} of pins){
      const p=screen(x,z,height)
      if(!hide)occupied.push({...p,w:tight?15:23,h:tight?15:22})
      move(el,p.x,p.y)
    }
    const hits=clamp(scale*1.34,22,238)
    banners.style.setProperty('--reach',Math.round(hits)+'px')
    // Reserve the strongholds first, then place the names around them. Hide
    // a minor label if none of the candidate positions leaves the front clear.
    const spots=locations.map(p=>screen(p.x,p.z))
    for(const {x,y} of spots)occupied.push({x,y:y-scale*.355,w:scale*.684,h:scale*.947})
    for(const id of order){
      const {button,banner}=castles[id],p=spots[id]
      const main=primary.includes(id)
      const visible=p.x>=-hits && p.x<=w+hits && p.y>=-hits && p.y<=h+hits*1.7
      if(button.hidden===visible)button.hidden=!visible
      if(!visible)continue
      const anchor=p.y-scale*.306
      move(button,p.x,anchor)
      let show=false
      if(!hide && (main || (!phone && scale>=48))){
        const len=realms[id].handle.length
        const hw=tight?len*3.3+8:main?len*4.05+54:len*3.8+26
        const hh=tight?12:main?17:14
        const down=p.y+scale*.787+hh, up=p.y-scale*(Math.sin(v.tilt)*1.89+.163)-hh
        const offsets=main?[0,-hw*.51,hw*.51]:[0]
        const levels=main&&tight?[down,up,down+18,up-18,down+36]:[down,up]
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
      if(banner.hidden===show)banner.hidden=!show
    }
  }
  return {update,position}
}
