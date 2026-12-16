import { avatar, clock, icon, region, touchScreen } from '../ui.ts'
import { creators } from '../map.ts'
import type { Side } from '../duel.ts'
import type { Checkpoint, Run, Receipt } from './state.ts'
import { backdrops, ready } from './art.ts'
import { createCombat, DODGE, rooms, snapshot, step, STEP, warded, waveCount } from './combat.ts'
import { modifier } from '../defense/lineup.ts'
import type { Input } from './combat.ts'
import { draw } from './draw.ts'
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

export function exitRaid() {
  cleanup?.()
  cleanup = undefined
  leaveFullscreen(battle)
  battle.classList.remove('touch-raid','awaiting-input')
  battle.replaceChildren()
  display(false)
}

export function showReceipt(r: Receipt) {
  cleanup?.()
  cleanup=undefined
  battle.classList.remove('awaiting-input')
  battle.classList.toggle('touch-raid',touchScreen.matches)
  display(true)
  battle.style.backgroundImage = 'url('+backdrops[r.checkpoint.room].src+')'
  battle.innerHTML = `<div class="battle-overlay report">${reportScreen(r)}</div>`
  region('[data-action="raid-return"]').focus({ preventScroll: true })
}

interface Handlers {
  save: (value: Checkpoint) => void
  finish: (result: Side, value: Checkpoint) => void
}

export function play(run: Run, fromSave: boolean, handlers: Handlers) {
  exitRaid()
  display(true)
  const {attacker,defender,slots}=run.loadout ?? {attacker:0,defender:run.opponent,slots:[]}
  const s = createCombat(run.tier,run.checkpoint,slots)
  const input: Input = { aim:{x:768,y:370},move:{x:0,y:0},fire:false,dodge:false }
  const pressed = new Set<string>()
  const events = new AbortController()
  const options = { signal: events.signal }
  let paused = fromSave, waiting = touchScreen.matches && !fromSave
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
  battle.innerHTML = `
    <div class="stage">
      <canvas id="combat" width="1536" height="1024" aria-label="Castle combat"></canvas>
      <div id="targets"></div>
      <div id="hero-foot" aria-label="Your raider"></div>
    </div>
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
      <div class="stick" id="cast-stick" role="group" aria-label="Hold to cast, drag to aim">
        <i class="thumb">${icon('Crosshair',25)}</i><b>Cast</b>
      </div>
      <button id="dodge" aria-label="Dodge">
        <svg viewBox="0 0 64 64" aria-hidden="true"><circle id="dodge-ring" cx="32" cy="32" r="30" pathLength="100"/></svg>
        ${icon('Wind',22)}<b>Dodge</b>
      </button>
    </div>
    <div id="raid-guide">
      <strong>Move or cast to begin</strong>
      <span>Hold Cast to auto-aim · Drag to aim</span>
      <small>${icon('Smartphone',13)} Rotate for a wider view</small>
    </div>
    <div id="objective" role="status"></div>
    <div class="battle-overlay" id="pause-veil" hidden></div>`
  const canvas = region('#combat') as HTMLCanvasElement
  const pen = canvas.getContext('2d')!
  const veil = region('#pause-veil')
  const objective = region('#objective')
  const life = region('#life'), hp = region('#hp')
  const bar = region('#recovery'), availability = region('#availability')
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
    const bg = 'url('+backdrops[s.room].src+')'
    battle.style.backgroundImage = bg
    region('.stage').style.backgroundImage = bg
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

  function paint() {
    if (!loaded) return
    const reticle=touchScreen.matches ? (input.fire ? 'aim' : 'idle') : 'mouse'
    draw(pen,s,input.aim,reduced.matches,reticle)
    life.style.width = s.hp + '%'
    hp.textContent = s.hp+' / 100'
    bar.style.width = 100*(1-s.cooldown/DODGE)+'%'
    availability.textContent = s.cooldown > 0 ? s.cooldown.toFixed(1)+'s' : 'Ready'
    if (touchScreen.matches) {
      const cooling=s.cooldown>0
      ring.style.strokeDashoffset=String(100*s.cooldown/DODGE)
      dodge.classList.toggle('cooling',cooling)
      dodge.setAttribute('aria-disabled',String(cooling))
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
      el.setAttribute('aria-valuenow',String(enemy.hp))
      const meter = enemy.kind === 'king' ? region('#boss-life') : el.firstElementChild as HTMLElement
      meter.style.width = 100*enemy.hp/enemy.max+'%'
    })
    if (s.room !== 2) region('#wave').textContent = s.phase === 'exit' ? 'Hall cleared' : 'Wave '+s.wave+' of '+waveCount(s)
    const warning = s.enemies.find(e => e.kind === 'king')?.windup[0] ?? s.signal[0]
    const gate=touchScreen.matches ? 'Reach the north gate · Heal up to 28 HP' : 'Reach the north gate  ·  Restore up to 28 HP'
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
    if (s.seconds>0) region('#raid-guide strong').textContent='Move or cast to resume'
    battle.classList.add('awaiting-input')
    paint()
  }
  function pause(reason: 'manual' | 'checkpoint' | 'concede') {
    paused = true
    clearInput()
    veil.hidden = false
    const confirm = reason === 'concede'
    veil.innerHTML = `<section class="raid-card">
      <div class="eyebrow">${rooms[s.room]} · ${run.tier}</div>
      <h2>${confirm ? 'Concede raid?' : reason === 'checkpoint' ? 'Resume raid' : 'Raid paused'}</h2>
      <p>${confirm ? 'Defeat transfers '+run.stakes.loss.join(', ')+' to '+creators[defender].handle+'.'
        : reason === 'checkpoint' ? 'Room checkpoint restored · '+s.hp+' HP' : clock(s.seconds*1000).slice(3)+' · '+s.hp+' HP'}</p>
      <p>${touchScreen.matches ? 'Left stick to move · Hold Cast to auto-aim<br>Drag to aim · Tap Dodge to dash' : 'WASD to move · Hold click to cast · Space to dodge'}</p>
      <button class="primary" id="resume">${icon('Play',16)} Resume raid</button>
      <button class="concede" id="concede">${confirm ? 'Confirm defeat · Lose 3 hexes' : 'Concede raid'}</button>
      </section>`
    region('#resume').onclick = resume
    region('#concede').onclick = () => confirm ? finish('loss') : pause('concede')
  }
  function resume() {
    paused = false
    previous = lag = 0
    veil.hidden = true
    if (touchScreen.matches) {
      if (fromSave) void enterFullscreen(battle)
      fromSave=false
      prepareTouch()
    }
  }
  function loop(stamp:number) {
    if (stopped) return
    if (!paused && !waiting) {
      lag += previous ? Math.min(.12,(stamp-previous)/1000) : 0
      input.move.x = pad.move.x || Number(pressed.has('KeyD'))-Number(pressed.has('KeyA'))
      input.move.y = pad.move.y || Number(pressed.has('KeyS'))-Number(pressed.has('KeyW'))
      while (lag >= STEP) {
        const before = s.room
        if (pad.firing || pad.tap) input.aim=touchAim(s,pad.cast)
        input.fire=pad.firing || pad.tap || mouseId!==null || pendingShot
        step(s,input)
        lag -= STEP
        input.dodge = pendingShot = pad.tap = false
        if (s.phase === 'victory' || s.phase === 'defeat') {
          finish(s.phase === 'victory' ? 'win' : 'loss')
          return
        }
        if (s.room !== before) {
          handlers.save(snapshot(s))
          roomView()
        }
      }
      paint()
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
  region('#pause').onclick = () => pause('manual')
  window.addEventListener('keydown', e => {
    if (e.code === 'Escape' && !e.repeat) {
      e.preventDefault()
      if (paused) resume()
      else pause('manual')
      return
    }
    if (paused || !keys.includes(e.code) || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    begin()
    pressed.add(e.code)
    if (e.code === 'Space' && !e.repeat) input.dodge = true
  },options)
  window.addEventListener('keyup', e => { pressed.delete(e.code) },options)
  window.addEventListener('blur', () => { if (!paused) pause('manual') },options)
  document.addEventListener('visibilitychange', () => { if (document.hidden && !paused) pause('manual') },options)
  const resize=new ResizeObserver(()=>{
    // Match the stage's device pixels, keeping the simulation in 1536 × 1024 units.
    const width=touchScreen.matches ? Math.min(1536,Math.max(768,Math.ceil(canvas.clientWidth*devicePixelRatio/3)*3)) : 1536
    if (width!==canvas.width) {
      canvas.width=width
      canvas.height=width*2/3
      pen.setTransform(width/1536,0,0,width/1536,0,0)
      paint()
    }
  })
  resize.observe(canvas)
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
    pause('manual')
  },options)
  if (paused) pause('checkpoint')
  else if (touchScreen.matches) void enterFullscreen(battle)
  ready.then(() => {
    if (stopped) return
    loaded = true
    paint()
    frame=requestAnimationFrame(loop)
  })
}
