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

export function strip(game:Game,id:CreatorId,cells:string[],now:number) {
  const {active}=lineup(game.schedules?.[id],now+game.offset)
  const slots=buildSlots(active,cells,metricsFor(id,now),bracket(id))
  return `<button class="defense-strip" data-action="castle-defense">
    <span class="scout-title">${id===0?'Your defenses':'Enemy defenses'} ${icon('ChevronRight',16)}</span>
    <span class="strip-slots">${slots.map((s,i)=>`<span class="${s.card}">
      <i class="mini-card"><img src="/defenses.webp" alt="" draggable="false"></i><span><b>${phases[i]}</b><span class="scout-effect">${modifier(s.card,s.tier)}</span></span>
      <small>${s.tile} · Tier ${s.tier}</small></span>`).join('')}</span>
  </button>`
}

function editorState(g:Game,id:CreatorId) {
  const opponent:CreatorId=id===0 ? 1 : id
  const info=challenge(g.territory,opponent)
  return {opponent, cells:id===0 ? info.stakes.loss : info.stakes.win,reason:info.reason}
}

function library(order:Card[],data:Summary,band:string,picked:number) {
  return cards.map(card=>{
    const value=data.values[cardField[card]], tier=level(card,value,band)
    const from=order.indexOf(card)
    const current=from===picked
    const action=current?'Equipped':from<0?'Use':'Swap'
    return `<button class="def-card ${card}" data-card="${card}" ${current?'disabled':''}>
      <i class="card-art"></i>
      <span class="def-copy">
        <strong>${card} <b>Tier ${tier}</b></strong>
        <span class="card-effect">${modifier(card,tier)}</span>
        <small>${icon(pictogram[card],14)} ${value===null?'—':fmt(value)} ${labels[card]}</small>
      </span>
      <span class="equip">${action}${!current && from>=0?`<small>with ${phases[from]}</small>`:''}</span>
    </button>`
  }).join('')
}

function position(s:Slot,i:number,editable:boolean) {
  return `<button class="def-slot ${s.card}" data-slot="${i}" ${editable?'':'disabled'}>
    <i class="card-art"></i>
    <span class="def-copy">
      <small><span class="hex-stamp">${s.tile}</span> ${phases[i]}</small>
      <strong>${s.card} <b>Tier ${s.tier}</b></strong>
      <span class="card-effect">${modifier(s.card,s.tier)}</span>
    </span>
    <span class="equip">${editable?'Change '+icon('ChevronRight',16):icon('LockKeyhole',17)}</span>
  </button>`
}

function source(data:Summary,id:CreatorId,busy:boolean,expanded:boolean) {
  const now=Date.now(), a=account(id)
  const metricWindow=data.baselineAt ? '24h gain · '+stamp(data.baselineAt)+' – '+stamp(data.at) : pendingLabel
  const blocked=!cache.enabled || busy || (a?.nextAt??0)>now
  const note=busy?'Fetching one page…':!cache.enabled?'No key in .env.local':blocked ?
    'Available '+stamp(Math.ceil(a.nextAt/60000)*60000) : '1 paid request · '+cache.remaining+'/'+cache.limit+' left today'
  return `<section class="source-info">
    <button class="coverage-toggle" data-do="coverage" aria-expanded="${expanded}">
      X metrics <span class="source ${data.source}">${data.source}</span> ${stale(data,now)?'· Stale':''}
      <time>${stamp(data.at)}</time> ${icon('ChevronDown',15)}
    </button>
    ${expanded?`<div class="coverage-detail">
      <strong>${metricWindow}</strong>
      <p>${data.posts} originals · ${data.baselineAt ? data.matched+' matched · '+data.fresh+' new · '+data.unpaired+' unmatched · '+data.dropped+' missing' : data.fresh+' published in the last day'}.</p>
      <table><thead><tr><th>${bracket(id)}</th><th>Count</th><th>Coverage</th><th>Tier 2</th><th>Tier 3</th></tr></thead>
      <tbody>${cards.map(card=>{
        const field=cardField[card], value=data.values[field], [two,three]=thresholds[bracket(id)][card]
        return `<tr class="${card}"><th>${labels[card]}</th><td>${value===null?'—':fmt(value)}</td><td>${data.counts[field]}/${data.coverage}</td><td>${fmt(two)}</td><td>${fmt(three)}</td></tr>`
      }).join('')}</tbody></table>
      <p>Missing values use Tier 1. Gains require snapshots 22–26 hours apart. Demo profiles are unverified.</p>
      ${cache.dev && a ? `<div class="refresh-group"><button data-do="refresh" ${blocked?'disabled':''}>${icon('RotateCcw',14)} Refresh metrics</button><small>${note}</small></div>`:''}
    </div>`:''}
  </section>`
}

export function defenseEditor(getGame:()=>Game,save:(g:Game)=>void,preview:(g:Game)=>void) {
  const screen=document.querySelector<HTMLDialogElement>('#fortress')!
  let id:CreatorId=1, rival:CreatorId=1
  let tomorrow=false, busy=false, expanded=false
  let picked=-1, notice='', draft:Card[]=[], shownDay=0
  const time=()=>Date.now()+getGame().offset
  const plan=()=>lineup(getGame().schedules?.[id],time())

  function reset(next=false) {
    tomorrow=next
    shownDay=dayNumber(time())
    const {active,queued}=plan()
    draft=[...((tomorrow && queued) || active)]
    picked=-1
    notice=''
    expanded=false
  }

  function render() {
    const {locked,queued}=plan()
    const data=metricsFor(id,Date.now())
    const info=editorState(getGame(),id)
    const editable=!locked || tomorrow
    const slots=buildSlots(draft,info.cells,data,bracket(id))
    const picking=picked>=0
    const name=id===0?'My defense':'Enemy defenses'
    const title=picking?phases[picked]:name
    const nextDay=date(time()+day)
    const heading=tomorrow?'Tomorrow’s defenses':locked?'Today’s defenses':id===0?'Protect your castle':'Practice against this castle'
    const help=editable ? 'Choose a stage, pick a defense, then '+(tomorrow?'queue it.':'lock it.')
      : queued?'Advance the demo day to try your new setup.':'Each stage protects one border tile.'
    const hint=tomorrow?'Applies on '+nextDay+' at 00:00 UTC.':locked?
      (queued?'New defenses queued for '+nextDay+'.':'Locked for today. Try it as the attacker.'):'Lock for today. You can test it right away.'
    const scroll=screen.querySelector('.armory')?.scrollTop??0
    screen.innerHTML=`<div class="fortress-frame">
      <header class="fortress-head">
        ${picking?`<button data-do="back" class="def-back" aria-label="Back to defense">${icon('ChevronRight',21)}</button>`:avatar(id)}
        <div><h2>${title}</h2><p>${creators[id].handle} · ${picking?slots[picked].tile:creators[id].home} · ${tomorrow?'Tomorrow':id===0?'Your castle':'Demo rival'}</p></div>
        <button class="def-close" aria-label="Close castle defense" data-do="close">${icon('X',21)}</button>
      </header>
      <div class="armory">
        ${picking?`<h3>Choose a defense for ${slots[picked].tile}</h3>
          <p>Use a spare card or swap with another stage.</p>
          <div class="slot-row">${library(draft,data,bracket(id),picked)}</div>`:
        `<div class="def-plan"><h3>${heading}</h3>
          ${locked?`<button data-do="${tomorrow?'today':'tomorrow'}">${tomorrow?'Show today':'Edit tomorrow'}</button>`:''}
        </div>
        <p>${help}</p>
        <div class="slot-row">${slots.map((s,i)=>position(s,i,editable&&!busy)).join('')}</div>
        ${source(data,id,busy,expanded)}
        <div class="def-options">
          <button data-home="${id===0?rival:0}" ${busy?'disabled':''}>${icon('ArrowRightLeft',15)} ${id===0?'View rival':'My defense'}</button>
          <button data-do="advance" ${busy?'disabled':''}>${icon('FastForward',15)} Advance demo day</button>
        </div>`}
      </div>
      <footer class="def-footer">${picking?`<button data-do="back" class="cancel-choice">Keep ${draft[picked]}</button>`:
        `<div class="def-status" role="status">${info.reason || notice || hint}</div>
        <button class="primary" data-do="${editable?'lock':'preview'}" ${busy||info.reason?'disabled':''}>
         ${editable?icon('LockKeyhole',17)+(tomorrow?' Queue for tomorrow':' Lock defense'):icon('Swords',17)+(id===0?' Test my defense':' Raid preview')}
        </button>`}</footer>
      </div>`
    if (expanded) screen.querySelector('.armory')!.scrollTop=scroll
  }

  function back() {
    const previous=picked
    picked=-1
    render()
    screen.querySelector<HTMLElement>('[data-slot="'+previous+'"]')?.focus({preventScroll:true})
  }
  screen.addEventListener('cancel',event=>{
    if (picked>=0) { event.preventDefault();back() }
  })
  screen.addEventListener('click',async event=>{
    event.stopPropagation()
    const b=(event.target as Element).closest('button')
    if (event.target===screen && picked>=0) return back()
    if (event.target===screen || b?.dataset.do==='close') { screen.close();return }
    if (!b || b.disabled || busy || getGame().raid || getGame().report) return
    if (shownDay!==dayNumber(time())) { reset();render();return }
    const {home,slot,card,do:action}=b.dataset
    if (action==='back') return back()
    if (card && picked>=0) {
      const other=draft.indexOf(card as Card)
      draft=assign(draft,card as Card,picked)
      notice=(other<0?card+' added to '+phases[picked]:phases[picked]+' and '+phases[other]+' swapped')+
        (tomorrow?'. Queue to save.':'. Lock to save.')
      return back()
    }
    if (home!==undefined) { id=Number(home) as CreatorId;reset() }
    if (slot!==undefined) {
      picked=Number(slot)
      expanded=false
      render()
      screen.querySelector<HTMLElement>('.def-card:enabled')?.focus({preventScroll:true})
      return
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
      notice='Demo day advanced. Real metric times are unchanged.'
    }
    if (action==='tomorrow' || action==='today') reset(action==='tomorrow')
    if (action==='lock') {
      const queued=tomorrow
      save(schedule(getGame(),id,draft,Date.now()))
      reset()
      notice=queued?'New defenses queued for '+date(time()+day)+'.':'Defense locked. Test it as the attacker.'
    }
    if (action==='preview') {
      const g=getGame(), opponent=editorState(g,id).opponent
      screen.close()
      preview({...g,opponent,siegeHome:id===0,mode:'raid',override:opponent===g.opponent ? g.override : null})
      return
    }
    render()
    if (action==='coverage' && expanded) screen.querySelector('.source-info')?.scrollIntoView({block:'nearest'})
  })

  return {
    open(target:CreatorId) {
      const g=getGame()
      if (g.match || g.raid || g.report || busy) return
      id=target
      rival=g.opponent || 1
      reset();render();screen.showModal()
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
