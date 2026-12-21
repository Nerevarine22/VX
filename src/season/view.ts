import {combatStats,duelResult} from './duelResult.ts'
import { Coins,Trees,Anvil,Wheat,Leaf,Gem,createElement } from 'lucide'
import { avatar,icon } from '../ui.ts'
import { profileFor } from '../map.ts'
import { cfg,canPay,sub,scale,settlementCost,epochStart,weight } from './economy.ts'
import { castles,neighbors,types,reserve,rescueOptions,canBuy,stakes,raidNeighbors,raidPlan,frontSettlements,type Parcel } from './land.ts'
import { mockDefense } from './metrics.ts'
import { pursuit } from './stag.ts'
import type { BattleStats } from './battle.ts'
import { accelerated,local,publicSeats,now } from './network.ts'
import { testSeats } from '../world/testAccess.ts'
import type { Offer,Purchase,Session,Report } from './protocol.ts'

const {economy:E,raid:R}=cfg
const metals=[Coins,Trees,Anvil,Wheat,Leaf,Gem].map(v=>createElement(v,{width:16,height:16,'stroke-width':1.85}).outerHTML)
export const label=(seat:number)=>seat<0?'Training ground':profileFor(seat).handle
const name=(id:string)=>({castle:'Castle',mountain:'Mountain',mine:'Gold mine',ruin:'Ruins',water:'Water',plain:'Plain',forest:'Forest',shrine:'Shrine',herb:'Herbs'})[types[id]]
const num=(n:number)=>Number(n.toFixed(2)).toLocaleString('en-US')
export const time=(t:number)=>new Date(t).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})
export const fmt=(n:number[])=>n.map((x,i)=>x?num(x)+' '+E.units[i]:'').filter(Boolean).join(' · ')||'None'
const resources=(n:number[],full=false)=>n.map((v,i)=>v!==0||full?`<span class="ks-r ks-u${i}" title="${E.units[i]}" aria-label="${num(v)} ${E.units[i]}">${metals[i]}${num(v)}</span>`:'').join('')
const delta=(n:number[])=>n.map((v,i)=>v?`<span class="${v>0?'ks-plus':'ks-minus'}">${v>0?'+':''}${num(v)} ${E.units[i]}</span>`:'').filter(Boolean).join(' · ')||'No change'
const nextDay=(s:Session)=>time(epochStart(s.epoch+1)*1000)
export const ended=(s:Session)=>s.ends!==null&&now()>=s.ends*1000
export const title=(t:string)=>`<div class="ks-line"><h2>${t}</h2><button data-do="back" class="ks-close" aria-label="Back to map">${icon('X')}</button></div>`
export const wallet=(s:Session)=>E.units.map((u,i)=>
  `<button class="ks-r ks-u${i}" data-do="income" data-n="${i}" aria-label="${num(s.player.wallet[i])} ${u}, income and uses">${metals[i]}<span>${u}</span><b>${num(s.player.wallet[i])}</b></button>`).join('')+
  `<button class="ks-more" data-do="income" data-n="0" aria-label="All resources and income">${icon('ChevronDown',15)}</button>`
export function day(s:Session){
  const number=Math.floor((epochStart(s.epoch)-s.starts)/cfg.epochSeconds)+1
  return ended(s)?'Final standings':'Day '+number+(s.ends===null?'':' / '+cfg.seasonDays)
}
const person=(i:number,desc:string)=>`<div class="ks-person">${avatar(i)}<div><b>${label(i)}</b><small>${desc}</small></div></div>`
const explain=(text:string)=>`<p class="ks-note">${text}</p>`
const primary=(a:string,t:string,enabled=true)=>`<button class="ks-primary" data-do="${a}" ${enabled?'':'disabled'}>${t}</button>`
export const castleAction=`<button class="ks-primary" data-do="castle">${icon('Castle')} My castle</button>`
const resetButton=(s:Session)=>s.ends===null?`<button class="ks-reset-stats" data-do="reset-stats">${icon('RotateCcw',16)} Reset stats</button>`:''
export function home(s:Session,settle:boolean){
  const seat=s.seat, plots=new Set<string>()
  for(const id of [...s.player.order,castles[seat].home])for(const n of neighbors(id)){
    if(canBuy(s,seat,n,false))plots.add(n)
  }
  const options=raidNeighbors(s,seat).map(n=>{
    const max=s.used.includes(n)?0:[3,2,1].find(k=>raidPlan(s,seat,n,k)?.own.length)??0
    return {n,max}
  }).sort((a,b)=>Number(!a.max)-Number(!b.max)||a.n-b.n)
  const available=options.filter(o=>!s.used.includes(o.n)).length
  const targets=options.map(({n,max})=>{
    const desc=castles[n].home+' · '+(n<2?'Player':'NPC')
    const ready=!s.used.includes(n)
    return `<button data-do="rival" data-n="${n}" class="ks-row ks-neighbor">${person(n,desc+' · '+(max?max+' tile'+(max>1?'s':'')+' max':ready?'Glory only':'No stakes'))}<span>${icon(ready?'Swords':'Gamepad2',16)}${ready?'Raid':'Practice'}</span>${icon('ChevronRight',15)}</button>`
  }).join('')||explain('Settle land that shares an edge with a rival to open a new front.')
  const recovery=s.player.order.length===0&&!s.daily.rescueUsed?rescueOptions(s,seat):[]
  const choices=[...plots].sort((a,b)=>types[a].localeCompare(types[b])).map(id=>{
    const costs=s.daily.settlementsUsed<E.neutralMultipliersPct.length?settlementCost(types[id],s.daily.settlementsUsed):null
    return `<button class="ks-row" data-do="land" data-cell="${id}"><b>${id} · ${name(id)}</b><span>${costs?resources(costs):'Daily limit'}</span>${icon('ChevronRight',15)}</button>`
  }).join('')
  const wins=E.pveDailyWins-s.daily.pveWins
  return `<div class="ks-line">${person(seat,s.player.order.length+' lands · '+s.player.glory+' Glory')}<button class="ks-find-raid" data-do="quick-raid">${icon('Swords',16)} Raid</button><button class="ks-icon" data-do="locate" aria-label="Find my castle">${icon('Crosshair')}</button></div>
    <button class="ks-estate" data-do="castle"><span>${icon('Castle',20)} My castle</span><small>Income, upgrades & potions</small>${icon('ChevronRight',18)}</button>
    <div class="ks-quick ks-tools"><button data-do="hero">${icon('Swords')}Hero</button><button data-do="market">${icon('ArrowRightLeft')}Market</button><button data-do="defense">${icon('ShieldCheck')}Defense</button></div>
    ${s.player.order.length===0?explain('Your castle still produces resources. '+(s.daily.rescueUsed?'Return available next day.':'Return costs '+fmt(E.rescueCost)+'.'))+recovery.map(id=>primary('return-'+id,'Return to '+id)).join(''):''}
    <div class="ks-tabs"><button data-do="raidlist" aria-pressed="${!settle}">Raids · ${available}</button><button data-do="landlist" aria-pressed="${settle}">Settle · ${E.neutralMultipliersPct.length-s.daily.settlementsUsed} left</button></div>
    ${explain(settle?'Buy land for daily income. Your second plot today costs 50% more.':available?'Choose a neighbor. Raid for free with one tile each, or fight for Glory alone if either side has no available land.':'Practice as often as you like. Settle land next to a rival to open a new front.')}
    <div class="ks-list">${settle?choices||explain('No eligible land beside your territory.'):targets}</div>
    <button class="ks-training" data-do="pve">${icon('Gamepad2',21)}<span><b>Training battle</b><small>${wins?wins+' rewarded win'+(wins>1?'s':'')+' left · No land at risk':'Practice · Rewards reset tomorrow'}</small></span>${icon('ChevronRight',16)}</button>
    <button class="ks-daily ks-collect" data-do="castle"><small>Automatic income / day ${icon('ChevronRight',13)}</small><div>${resources(scale(s.player.rate100,.01))}</div></button>
    <div class="ks-line ks-reset">Daily reset · ${nextDay(s)} local<button class="ks-icon" data-do="log">${icon('History',15)} Log</button></div>
    ${resetButton(s)}
    ${s.recent[0]?logLine(s.recent[0]):''}
    ${ended(s)?primary('rank','Season complete · Standings'):''}
    ${local?`<div class="ks-drills"><b>Stag King <button class="ks-link" data-do="quick">Quick combat</button></b>
      <button class="ks-primary ks-duel" data-do="duel">${icon('Swords',18)} King’s Duel ${icon('ChevronRight',16)}</button>
      <div class="ks-quick"><button data-do="targets">Targets</button><button data-do="parry">Parry</button><button data-do="charge">Charge</button><button data-do="full">Full fight</button></div></div>`:''}
    <div class="ks-extras"><button data-do="settings">${icon('CircleHelp',16)} How to play</button><a href="/?world">Classic world</a></div>`
}
function logLine(c:Session['recent'][number]){
  if(c.to===null&&c.outcome!=='void')return `<div class="ks-event">${label(c.attacker)} ${c.outcome==='win'?'beat':'lost to'} ${label(c.defender)}<small>Glory only · No land changed</small></div>`
  return `<div class="ks-event">${c.to!==null?`<b>${label(c.to)}</b> took ${c.cells.join(' · ')} from ${label(c.to===c.attacker?c.defender:c.attacker)}`:'Raid cancelled'}<small>${new Date(c.at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})} · ${c.outcome==='timeout'?'Time expired':c.outcome==='loss'?'Successful defense':c.outcome==='void'?'Refunded':'Successful raid'}</small></div>`
}
function firstSteps(s:Session){
  const reward=E.pveReward
  const links=[
    ['pve','Train without risking land',s.daily.pveWins<E.pveDailyWins?'Earn '+fmt(reward)+' per rewarded win.':'Daily rewards claimed. Train again for practice.'],
    ['castle','Track your income','Income is automatic. Select a resource to see its sources and uses.'],
    ['hero','Upgrade your hero','Learn stronger skills, then equip up to '+cfg.hero.maxActivePoints+' points.'],
    ['market','Trade supplies','Review the price and balances before buying or selling a pack.'],
    ['defense','Set your defense','Replace one of three cards. Save before the next daily reset.'],
    ['raidlist','Raid a neighbor','Choose a rival, review both stakes, then start or practice.'],
    ['landlist','Settle a plot','Buy land next to your territory for daily income.'],
  ]
  return '<div class="ks-steps">'+links.map(([act,what,how])=>
    `<button data-do="${act}"><span><b>${what}</b><small>${how}</small></span>${icon('ChevronRight',15)}</button>`).join('')+'</div>'
}
export function journal(s:Session,mode:'settings'|'rank'|'log'){
  if(mode==='settings')return title('How to play')+resetButton(s)+firstSteps(s)+`<div class="ks-daily"><b>${day(s)}</b>${new Date(now()).toISOString().slice(11,16)} UTC</div>`+
    explain('Mock X metrics. Defenses and daily limits reset at 00:00 UTC.'+(accelerated?' Advancing time affects both test castles.':''))+
    (accelerated?`<div class="ks-quick"><button data-do="hour">Advance 1h</button><button data-do="day">Next day</button></div>`:'')+
    (local||publicSeats?`<h3>${publicSeats?'Shared test castles':'Play as'}</h3>${testSeats.map(i=>`<button class="ks-row" data-do="seat" data-n="${i}">${person(i,i===s.seat?'Playing':'Switch test profile')}${icon('ChevronRight')}</button>`).join('')}`:'')+
    `<div class="ks-quick"><button data-do="log">History</button><button data-do="rank">Standings</button></div><div class="ks-extras"><a href="/?practice">Practice &amp; duels</a><a href="/?world">Classic world</a></div>`
  if(mode==='log')return title('Battle log')+(s.recent.map(c=>{
    const d=c.attacker
    return logLine(c)+(c.defender===s.seat&&!s.used.includes(d)&&raidPlan(s,s.seat,d)?`<button class="ks-link" data-do="rival" data-n="${d}">Counter-raid ${label(d)} →</button>`:'')
  }).join('')||explain('No territory battles yet.'))
  return title('Standings')+explain(day(s)+' · Most Glory wins. Tied scores share a place.')+s.ranks.map(r=>`<div class="ks-row"><b>${1+s.ranks.findIndex(x=>x.glory===r.glory)}</b>${person(r.seat,r.seat===s.seat?'You':r.seat<2?'Player':'NPC')}<span>${r.glory} Glory</span></div>`).join('')
}
export function property(s:Session,id:string,q:Purchase|null,reason:string){
  const own=s.owners[id]===s.seat, type=types[id], productive=type!=='castle'&&type!=='water'&&type!=='ruin'
  const rank=s.player.order.filter(k=>types[k]!=='ruin').indexOf(id)+1
  const details=productive?`<div class="ks-daily">${own?'Income / day · '+weight(rank)+'%':'Full income / day'}<b>${resources(scale(E.plots[type].daily,own?weight(rank)/100:1))}</b></div>`:''
  let html=title(name(id)+' · '+id)+details
  if(own)return html+explain(s.locks[id]?'Locked in a raid. Production continues until settlement.':'Your land. Set its production priority in My castle.')+castleAction
  if(!q)return html+explain(reason||(reserve.has(id)?'Reserved for landless players.':'Checking the cost…'))
  const pay=canPay(s.player.wallet,q.cost)
  html+=`<h3>${q.rescue?'Return to the frontier':'Settlement '+(s.daily.settlementsUsed+1)+' of '+E.neutralMultipliersPct.length}</h3>
    <div class="ks-daily">Price<b>${fmt(q.cost)}</b></div>
    <div class="ks-daily">${pay?'After purchase':'Available now'}<b>${resources(pay?addLoot(s,q):s.player.wallet,true)}</b></div>
    ${q.loot.some(Boolean)?explain('First claim of this ruin · '+fmt(q.loot)):''}
    ${explain('Daily income · '+delta(q.gain))}`
  const missing=sub(q.cost,s.player.wallet).map(v=>Math.max(0,v))
  return html+primary('buy',pay?(q.rescue?'Return to '+id:'Settle '+id):'Need '+fmt(missing),pay&&!ended(s))+
    (!pay?`<button class="ks-link" data-do="income" data-n="${missing.findIndex(v=>v>0)}">How to get the missing resources →</button>`:'')
}
function addLoot(s:Session,q:Purchase){return sub(s.player.wallet,q.cost).map((x,i)=>x+q.loot[i])}
const tiles=(side:string,group:string[],pinned:string[])=>group.map(id=>`<button data-do="pin" data-cell="${id}" aria-pressed="${pinned.includes(id)}" class="ks-chip ${side}">${id} · ${name(id)}</button>`).join('')
export function rivalPanel(s:Session,d:number,k:number,group:Parcel|null,pins:Parcel,offer:Offer|null,message:string){
  const known=s.used.includes(d)
  let html=`<div class="ks-preview-heading">${title('Raid preview')}<button class="ks-change-rival" data-do="raidlist" aria-label="Change rival">
    ${person(d,castles[d].home+' · '+(d<2?'Player':'NPC')+' · Mock X')}${icon('ChevronDown',16)}</button></div>`
  if(known||!group){
    const e=mockDefense(d,s.epoch).enemy
    html+=`<div class="ks-boss"><b>${icon('Crown',16)} Stag King</b><span>${e.hp} HP · ${e.guards} guards</span>
      <small>Defeat the king and all guards. Hold Light for a combo. Tap the green shield to delay a strike.</small></div>
      ${primary('practice','Start practice raid')}
      ${explain('Full difficulty · Unlimited retries. No land, rewards or potions at stake.')}`
    const blocked=!stakes(s,s.seat,d,1)
    html+='<h3>Raid for land</h3>'
    if(known)html+=explain('Today’s attempt is spent. Resets at '+nextDay(s)+' local time.')
    if(blocked){
      const options=frontSettlements(s,s.seat,d)
      if(options.length){
        const limit=s.daily.settlementsUsed>=E.neutralMultipliersPct.length
        html+=explain('No shared border between capturable lands. Settle '+options.join(' or ')+' to open a front.'+(limit?' Settlement limit reached today.':''))
        if(!limit)html+='<div class="ks-quick">'+options.map(id=>`<button data-do="land" data-cell="${id}">Review ${id}</button>`).join('')+'</div>'
      }else html+=explain('This castle is outside your neighborhood. Choose a nearby rival or expand until your territories touch.')
    }
    if(accelerated&&(known||s.daily.settlementsUsed>=E.neutralMultipliersPct.length))
      html+='<button class="ks-link" data-do="settings">Demo controls · Advance to next day →</button>'
    return html
  }
  const border=!!stakes(s,s.seat,d,1)
  const gloryOnly=!group.own.length
  const choice=R.feesGold.map((cost,i)=>`<button data-do="stake" data-n="${i+1}" aria-pressed="${k===i+1}" ${stakes(s,s.seat,d,i+1)?'':'disabled'}>${i+1} tile${i?'s':''}<small>${cost?cost+' gold':'Free'}</small></button>`).join('')
  const rivals=raidNeighbors(s,s.seat).filter(n=>!s.used.includes(n))
  if(rivals.length>1)html+=`<div class="ks-opponents" role="group" aria-label="Choose a neighbor">${rivals.map(n=>
    `<button data-do="switch-rival" data-n="${n}" aria-pressed="${n===d}">${avatar(n)}${label(n)}</button>`).join('')}</div>`
  const e=offer?.defense.enemy
  const stats=e?`<details class="ks-enemy"><summary>${icon('Crown',16)} Stag King · ${e.hp} HP · ${e.guards+e.elites} guards ${icon('ChevronDown',15)}</summary>
    <small>${e.guards} regular · ${e.elites} elite · ${num(e.armor*100)}% armor · ${e.damage} base damage${pursuit(e.swingSeconds)>1?" · "+num(pursuit(e.swingSeconds))+"× pursuit":""}${e.spellDamage?' · '+e.spellDamage+' spell damage / 12s':''}</small>
    <small>Mock X · ${offer!.defense.slots.join(' · ')} · ${offer!.defense.sample?.profile??'Base'}</small>
    <small>Hold Light for a combo. Tap the green shield to delay a strike.</small></details>`:''
  if(border)html+=`<div class="ks-quick ks-stakes" role="group" aria-label="Tiles at stake">${choice}</div>`
  else html+=explain(gloryOnly?'Glory only · One castle has no free land. Neither side can lose a tile.':'Free raid · Each side stakes its nearest available tile. Castles are safe.')
  const chips=(side:string,ids:string[],selected:string[])=>border?tiles(side,ids,selected):
    `<span class="ks-chip ${side}">${ids[0]} · ${name(ids[0])}</span>`
  if(!gloryOnly)html+=`<div class="ks-outcomes"><div class="ks-risk"><b>${icon('Flag',15)} Capture on win</b><div>${chips('win',group.target,pins.target)}</div><small>${offer?delta(offer.gain)+' / day':''}</small></div>
    <div class="ks-risk"><b>${icon('Shield',15)} Lose on defeat</b><div>${chips('loss',group.own,pins.own)}</div><small>${offer?delta(offer.risk)+' / day':''}</small></div></div>`
  html+=`
    ${message?explain(message):''}
    ${stats}
    ${explain('Beat the king and all guards in '+R.seconds+'s for +'+R.gloryPerWin+' Glory.'+(gloryOnly?'':' Lose or leave and you give up your stake.'))}
    <div class="ks-line ks-gear"><small>Potions · ${s.player.items.join(', ')||'None packed'}</small><button class="ks-link" data-do="alchemy">Edit gear →</button></div>`
  const fee=R.feesGold[k-1],short=fee-s.player.wallet[0]
  return `<div class="ks-preview-scroll">${html}
    ${short>0?`<button class="ks-link" data-do="income" data-n="0">Need ${short} more gold · Find gold →</button>`:''}
    ${explain((border?'Tap border tiles to change the stakes. ':'')+(s.limitOncePerRivalPerDay===false?'You can raid this neighbor again immediately.':'One land raid per rival per day.'))}</div>
    <div class="ks-raid-actions">${primary('start',offer?'Start raid · '+(fee?fee+' gold':'Free'):message?'Raid unavailable':'Checking land…',!!offer&&short<=0&&!ended(s))}
    <button class="ks-practice" data-do="practice" ${offer||message?'':'disabled'}>Practice<small>No risk</small></button></div>`
}
export function practiceResult(d:string,heading:string,stats?:BattleStats){
  if(d==='King’s Duel'&&stats)return duelResult(heading,stats)
  return `<small>Practice · ${d}</small><h1>${heading}</h1>
    ${stats?combatStats(stats,true):''}
    ${explain('No land or items spent.')}
    ${primary('practice','Fight again')}
    ${d==='Full fight'||d==='Quick combat'?`<button class="ks-link" data-do="${d==='Full fight'?'quick':'full'}">Compare · ${d==='Full fight'?'Quick combat':'Standard combat'}</button>`:''}
    ${local?'<div class="ks-quick"><button data-do="parry">Parry</button><button data-do="charge">Charge</button><button data-do="full">Full fight</button></div>':''}
    <button class="ks-link" data-do="practice-exit">Back to raids</button>`
}
export function result(s:Session,r:Report){
  const pve=r.defender<0,win=r.outcome==='win'
  const rematch=!pve&&!ended(s)&&!s.used.includes(r.defender)
  const front=rematch&&raidPlan(s,s.seat,r.defender)
  const msg=r.outcome==='void'?'Raid cancelled':r.outcome==='timeout'?'Time expired':win?'Victory':'Defeat'
  return `<div class="ks-medal">${icon(win?'Trophy':'Shield',38)}</div><h1>${msg}</h1>
    <small>${pve?'Training ground':'Raid against '+label(r.defender)}</small>
    ${r.stats&&r.outcome!=='void'?combatStats(r.stats):''}
    ${r.cells.length?`<h3>${label(r.to!)} captured ${r.cells.join(' · ')}</h3>${explain('Your daily income · '+delta(r.rateDelta))}`:!pve&&r.outcome!=='void'?explain('Glory only · No land changed.'):''}
    ${explain(r.outcome==='void'?'All items and fees refunded.':(r.glory?'+'+r.glory+' Glory · ':'')+(pve&&win?(r.reward.some(Boolean)?fmt(r.reward):'Practice · Daily rewards claimed'):'Items used · '+(r.spent.join(', ')||'None')))}
    ${rematch?explain(front?'Review the stakes before starting the next raid.':'No longer neighbors. Practice is still available.')+
      primary('rematch',front?'Raid again':'Practice rematch'):
      !pve&&s.used.includes(r.defender)?explain('Next attempt at '+nextDay(s)+' local time.'):''}
    ${rematch?'<button class="ks-link" data-do="continue">Return to map</button>':primary('continue','Return to map')}`
}
