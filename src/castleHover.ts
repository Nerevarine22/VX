import { avatar } from './ui.ts'
import { roster } from './world/roster.ts'

// One screen-space label for the whole board, independent of the map's
// zoom, ordinary nameplate visibility and portrait level of detail.
export function castleHover(board:HTMLElement, banners:HTMLElement, signal?:AbortSignal) {
  const tip=document.createElement('div')
  tip.id='castle-hover'
  tip.hidden=true
  // Each button already has a full accessible name.
  tip.setAttribute('aria-hidden','true')
  board.append(tip)
  let current:HTMLElement|undefined
  let frame=0

  function dismiss(){
    current?.classList.remove('show-portrait')
    current=undefined
    tip.hidden=true
    if(frame)cancelAnimationFrame(frame)
    frame=0
  }
  function place(){
    frame=0
    if(!current?.isConnected || current.hidden || board.classList.contains('dragging'))return dismiss()
    const sprite=current.querySelector('.keep')
    const rect=(sprite??current).getBoundingClientRect()
    const bounds=board.getBoundingClientRect()
    const top=rect.top-(parseFloat(banners.style.getPropertyValue('--roof'))||0)*rect.height/100
    if(!rect.width || rect.bottom<=bounds.top || top>=bounds.bottom ||
      rect.left>=bounds.right || rect.right<=bounds.left)return dismiss()
    const gap=12,margin=7,w=tip.offsetWidth,h=tip.offsetHeight
    const anchor=rect.left-bounds.left+rect.width/2
    const x=Math.max(margin,Math.min(bounds.width-w-margin,anchor-w/2))
    const above=top-bounds.top-h-gap
    const below=rect.bottom-bounds.top+gap+(sprite?0:rect.height*.28)
    const label=current.querySelector('.banner')?.getBoundingClientRect()
    const preferBelow=label?.width && label.top>rect.top+rect.height/2
    const flip=(above<margin || !!preferBelow) && below+h<=bounds.height-margin
    const y=Math.max(margin,Math.min(bounds.height-h-margin,flip?below:above))
    tip.classList.toggle('below',flip)
    tip.style.setProperty('--point',Math.round(Math.max(20,Math.min(w-15,anchor-x)))+'px')
    tip.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0)'
  }
  // Camera updates can be frequent. Only measure a single hovered castle
  // when the view changes, never on every mouse movement over the terrain.
  function refresh(){
    if(current&&!frame)frame=requestAnimationFrame(place)
  }
  function show(target:EventTarget|null){
    const button=target instanceof Element?target.closest<HTMLElement>('.capital'):null
    if(!button || current===button || board.classList.contains('dragging'))return
    const id=Number(button.dataset.owner),player=roster[id]
    if(!player)return
    dismiss()
    current=button
    button.classList.add('show-portrait')
    tip.style.setProperty('--tone',player.color)
    tip.innerHTML=avatar(id)+'<strong></strong>'
    tip.querySelector('strong')!.textContent=player.handle
    tip.hidden=false
    place()
  }
  banners.addEventListener('pointerover',e=>{
    if(!e.buttons && e.pointerType!=='touch')show(e.target)
  })
  banners.addEventListener('pointerout',e=>{
    if(current && !(e.relatedTarget instanceof Node && current.contains(e.relatedTarget)))dismiss()
  })
  banners.addEventListener('focusin',e=>{
    if(e.target instanceof HTMLElement && e.target.matches(':focus-visible'))show(e.target)
  })
  banners.addEventListener('focusout',dismiss)
  board.addEventListener('pointerdown',dismiss)
  window.addEventListener('blur',dismiss,{signal})
  window.addEventListener('keydown',e=>{if(e.key==='Escape')dismiss()},{signal})
  signal?.addEventListener('abort',dismiss,{once:true})
  return refresh
}
