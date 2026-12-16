import './style.css'
import './raid/raid.css'
import './raid/battle.css'
import './defense/screen.css'
import './raid/touch.css'
import { defenseEditor } from './defense/screen.ts'
import { metricsFor } from './defense/cache.ts'
import { dayNumber } from './defense/lineup.ts'
import { advanceRaidClock, checkpoint, migrate, remainingShield, settleRaid, startRaid } from './raid/state.ts'
import type { Receipt } from './raid/state.ts'
import { tiers } from './raid/defense.ts'
import { exitRaid, play, showReceipt } from './raid/session.ts'
import { centerMap, initMap, notify, paintMap } from './board.ts'
import { advance, challenge, lastResult, newGame, scores, settle, startDuel } from './duel.ts'
import type { Game, Side } from './duel.ts'
import { DAY, HOUR, scenarios } from './engagement.ts'
import { creators, rivals } from './map.ts'
import type { CreatorId } from './map.ts'
import { dialogContent, header, panel } from './panel.ts'
import type { DialogType } from './panel.ts'
import { clock, onPhone, region, touchScreen } from './ui.ts'

const key = 'timeline-tactics.game.v1'
const dialog = document.querySelector('dialog')!
const arena = region('#arena')
const grip = region('#grip')
let lastTally = ''
let openDialog: DialogType | null = null

function readSave(): Game | null {
  try {
    const save = JSON.parse(localStorage.getItem(key) || 'null')
    if (save?.territory && creators[save.opponent as CreatorId] && scenarios.includes(save.scenario)
      && Number.isFinite(save.offset) && Number.isFinite(save.xp) && Array.isArray(save.history)) return migrate(save)
  } catch { region('#storage').hidden = false }
  return null
}

function writeSave(value: Game) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true }
  catch { region('#storage').hidden = false; return false }
}

let game = readSave() ?? newGame()
let shownDay = dayNumber(Date.now()+game.offset)
const editor=defenseEditor(()=>game,commit,g=>{
  commit(g)
  sheet(false)
  arena.scrollTop=0
  centerMap()
})
let side: Side = game.scenario === 'loss' ? 'loss' : 'win'

function showDialog(which: DialogType) {
  openDialog = which
  dialog.innerHTML = dialogContent(which, game, Date.now() + game.offset)
  if (!dialog.open) dialog.showModal()
}
dialog.addEventListener('close', () => { openDialog = null })
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close()
})

function renderPanel(now: number) {
  const feed = arena.querySelector('.feed')
  const oldScroll = feed?.scrollTop ?? 0
  const focused = document.activeElement
  const keepFocus = focused instanceof HTMLElement && arena.contains(focused) && focused.matches(':focus-visible')
  arena.innerHTML = panel(game, side, now)
  if (oldScroll && arena.querySelector('.feed')) region('#arena .feed').scrollTop = oldScroll
  if (keepFocus) {
    for (const [attr, value] of Object.entries(focused.dataset)) {
      arena.querySelector<HTMLElement>(`[data-${attr}="${value}"]`)?.focus({preventScroll:true})
    }
  }
}

let shields = ''
function shieldIds() {
  return ([0,...rivals] as CreatorId[]).filter(id => remainingShield(game,id,Date.now()) > 0).join(',')
}

function render(animate = false, receipt?: Receipt) {
  const now = Date.now() + game.offset
  shownDay=dayNumber(now)
  shields = shieldIds()
  region('#masthead').innerHTML = header(game)
  paintMap(game, side, receipt ?? (animate ? lastResult(game) ?? undefined : undefined))
  renderPanel(now)
  if (openDialog && dialog.open) showDialog(openDialog)
  lastTally = game.match ? JSON.stringify(scores(game.match, now)) : ''
}

function commit(next: Game, receipt?: Receipt) {
  const resolved = !lastResult(game) && !!lastResult(next)
  game = next
  writeSave(game)
  render(resolved,receipt)
}

function launch(fromSave: boolean) {
  const run = game.raid!
  if (dialog.open) dialog.close()
  play(run,fromSave,{
    save(value) {
      const current = readSave()
      if (current?.raid?.id !== run.id) return restore()
      game = checkpoint(current,run.id,value)
      writeSave(game)
    },
    finish(outcome,value) {
      const current = readSave()
      if (current?.raid?.id !== run.id) return restore()
      commit(settleRaid(current,run.id,outcome,Date.now(),value))
      if (game.report) showReceipt(game.raidLog[0])
    },
  })
}

function restore() {
  editor.close()
  exitRaid()
  game = readSave() ?? newGame()
  side = game.scenario === 'loss' ? 'loss' : 'win'
  render()
  if (game.raid) launch(true)
  else if (game.report) showReceipt(game.raidLog[0])
}

function sheet(collapse: boolean) {
  region('#duel').classList.toggle('collapsed', collapse)
  grip.setAttribute('aria-expanded', String(!collapse))
  grip.setAttribute('aria-label', collapse ? 'Expand duel panel' : 'Collapse duel panel')
}

let startY = 0
let swiped = false
grip.addEventListener('pointerdown', e => {
  startY = e.clientY
  swiped = false
  grip.setPointerCapture(e.pointerId)
})
grip.addEventListener('pointerup', e => {
  swiped = Math.abs(e.clientY-startY) > 15
  if (swiped) sheet(e.clientY > startY)
})
grip.addEventListener('click', e => {
  if (!swiped || !e.detail) sheet(grip.getAttribute('aria-expanded') === 'true')
})
onPhone.addEventListener('change', () => sheet(false))
matchMedia('(orientation: landscape)').addEventListener('change', () => sheet(false))
touchScreen.addEventListener('change', () => renderPanel(Date.now()+game.offset))

function select(id: CreatorId, castle = false) {
  if (id===0 && castle && !game.match) return editor.open(0)
  if (id === 0) return showDialog('profile')
  if (game.match && !(castle && lastResult(game))) {
    sheet(false)
    if (id !== game.opponent) notify(lastResult(game) ? 'Start a new duel to change opponents.' : 'A duel is already in progress.')
    return
  }
  if (dialog.open) dialog.close()
  side = game.scenario === 'loss' ? 'loss' : 'win'
  sheet(false)
  commit({ ...game, siegeHome:false, match:null, opponent: id, mode:castle ? 'raid' : game.mode, override: id === game.opponent ? game.override : null })
  arena.scrollTop = 0
  centerMap()
}

function nextRound() {
  const opponent = [game.opponent, ...rivals].find(id => !challenge(game.territory,id).reason) ?? game.opponent
  side = game.scenario === 'loss' ? 'loss' : 'win'
  commit({ ...game, opponent, match: null })
  centerMap()
}

document.addEventListener('click', event => {
  const button = (event.target as Element).closest('button')
  if (!button || button.disabled) return
  const { action, scenario, side: preview, pick, tier } = button.dataset
  if (game.raid || (game.report && action !== 'raid-return')) return
  if (tier && !game.match) {
    commit({ ...game, override:tiers.find(t => t === tier) ?? null })
    return
  }
  if (pick) { select(Number(pick) as CreatorId); return }
  if (preview && !lastResult(game)) {
    side = preview as Side
    paintMap(game, side)
    renderPanel(Date.now()+game.offset)
    centerMap()
    return
  }
  if (scenario && !game.match) {
    const choice = scenarios.find(s => s === scenario)
    if (choice) {
      side = choice === 'loss' ? 'loss' : 'win'
      commit({ ...game, scenario: choice })
      centerMap()
    }
    return
  }
  const now = Date.now()
  switch (action) {
    case 'home': centerMap(); break
    case 'castle-defense': editor.open(button.closest('nav') || game.siegeHome ? 0 : game.opponent); break
    case 'close': dialog.close(); break
    case 'profile': case 'help': case 'creators': case 'history': case 'activity': case 'defense':
      showDialog(action); break
    case 'duel-mode': case 'raid-mode':
      if (!game.match) commit({ ...game, siegeHome:false, mode:action === 'duel-mode' ? 'duel' : 'raid' })
      arena.scrollTop = 0
      centerMap()
      break
    case 'raid-start': {
      const current = readSave()
      if (current?.raid || current?.report || current?.match || JSON.stringify(current?.territory) !== JSON.stringify(game.territory)) return restore()
      const pending = startRaid(game,now,metricsFor(game.siegeHome ? 0 : game.opponent,now))
      if (!pending.raid || !writeSave(pending)) return
      game = pending
      launch(false)
      break
    }
    case 'raid-return': {
      if (!game.report) return
      exitRaid()
      // Ignore a second click through the dismissed button, without
      // delaying the selection of another castle or a clock control.
      if (event.detail) {
        const swallowRepeat = (next: MouseEvent) => {
          if (next.detail && Math.hypot(next.clientX-event.clientX,next.clientY-event.clientY) < 8) {
            next.stopImmediatePropagation()
            next.preventDefault()
          }
        }
        document.addEventListener('click',swallowRepeat,{ capture:true, once:true })
        setTimeout(() => document.removeEventListener('click',swallowRepeat,true),400)
      }
      commit({ ...game, report:false },game.raidLog[0])
      arena.scrollTop = 0
      break
    }
    case 'raid-hour': case 'raid-day':
      commit(advanceRaidClock(game,action === 'raid-hour' ? HOUR : DAY)); break
    case 'start':
      commit(startDuel(game, now)); centerMap(); break
    case 'next':
      if (lastResult(game)) nextRound()
      break
    case 'hour': case 'resolve':
      commit(advance(game, now, action)); break
    case 'reset':
      side = 'win'
      region('#world').classList.remove('clean')
      region('[data-camera="grid"]').setAttribute('aria-pressed','true')
      commit({ ...newGame(), mode: game.mode })
      centerMap()
      break
  }
})

function tick() {
  if (game.raid || game.report) return
  editor.tick()
  if (shieldIds() !== shields || shownDay!==dayNumber(Date.now()+game.offset)) render()
  const shield = arena.querySelector<HTMLElement>('[data-shield]')
  if (shield) shield.textContent = clock(remainingShield(game,game.siegeHome ? 0 : game.opponent,Date.now()))
  const match = game.match
  if (!match || lastResult(game)) return
  const now = Date.now()
  const demoTime = now + game.offset
  if (demoTime >= match.start + DAY) {
    commit(settle(game,now))
    return
  }
  region('#countdown').textContent = clock(match.start + DAY - demoTime)
  const tally = JSON.stringify(scores(match, demoTime))
  if (tally !== lastTally) {
    lastTally = tally
    renderPanel(demoTime)
    if (openDialog === 'activity') showDialog(openDialog)
  }
}

window.addEventListener('storage', e => {
  if (e.key !== key) return
  restore()
})

initMap(select)
commit(settle(game, Date.now()))
if (game.raid) launch(true)
else if (game.report) showReceipt(game.raidLog[0])
window.setInterval(tick, 1000)
document.addEventListener('visibilitychange', tick)
