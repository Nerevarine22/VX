import '../style.css'
import '../raid/raid.css'
import '../raid/battle.css'
import '../defense/screen.css'
import '../raid/touch.css'
import '../phone.css'
import './world.css'
import './atlas.css'
import { centerMap, focusCastle, initMap, notify, paintMap } from './relief/board.ts'
import { avatar, clock, icon, region } from '../ui.ts'
import { creators } from '../map.ts'
import { assign, dayNumber, lineup, type Card } from '../defense/lineup.ts'
import { exitRaid, play, showReceipt } from '../raid/session.ts'
import { asGame, neighbors, rival, type Board, type Change, type Result, type Seat } from './protocol.ts'
import { record, replay, type Frame } from './replay.ts'
import { command, invited, setInvite, watch } from './channel.ts'
import { panel, type Screen } from './view.ts'

document.body.classList.add('shared')
const arena=region('#arena'), head=region('#masthead'), grip=region('#grip')
let board:Board | undefined, seat:Seat|null=null, screen:Screen='map', draft:Card[]|undefined
let selected:number|null=null
let shieldDeadline=Infinity
let offset=0, connected=false, busy=false, animation=0, shownDay=0
let fight='', trace:Frame[]=[], settled=false, actionPending=false
const now=()=>Date.now()+offset
const save=()=>{
  try { if (fight && !settled) sessionStorage.setItem('vx.trace.'+fight,JSON.stringify(trace)) } catch { /* Server timer remains authoritative. */ }
}
const saved=(id:string)=>{
  try { return JSON.parse(sessionStorage.getItem('vx.trace.'+id)??'null') as Frame[]|null } catch { return null }
}
const clear=(id:string)=>{
  try { sessionStorage.removeItem('vx.trace.'+id) } catch { /* No local data. */ }
}
const label=()=>connected?'Live':'Connecting…'
function header() {
  head.innerHTML=`<button class="brand" data-action="center" aria-label="Center map"><img src="/crest.svg" alt=""><h1>Timeline Tactics</h1></button>
    <div id="inspector" hidden></div>
    <div class="player-stats"><span id="sync" role="status" class="${connected?'online':''}">${label()}</span>
      ${seat===null?'':`<button class="world-user" data-action="leave" title="Leave this castle" aria-label="Leave castle">${avatar(seat)}<span>${creators[seat].handle}</span></button>
        <button class="defend-home" data-action="defense">${icon('ShieldCheck',17)} My defense</button>`}
      <a class="to-practice" href="/?practice" title="Practice" aria-label="Practice">${icon('Gamepad2',20)} <span>Practice</span></a>
    </div>`
}
function redraw(change?:Change) {
  if (!board) return
  clearTimeout(animation)
  const battle=board.active?.run.loadout
  const player=battle ? battle.attacker as Seat : seat ?? (selected===0 ? 1 : 0)
  const target=battle?.defender ?? (screen==='defense'?rival(player):selected??rival(player))
  const available=new Set(seat===null?[]:neighbors(board,seat,now()).filter(n=>!n.reason).map(n=>n.id))
  const showStakes=!!battle || (seat!==null && (screen==='defense'||available.has(target)))
  paintMap(asGame(board,player,target),'win',
    change?{winner:change.winner,opponent:change.loser,outcome:'win',transferred:change.cells}:undefined,
    {seat,showStakes,active:!!board.active,defending:!battle && screen==='defense',available,selected:battle?.defender??selected??undefined})
  if (change) animation=window.setTimeout(()=>redraw(),2500)
}
function render() {
  if (!board) return
  const time=now()
  shownDay=dayNumber(time)
  shieldDeadline=Math.min(...board.shields.filter(end=>end>time))
  arena.dataset.revision=String(board.revision)
  arena.innerHTML=`<section class="world-panel">${panel(board,seat,screen,now(),selected,draft,
    !!board.active && !!saved(board.active.run.id))}</section>`
  const start=arena.querySelector<HTMLButtonElement>('[data-action=start]')
  if (start) start.disabled=!connected || busy
}
function expand(open=true) {
  region('#duel').classList.toggle('collapsed',!open)
  grip.setAttribute('aria-expanded',String(open))
  grip.setAttribute('aria-label',open?'Collapse game panel':'Expand game panel')
}
function go(next:Screen) {
  const reframe=next==='defense'||screen==='defense'
  screen=next
  if (next==='nearby') centerMap()
  if (reframe) {
    redraw()
    if (next==='defense') centerMap()
  }
  draft=undefined
  expand()
  render()
  arena.scrollTop=0
  region('#duel').scrollTop=0
}
function update(data:Result) {
  if (board && data.board.revision<board.revision) return
  offset=data.now-Date.now()
  if (board?.revision===data.board.revision) return
  const fresh=board && data.board.recent[0]?.id!==board.recent[0]?.id ? data.board.recent[0] : undefined
  board=data.board
  const raid=board.active?.run.loadout
  if (raid && raid.attacker===seat) selected=raid.defender
  if (screen==='confirm') screen='map'
  if (fresh) clear(fresh.id)
  if (fight) {
    if (!settled && !actionPending && board.active?.run.id!==fight) void resolve('forfeit')
    return
  }
  redraw(fresh)
  render()
}
function status(on:boolean) {
  connected=on
  region('#sync').classList.toggle('online',on)
  region('#sync').textContent=label()
  const start=arena.querySelector<HTMLButtonElement>('[data-action=start]')
  if (start) start.disabled=!on || busy
}
function launch(prior:Frame[]=[]) {
  const active=board?.active
  if (!active || active.run.loadout?.attacker!==seat || fight) return
  const run=active.run
  const recovered=prior.length?replay(run,prior,now()):null
  if (prior.length && !recovered) return notify('Invalid local checkpoint. Return to the original tab.')
  fight=run.id
  trace=prior
  settled=false
  save()
  play(run,{
    restore(state) { if (recovered) Object.assign(state,recovered) },
    timeLeft:()=>clock(active.expires-now()).slice(3),
    record:input=>record(trace,input),
    checkpoint:save,
    finish:()=>{save(); void resolve('finish')},
  })
  if (recovered?.phase==='victory' || recovered?.phase==='defeat') void resolve('finish')
}
async function resolve(action:'finish'|'forfeit') {
  if (actionPending || settled) return
  const id=fight || board?.active?.run.id
  if (!id) return
  actionPending=true
  let overlay:HTMLElement|undefined
  if (fight) {
    region('#battle .checking')?.remove()
    overlay=document.createElement('div')
    overlay.className='battle-overlay checking'
    overlay.innerHTML='<section class="raid-card"><h2>Verifying raid…</h2></section>'
    region('#battle').append(overlay)
  }
  try {
    const data=await command(action,{id,trace:action==='finish'?trace:undefined})
    if (!data.receipt) throw Error('Missing receipt')
    update(data)
    settled=true
    fight=id
    clear(id)
    showReceipt(data.receipt,true)
  } catch {
    if (overlay) overlay.innerHTML=`<section class="raid-card"><h2>Result pending</h2>
      <p>The server hasn’t confirmed this raid yet. Retry to check the same result.</p>
      <button class="primary" data-action="${action==='finish'?'retry':'forfeit'}">Retry</button></section>`
    else notify('Unable to verify this raid. Reconnect and retry.')
  } finally { actionPending=false }
}
function leave() {
  setInvite('')
  seat=null
  selected=null
  header()
  go('map')
  redraw()
}
async function join(value?:string) {
  if (value!==undefined) {
    // Accept a private link copied from the launcher as well as a bare invite.
    // Never make a request to an address supplied in the form.
    const code=value.trim().match(/^(?:https:\/\/[^#\s]+#invite=)?([\w-]{43})$/)?.[1]
    if (!code) throw Error('Paste the private castle link or code.')
    setInvite(code)
  }
  const data=await command('session')
  seat=data.seat!
  const current=data.board.active?.run.loadout
  selected=current?.attacker===seat ? current.defender : rival(seat)
  update(data)
  header()
  go('map')
  redraw()
}
async function run(fn:()=>Promise<void>) {
  if (busy) return
  busy=true
  arena.setAttribute('aria-busy','true')
  try { await fn() }
  catch (err) {
    if (!invited() && seat!==null && !fight) leave()
    if (screen==='confirm') go('map')
    notify(err instanceof Error?err.message:'Request failed.')
    reconnect()
  } finally {
    busy=false
    arena.removeAttribute('aria-busy')
    status(connected)
  }
}
function choose(id:number) {
  if (seat===id) { go('defense'); return }
  selected=id
  go('map')
  redraw()
  if (!board?.active) focusCastle(id,seat)
}

async function act(action:string,button:HTMLButtonElement) {
  if (action==='center') return centerMap()
  if (action==='raid-return' && fight && settled) {
    exitRaid()
    const change=board?.recent.find(c=>c.id===fight)
    fight=''
    settled=false
    go('map')
    redraw(change)
    return
  }
  if (action==='retry') return resolve('finish')
  if (action==='forfeit' && confirm('Forfeit this raid and lose 3 border tiles?')) return resolve('forfeit')
  if (fight || !board) return
  if (action==='seat' && import.meta.env.VITE_LOCAL_SEATS) {
    const res=await fetch('/local-seat?seat='+button.dataset.seat,{method:'POST'})
    if (!res.ok) throw Error('Local seat unavailable.')
    return join(await res.text())
  }
  if (action==='map' || action==='log' || action==='nearby') return go(action)
  if (action==='select') return choose(Number(button.dataset.id))
  if (seat===null) return
  if (action==='leave' && confirm('Leave this castle? You will need your invite to rejoin.')) return leave()
  if (action==='defense' || action==='confirm') return go(action)
  if (action==='lock') {
    const info=lineup(board.schedules[seat],now())
    const data=await command('defend',{cards:draft??info.queued??info.active,revision:board.revision})
    update(data)
    go('map')
    notify(info.locked?'Defense saved for tomorrow.':'Your defense is locked for today.')
  }
  if (action==='resume' && board.active) {
    const prior=saved(board.active.run.id)
    if (prior) launch(prior)
  }
  if (action==='start' && screen==='confirm' && connected) {
    const id=crypto.randomUUID()
    try { sessionStorage.setItem('vx.trace.'+id,'[]') } catch { /* Optional recovery. */ }
    const data=await command('start',{id,revision:board.revision,defender:selected??rival(seat)})
    update(data)
    if (board.active?.run.id===id) launch()
  }
}

header()
arena.innerHTML='<section class="world-panel"><p>Connecting to the frontier…</p></section>'
initMap(id=>{if (board && !fight && !busy) choose(id)})
const reconnect=watch(update,status)
grip.addEventListener('click',()=>expand(grip.getAttribute('aria-expanded')!=='true'))
matchMedia('(orientation: landscape)').addEventListener('change',()=>expand())
document.addEventListener('click',event=>{
  const button=(event.target as Element).closest('button')
  if (button?.dataset.action && !button.disabled) void run(()=>act(button.dataset.action!,button))
})
arena.addEventListener('submit',e=>{
  e.preventDefault()
  const form=e.target as HTMLFormElement
  void run(()=>join(String(new FormData(form).get('invite'))))
})
arena.addEventListener('change',e=>{
  const el=e.target as HTMLSelectElement
  if (el.dataset.slot===undefined || seat===null || !board) return
  const info=lineup(board.schedules[seat],now())
  draft=assign(draft??info.queued??info.active,el.value as Card,Number(el.dataset.slot))
  render()
  arena.querySelector<HTMLElement>('[data-slot="'+el.dataset.slot+'"]')?.focus({preventScroll:true})
})
window.addEventListener('pagehide',save)
document.addEventListener('visibilitychange',()=>{if(document.hidden)save()})
setInterval(()=>{
  if (fight && !settled) {
    save()
    if (board?.active && now()>=board.active.expires && !actionPending) void resolve('forfeit')
  }
  if (!board || fight) return
  if (shownDay!==dayNumber(now())) { draft=undefined; render() }
  if (now()>=shieldDeadline) {render();redraw()}
  for (const el of arena.querySelectorAll<HTMLElement>('time[data-until]')) {
    const remaining=Number(el.dataset.until)-now()
    el.textContent=clock(remaining)
  }
},1000)
if (invited()) void run(()=>join())
