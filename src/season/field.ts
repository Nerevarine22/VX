import { createElement, Trees, Mountain, Wheat, Sprout, Pickaxe, Gem, Landmark, Waves } from 'lucide'
import { byId, worldCells, PITCH, worldWidth, worldHeight, type Cell } from '../map.ts'
import { icon, onPhone, raidMarks, titleCase, type RaidMark } from '../ui.ts'
import { holdings } from '../world/castleSize.ts'
import { roster, syncRoster } from '../world/roster.ts'
import { createScene } from '../world/relief/scene.ts'
import { setLocations, indexOf, clamp, locations, ground, plinth } from '../world/relief/land.ts'
import { controls } from '../world/relief/controls.ts'
import { labels } from '../world/relief/labels.ts'
import { adaptiveDetail } from '../world/relief/detail.ts'
import { blend, bound, fit, overview, projection, type Size, type View, type Contact } from '../world/relief/camera.ts'
import { canBuy, castles, neighbors, reserve, types, type Parcel, type Lands } from './land.ts'
import type { Session } from './protocol.ts'
import '../board.css'
import '../world/atlas.css'
import '../world/relief/relief.css'
import './field.css'

const symbols = {
  forest:Trees, mountain:Mountain, plain:Wheat, herb:Sprout,
  mine:Pickaxe, shrine:Gem, ruin:Landmark, water:Waves,
}
const art = Object.fromEntries(Object.entries(symbols).map(([type,symbol])=>[type,
  createElement(symbol,{width:16,height:16,'aria-hidden':'true','stroke-width':2}).outerHTML]))
const homes = castles.map(c=>c.home)
const isReserve = (l:Lands,id:string)=>l.owners[id]===undefined && reserve.has(id)
const describe = (l:Lands,id:string)=>{
  const {owners,locks} = l
  const type = types[id]
  const owner = roster[owners[id]]?.handle
  const state = type==='water'?'Impassable':isReserve(l,id)?'Rescue reserve':owner??'Neutral'
  return [id,titleCase(type),state,...(locks[id]?['Raid locked']:[])].join(' · ')
}

type FieldState=Lands & Partial<Pick<Session,'used'|'run'>>
function pinsFor(l:FieldState,seat:number,selected:string|null,marks:Map<string,RaidMark>) {
  const ids = new Set(Object.keys(l.owners))
  const rivals = new Set<number>()
  const practice = new Set<number>()
  // Resource badges show all owned plots and only immediately claimable
  // neutrals. The rest of the island remains inspectable at every zoom.
  for (const id of ids) {
    if (l.owners[id]!==seat || l.locks[id]) continue
    for (const n of neighbors(id)) {
      if (canBuy(l,seat,n,false)) ids.add(n)
      const other = l.owners[n]
      if (other!==undefined && other!==seat) practice.add(other)
      if (other!==undefined && other!==seat && !l.locks[n] && !l.run && !l.used?.includes(other) &&
          types[id]!=='castle' && types[n]!=='castle') rivals.add(other)
    }
  }
  if (selected && types[selected]) ids.add(selected)
  const plots = new Map<string,HTMLElement>()
  for (const id of ids) {
    const kind = types[id], owner = l.owners[id], locked = !!l.locks[id]
    if (kind==='castle' || marks.has(id)) continue
    const el = document.createElement('button')
    el.type='button'
    el.className='plot-pin'
    el.dataset.plot=id
    el.dataset.kind=kind
    el.classList.toggle('locked',locked)
    el.classList.toggle('owned',owner!==undefined)
    el.classList.toggle('selected',selected===id)
    if (owner!==undefined) el.style.setProperty('--owner',roster[owner].color)
    el.setAttribute('aria-label',describe(l,id))
    el.innerHTML=locked?icon('LockKeyhole',15):art[kind]
    plots.set(id,el)
  }
  if (!practice.size){
    const start=Math.floor(seat/3)*3
    for(let i=start;i<start+3;i++)if(i!==seat)practice.add(i)
  }
  return {plots,rivals,practice}
}

export function mountField(root:HTMLElement,onPick:(id:string)=>void) {
  root.classList.add('season-field','shared')
  root.innerHTML=`<section id="board" aria-label="Territories">
    <div id="world" class="relief raiding"><canvas aria-label="Rotatable terrain with 5040 hexes. Drag to pan, right drag or twist to rotate."></canvas><div id="banners"></div><div id="claims"></div></div>
    <div class="map-shade"></div><div id="compass"></div><div id="map-tools"></div>
    <div id="legend"></div><div class="plot-info" hidden></div></section>`
  const board=root.querySelector<HTMLElement>('#board')!
  const world=root.querySelector<HTMLElement>('#world')!
  const canvas=root.querySelector('canvas')!
  const info=root.querySelector<HTMLElement>('.plot-info')!
  const legend=root.querySelector<HTMLElement>('#legend')!
  const size={w:board.clientWidth||innerWidth,h:board.clientHeight||innerHeight}
  const lifecycle=new AbortController(), {signal}=lifecycle
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const quality=adaptiveDetail()
  syncRoster(castles)
  setLocations(homes)
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'})
  const scene=gl?createScene(canvas,gl,invalidate):null
  const flat=scene?null:flatField(canvas,invalidate)
  board.dataset.renderer=scene?'three':'canvas'
  scene?.rebuild(homes)
  const names=labels(invalidate,signal,scene?ground:()=>plinth)
  let seat=-1, hovered:string|undefined, selected:string|null=null
  let l:Lands={owners:{},locks:{}},marks=new Map<string,RaidMark>()
  let sizes:number[]=[],oldSizes:number[]=[],goal:number[]=[]
  let frame=0,idle=0,settled=0,lost=false,motion=true
  let launched=0,duration=0,taken=-Infinity,changed:string[]=[]
  let view=framing(0),target=view,from=view
  const visible=()=>!signal.aborted&&!lost&&!document.hidden&&!root.closest('[hidden]')
  const moving=()=>motion&&!reduced.matches
  function framing(id:number):View {
    const start=Math.floor(id/3)*3
    const group=locations.slice(start,start+3)
    const center=group.reduce((sum,p)=>sum+p.x,0)/3
    // On narrow screens include the far edge of the local keep's settlement
    // ring while leaving both neighboring castles in view.
    const x=onPhone.matches?center+(locations[id].x-center)/3:center
    const z=group.reduce((sum,p)=>sum+p.z,0)/3
    const scale=clamp(Math.min(size.w/(onPhone.matches?7:9),size.h/6.7),36,155)
    return {x,z,scale,yaw:0,tilt:onPhone.matches?.465:.625}
  }
  function set(next:View,ms=0) {
    inspect()
    from=view
    duration=reduced.matches?0:ms
    target=bound(next,size)
    if(!duration)view=target
    launched=performance.now()
    clearTimeout(settled)
    if(!duration)settled=window.setTimeout(invalidate,130)
    invalidate()
  }
  function reset(){ set(framing(Math.max(0,seat)),260) }
  function focus(id:string) {
    const cell=byId[id]
    if(!cell)return
    const slot=homes.indexOf(id)
    if(slot>=0) return set(framing(slot),260)
    const x=cell.x/PITCH,z=cell.y/PITCH
    const next={...framing(Math.max(0,seat)),x,z}
    if(scene) next.z-=(ground(x,z)-plinth)*Math.tan(next.tilt)
    set(next,240)
  }
  function invalidate() {
    clearTimeout(idle)
    if(!frame && visible())frame=requestAnimationFrame(render)
  }
  // Parked cameras only replay the scenery pass. No live draw loop in a
  // hidden tab, during a battle or with reduced motion enabled.
  function animate() {
    if(!scene||!visible()||!moving()||frame)return
    scene.ambient.animate(performance.now()/1000)
    idle=window.setTimeout(animate,onPhone.matches?80:55)
  }
  function render(now:number) {
    frame=0
    if(!visible())return
    if(duration){
      const k=clamp((now-launched)/duration)
      view=blend(from,target,1-(1-k)**3)
      if(k>=1){view=target;duration=0}
    }
    const navigating=!!duration||now-launched<105
    const elapsed=(now-taken)/1000
    if(sizes!==goal){
      const f=clamp((elapsed-.18)/1.22)
      sizes=f>=1?goal:goal.map((n,i)=>oldSizes[i]+(n-oldSizes[i])*f*f*(3-2*f))
    }
    if(scene){
      const ratio=navigating?(quality.profile==='low'?.65:.82):1
      const live=scene.render(view,size,Math.min(elapsed,5),ratio,{
        seconds:now/1000,animate:moving()&&!navigating&&elapsed>1.85,profile:quality.profile,sizes,
      })
      if(navigating && canvas.dataset.ready==='ready')requestAnimationFrame(t=>quality.frame(t-now))
      if(live)idle=window.setTimeout(animate,60)
    } else flat!.render(view,size,l,marks,changed,elapsed,hovered??selected,world.classList.contains('clean'))
    names.position(view,size,sizes)
    const far=view.scale<=fit(size,view.tilt,view.yaw)+.02
    all.setAttribute('aria-pressed',String(far))
    out.disabled=far
    zoom.disabled=view.scale>=bound({...view,scale:1e4},size).scale-.01
    if(duration||elapsed<1.85)invalidate()
  }
  function pick(p:Contact) {
    return scene?scene.pick(p.x,p.y):flat!.pick(view,size,p)
  }
  function inspect(p?:Contact,tile?:string) {
    const id=tile??(p?pick(p)?.id:undefined)
    if(id===hovered)return
    hovered=id
    if(scene)scene.floor.hover.value=indexOf.get(id??selected??'')??-1
    info.hidden=!id
    if(id){
      const mark=marks.get(id)
      info.textContent=describe(l,id)+(mark?' · '+raidMarks[mark].label:'')
      info.style.setProperty('--owner',roster[l.owners[id]]?.color??'#efe1c5')
    }
    invalidate()
  }
  function draw(next:FieldState,actor:number,rival:number|null,stake:Parcel|null,focused:string|null,transferred:string[]=[]) {
    l=next
    selected=focused
    inspect()
    if(seat!==actor) {
      seat=actor
      set(framing(actor))
    }
    marks=new Map()
    if(stake && rival!==null && !next.used?.includes(rival)){
      for(const id of stake.own)marks.set(id,'risk')
      for(const id of stake.target)marks.set(id,'capture')
    }
    const major=rival!==null&&rival!==seat?[seat,rival]:[seat]
    const {plots,rivals,practice}=pinsFor(l,seat,focused,marks)
    const estates=holdings(homes,l.owners)
    if(transferred.length){
      changed=transferred
      taken=moving()?performance.now():-Infinity
      oldSizes=sizes
    }else if(performance.now()-taken>=1850)changed=[]
    goal=estates.sizes
    if(performance.now()-taken>=1850 || oldSizes.length!==goal.length)sizes=goal
    if(scene) {
      scene.floor.write(l.owners,major,marks,changed,undefined,new Set(Object.keys(l.locks)))
      scene.floor.hover.value=indexOf.get(focused??'')??-1
    }
    // The land count excludes the protected keep in this season.
    names.update(l.owners,estates.totals.map(n=>n-1),marks,major,seat,rivals,undefined,[],plots,practice)
    // Place new DOM markers immediately, before the asynchronous terrain draw.
    names.position(view,size,sizes)
    for(const el of world.querySelectorAll<HTMLElement>('.claim[data-plot]')){
      const id=el.dataset.plot!
      el.setAttribute('aria-label',describe(l,id))
      if(l.locks[id])el.classList.add('locked')
    }
    const key=(color:string,label:string,glyph:Parameters<typeof icon>[0])=>
      `<span style="--tone:${color}">${icon(glyph,15)}${label}</span>`
    legend.innerHTML=marks.size ? key('#8be9d5','At risk','Shield')+key('#ffce79','To capture','Flag'):
      key(roster[seat].color,'Your land','Hexagon')+key('#f5e0b7','Settle','Plus')+key('#d5e1eb','Rival','Swords')
    invalidate()
  }

  controls(world,{
    size,view:()=>target,set,home:reset,inspect,preciseTaps:true,
    all:()=>view.scale<=fit(size,view.tilt,view.yaw)+.02?reset():set(overview(size),270),
    grid:()=>{
      const off=world.classList.toggle('clean')
      if(scene)scene.floor.grid.value=Number(!off)
      board.querySelector('[data-camera=grid]')!.setAttribute('aria-pressed',String(!off))
      invalidate()
    },
    motion:()=>{motion=!motion;syncMotion()},
    select:(p,castle,tile)=>{
      const id=castle!==undefined?homes[castle]:tile??pick(p)?.id
      if(id)onPick(id)
    },
  },signal)
  const button=(name:string)=>board.querySelector<HTMLButtonElement>('[data-camera='+name+']')!
  const all=button('all'),zoom=button('in'),out=button('out')
  function syncMotion(){
    const toggle=button('motion')
    toggle.disabled=reduced.matches
    toggle.setAttribute('aria-pressed',String(moving()))
    if(!moving()){taken=-Infinity;scene?.ambient.release()}
    invalidate()
  }
  syncMotion()
  const resize=new ResizeObserver(()=>{
    const {clientWidth:w,clientHeight:h}=board
    // Preserve the last real viewport while a castle or battle covers the
    // field. Scaling against zero here would zoom in on every return.
    if(!w||!h){scene?.ambient.release();return}
    if(w===size.w&&h===size.h)return invalidate()
    const far=target.scale<=fit(size,target.tilt,target.yaw)+.02
    const scale=target.scale/framing(Math.max(0,seat)).scale
    size.w=w;size.h=h
    set(far?overview(size):{...target,scale:framing(Math.max(0,seat)).scale*scale})
  })
  resize.observe(board)
  reduced.addEventListener('change',syncMotion,{signal})
  document.addEventListener('visibilitychange',invalidate,{signal})
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true},{signal})
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;invalidate()},{signal})
  function destroy(){
    lifecycle.abort()
    cancelAnimationFrame(frame)
    clearTimeout(idle)
    clearTimeout(settled)
    resize.disconnect()
    scene?.dispose()
    root.replaceChildren()
    root.classList.remove('season-field','shared')
  }
  window.addEventListener('pagehide',e=>{if(!e.persisted)destroy()},{signal})
  return {draw,focus,destroy}
}

// Keep the map interactive on devices that decline WebGL. Use the same
// camera, selection pins, board graph and castle labels as the 3D scene.
function flatField(canvas:HTMLCanvasElement,invalidate:()=>void) {
  const ctx=canvas.getContext('2d')!
  const map=new Image(),keeps=new Image()
  map.onload=keeps.onload=invalidate
  map.src='/frontier.webp'
  keeps.src='/keeps.webp'
  const unit=new Path2D()
  for(let i=0;i<6;i++){
    const a=(i/3-1/6)*Math.PI
    unit.lineTo(Math.cos(a)/Math.sqrt(3),Math.sin(a)/Math.sqrt(3))
  }
  unit.closePath()
  function render(v:View,size:Size,l:Lands,marks:Map<string,RaidMark>,changed:string[],
    elapsed:number,selected:string|null,clean:boolean) {
    const {screen,visible}=projection(v,size)
    const dpr=Math.min(2,devicePixelRatio)
    if(canvas.width!==Math.ceil(size.w*dpr))canvas.width=Math.ceil(size.w*dpr)
    if(canvas.height!==Math.ceil(size.h*dpr))canvas.height=Math.ceil(size.h*dpr)
    ctx.setTransform(dpr,0,0,dpr,0,0)
    ctx.fillStyle='#1a3c48'
    ctx.fillRect(0,0,size.w,size.h)
    ctx.save()
    ctx.translate(size.w/2,size.h/2)
    ctx.scale(v.scale,v.scale*Math.cos(v.tilt))
    ctx.rotate(v.yaw)
    ctx.translate(-v.x,-v.z)
    const land=new Path2D()
    const cells=worldCells.filter(c=>visible(c.x/PITCH,c.y/PITCH))
    for(const c of cells)land.addPath(unit,new DOMMatrix().translate(c.x/PITCH,c.y/PITCH))
    ctx.fillStyle='#687f45'
    ctx.fill(land)
    if(map.naturalWidth){
      ctx.clip(land)
      ctx.drawImage(map,0,0,worldWidth/PITCH,worldHeight/PITCH)
    }
    if(!clean)for(const {id,x,y} of cells){
      ctx.save()
      ctx.translate(x/PITCH,y/PITCH)
      const owner=roster[l.owners[id]],mark=marks.get(id)
      ctx.fillStyle=changed.includes(id)&&elapsed<1.5?`rgba(255,244,186,${1-elapsed/1.5})`:
        mark==='risk'?'#1da399b8':mark?'#e08d36b8':owner?owner.fill+'a0':id===selected?'#ffffff66':'#ffffff04'
      ctx.fill(unit)
      ctx.strokeStyle=id===selected?'#fffce7':mark?'#ffedab':owner?.color??'#fffbe442'
      ctx.lineWidth=(owner||id===selected?2:.8)/v.scale
      ctx.stroke(unit)
      ctx.restore()
    }
    ctx.restore()
    if(keeps.naturalWidth)for(const [i,p] of locations.entries()){
      const w=keeps.naturalWidth/3,h=keeps.naturalHeight/2,{x,y}=screen(p.x,p.z)
      ctx.drawImage(keeps,i%3*w,Math.floor(i%6/3)*h,w,h,x-v.scale*.5,y-v.scale*.78,v.scale,v.scale)
    }
    canvas.dataset.ready='ready'
  }
  function pick(v:View,size:Size,p:Contact) {
    const point=projection(v,size).plane(p.x,p.y)
    let best:Cell|undefined
    for(const c of worldCells) {
      const x=Math.abs(c.x/PITCH-point.x),z=Math.abs(c.y/PITCH-point.z)
      if(x<=.5 && x+z*Math.sqrt(3)<=1){best=c;break}
    }
    return best
  }
  return {render,pick}
}
