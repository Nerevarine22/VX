import { bracket, challenge } from '../duel.ts'
import type { Game } from '../duel.ts'
import { creators } from '../map.ts'
import type { CreatorId } from '../map.ts'
import { avatar, fmt, icon } from '../ui.ts'
import { account, cache, metricsFor, refreshMetrics } from './cache.ts'
import { assign, buildSlots, cardField, cards, dayNumber, labels, level, lineup, modifier, phases, stale, thresholds } from './lineup.ts'
import type { Card, Slot } from './lineup.ts'
import { day, pendingLabel } from './metrics.ts'
import type { Summary } from './metrics.ts'
import { advanceRaidClock, schedule } from '../raid/state.ts'

const pictogram={Reach:'Eye',Conversation:'MessageCircle',Signal:'Quote',Momentum:'Repeat2'} as const
const stamp=(time:number)=>new Date(time).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'})+' UTC'
const date=(time:number)=>new Date(time).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})
const roman=['I','II','III']

export function strip(game:Game,id:CreatorId,cells:string[],now:number) {
  const {active,locked}=lineup(game.schedules?.[id],now+game.offset)
  const data=metricsFor(id,now)
  const slots=buildSlots(active,cells,data,bracket(id))
  return `<button class="defense-strip" data-action="castle-defense" aria-label="Castle Defense · ${slots.map(s=>s.card+' '+s.tile+' Tier '+s.tier).join(', ')}">
    <span class="section-title"><strong>${icon(locked?'LockKeyhole':'ShieldCheck',16)} Castle Defense</strong>
      <small>${data.source} · ${locked?'Locked':'Edit'} ${icon('ChevronRight',14)}</small></span>
    <span class="strip-slots">${slots.map(s=>`<span class="${s.card}" title="${modifier(s.card,s.tier)}">
      <i class="mini-card"></i><span><b>${s.card}</b><small>${s.tile} · Tier ${s.tier}</small></span></span>`).join('')}</span>
  </button>`
}

function editorState(g:Game,id:CreatorId) {
  const opponent:CreatorId=id===0 ? 1 : id
  const info=challenge(g.territory,opponent)
  return {opponent,defender:id,attacker:id===0 ? opponent : 0 as CreatorId,
    cells:id===0 ? info.stakes.loss : info.stakes.win,reason:info.reason}
}

function library(order:Card[],data:Summary,band:string,selected:Card|null,editable:boolean) {
  return cards.map(card=>{
    const value=data.values[cardField[card]], tier=level(card,value,band)
    const assigned=order.indexOf(card)
    const [t2,t3]=thresholds[band][card]
    return `<button class="def-card ${card}" data-card="${card}" draggable="${editable}" aria-pressed="${selected===card}" ${editable?'':'disabled'}>
      <span class="card-art"><span class="rank">${[1,2,3].map(i=>`<i class="${i<=tier?'lit':''}"></i>`).join('')} Tier ${tier}</span></span>
      <span class="card-info">
        <strong>${card}</strong>
        <span class="card-count">${icon(pictogram[card],16)}<b>${value===null?'—':fmt(value)}</b> ${labels[card]}</span>
        <span class="card-effect">${modifier(card,tier)}</span>
        <span class="card-cuts">T2 ≥ ${fmt(t2)} · T3 ≥ ${fmt(t3)}</span>
      </span>
      <span class="equipped">${assigned<0 ? 'Reserve' : icon('CircleCheck',14)+' '+phases[assigned]}</span>
    </button>`
  }).join('')
}

function position(s:Slot,i:number,picked:number,editable:boolean) {
  return `<button class="def-slot ${s.card}" data-slot="${i}" aria-pressed="${picked===i}" ${editable?'':'disabled'}>
    <span class="hex-stamp">${s.tile}</span>
    <span><small>${roman[i]} · ${phases[i]}</small><strong>${s.card} <b>T${s.tier}</b></strong></span>
    ${icon('ArrowRightLeft',16)}</button>`
}

function source(data:Summary,id:CreatorId,busy:boolean,expanded:boolean) {
  const now=Date.now(), a=account(id), mock=data.source==='Mock'
  const window=data.baselineAt ? '24h gain · '+stamp(data.baselineAt)+' – '+stamp(data.at) : pendingLabel
  const blocked=!cache.enabled || busy || (a?.nextAt??0)>now
  const note=busy?'Fetching one page…':!cache.enabled?'No key in .env.local':blocked ?
    'Available '+stamp(Math.ceil(a.nextAt/60000)*60000) : '1 paid request · '+cache.remaining+'/'+cache.limit+' left today'
  return `<section class="source-info">
    <div class="def-meta">
      <div><span class="source ${data.source}">${data.source}</span> ${stamp(data.at)} ${stale(data,now)?'<em>Stale snapshot</em>':''}</div>
      <p>${window}</p>
    </div>
    <button class="coverage-toggle" data-do="coverage" aria-expanded="${expanded}"><span>${data.posts} originals · ${data.baselineAt ? data.matched+' matched' : data.fresh+' in window'}</span>
    <small>${data.coverage?'Data coverage':'No sample · Base tier 1'} ${icon('ChevronDown',14)}</small></button>
    ${cache.dev && a ? `<div class="refresh-group">
      <button class="def-secondary" data-do="refresh" ${blocked?'disabled':''}>${icon('RotateCcw',14)} Refresh metrics</button><small>${note}</small>
    </div>`:''}
    ${expanded?`<div class="coverage-detail">
      <strong>${mock?'Fictional snapshot':'@'+a.handle+' · Snapshot #'+data.id}</strong>
      <span>${data.baselineAt ? data.matched+' matched · '+data.fresh+' new · '+data.unpaired+' unmatched · '+data.dropped+' no longer returned' : data.fresh+' of '+data.posts+' originals published in the 24 hours before capture.'}</span>
      <span>${cards.map(c=>labels[c]+' '+data.counts[cardField[c]]+'/'+data.coverage).join(' · ')}</span>
      <span>Missing counts are excluded. An unavailable metric uses base tier 1. A second snapshot 22–26 hours apart unlocks gain tracking.</span>
    </div>`:''}
  </section>`
}

export function defenseEditor(getGame:()=>Game,save:(g:Game)=>void,preview:(g:Game)=>void) {
  const screen=document.querySelector<HTMLDialogElement>('#fortress')!
  let id:CreatorId=1, choices:CreatorId[]=[]
  let tomorrow=false, changed=false, busy=false, expanded=false
  let selected:Card|null=null, picked=-1, notice='', draft:Card[]=[], shownDay=0
  const time=()=>Date.now()+getGame().offset
  const plan=()=>lineup(getGame().schedules?.[id],time())

  function reset(next=false) {
    tomorrow=next
    shownDay=dayNumber(time())
    const {active,queued}=plan()
    draft=[...((tomorrow && queued) || active)]
    selected=null; picked=-1; notice=''; changed=false
  }

  function render() {
    const g=getGame(), dateNow=time(), {locked,queued}=plan()
    const data=metricsFor(id,Date.now())
    const info=editorState(g,id)
    const editable=(!locked || tomorrow) && !busy
    const slots=buildSlots(draft,info.cells,data,bracket(id))
    const prompt=selected ? 'Choose a phase for '+selected+'.' : picked>=0 ? 'Choose a card for '+phases[picked]+'.'
      : editable ? 'Choose a card, then a phase. Assigned cards swap places.' : 'Today’s lineup is locked. Edit tomorrow to schedule changes.'
    const top=screen.scrollTop
    const focus=screen.querySelector<HTMLButtonElement>('button:focus-visible')
    screen.innerHTML=`<div class="fortress-frame">
      <header class="fortress-head"><div><h2>${icon('Castle',26)} Castle Defense</h2>
        <p>Demo profiles · ${bracket(id)} follower bracket</p></div>
        <div class="castle-tabs" role="group" aria-label="Defending castle">${choices.map(n=>`<button data-home="${n}" aria-pressed="${n===id}" ${busy?'disabled':''}>
          ${avatar(n)}<span>${creators[n].handle}<small>${creators[n].home} · ${n===0?'Home':'Rival'}</small></span></button>`).join('')}</div>
        <button class="def-close" aria-label="Close castle defense" data-do="close">${icon('X',21)}</button>
      </header>
      ${source(data,id,busy,expanded)}
      <div class="armory">
        <div class="deck-head"><h3>Defense cards</h3><span>${prompt}</span></div>
        <div class="card-row">${library(draft,data,bracket(id),selected,editable)}</div>
        <div class="front-head">
          <h3>Border positions</h3>
          <span class="def-day">${icon(locked?'LockKeyhole':'Clock3',14)} ${date(dateNow+(tomorrow?day:0))} UTC</span>
          ${locked ? `<div class="day-tabs"><button data-do="today" aria-pressed="${!tomorrow}">Today</button>
            <button data-do="tomorrow" aria-pressed="${tomorrow}">${queued?'Tomorrow · Queued':'Edit tomorrow'}</button></div>`:''}
        </div>
        <div class="slot-row ${selected?'targeting':''}">${slots.map((s,i)=>position(s,i,picked,editable)).join('')}</div>
      </div>
      <footer class="def-footer">
        <button data-do="advance" class="def-secondary" ${busy?'disabled':''}>${icon('FastForward',16)} Advance 24h</button>
        <div class="def-status" role="status">${notice || info.reason || (tomorrow ? 'Scheduled changes apply at 00:00 UTC on the demo clock.' :
          locked ? 'Locked for today · Raid as '+creators[info.attacker].handle : changed ? 'Unsaved arrangement · Lock to apply.' : 'Lock three positions for the current demo day.')}</div>
        ${editable?`<button class="primary" data-do="lock" ${info.reason?'disabled':''}>${icon('LockKeyhole',17)} ${tomorrow?'Queue for tomorrow':'Lock Defense'}</button>`:
        `<button class="primary" data-do="preview" ${busy?'disabled':''}>${icon('Swords',17)} Raid preview</button>`}
      </footer></div>`
    screen.scrollTop=top
    if (focus) {
      const [key,val]=Object.entries(focus.dataset)[0] ?? []
      if (key) screen.querySelector<HTMLButtonElement>('[data-'+key+'="'+val+'"]')?.focus({preventScroll:true})
    }
  }

  function place(card:Card,slot:number) {
    draft=assign(draft,card,slot)
    selected=null; picked=-1; changed=true
    notice=card+' assigned to '+phases[slot]+'.'
  }
  screen.addEventListener('click',async e=>{
    e.stopPropagation()
    const b=(e.target as Element).closest('button')
    if (e.target===screen || b?.dataset.do==='close') { screen.close();return }
    if (!b || b.disabled || busy || getGame().raid || getGame().report) return
    if (shownDay!==dayNumber(time())) { reset();render();return }
    const {home,slot,card,do:action}=b.dataset
    notice=''
    if (home && Number(home)!==id) {id=Number(home) as CreatorId; expanded=false;screen.scrollTop=0;reset()}
    if (card) {
      if (picked>=0) place(card as Card,picked)
      else selected=selected===card ? null : card as Card
    }
    if (slot!==undefined) {
      if (selected) place(selected,Number(slot))
      else if (picked>=0 && picked!==Number(slot)) place(draft[picked],Number(slot))
      else picked=picked===Number(slot)?-1:Number(slot)
    }
    if (action==='coverage') expanded=!expanded
    if (action==='refresh') {
      busy=true;render()
      notice=await refreshMetrics(id)
      busy=false
      save(getGame())
      if (!screen.open) return
    }
    if (action==='advance') {
      save(advanceRaidClock(getGame(),day))
      reset()
      notice='Demo day advanced. Metric timestamps use real time.'
    }
    if (action==='tomorrow' || action==='today') reset(action==='tomorrow')
    if (action==='lock') {
      const queued=tomorrow
      save(schedule(getGame(),id,draft,Date.now()))
      reset()
      notice=queued?'Queued for tomorrow. Today’s defense is unchanged.':'Defense locked · Raid as '+creators[editorState(getGame(),id).attacker].handle
    }
    if (action==='preview') {
      const g=getGame(), opponent=editorState(g,id).opponent
      screen.close()
      preview({...g,opponent,siegeHome:id===0,mode:'raid',override:opponent===g.opponent ? g.override : null})
      return
    }
    render()
  })
  screen.addEventListener('dragstart',e=>{
    const card=(e.target as Element).closest<HTMLButtonElement>('[data-card]')
    if (card && !card.disabled) e.dataTransfer?.setData('text/plain',card.dataset.card!)
  })
  screen.addEventListener('dragover',e=>{
    if ((e.target as Element).closest('[data-slot]:enabled')) e.preventDefault()
  })
  screen.addEventListener('drop',e=>{
    e.preventDefault()
    const slot=(e.target as Element).closest<HTMLButtonElement>('[data-slot]:enabled')
    const card=e.dataTransfer?.getData('text/plain') as Card
    if (slot && cards.includes(card)) { place(card,Number(slot.dataset.slot));render() }
  })

  return {
    open(target:CreatorId) {
      if (getGame().match || getGame().raid || getGame().report || busy) return
      id=target; choices=target>1 ? [0,1,target] : [0,1]
      expanded=false;reset();render();screen.showModal();screen.scrollTop=0
    },
    close() {screen.close()},
    tick() {
      if (!screen.open || busy) return
      if (dayNumber(time())!==shownDay) {reset();render()}
      const button=screen.querySelector<HTMLButtonElement>('[data-do="refresh"]')
      if (button?.disabled && account(id)?.nextAt && cache.enabled && account(id).nextAt<=Date.now()) render()
    },
  }
}
