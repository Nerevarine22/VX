import * as flat from '../../board.ts'
import { byId, initialCastles, PITCH, worldCells, worldProtectedTiles, type Territory } from '../../map.ts'
import { roster as realms } from '../roster.ts'
import { previewRaid } from '../../raid/state.ts'
import { icon, onPhone, raidMarks, region, type RaidMark } from '../../ui.ts'
import { blend, bound, fit, home, overview, type View, type Contact } from './camera.ts'
import { clamp, depth, indexOf, locations, setLocations, width } from './land.ts'
import { controls } from './controls.ts'
import { labels } from './labels.ts'
import { holdings } from '../castleSize.ts'
import { adaptiveDetail } from './detail.ts'
import { createScene } from './scene.ts'
import './relief.css'

export { notify } from '../../board.ts'
type Paint=typeof flat.paintMap
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const board=region('#board')
const world=region('#world')
const size={w:board.clientWidth,h:board.clientHeight}
let map:ReturnType<typeof relief>|undefined
export const paintMap:Paint=(...args)=>map?map.paint(...args):flat.paintMap(...args)
export function centerMap(smooth=true){
  if(map)map.reset(smooth)
  else flat.centerMap(smooth)
}
export function focusCastle(id:number,seat:number|null){
  if(map)map.focus(id,seat)
  else flat.focusCastle(id,seat)
}

export function showSites(){
  if(map)map.overview()
  else if(region('[data-camera=all]').getAttribute('aria-pressed')!=='true')region('[data-camera=all]').click()
}
export function focusSite(cells:string[]){
  if(map)map.siteFocus(cells)
  else flat.focusSite(cells[0])
}
export function initMap(select:(id:number)=>void,pick:(cell:string)=>void){
  const canvas=document.createElement('canvas')
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'})
  if(gl) {
    map=relief(canvas,gl,select,pick)
    board.dataset.renderer='three'
  } else {
    board.dataset.renderer='svg'
    flat.initMap(select,true,pick)
  }
}

function relief(canvas:HTMLCanvasElement,gl:WebGL2RenderingContext,select:(id:number)=>void,pick:(cell:string)=>void){
  canvas.setAttribute('aria-label','Rotatable terrain with '+worldCells.length+' hexes. Drag to pan. Right drag or twist to rotate.')
  region('#tiles').remove()
  region('.terrain').replaceWith(canvas)
  world.classList.add('relief','raiding')
  let view=home(size,onPhone.matches),target=view,from=view,frame=0,started=-Infinity,duration=0
  let territory:Territory={},marks=new Map<string,RaidMark>()
  let captured=-Infinity,lastHover=-1,inspectorTimer=0,lost=false
  let requestedAt=0,slow=0,preview=false,restore=0
  const quality=adaptiveDetail()
  const landscape=createScene(canvas,gl,invalidate)
  const names=labels(invalidate)
  let taken=new Set<string>()
  let homes=initialCastles.map(c=>c.home),locks=worldProtectedTiles
  let placing=false,localSeat:number|null=null
  let sizes:number[]=[],prior:number[]=[],goal:number[]=[]

  const battle=region('#battle')
  const setting='vx.frontier.scenery'
  let enabled=true,timeout=0,animationFrame=0,seconds=0,lastTime=0
  try{enabled=localStorage.getItem(setting)!=='off'}catch{ /* Private browsing. */ }
  const active=()=>enabled&&!reduced.matches&&!placing
  const visible=()=>!document.hidden&&battle.hidden&&!lost
  function timeStamp(now:number){
    if(lastTime && active())seconds+=Math.min(.15,Math.max(0,now-lastTime)/1000)
    lastTime=now
    return seconds
  }
  function stop(){
    clearTimeout(timeout)
    if(animationFrame)cancelAnimationFrame(animationFrame)
    animationFrame=0
  }
  // This path does not lay out labels, traverse the terrain or request
  // another frame when no moving scenery is visible.
  function schedule(){
    const interval=1000/(quality.profile==='low'?10:quality.profile==='economy'?12:onPhone.matches?15:20)
    timeout=window.setTimeout(()=>{
      if(!frame&&active()&&visible())animationFrame=requestAnimationFrame(now=>{
        animationFrame=0
        if(frame||!active()||!visible())return
        landscape.ambient.animate(timeStamp(now))
        schedule()
      })
    },Math.max(0,interval-(performance.now()-lastTime)-6))
  }
  function invalidate(){
    stop()
    if(frame||!visible())return
    requestedAt=performance.now()
    frame=requestAnimationFrame(draw)
  }
  function draw(time:number){
    frame=0
    if(!visible())return
    // Count time spent waiting for a requested frame, never idle time between
    // wheel ticks. Restore full resolution once the camera comes to rest.
    const moving=time-started<(duration||94)
    if(moving){
      slow=Math.max(0,slow+(performance.now()-requestedAt>23?1:-1))
      if(slow>=4)preview=true
      clearTimeout(restore)
      if(!duration)restore=window.setTimeout(invalidate,126)
    }else{
      slow=0
      preview=false
    }
    if(duration) {
      const k=Math.min(1,Math.max(0,(time-started)/duration))
      view=blend(from,target,1-(1-k)**3)
      if(k>=1){duration=0;view=target}
    }
    const elapsed=(time-captured)/1000
    // On small viewports an extra compositing layer costs more than the
    // pixels it saves. Only downsample them if frame pacing actually drops.
    const motionScale=preview||quality.profile==='low'?.66:quality.profile==='economy'?.78:
      canvas.width*canvas.height>1_300_000?.824:1
    // Sample the very next display frame only. This is independent of
    // the pointer event rate and the capped idle scenery animation.
    if(moving && elapsed>=1.85 && canvas.dataset.ready==='ready'){
      requestAnimationFrame(after=>{
        if(visible())quality.frame(after-time)
      })
    }
    if(sizes!==goal){
      const u=clamp((elapsed-.18)/1.22),k=u*u*(3-2*u)
      sizes=u===1?goal:goal.map((s,i)=>prior[i]+(s-prior[i])*k)
    }
    const live=landscape.render(view,size,Math.min(elapsed,5),moving?motionScale:1,{
      seconds:timeStamp(time),animate:active()&&!moving&&elapsed>=1.85,profile:quality.profile,sizes,
    })
    if(live)schedule()
    names.position(view,size,sizes)
    const far=view.scale<=fit(size,view.tilt,view.yaw)+.02
    if(all.getAttribute('aria-pressed')!==String(far))all.setAttribute('aria-pressed',String(far))
    zoomOut.toggleAttribute('disabled',far)
    zoomIn.toggleAttribute('disabled',view.scale>=bound({...view,scale:1e4},size).scale-.01)
    if(duration||elapsed<1.85)invalidate()
  }
  function set(next:View,ms=0){
    if(performance.now()-started>duration+140)slow=0
    duration=reduced.matches?0:ms
    from=view
    target=bound(next,size)
    if(!duration)view=target
    started=performance.now()
    invalidate()
  }
  // Frame edge castles with space for their banner and the coastal hexes.
  function inset(goal:View){
    if(goal.yaw)return goal
    const dx=Math.min(width*.5,size.w*.32/goal.scale)
    const dz=Math.min(depth*.5,size.h*.235/(goal.scale*Math.cos(goal.tilt)))
    return {...goal,x:clamp(goal.x,dx,width-dx),z:clamp(goal.z,dz,depth-dz)}
  }
  function reset(smooth=true){
    const goal=home(size,onPhone.matches)
    if(localSeat!==null && (localSeat>=initialCastles.length||homes[0]!=='E6'||homes[1]!=='J6'))
      Object.assign(goal,locations[localSeat])
    set(inset(goal),smooth?260:0)
  }
  function siteFocus(cells:string[]){
    const xs=cells.map(id=>byId[id].x/PITCH),zs=cells.map(id=>byId[id].y/PITCH)
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...zs),bottom=Math.max(...zs)
    const x=(left+right)/2,z=(top+bottom)/2
    const scale=Math.min(size.w/Math.max(8,right-left+3),size.h/Math.max(7.4,bottom-top+3.6),118)
    set(inset({x,z,yaw:0,tilt:.29,scale}),235)
  }
  function focus(id:number,seat:number|null){
    const point=locations[id],goal=home(size,onPhone.matches)
    let {x,z}=point
    if(seat!==null){
      const other=locations[seat]
      if(Math.hypot(x-other.x,z-other.z)<6.2){x=(x+other.x)*.5;z=(z+other.z)*.5}
    }
    set(inset({...goal,x,z,yaw:view.yaw,tilt:Math.min(.73,view.tilt)}),255)
  }
  let hover=0,pending:Contact|undefined
  function inspect(p?:Contact,tap=false) {
    if(p&&!tap) {
      pending=p
      if(!hover)hover=requestAnimationFrame(()=>{hover=0; showCell(pending)})
      return
    }
    if(hover){cancelAnimationFrame(hover);hover=0}
    showCell(p,tap)
  }
  function showCell(p?:Contact,tap=false) {
    const cell=p?landscape.pick(p.x,p.y):undefined
    const idx=cell?indexOf.get(cell.id)!:-1
    if(idx===lastHover&&!tap)return
    clearTimeout(inspectorTimer)
    lastHover=landscape.floor.hover.value=idx
    invalidate()
    const info=region('#inspector')
    info.hidden=!cell
    if(!cell)return
    const id=territory[cell.id],owner=id===undefined?null:realms[id]
    const mark=marks.get(cell.id)
    const status=mark?raidMarks[mark].label:locks.has(cell.id)?'Protected':taken.has(cell.id)?'Captured':''
    info.style.setProperty('--tone',owner?.color??'#bbbdb5')
    info.innerHTML=`<strong>${icon('Hexagon',15)} ${cell.id} · ${owner?.handle??'Neutral'}</strong>
      ${status?`<span>${icon(mark?raidMarks[mark].icon:taken.has(cell.id)?'Flag':'LockKeyhole',14)} ${status}</span>`:''}`
    if(tap)inspectorTimer=window.setTimeout(()=>inspect(),2500)
  }
  const paint:Paint=(game,_side,award,shared)=>{
    if(!shared)return
    inspect()
    territory=game.territory
    taken=new Set(shared.captured)
    locks=game.protectedCells??worldProtectedTiles
    localSeat=shared.seat
    placing=shared.site!==undefined
    world.classList.toggle('placing',placing)
    if(homes.length!==realms.length||realms.some((r,i)=>homes[i]!==r.home)){
      homes=realms.map(c=>c.home)
      setLocations(homes)
      landscape.rebuild(homes)
      region('[data-camera=all] b').textContent=String(homes.length)
    }
    const raid=game.mode==='frontier'?null:previewRaid(game)
    marks=new Map()
    if(raid&&!award&&!raid.reason&&shared.showStakes){
      if(!shared.defending)for(const id of raid.stakes.win)marks.set(id,'capture')
      for(const id of raid.stakes.loss)marks.set(id,'risk')
    }
    const pair=raid?[raid.attacker,raid.defender]:[]
    landscape.floor.write(territory,pair,marks,award?.transferred??[],shared.site,taken)
    const estates=holdings(homes,territory)
    goal=estates.sizes
    prior=sizes
    if(!award?.transferred.length||prior.length!==goal.length||reduced.matches)sizes=goal
    names.update(territory,estates.totals,marks,pair,shared.seat,shared.active?new Set():shared.available??new Set(),shared.site?.castle.home,placing?[]:[...taken])
    const watching=shared.active&&raid?.attacker!==shared.seat
    const legend=pair.map((id,i)=>{
      const text=watching?(i?'Defender':'Attacker'):shared.seat===null?realms[id].handle:(i?'Enemy land':'Your land')
      return `<span style="--tone:${realms[id].color}">${icon('Hexagon',15)}${text}</span>`
    })
    if(taken.size)legend.push(`<span style="--tone:#ede3c3">${icon('Flag',14)}Captured</span>`)
    if(marks.size)legend.push(`<span style="--tone:#ffcf70" class="at-stake">${icon('Hexagon',15)}At stake</span>`)
    region('#legend').innerHTML=placing?'<span>Bright hexes are free</span><span>Dark hexes are occupied</span>':legend.join('')
    if(award?.transferred.length){
      const c=byId[award.transferred[Math.floor(award.transferred.length/2)]]
      captured=reduced.matches?-Infinity:performance.now()
      set({...home(size,onPhone.matches),x:c.x/PITCH,z:c.y/PITCH})
      flat.notify(realms[award.winner!].handle+' captured '+award.transferred.join(' · '))
    }
    invalidate()
  }

  controls(world,{size,view:()=>target,set,home:reset,inspect:p=>inspect(p),
    all:()=>view.scale<=fit(size,view.tilt,view.yaw)+.02?reset():set(overview(size),290),
    motion:()=>{
      enabled=!enabled
      try{localStorage.setItem(setting,enabled?'on':'off')}catch{ /* In-memory setting. */ }
      syncMotion()
      flat.notify(enabled?'Map animations on':'Map animations off')
    },
    grid:()=>{
      const off=world.classList.toggle('clean')
      landscape.floor.grid.value=Number(!off)
      region('[data-camera=grid]').setAttribute('aria-pressed',String(!off))
      invalidate()
    },
    select:(p,castle)=>{
      if(placing){
        const c=landscape.pick(p.x,p.y)
        if(c && view.scale<15 && territory[c.id]!==undefined)siteFocus([c.id])
        else if(c)pick(c.id)
        return
      }
      if(castle!==undefined)return select(castle)
      const cell=landscape.pick(p.x,p.y)
      if(!cell)return
      if(marks.has(cell.id)||territory[cell.id]===undefined)return inspect(p,true)
      select(territory[cell.id]!)
    },
  })
  const all=region('[data-camera=all]'),zoomIn=region('[data-camera=in]'),zoomOut=region('[data-camera=out]')
  new ResizeObserver(()=>{
    const w=board.clientWidth,h=board.clientHeight
    if(!w||!h||w===size.w&&h===size.h)return
    // Opening or closing a sheet can resize the board in the same frame
    // as a castle selection. Keep its destination, not the previous frame.
    const far=target.scale<=fit(size,target.tilt,target.yaw)+.02
    const factor=target.scale/home(size,onPhone.matches).scale
    size.w=w;size.h=h
    set(far?overview(size):{...target,scale:home(size,onPhone.matches).scale*factor})
  }).observe(board)
  const motionButton=region('[data-camera=motion]') as HTMLButtonElement
  function syncMotion(){
    stop()
    lastTime=0
    quality.reset()
    motionButton.disabled=reduced.matches
    motionButton.title=reduced.matches?'Animations disabled by reduced motion':'Animate map scenery'
    motionButton.setAttribute('aria-pressed',String(enabled&&!reduced.matches))
    if(!active()||!visible()){
      if(frame)cancelAnimationFrame(frame)
      frame=0
      landscape.ambient.release()
      canvas.dataset.motion='false'
    }
    invalidate()
  }
  syncMotion()
  reduced.addEventListener('change',syncMotion)
  new MutationObserver(syncMotion).observe(battle,{attributes:true,attributeFilter:['hidden']})
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;syncMotion()})
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;invalidate()})
  document.addEventListener('visibilitychange',syncMotion)
  window.addEventListener('pagehide',e=>{stop();if(!e.persisted)landscape.dispose()})
  invalidate()
  return {paint,focus,reset,siteFocus,overview:()=>set(overview(size),260)}
}
