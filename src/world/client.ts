import '../style.css'
import '../panel.css'
import '../dialogs.css'
import '../raid/raid.css'
import '../raid/battle.css'
import '../defense/screen.css'
import '../raid/touch.css'
import '../phone.css'
import './world.css'
import './atlas.css'
import './placement.css'
import { centerMap, focusCastle, focusSite, showSites, initMap, notify, paintMap } from './relief/board.ts'
import { avatar, clock, icon, onPhone, region } from '../ui.ts'
import { initialCastles } from '../map.ts'
import { roster as creators, syncRoster } from './roster.ts'
import { pick, sitePanel, suggest, type Placement } from './placement.ts'
import { assign, dayNumber, lineup, type Card } from '../defense/lineup.ts'
import { arenaForStag, exitRaid, play, showReceipt } from '../raid/session.ts'
import { asGame, neighbors, rival, type Board, type Change, type Result, type Seat } from './protocol.ts'
import { record, replay, type Frame } from './replay.ts'
import { battleVersion, countTicks, stepMs, type Frame as StagFrame } from '../season/battle.ts'
import { command, demoPlaying, invited, openRaidTest, personalKey, privateLink, publicSeats, reserveKey, savePersonal, setInvite, watch } from './channel.ts'
import { testProfile } from './testAccess.ts'
import { panel, type Screen } from './view.ts'

document.body.classList.add('shared')
const arena=region('#arena'), head=region('#masthead'), grip=region('#grip'), sheet=region('#duel')
let board:Board | undefined, seat:Seat|null=null, screen:Screen='map', draft:Card[]|undefined
let selected:number|null=null
let placement:Placement|undefined
let details=false
function defaultTarget(b:Board,player:Seat) {
  const active=b.active?.run.loadout
  if(active?.attacker===player)return active.defender
  // QR, saved session and manual join should all prefer a raidable neighbor.
  return neighbors(b,player,now())[0]?.id??null
}
let shieldDeadline=Infinity
let offset=0, connected=false, busy=false, animation=0, shownDay=0
let fight='', trace:StagFrame[]=[], settled=false, actionPending=false
let stopStag:(()=>void)|undefined
const now=()=>Date.now()+offset
const save=()=>{
  try { if (fight && !settled) sessionStorage.setItem('vx.trace.'+fight,JSON.stringify(trace)) } catch { /* Server timer remains authoritative. */ }
}
const saved=(id:string)=>{
  try { return JSON.parse(sessionStorage.getItem('vx.trace.'+id)??'null') as StagFrame[]|null } catch { return null }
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
        <button class="defend-home" data-action="defense" aria-label="My defense">${icon('ShieldCheck',17)} <span>My defense</span></button>`}
      ${seat!==null&&seat<2
        ?`<button class="to-raids" data-action="raid-test" title="Open the separate economy map">${icon('Swords',17)} Raid map</button>`
        :`<a class="to-raids" href="/?raids&raid=auto" title="Open the separate economy map">${icon('Swords',17)} Raid map</a>`}
      <a class="to-practice" href="/?practice" title="Practice" aria-label="Practice">${icon('Gamepad2',20)} <span>Practice</span></a>
    </div>`
}
function redraw(change?:Change) {
  if (!board) return
  clearTimeout(animation)
  const battle=board.active?.run.loadout
  const player=battle ? battle.attacker as Seat : seat ?? (selected===0 ? 1 : 0)
  const nearby=seat===null?[]:neighbors(board,seat,now())
  const target=battle?.defender ?? (screen==='defense'?nearby[0]?.id??rival(player):selected??rival(player))
  const available=new Set(nearby.filter(n=>!n.reason).map(n=>n.id))
  const showStakes=screen!=='place' && (!!battle || (seat!==null && (screen==='defense'||available.has(target))))
  paintMap(asGame(board,player,target),'win',
    change?{winner:change.winner,opponent:change.loser,outcome:'win',transferred:change.cells}:undefined,
    {seat,captured:board.captured,site:screen==='place'?placement?.plan??null:undefined,showStakes,active:!!board.active,defending:!battle && screen==='defense',available,selected:battle?.defender??selected??undefined})
  if (change) animation=window.setTimeout(()=>redraw(),2500)
}
function render() {
  if (!board) return
  const time=now()
  shownDay=dayNumber(time)
  shieldDeadline=Math.min(...board.shields.filter(end=>end>time))
  const compact=onPhone.matches && screen==='map' && !details && !board.active
  sheet.dataset.view=compact?'compact':screen
  sheet.classList.toggle('local-guest',(publicSeats||!!import.meta.env.VITE_LOCAL_SEATS) && seat===null)
  arena.dataset.revision=String(board.revision)
  arena.innerHTML=`<section class="world-panel">${placement?sitePanel(board,seat,placement):panel(board,seat,screen,now(),selected,draft,
    !!board.active && !!saved(board.active.run.id),compact)}</section>`
  const start=arena.querySelector<HTMLButtonElement>('[data-action=start]')
  if (start) start.disabled=!connected || busy
}
function expand(open=true) {
  sheet.classList.toggle('collapsed',!open)
  grip.setAttribute('aria-expanded',String(open))
  grip.setAttribute('aria-label',open?'Collapse game panel':'Expand game panel')
}
function go(next:Screen) {
  details=false
  const reframe=next==='defense'||screen==='defense'||next==='place'||screen==='place'
  placement=next==='place'?{id:crypto.randomUUID()}:undefined
  screen=next
  if (next==='nearby') centerMap()
  if (reframe) {
    redraw()
    if (next==='defense') centerMap()
    if (next==='place') showSites()
  }
  draft=undefined
  expand()
  render()
  arena.scrollTop=0
  sheet.scrollTop=0
}
function update(data:Result) {
  if (board && data.board.revision<board.revision) return
  offset=data.now-Date.now()
  if (board?.revision===data.board.revision) return
  const fresh=board && data.board.recent[0]?.id!==board.recent[0]?.id ? data.board.recent[0] : undefined
  board=data.board
  const changed=syncRoster(board.castles)
  if(changed && seat!==null)selected=defaultTarget(board,seat)
  if(placement?.plan)placement={id:crypto.randomUUID(),error:'The map changed. Choose your site again.'}
  const raid=board.active?.run.loadout
  if (raid && raid.attacker===seat) selected=raid.defender
  if (screen==='confirm') screen='map'
  if (fresh) clear(fresh.id)
  if (fight) {
    if (!settled && !actionPending && board.active?.run.id!==fight) void resolve('forfeit')
    return
  }
  redraw(placement?undefined:fresh)
  render()
}
function status(on:boolean) {
  connected=on
  region('#sync').classList.toggle('online',on)
  region('#sync').textContent=label()
  const start=arena.querySelector<HTMLButtonElement>('[data-action=start]')
  if (start) start.disabled=!on || busy
}
async function launch(prior:StagFrame[]=[]) {
  const active=board?.active
  if (!active || active.run.loadout?.attacker!==seat || fight) return
  const run=active.run
  if(run.stag){
    if(run.stag.version!==battleVersion)throw Error('Reload for the latest battle rules.')
    const {prepareBattle,playBattle}=await import('../season/battleView.ts')
    await prepareBattle()
    if(board?.active?.run.id!==run.id)return
    const elapsed=Math.max(0,now()-run.started),at=performance.now()
    try{
      if(countTicks(prior,true)*stepMs>elapsed+1000)throw Error()
    }catch{throw Error('Invalid battle checkpoint. Return to the original tab.')}
    trace=prior
    settled=false
    fight=run.id
    save()
    const remember=(frames:StagFrame[])=>{trace=frames;save()}
    stopStag=playBattle(arenaForStag(),{
      setup:run.stag.setup,initial:prior,defender:creators[run.opponent].handle,
      noLand:!run.stakes.loss.length,
      elapsed:()=>(elapsed+performance.now()-at)/1000,
      checkpoint:remember,
      finish:frames=>{remember(frames);void resolve('finish')},
      forfeit:()=>void resolve('forfeit'),
    })
    return
  }
  // Only a reservation made before the client upgrade uses the old replay.
  const recovered=prior.length?replay(run,prior,now()):null
  if (prior.length && !recovered) return notify('Invalid local checkpoint. Return to the original tab.')
  fight=run.id
  trace=prior
  settled=false
  save()
  play(run,{
    restore(state) { if (recovered) Object.assign(state,recovered) },
    timeLeft:()=>clock(active.expires-now()).slice(3),
    record:input=>record(trace as Frame[],input),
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
    stopStag?.()
    stopStag=undefined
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
async function join(value?:string,review?:number,profile?:number) {
  if (value!==undefined) {
    // Accept a private link copied from the launcher as well as a bare invite.
    // Never make a request to an address supplied in the form.
    const code=value.trim().match(/^(?:https:\/\/[^#\s]+#invite=)?([\w-]{43})$/)?.[1]
    if (!code) throw Error('Paste the private castle link or code.')
    setInvite(code)
  }
  const demo=profile===undefined?undefined:testProfile(profile)
  const data=await command('session',{},demo)
  if(demo)setInvite(demo)
  seat=data.seat!
  if(seat>=initialCastles.length)savePersonal()
  selected=defaultTarget(data.board,seat)
  update(data)
  header()
  // A spectator may already have picked a target. Recheck the live border
  // after joining and never turn a preview click into a start command.
  if (review!==undefined && board && !board.active && !fight) {
    selected=review
    const available=neighbors(board,seat,now()).some(n=>n.id===review&&!n.reason)
    go(available?'confirm':'map')
    redraw()
    focusCastle(review,seat)
    return
  }
  go('map')
  redraw()
  if (selected!==null && onPhone.matches) focusCastle(selected,seat)
  else centerMap(false)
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

function previewSite(next:Placement) {
  if(screen!=='place')return
  placement=next
  expand()
  redraw()
  render()
  arena.scrollTop=0
  if(next.plan)focusSite(next.plan.cells)
}

async function buildCastle(accept:boolean) {
  if(!board||!placement?.plan||screen!=='place')return
  const {plan,id,warning}=placement
  if(plan.loss && !accept){
    previewSite({...placement,warning:true})
    return
  }
  if(accept && (!warning || !plan.loss))return
  const founding=seat===null
  const foundingKey=founding?reserveKey():undefined
  const data=await command(founding?'found':'move',{
    revision:board.revision,id,cell:plan.castle.home,acceptLoss:accept?plan.loss:undefined,
  },foundingKey)
  if(foundingKey)savePersonal(foundingKey)
  seat=data.seat!
  placement=undefined
  screen='map'
  selected=defaultTarget(data.board,seat)
  update(data)
  header()
  go('map')
  redraw()
  focusCastle(seat,null)
  notify((founding?'Castle founded at ':'Castle moved to ')+plan.castle.home+' · '+plan.cells.length+' hexes')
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
  if (action==='forfeit' && confirm('Forfeit this raid? You will lose any staked land.')) return resolve('forfeit')
  if (fight || !board) return
  if (action==='raid-test' && seat!==null && seat<2) return openRaidTest()
  if (action==='details' || action==='invite') {
    details=true
    expand()
    render()
    arena.scrollTop=0
    if (action==='invite') arena.querySelector<HTMLInputElement>('#invite')?.focus()
    return
  }
  if(action==='rejoin' && personalKey())return join(personalKey())
  if((action==='found' && seat===null)||(action==='relocate' && seat!==null))return go('place')
  if(action==='cancel-site'){
    go('map')
    centerMap()
    return
  }
  if(action==='another-site')return go('place')
  if(action==='place'||action==='accept-loss')return buildCastle(action==='accept-loss')
  if(action==='suggest' && placement){
    const pending=placement
    const plan=await suggest(board,seat,placement.plan?.castle.home,now())
    if(placement===pending)previewSite({plan,id:crypto.randomUUID(),error:plan?undefined:'No free hexes left on this map.'})
    return
  }
  if(action==='copy-link'&&seat!==null){
    try{
      await navigator.clipboard.writeText(privateLink())
      notify('Private link copied. Keep it safe.')
    }catch{
      const link=document.createElement('input')
      link.value=privateLink()
      link.readOnly=true
      link.setAttribute('aria-label','Private castle link')
      button.replaceWith(link)
      link.select()
    }
    return
  }
  if (action==='seat' && seat===null && (publicSeats||import.meta.env.VITE_LOCAL_SEATS)) {
    const review=button.dataset.review===undefined?undefined:Number(button.dataset.review)
    if(publicSeats)return join(undefined,review,Number(button.dataset.seat))
    const res=await fetch('/local-seat?seat='+button.dataset.seat,{method:'POST'})
    if (!res.ok) throw Error('Local seat unavailable.')
    return join(await res.text(),review)
  }
  if (action==='map' || action==='log' || action==='nearby') return go(action)
  if (action==='select') return choose(Number(button.dataset.id))
  if (seat===null) return
  if (action==='leave' && (demoPlaying()||confirm('Leave this castle? You will need your invite to rejoin.'))) return leave()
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
    if (prior) await launch(prior)
  }
  if (action==='start' && screen==='confirm' && connected) {
    const id=crypto.randomUUID(),revision=board.revision,defender=selected??rival(seat)
    button.textContent='Preparing arena…'
    button.disabled=true
    const {prepareBattle}=await import('../season/battleView.ts')
    await prepareBattle()
    if(board.revision!==revision||selected!==defender||screen!=='confirm')throw Error('The border changed. Review the new stakes.')
    try { sessionStorage.setItem('vx.trace.'+id,'[]') } catch { /* Optional recovery. */ }
    const data=await command('start',{id,revision,defender,combat:battleVersion})
    update(data)
    if (board.active?.run.id===id) await launch()
  }
}

header()
arena.innerHTML='<section class="world-panel"><p>Connecting to the frontier…</p></section>'
initMap(id=>{if (board && !fight && !busy) choose(id)},cell=>{
  if(board && placement && !fight && !busy)previewSite(pick(board,seat,cell,now()))
})
const reconnect=watch(update,status)
grip.addEventListener('click',()=>{
  if (screen==='map' && !board?.active) go('map')
  else expand(grip.getAttribute('aria-expanded')!=='true')
})
onPhone.addEventListener('change',()=>{details=false;expand();render()})
matchMedia('(orientation: landscape)').addEventListener('change',()=>expand())
document.addEventListener('click',event=>{
  const button=(event.target as Element).closest('button')
  if (button?.dataset.action && !button.disabled) void run(()=>act(button.dataset.action!,button))
})
arena.addEventListener('submit',e=>{
  e.preventDefault()
  const form=e.target as HTMLFormElement
  if(form.id==='site-search'){
    if(board && placement && !busy)previewSite(pick(board,seat,String(new FormData(form).get('cell')).trim().toUpperCase(),now()))
    return
  }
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
