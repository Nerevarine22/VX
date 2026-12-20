import { bindTouch } from '../raid/touch.ts'
import { buttons, duelSteer, duelSteerMs, stepMs, usesDuelControls, type Battle, type Frame, type Point } from './stag.ts'
import type { battleScene } from './battleScene.ts'

type Move=Exclude<keyof typeof buttons,'reset'>
const commands:Record<string,Move>={
  Space:'dodge',KeyJ:'light',KeyK:'heavy',KeyQ:'block',KeyE:'spell',ShiftLeft:'sprint',ShiftRight:'sprint',
}
const percent=(n:number)=>Math.round(n*100)
export function battleControls(root:HTMLElement,s:Battle,scene:ReturnType<typeof battleScene>,signal:AbortSignal,
  escape:()=>void,retry:(()=>void)|undefined,sync:()=>void) {
  const keys=new Set<string>()
  const pointers=new Map<number,Move>()
  const options={signal}
  const duel=usesDuelControls(s.setup)
  const runButton=duel?root.querySelector<HTMLButtonElement>('[data-skill="sprint"]'):null
  let touchRun=false,startedRun=false
  function setRun(on:boolean) {
    touchRun=on
    startedRun=false
    runButton?.setAttribute('aria-pressed',String(on))
  }
  if(runButton&&root.classList.contains('sb-touch'))setRun(false)
  let mouse:Point|null=null
  let click:{key:number,x:number,y:number}|null=null
  let centered:{start:number,drag?:Point}|null=null
  let aimX=0,aimY=0,slot=0,pressed=0,paused=false,clearing=false,mouseLight=false
  // Finish elapsed ticks with the previous controls. A late render must not
  // backdate a parry, or collapse an entire press and release between paints.
  for (const type of ['keydown','keyup','pointerdown','pointermove','pointerup','pointercancel']) {
    window.addEventListener(type,sync,{signal,capture:true})
  }
  function request(command:Move) {
    if (paused) return
    if (command!=='sprint') {click=null;centered=null}
    pressed|=buttons[command]
  }
  const pad=bindTouch(root,signal,control=>{
    if (control==='cast') {
      mouse=null
      if(s.setup.quick)aimX=aimY=0
      request('light')
      if(duel&&!paused&&!pad.cast.x&&!pad.cast.y)centered={start:s.ticks*stepMs}
    }
    if (control==='dodge') request('dodge')
  },duel?{
    drag(direction){
      // One correction for a press that started inside the dead zone. Use the
      // input clock, not browser event times, so slow practice keeps its window.
      if(centered&&!centered.drag&&s.ticks*stepMs-centered.start<=duelSteerMs)
        centered.drag=direction
    },
    cancel(){
      centered=null
      if(!mouseLight&&!keys.has('KeyJ'))pressed&=~buttons.light
    },
  }:undefined)
  function reset() {
    keys.clear()
    pointers.clear()
    pad.reset()
    if(touchRun)setRun(false)
    mouse=null;mouseLight=false;click=null;centered=null
    pressed=slot=0
    // Record the reset in the authoritative input log too, so a pending
    // command cannot fire during the first neutral tick after a blur.
    clearing=true
  }
  window.addEventListener('keydown',e=>{
    if (e.code==='Escape' && !e.repeat) { e.preventDefault(); escape(); return }
    if (e.ctrlKey || e.metaKey || e.altKey || paused) return
    if (e.code==='KeyR' && retry) {
      e.preventDefault()
      if (!e.repeat) retry()
      return
    }
    if (/^(?:Digit|Numpad)[1-4]$/.test(e.code)) {
      e.preventDefault()
      if (!e.repeat) slot=Number(e.code.at(-1))
      return
    }
    if (!commands[e.code] && !['KeyW','KeyA','KeyS','KeyD'].includes(e.code)) return
    e.preventDefault()
    if (e.repeat || keys.has(e.code)) return
    keys.add(e.code)
    if (commands[e.code]) request(commands[e.code])
    else remember(walkX(),walkY()) // A tap can start and end between ticks.
  },options)
  window.addEventListener('keyup',e=>keys.delete(e.code),options)
  window.addEventListener('blur',reset,options)
  document.addEventListener('visibilitychange',reset,options)
  function remember(dx:number,dy:number) {
    const length=Math.hypot(dx,dy)
    if (length>.001 && Number.isFinite(length)) {
      aimX=percent(dx/length)
      aimY=percent(dy/length)
    }
  }
  function walkX(){return Number(keys.has('KeyD'))-Number(keys.has('KeyA'))}
  function walkY(){return Number(keys.has('KeyS'))-Number(keys.has('KeyW'))}
  function point(e:PointerEvent) {
    if (paused) return
    // Hover moves the reticle only. Touch still has an independent aim stick.
    if (e.pointerType!=='touch') {
      mouse={x:e.clientX,y:e.clientY}
      return
    }
    mouse=null
    const p=scene.aimAt(e.clientX,e.clientY)
    remember(p.x-s.player.x,p.y-s.player.y)
  }
  function attack(e:PointerEvent) {
    if(paused)return
    const command=e.button===2?'heavy':'light'
    if(command==='light')mouseLight=true
    request(command)
    const p=scene.aimAt(e.clientX,e.clientY)
    click={key:buttons[command],x:p.x-s.player.x,y:p.y-s.player.y}
  }
  scene.canvas.addEventListener('pointermove',e=>{
    point(e)
    // A second button pressed while the first is down is a pointermove.
    // Ordinary movement has button -1 and must never generate attacks.
    if (e.pointerType==='mouse' && (e.buttons&3)===3 && (e.button===0 || e.button===2))
      attack(e)
  },options)
  scene.canvas.addEventListener('pointerleave',()=>{ mouse=null },options)
  scene.canvas.addEventListener('pointerdown',e=>{
    if (paused || (e.button!==0 && e.button!==2)) return
    e.preventDefault()
    point(e)
    if (e.pointerType!=='touch') attack(e)
  },options)
  function releaseMouse(e:PointerEvent) {
    if((e.pointerType==='mouse'||duel&&e.pointerType==='pen')&&(!(e.buttons&1)||e.type==='pointercancel'))mouseLight=false
  }
  for(const type of ['pointerup','pointercancel','pointermove'] as const)
    window.addEventListener(type,releaseMouse,options)
  scene.canvas.addEventListener('contextmenu',e=>e.preventDefault(),options)
  for (const e of ['pointerup','pointercancel','lostpointercapture'] as const) {
    root.addEventListener(e,event=>{ pointers.delete(event.pointerId) },options)
  }
  for (const el of root.querySelectorAll<HTMLButtonElement>('button[data-skill]')) {
    const action=el.dataset.skill as Move
    if (action==='dodge') continue
    el.addEventListener('pointerdown',e=>{
      if (paused || e.button!==0 || el.disabled) return
      e.preventDefault()
      // The movement thumb can arm Sprint before returning to the stick.
      if(el===runButton&&e.pointerType==='touch'){setRun(!touchRun);return}
      el.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId,action)
      request(action)
    },options)
    el.addEventListener('click',e=>{
      if(e.detail||paused)return
      if(el===runButton&&root.classList.contains('sb-touch'))setRun(!touchRun)
      else request(action)
    },options)
  }
  for (const el of root.querySelectorAll<HTMLButtonElement>('button[data-slot]')) {
    el.addEventListener('click',()=>{ if (!paused) slot=Number(el.dataset.slot) },options)
  }
  const pointer=()=>mouse && scene.pointer(mouse.x,mouse.y)
  function frame():Frame {
    if (clearing) { clearing=false; return [1,0,0,0,0,buttons.reset,0] }
    if (paused || document.hidden) return [1,0,0,0,0,0,0]
    const x=walkX(),y=walkY()
    // Duel stores a click's direction in the queue itself. In older modes,
    // keep sending the clicked direction until the queued command starts.
    if(click && !(pressed&click.key) && (duel||s.queue?.key!==click.key))click=null
    const touchAim=duel&&(pad.firing||pad.tap||!!centered?.drag)
    const steer=centered?.drag && !(pressed&buttons.light) && (s.queue?.key===buttons.light||
      s.action?.kind==='light'&&s.action.start>=centered.start)
    if(click)remember(click.x,click.y)
    else if(centered?.drag)remember(centered.drag.x,centered.drag.y)
    else if(pad.firing||pad.tap)remember(pad.cast.x,pad.cast.y)
    else if(s.setup.quick&&mouseLight&&mouse){
      const p=scene.aimAt(mouse.x,mouse.y)
      remember(p.x-s.player.x,p.y-s.player.y)
    }else if(x||y)remember(x,y)
    pad.tap=false
    let held=0
    for (const key of keys) if (commands[key]) held|=buttons[commands[key]]
    for (const action of pointers.values()) held|=buttons[action]
    if(s.setup.quick&&(mouseLight||pad.firing))held|=buttons.light
    if(touchRun){
      const moving=!!(pad.move.x||pad.move.y)
      if(s.exhausted||(startedRun&&!moving))setRun(false)
      else if(moving){
        startedRun=true
        // Let the right thumb start a held combo without stopping to walk.
        if(!(held&buttons.light))held|=buttons.sprint
      }
    }
    held&=buttons.block|buttons.sprint|(s.setup.quick?buttons.light:0)
    // Each discrete press occupies one tick. Insert the release if a second
    // physical press follows in the immediately adjacent simulation tick.
    const release=pressed&s.held
    const defer=!!release || !!(slot && slot===s.slot)
    const f=[1,percent(pad.move.x||x),percent(pad.move.y||y),aimX,aimY,
      defer?held&~pressed:held|pressed|(steer?duelSteer:0),defer?0:slot]
    if (!defer){
      pressed=slot=0
      if(centered?.drag||!pad.firing)centered=null
      // A manual stick direction belongs to this gesture. Returning the stick
      // to centre or releasing it should restore touch assistance.
      if(touchAim&&!click)aimX=aimY=0
    }
    return f
  }
  return {frame,pointer,pause(value:boolean) { paused=value; reset() }}
}
