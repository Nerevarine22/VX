import { gesture, shortest, type Contact, type Size, type View } from './camera.ts'
import { icon, region } from '../../ui.ts'
import { compassRose } from '../../board.ts'
import { realms } from '../../map.ts'

type Controls={
  size:Size
  view:()=>View
  set:(next:View,animate?:number)=>void
  home:()=>void
  all:()=>void
  grid:()=>void
  motion:()=>void
  preciseTaps?:boolean
  inspect:(point?:Contact,tile?:string)=>void
  select:(point:Contact,castle?:number,tile?:string)=>void
}

export function controls(world:HTMLElement,ui:Controls,signal?:AbortSignal){
  const {size}=ui
  const board=region('#board')
  let origin:DOMRect|undefined
  const point=(e:MouseEvent)=>{
    // The board stays fixed during a drag. Don't synchronously re-layout
    // every castle label for each pointer of a two-finger gesture.
    const bounds=origin??board.getBoundingClientRect()
    return {x:e.clientX-bounds.left,y:e.clientY-bounds.top}
  }
  const center=()=>({x:size.w/2,y:size.h/2})
  const turn=(yaw:number,tilt=0)=>ui.set(gesture(ui.view(),size,center(),center(),1,yaw,tilt),235)
  const zoom=(scale:number)=>ui.set(gesture(ui.view(),size,center(),center(),scale,0),195)
  const north=region('#compass')
  north.removeAttribute('aria-hidden')
  north.innerHTML=`<button type="button" title="Face north" aria-label="Face north" data-camera="north">${compassRose()}</button>`
  north.onclick=()=>turn(-ui.view().yaw)
  const all=document.createElement('button')
  all.dataset.camera='all'
  all.setAttribute('aria-label','View all castles')
  all.innerHTML=`${icon('MapIcon',17)} World <b>${realms.length}</b>`
  all.onclick=ui.all
  board.append(all)

  const tools=region('#map-tools')
  const key=(name:string,label:string,glyph:Parameters<typeof icon>[0])=>
    `<button data-camera="${name}" aria-label="${label}" title="${label}">${icon(glyph,19)}</button>`
  tools.innerHTML=key('motion','Animate map scenery','Wind')+key('grid','Toggle borders, grid and labels','Layers')+
    `<div class="turn-camera">${key('left','Rotate left (Q)','RotateCcw')}${key('right','Rotate right (E)','RotateCw')}</div>`+
    key('tilt','Change camera tilt','Box')+
    key('tools','Map options','Menu')+
    `<div>${key('in','Zoom in','Plus')}${key('out','Zoom out','Minus')}</div>`+
    key('center','Recenter map','Crosshair')
  region('[data-camera=grid]').setAttribute('aria-pressed','true')
  const menu=region('[data-camera=tools]')
  function options(open:boolean) {
    tools.classList.toggle('more',open)
    menu.setAttribute('aria-expanded',String(open))
  }
  options(false)
  document.addEventListener('pointerdown',e=>{
    if (tools.classList.contains('more')&&!tools.contains(e.target as Node))options(false)
  },{signal})
  tools.onclick=e=>{
    const el=(e.target as Element).closest('button')
    switch (el?.dataset.camera){
      case 'tools':options(!tools.classList.contains('more'));break
      case 'in':zoom(1.3);break
      case 'out':zoom(1/1.3);break
      case 'grid':ui.grid();break
      case 'motion':ui.motion();break
      case 'left':turn(-Math.PI/4);break
      case 'right':turn(Math.PI/4);break
      case 'tilt':turn(0,(ui.view().tilt>.74?.18:.93)-ui.view().tilt);break
      case 'center':ui.home();break
    }
  }
  window.addEventListener('keydown',e=>{
    if(board.closest('[hidden],[inert]') || e.ctrlKey||e.metaKey||e.altKey||e.repeat || (e.target as Element)?.closest('input,select,textarea'))return
    if(e.code==='KeyQ' || e.code==='KeyE')turn((e.code==='KeyQ'?-1:1)*Math.PI/4)
  },{signal})
  const contacts=new Map<number,Contact>()
  let dragged=false,orbit=false,start:Contact,gestureStarted=false,terrainTap=false
  const pair=()=>{
    const [a,b]=contacts.values()
    if(!b)return {...a,distance:0,angle:0}
    const x=b.x-a.x,y=b.y-a.y
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.max(12,Math.hypot(x,y)),angle:Math.atan2(y,x)}
  }
  world.addEventListener('contextmenu',e=>e.preventDefault())
  world.addEventListener('pointerdown',e=>{
    if(contacts.size>=2 || e.button>2)return
    if(!contacts.size){
      origin=board.getBoundingClientRect()
      orbit=e.button!==0||e.shiftKey
      start=point(e)
      // A touch browser can snap the synthetic click to a nearby button,
      // even across a hex edge. Save an actual terrain hit before it moves.
      terrainTap=!!ui.preciseTaps && e.pointerType==='touch' &&
        document.elementFromPoint(e.clientX,e.clientY)===world.firstElementChild
      dragged=orbit
      gestureStarted=true
    } else dragged=true
    contacts.set(e.pointerId,point(e))
    ui.inspect()
  })
  world.addEventListener('pointermove',e=>{
    if(!contacts.has(e.pointerId)){
      if(!contacts.size && e.pointerType==='mouse'){
        const tile=(e.target as Element).closest<HTMLElement>('[data-plot]')?.dataset.plot
        ui.inspect(tile||e.target===world.firstElementChild?point(e):undefined,tile)
      }
      return
    }
    const p=point(e)
    if(!dragged && Math.hypot(p.x-start.x,p.y-start.y)<5)return
    if(!world.hasPointerCapture(e.pointerId))world.setPointerCapture(e.pointerId)
    dragged=true
    board.classList.add('dragging')
    const a=pair()
    contacts.set(e.pointerId,p)
    const b=pair()
    if(orbit && contacts.size===1){
      ui.set(gesture(ui.view(),size,center(),center(),1,(b.x-a.x)*.007,(b.y-a.y)*.004))
    }else{
      ui.set(gesture(ui.view(),size,a,b,a.distance?b.distance/a.distance:1,shortest(b.angle-a.angle)))
    }
  })
  const release=(e:PointerEvent)=>{
    if(!contacts.delete(e.pointerId))return
    if(!contacts.size){origin=undefined;board.classList.remove('dragging')}
  }
  window.addEventListener('pointerup',release,{signal})
  window.addEventListener('pointercancel',release,{signal})
  window.addEventListener('blur',()=>{origin=undefined;contacts.clear();board.classList.remove('dragging')},{signal})
  window.addEventListener('resize',()=>{origin=undefined},{signal})
  world.addEventListener('pointerleave',()=>ui.inspect())
  world.addEventListener('wheel',e=>{
    e.preventDefault()
    const p=point(e)
    const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?size.h:1)
    const amount=Math.min(200,Math.max(-200,dy))
    ui.inspect()
    ui.set(gesture(ui.view(),size,p,p,Math.exp(-amount*(e.ctrlKey?.008:.00165)),0),Math.abs(amount)>50?115:0)
  },{passive:false})
  world.addEventListener('click',e=>{
    if(dragged && gestureStarted && e.detail)return
    const raw=gestureStarted && terrainTap && e.detail
    gestureStarted=false
    if(raw)return ui.select(start)
    const target=e.target as Element
    const id=target.closest<HTMLElement>('[data-castle]')?.dataset.owner
    ui.select(point(e),id===undefined?undefined:Number(id),target.closest<HTMLElement>('[data-plot]')?.dataset.plot)
  })
}
