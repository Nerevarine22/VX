import { distance, warded } from './combat.ts'
import type { Combat, Point } from './combat.ts'

// A small dead zone keeps an off-center press from moving the hero or spoiling a tap.
export function stickVector(x:number,y:number,travel:number,deadZone:number): Point {
  const length=Math.hypot(x,y)
  if (length<deadZone || !length) return {x:0,y:0}
  const scale=1/Math.max(length,travel)
  return {x:x*scale,y:y*scale}
}

// Auto-fire tracks the nearest vulnerable enemy. Dragging aims freely
// with a narrow assist cone. Recompute in world space as both sides move.
export function touchAim(s:Combat,stick:Point): Point {
  const magnitude=Math.hypot(stick.x,stick.y)
  const shield=warded(s)
  let best:Point|undefined, score=Infinity
  for (const e of s.enemies) {
    if (e.hp<=0 || (shield && e.kind==='king')) continue
    const range=distance(s.player,e)
    const alignment=magnitude && range ?
      ((e.x-s.player.x)*stick.x+(e.y-s.player.y)*stick.y)/(range*magnitude) : 1
    if (alignment<Math.cos(Math.PI/10)) continue
    const priority=range + 6000*(1-alignment)
    if (priority<score) { best=e; score=priority }
  }
  if (best) return {x:best.x,y:best.y}
  const angle=magnitude ? Math.atan2(stick.y,stick.x) : s.face
  return {x:s.player.x+180*Math.cos(angle),y:s.player.y+180*Math.sin(angle)}
}

type Control = 'move' | 'cast' | 'dodge'
type CastGesture = {drag:(direction:Point)=>void, cancel:()=>void}

// The gamepad uses Pointer Events. Cancel the separate native touch defaults
// on the pad so two thumbs cannot become a page pinch or a double-tap zoom.
// Leave click-driven controls (start, pause, potions, etc.) and the map alone.
function bindCombatGestures(root:HTMLElement,signal:AbortSignal){
  const options={capture:true,passive:false,signal}
  const prevent=(e:Event)=>{if(e.cancelable)e.preventDefault()}
  const controls='[data-stick], [data-skill], #touch-controls, canvas'
  const onPad=(e:Event)=>{
    if(e.target instanceof Element&&e.target.closest(controls))prevent(e)
  }
  for(const type of ['touchstart','touchend','dblclick']){
    root.addEventListener(type,onPad,options)
  }
  root.addEventListener('touchmove',e=>{
    if(e.touches.length>1)prevent(e)
  },options)
  // WebKit can report a two-finger gesture independently of touch events.
  for(const type of ['gesturestart','gesturechange','gestureend']){
    root.addEventListener(type,prevent,options)
  }
}

export function bindTouch(root:HTMLElement,signal:AbortSignal,act:(control:Control)=>void,gesture?:CastGesture) {
  bindCombatGestures(root,signal)
  const pad={
    move:{x:0,y:0}, cast:{x:0,y:0}, firing:false, tap:false,
    reset() {
      for (const release of releases) release()
      pad.tap=false
    },
  }
  const releases:(()=>void)[]=[]
  for (const name of ['move','cast'] as const) {
    const el=root.querySelector<HTMLElement>('#'+name+'-stick, [data-stick="'+name+'"]')!
    const thumb=el.querySelector<HTMLElement>('.thumb, .sb-thumb')!
    let id:number|null=null, x=0,y=0, travel=0
    function update(e:PointerEvent) {
      if (e.pointerId!==id) return
      const v=stickVector(e.clientX-x,e.clientY-y,travel,travel*(name==='move' ? .19 : .4))
      pad[name]=v
      // Report the drag before pointerup can clear firing between two ticks.
      if(name==='cast' && e.type==='pointermove' && (v.x||v.y))gesture?.drag(v)
      thumb.style.transform='translate('+v.x*travel+'px,'+v.y*travel+'px)'
    }
    function release(e?:PointerEvent) {
      if (id===null || (e && e.pointerId!==id)) return
      const previous=id
      id=null
      if (el.hasPointerCapture(previous)) el.releasePointerCapture(previous)
      if (name==='move') pad.move={x:0,y:0}
      else {
        pad.firing=false
        if (e?.type!=='pointerup') {
          pad.tap=false
          gesture?.cancel()
        }
      }
      el.classList.remove('engaged')
      thumb.style.transform=''
    }
    releases.push(release)
    el.addEventListener('pointerdown',e=>{
      if (e.button!==0 || id!==null) return
      e.preventDefault()
      // Each stick owns a different pointer, even outside its visible ring.
      id=e.pointerId
      el.setPointerCapture(id)
      const rect=el.getBoundingClientRect()
      x=rect.left+rect.width/2
      y=rect.top+rect.height/2
      travel=rect.width*.31
      el.classList.add('engaged')
      update(e)
      if (name==='cast') pad.tap=pad.firing=true
      act(name)
    },{signal})
    el.addEventListener('pointermove',update,{signal})
    el.addEventListener('pointerup',release,{signal})
    el.addEventListener('pointercancel',release,{signal})
    el.addEventListener('lostpointercapture',release,{signal})
  }
  const dodge=root.querySelector<HTMLButtonElement>('#dodge, [data-skill="dodge"]')!
  dodge.addEventListener('pointerdown',e=>{
    if (e.button!==0) return
    e.preventDefault()
    act('dodge')
  },{signal})
  dodge.addEventListener('click',e=>{ if (!e.detail) act('dodge') },{signal})
  return pad
}

// Respect the player's orientation, including on phones that support fullscreen.
export async function enterFullscreen(el:HTMLElement) {
  if (!document.fullscreenEnabled || document.fullscreenElement) return
  try {
    await el.requestFullscreen({navigationUI:'hide'})
  } catch { /* Continue in the current viewport if fullscreen is unavailable. */ }
}

export function leaveFullscreen(el:HTMLElement) {
  if (document.fullscreenElement!==el) return
  void document.exitFullscreen().catch(()=>{})
}
