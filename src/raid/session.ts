import { avatar, clock, icon, region } from '../ui.ts'
import { creators } from '../map.ts'
import type { Side } from '../duel.ts'
import type { Checkpoint, Run, Receipt } from './state.ts'
import { backdrops, ready } from './art.ts'
import { createCombat, DODGE, rooms, snapshot, step, STEP, warded, waveCount } from './combat.ts'
import { modifier } from '../defense/lineup.ts'
import type { Input } from './combat.ts'
import { draw } from './draw.ts'
import { reportScreen, touchOnly } from './preview.ts'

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
  battle.replaceChildren()
  display(false)
}

export function showReceipt(r: Receipt) {
  exitRaid()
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
  let paused = fromSave || touchOnly.matches
  let frame = 0, previous = 0, lag = 0, loaded = false, stopped = false, pendingShot = false
  cleanup = () => {
    stopped = true
    cancelAnimationFrame(frame)
    events.abort()
  }
  battle.innerHTML = `
    <div class="stage">
      <canvas id="combat" width="1536" height="1024" aria-label="Castle combat. Move with WASD, aim and hold left click, press Space to dodge."></canvas>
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
        <button id="pause" aria-label="Pause raid" title="Pause (Esc)">${icon('Pause',19)}</button>
      </div>
    </div>
    <div id="phase-bonus"></div>
    <div class="hint-bar"><span><kbd>WASD</kbd> Move</span><span><kbd>Hold click</kbd> Cast</span><span><kbd>Space</kbd> Dodge</span><span><kbd>Esc</kbd> Pause</span></div>
    <div id="objective" role="status"></div>
    <div class="battle-overlay" id="pause-veil" hidden></div>`
  const canvas = region('#combat') as HTMLCanvasElement
  const pen = canvas.getContext('2d')!
  const veil = region('#pause-veil')
  const objective = region('#objective')
  const life = region('#life'), hp = region('#hp')
  const bar = region('#recovery'), availability = region('#availability')
  const targets = region('#targets'), hero = region('#hero-foot')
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
    draw(pen,s,input.aim,reduced.matches)
    life.style.width = s.hp + '%'
    hp.textContent = s.hp+' / 100'
    bar.style.width = 100*(1-s.cooldown/DODGE)+'%'
    availability.textContent = s.cooldown > 0 ? s.cooldown.toFixed(1)+'s' : 'Ready'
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
    const note = s.phase === 'exit' ? 'Reach the north gate  ·  Restore up to 28 HP'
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
    input.dodge = input.fire = pendingShot = false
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
      <p>${touchOnly.matches ? 'Castle Raid is keyboard/mouse only.' : 'WASD to move · Hold click to cast · Space to dodge'}</p>
      <button class="primary" id="resume" ${touchOnly.matches ? 'disabled' : ''}>${icon('Play',16)} Resume raid</button>
      <button class="concede" id="concede">${confirm ? 'Confirm defeat · Lose 3 hexes' : 'Concede raid'}</button>
      </section>`
    region('#resume').onclick = resume
    region('#concede').onclick = () => confirm ? finish('loss') : pause('concede')
  }
  function resume() {
    if (touchOnly.matches) return
    paused = false
    previous = 0
    veil.hidden = true
  }
  function loop(stamp:number) {
    if (stopped) return
    if (!paused) {
      lag += previous ? Math.min(.12,(stamp-previous)/1000) : 0
      input.move.x = Number(pressed.has('KeyD'))-Number(pressed.has('KeyA'))
      input.move.y = Number(pressed.has('KeyS'))-Number(pressed.has('KeyW'))
      while (lag >= STEP) {
        const before = s.room
        step(s,pendingShot ? { ...input,fire:true } : input)
        lag -= STEP
        input.dodge = pendingShot = false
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
    const rect = canvas.getBoundingClientRect()
    input.aim = { x:(e.clientX-rect.left)*1536/rect.width, y:(e.clientY-rect.top)*1024/rect.height }
  }
  canvas.addEventListener('pointermove',aim,options)
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || paused || e.pointerType === 'touch') return
    canvas.setPointerCapture(e.pointerId)
    aim(e)
    pendingShot = input.fire = true
  },options)
  for (const event of ['pointerup','pointercancel']) window.addEventListener(event,() => { input.fire=false },options)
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
    pressed.add(e.code)
    if (e.code === 'Space' && !e.repeat) input.dodge = true
  },options)
  window.addEventListener('keyup', e => { pressed.delete(e.code) },options)
  window.addEventListener('blur', () => { if (!paused) pause('manual') },options)
  document.addEventListener('visibilitychange', () => { if (document.hidden && !paused) pause('manual') },options)
  touchOnly.addEventListener('change', () => pause('manual'),options)
  if (paused) pause('checkpoint')
  ready.then(() => {
    if (stopped) return
    loaded = true
    paint()
    frame=requestAnimationFrame(loop)
  })
}
