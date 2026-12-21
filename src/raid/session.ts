import { avatar, clock, icon, region, touchScreen } from '../ui.ts'
import { roster as creators } from '../world/roster.ts'
import type { Side } from '../duel.ts'
import type { Checkpoint, Run, Receipt } from './state.ts'
import { backdrops, prepareArt } from './art.ts'
import { createCombat, DODGE, rooms, snapshot, step, STEP, warded, waveCount } from './combat.ts'
import { modifier } from '../defense/lineup.ts'
import type { Input } from './combat.ts'
import type { Battlefield } from './live/scene.ts'
import { draw } from './draw.ts'
import { follow, indicator, view } from './camera.ts'
import { GATE } from './combat.ts'
import { reportScreen } from './preview.ts'
import { bindTouch, touchAim, enterFullscreen, leaveFullscreen } from './touch.ts'

const battle = region('#battle')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const keys = ['KeyW','KeyA','KeyS','KeyD','Space']
let cleanup: (() => void) | undefined

function display(show:boolean) {
  battle.hidden = !show
  region('main').inert = show
  region('#masthead').inert = show
}

// The shared map suspends its renderer while this battle layer is visible.
export function arenaForStag(){
  display(true)
  const root=document.createElement('div')
  battle.replaceChildren(root)
  return root
}

export function exitRaid() {
  cleanup?.()
  cleanup = undefined
  leaveFullscreen(battle)
  battle.classList.remove('touch-raid','awaiting-input','wide-room')
  battle.replaceChildren()
  display(false)
}

export function showReceipt(r: Receipt, shared=false) {
  cleanup?.()
  cleanup=undefined
  battle.classList.remove('awaiting-input')
  battle.classList.toggle('touch-raid',touchScreen.matches)
  display(true)
  battle.style.backgroundImage = 'url('+backdrops[r.checkpoint.room]+')'
  battle.innerHTML = `<div class="battle-overlay report">${reportScreen(r,shared)}</div>`
  region(shared?'[data-action="raid-return"]':'[data-action="raid-replay"]').focus({ preventScroll: true })
}

interface Handlers {
  record?: (input:Input)=>void
  timeLeft?: ()=>string
  restore?: (s:ReturnType<typeof createCombat>)=>void
  checkpoint: (value: Checkpoint) => void
  finish: (result: Side, value: Checkpoint) => void
}

export function play(run: Run, handlers: Handlers) {
  // Restart in place so a phone stays in fullscreen.
  cleanup?.()
  display(true)
  const {attacker,defender,slots}=run.loadout ?? {attacker:0,defender:run.opponent,slots:[]}
  const s = createCombat(run.tier,run.checkpoint,slots)
  handlers.restore?.(s)
  const input: Input = { aim:{x:768,y:370},move:{x:0,y:0},fire:false,dodge:false }
  const pressed = new Set<string>()
  const events = new AbortController()
  const options = { signal: events.signal }
  let paused = false, waiting = touchScreen.matches
  let mouseId:number|null=null
  let frame = 0, previous = 0, lag = 0, loaded = false, stopped = false, pendingShot = false
  cleanup = () => {
    stopped = true
    cancelAnimationFrame(frame)
    resize.disconnect()
    clearInput()
    events.abort()
  }
  battle.classList.toggle('touch-raid',touchScreen.matches)
  battle.classList.toggle('awaiting-input',waiting)
  battle.classList.remove('wide-room')
  battle.innerHTML = `
    <div class="field-loading" role="status"><div>${icon('Castle',32)}<strong>${rooms[s.room]}</strong>Preparing the battlefield</div></div>
    <div class="stage">
      <canvas id="combat" width="1536" height="1024" aria-label="Frontier battlefield"></canvas>
      <div id="targets"></div>
      <div id="hero-foot" aria-label="Your raider"></div>
    </div>
    <div id="camera-area"></div><div id="directions" aria-hidden="true"></div>
    <div class="hud">
      <div class="raid-vitals">
        ${avatar(attacker)}
        <div class="health-info">
          <div class="health-label"><strong>${creators[attacker].handle}</strong><span>${icon('Heart',14)}<b id="hp">100 / 100</b></span></div>
          <div class="meter"><i id="life"></i></div>
          <div class="dash-line">${icon('Wind',16)} Dodge <span class="meter"><i id="recovery"></i></span> <b id="availability">Ready</b></div>
        </div>
      </div>
      <div class="location"></div>
      <div class="enemy-info"><div><strong>${creators[defender].handle}</strong>
        <small>${run.tier} garrison</small></div>${avatar(defender)}
        ${handlers.timeLeft ? '<span id="world-time"></span>' : ''}
        <button id="zoom-room" aria-label="Zoom out" aria-pressed="false">${icon('Minus',20)}</button>
        <button id="full-screen" aria-label="Enter fullscreen" hidden></button>
        <button id="pause" aria-label="Pause raid" title="Pause (Esc)">${icon('Pause',19)}</button>
      </div>
    </div>
    <div id="phase-bonus"></div>
    <div class="hint-bar" id="keyboard-guide"><span><kbd>WASD</kbd> Move</span><span><kbd>Hold click</kbd> Cast</span><span><kbd>Space</kbd> Dodge</span><span><kbd>Esc</kbd> Pause</span></div>
    <div id="touch-controls" role="group" aria-label="Touch controls">
      <div class="stick" id="move-stick" role="group" aria-label="Drag to move">
        <i class="thumb">${icon('Move',24)}</i><b>Move</b>
      </div>
      <div class="stick" id="cast-stick" role="group" aria-label="Drag to aim manually">
        <i class="thumb">${icon('Crosshair',25)}</i><b>Aim</b>
      </div>
      <button id="dodge" aria-label="Dodge">
        <svg viewBox="0 0 64 64" aria-hidden="true"><circle id="dodge-ring" cx="32" cy="32" r="30" pathLength="100"/></svg>
        ${icon('Wind',22)}<b>Dodge</b>
      </button>
    </div>
    <div id="raid-guide">
      <strong>Move to start</strong>
      <span>Auto-fire is on · Drag Aim to target</span>
    </div>
    <div id="objective" role="status"></div>
    <div class="battle-overlay" id="pause-veil" hidden></div>`
  const stage=region('.stage')
  const radar=region('#directions')
  const area=region('#camera-area')
  const zoom=region('#zoom-room')
  const canvas = region('#combat') as HTMLCanvasElement
  const world=document.createElement('canvas')
  world.className='live-field'
  world.setAttribute('aria-hidden','true')
  let field:Battlefield|null=null
  let rendering=true
  const pen = canvas.getContext('2d')!
  const veil = region('#pause-veil')
  const objective = region('#objective')
  const life = region('#life'), hp = region('#hp')
  const bar = region('#recovery'), availability = region('#availability')
  const health = region('.raid-vitals')
  const targets = region('#targets'), hero = region('#hero-foot')
  const full = region('#full-screen'), dodge = region('#dodge')
  const ring = region('#dodge-ring'), caption = region('#dodge b')
  const pad=bindTouch(battle,events.signal,control=>{
    if (paused || stopped) return
    begin()
    if (control==='dodge') input.dodge=true
  })
  let actorKey = ''
  function roomView() {
    const bg = 'url('+backdrops[s.room]+')'
    battle.style.backgroundImage = bg
    stage.style.backgroundImage = bg
    const slot=slots[s.room]
    region('#phase-bonus').innerHTML=slot ? `<div class="phase-effect ${slot.card}"><i class="mini-card"></i>
      <div><strong>${slot.tile} · ${slot.card} · Tier ${slot.tier}</strong>
      <small>${modifier(slot.card,slot.tier)}</small></div></div>` : ''
    region('.location').innerHTML = `<div class="eyebrow"><i></i> ${['I','II','III'][s.room]} · ${rooms[s.room]} <i></i></div>
      ${s.room === 2 ? '<h2>The Stag King</h2><div class="meter boss-meter"><i id="boss-life"></i></div>' : '<h2 id="wave"></h2>'}`
    actorKey = ''
    canvas.setAttribute('data-room',String(s.room))
  }
  roomView()

  let viewport: ReturnType<typeof view> | null=null
  let lastPosition=''
  function positionCamera() {
    if (!viewport) return
    const offset=follow(viewport,s.player)
    const position='translate3d('+offset.x+'px,'+offset.y+'px,0)'
    if (position!==lastPosition) stage.style.transform=lastPosition=position
    let used=0
    const pointTo=(target:{x:number;y:number},gate=false)=>{
      const marker=indicator(viewport!,offset,target)
      if (!marker) return
      let arrow=radar.children[used++] as HTMLElement|undefined
      if (!arrow) arrow=radar.appendChild(document.createElement('i'))
      arrow.classList.toggle('gate',gate)
      arrow.style.transform='translate('+marker.left+'px,'+marker.top+'px) rotate('+marker.angle+'rad)'
    }
    if (s.phase==='exit') pointTo(GATE,true)
    else for (const enemy of s.enemies) pointTo(enemy)
    while (radar.childElementCount>used) radar.lastElementChild?.remove()
  }
  const text=(el:HTMLElement,value:string)=>{ if (el.textContent!==value) el.textContent=value }
  let shownHP=-1
  function paint() {
    if (!loaded||!rendering) return
    positionCamera()
    const reticle=touchScreen.matches ? (pad.firing ? 'aim' : 'idle') : 'mouse'
    if(field){
      try {
        field.render(s,canvas.width,reduced.matches)
      }catch(err){
        console.warn('Raid renderer unavailable',err)
        void fallback()
        return
      }
    }
    draw(pen,s,input.aim,reduced.matches,reticle,!!field)
    if (s.hp!==shownHP) {
      life.style.width = s.hp+'%'
      text(hp,s.hp+' / 100')
      health.classList.toggle('critical',s.hp<=30)
      shownHP=s.hp
    }
    if (!touchScreen.matches) {
      bar.style.width = 100*(1-s.cooldown/DODGE)+'%'
      text(availability,s.cooldown>0 ? s.cooldown.toFixed(1)+'s' : 'Ready')
    }
    if (touchScreen.matches) {
      const cooling=s.cooldown>0
      ring.style.strokeDashoffset=String(100*s.cooldown/DODGE)
      dodge.classList.toggle('cooling',cooling)
      if (dodge.getAttribute('aria-disabled')!==String(cooling)) dodge.setAttribute('aria-disabled',String(cooling))
      const label=cooling ? (Math.ceil(s.cooldown*10)/10).toFixed(1)+'s' : 'Dodge'
      if (caption.textContent!==label) caption.textContent=label
    }
    hero.style.left = s.player.x/15.36+'%'
    hero.style.top = s.player.y/10.24+'%'
    const key = s.enemies.map(e => e.id).join('-')
    if (key !== actorKey) {
      targets.innerHTML = s.enemies.map(e =>
        `<div class="foe ${e.kind}" data-kind="${e.kind}" data-bonus="${e.bonus ?? ''}" role="meter" aria-label="${e.bonus ?? ''} ${e.kind}" aria-valuemin="0" aria-valuemax="${e.max}"><i></i></div>`
      ).join('')
      actorKey = key
    }
    s.enemies.forEach((enemy,index) => {
      const el = targets.children[index] as HTMLElement
      el.style.left = enemy.x/15.36+'%'
      el.style.top = enemy.y/10.24+'%'
      // Keep the meter clear of the hero when a guard passes in front.
      // Leave a small dead band so diagonal movement cannot flicker it.
      const gap=enemy.y-s.player.y
      const pad=el.classList.contains('below') ? 12 : 0
      el.classList.toggle('below',gap>5-pad && gap<128+pad && Math.abs(enemy.x-s.player.x)<67+pad)
      if (el.getAttribute('aria-valuenow')!==String(enemy.hp)) {
        el.setAttribute('aria-valuenow',String(enemy.hp))
        const meter = enemy.kind === 'king' ? region('#boss-life') : el.firstElementChild as HTMLElement
        meter.style.width = 100*enemy.hp/enemy.max+'%'
      }
    })
    if (s.room !== 2) text(region('#wave'),s.phase === 'exit' ? 'Field cleared' : 'Wave '+s.wave+' of '+waveCount(s))
    const warning = s.enemies.find(e => e.kind === 'king')?.windup[0] ?? s.signal[0]
    const gate=touchScreen.matches ? 'Reach the marker ↑  +28 HP' : 'Reach the north marker  ·  Restore up to 28 HP'
    const note = s.phase === 'exit' ? gate
      : s.intermission ? 'Reinforcements arriving' : warded(s) ? 'Defeat the guards to break the ward'
      : warning?.label ?? ''
    if (note !== objective.textContent) objective.textContent = note
    objective.classList.toggle('danger',!!warning && !warded(s))
    objective.hidden = !note
  }

  function finish(outcome: Side) {
    if (stopped) return
    stopped = true
    handlers.finish(outcome,snapshot(s))
  }
  function clearInput() {
    pressed.clear()
    pad.reset()
    if (mouseId!==null && canvas.hasPointerCapture(mouseId)) canvas.releasePointerCapture(mouseId)
    mouseId=null
    input.move={x:0,y:0}
    input.dodge = input.fire = pendingShot = false
  }
  function begin() {
    if (!waiting) return
    waiting=false
    previous=lag=0
    battle.classList.remove('awaiting-input')
  }
  function prepareTouch() {
    clearInput()
    waiting=true
    if (s.seconds>0) region('#raid-guide strong').textContent='Move to resume'
    battle.classList.add('awaiting-input')
    paint()
  }
  function pause() {
    paused = true
    clearInput()
    veil.hidden = false
    const defense=slots[s.room]
    veil.innerHTML = `<section class="raid-card">
      <div class="eyebrow">${rooms[s.room]} · ${run.tier}</div>
      <h2>Raid paused</h2>
      <p>${clock(s.seconds*1000).slice(3)} · ${s.hp} HP · ${handlers.timeLeft?'World timer keeps running':'Practice only'}</p>
      ${defense?`<p>${defense.tile} · ${defense.card} · ${modifier(defense.card,defense.tier)}</p>`:''}
      <button class="primary" id="resume">${icon('Play',16)} Resume raid</button>
      <div class="practice-actions">
        ${handlers.timeLeft?`<button data-action="forfeit">Forfeit · Lose 3 tiles</button>`:`<button data-action="raid-replay">${icon('RotateCcw',16)} Restart</button>
        <button data-action="raid-return">${icon('MapIcon',16)} Back to map</button>`}
      </div>
    </section>`
    region('#resume').onclick = resume
  }
  function resume() {
    paused = false
    previous = lag = 0
    veil.hidden = true
    if (touchScreen.matches) prepareTouch()
  }
  function loop(stamp:number) {
    if (stopped) return
    if (handlers.timeLeft) text(region('#world-time'),handlers.timeLeft())
    if (!paused && !waiting && rendering) {
      const dt=previous ? (stamp-previous)/1000 : 0
      // A stalled compositor must not make a warning expire in one jump.
      lag += dt>.1 ? STEP : Math.min(STEP*3,dt)
      if (dt>0) sample(dt)
      input.move.x = pad.move.x || Number(pressed.has('KeyD'))-Number(pressed.has('KeyA'))
      input.move.y = pad.move.y || Number(pressed.has('KeyS'))-Number(pressed.has('KeyW'))
      const stepped=lag>=STEP
      while (lag >= STEP) {
        const before = s.room
        const auto=touchScreen.matches && mouseId===null && s.enemies.length>0
        if (auto || pad.firing || pad.tap) input.aim=touchAim(s,pad.cast)
        input.fire=auto || pad.firing || pad.tap || mouseId!==null || pendingShot
        handlers.record?.(input)
        step(s,input)
        lag -= STEP
        input.dodge = pendingShot = pad.tap = false
        if (s.phase === 'victory' || s.phase === 'defeat') {
          finish(s.phase === 'victory' ? 'win' : 'loss')
          return
        }
        if (s.room !== before) {
          handlers.checkpoint(snapshot(s))
          roomView()
        }
      }
      if (stepped) paint()
    }
    previous = stamp
    frame = requestAnimationFrame(loop)
  }

  const aim = (e: PointerEvent) => {
    if (e.pointerType==='touch' || pad.firing) return
    const rect = canvas.getBoundingClientRect()
    input.aim = { x:(e.clientX-rect.left)*1536/rect.width, y:(e.clientY-rect.top)*1024/rect.height }
  }
  canvas.addEventListener('pointermove',aim,options)
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || paused || e.pointerType === 'touch') return
    begin()
    canvas.setPointerCapture(e.pointerId)
    mouseId=e.pointerId
    aim(e)
    pendingShot=true
  },options)
  const releaseMouse=(e:PointerEvent)=>{ if (mouseId===e.pointerId) mouseId=null }
  canvas.addEventListener('pointerup',releaseMouse,options)
  canvas.addEventListener('pointercancel',releaseMouse,options)
  canvas.addEventListener('lostpointercapture',releaseMouse,options)
  region('#pause').onclick = () => pause()
  window.addEventListener('keydown', e => {
    if (e.code === 'Escape' && !e.repeat) {
      e.preventDefault()
      if (paused) resume()
      else pause()
      return
    }
    if (paused || !keys.includes(e.code) || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    begin()
    pressed.add(e.code)
    if (e.code === 'Space' && !e.repeat) input.dodge = true
  },options)
  window.addEventListener('keyup', e => { pressed.delete(e.code) },options)
  window.addEventListener('blur', () => { if (!paused) pause() },options)
  document.addEventListener('visibilitychange', () => { if (document.hidden && !paused) pause() },options)
  let quality=1, slow=0, samples=0
  function sample(dt:number) {
    if (quality<=.56) return
    if (dt>.026) slow++
    if (++samples<90) return
    if (slow>32) {
      quality=quality===1?.76:.56
      measure()
    }
    slow=samples=0
  }
  function measure() {
    if (stopped) return
    const touch=touchScreen.matches
    const field=canvas.clientWidth
    if (!field) return
    if (touch) {
      const bounds=area.getBoundingClientRect()
      viewport=view(battle.clientWidth,battle.clientHeight,field,bounds.top,battle.clientHeight-bounds.bottom)
    } else {
      viewport=null
      stage.style.transform=lastPosition=''
      radar.replaceChildren()
    }
    // Bound fill cost on high-DPI displays and lower it only after sustained slow frames.
    const desired=Math.min(touch?1668:2496,field*Math.min(devicePixelRatio,touch?1.85:1.5))
    const width=Math.max(690,Math.round(desired*quality/3)*3)
    if (width!==canvas.width) {
      canvas.width=width
      canvas.height=width*2/3
      pen.setTransform(width/1536,0,0,width/1536,0,0)
    }
    paint()
  }
  const resize=new ResizeObserver(measure)
  resize.observe(canvas)
  resize.observe(area)
  resize.observe(battle)
  zoom.onclick=()=>{
    const wide=battle.classList.toggle('wide-room')
    zoom.setAttribute('aria-pressed',String(wide))
    zoom.setAttribute('aria-label',wide?'Zoom in':'Zoom out')
    zoom.innerHTML=icon(wide?'Plus':'Minus',20)
    measure()
  }
  function showFullscreenButton() {
    const active=document.fullscreenElement===battle
    canvas.setAttribute('aria-describedby',touchScreen.matches?'raid-guide':'keyboard-guide')
    full.hidden=!touchScreen.matches || !document.fullscreenEnabled
    full.innerHTML=icon(active?'Minimize':'Maximize',18)
    full.setAttribute('aria-label',active?'Exit fullscreen':'Enter fullscreen')
  }
  showFullscreenButton()
  full.onclick=()=>document.fullscreenElement===battle ? leaveFullscreen(battle) : void enterFullscreen(battle)
  document.addEventListener('fullscreenchange',showFullscreenButton,options)
  matchMedia('(orientation: landscape)').addEventListener('change',()=>{
    if (touchScreen.matches && !paused) prepareTouch()
  },options)
  touchScreen.addEventListener('change', () => {
    battle.classList.toggle('touch-raid',touchScreen.matches)
    showFullscreenButton()
    begin()
    pause()
  },options)
  if (touchScreen.matches) void enterFullscreen(battle)
  async function fallback(){
    if(stopped||!rendering)return
    rendering=false
    field?.dispose()
    field=null
    world.remove()
    await prepareArt()
    if(stopped)return
    canvas.dataset.renderer='canvas'
    previous=lag=0
    rendering=true
    paint()
  }
  async function start(){
    try {
      const live=await import('./live/scene.ts')
      if(stopped)return
      field=await live.open(world,touchScreen.matches,events.signal,s,reduced.matches)
    }catch(err){ console.warn('WebGL unavailable for this raid',err) }
    if(stopped)return
    if(field){
      canvas.before(world)
      canvas.dataset.renderer='three'
      world.addEventListener('webglcontextlost',()=>void fallback(),options)
    }else await fallback()
    if(stopped)return
    loaded = true
    measure()
    region('.field-loading').remove()
    // Let the initial scene reach the compositor before starting the clock.
    frame=requestAnimationFrame(()=>{ if (!stopped) frame=requestAnimationFrame(loop) })
  }
  void start()
}
