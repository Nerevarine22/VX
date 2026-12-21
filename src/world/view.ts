import { count, isNpc, realms } from '../map.ts'
import { roster as creators } from './roster.ts'
import { personalKey, publicSeats } from './channel.ts'
import { testSeats } from './testAccess.ts'
import { avatar, icon, coords, clock, fmt, onPhone } from '../ui.ts'
import { bracket } from '../duel.ts'
import { previewRaid } from '../raid/state.ts'
import { buildSlots, cards, lineup, labels, stale, type Card, type Slot } from '../defense/lineup.ts'
import { effect, garrison } from './encounter.ts'
import { pendingLabel } from '../defense/metrics.ts'
import { defense } from '../raid/defense.ts'
import { asGame, castleSummary, neighbors, rival, type Seat, type Board } from './protocol.ts'

export type Screen='map'|'defense'|'confirm'|'log'|'nearby'|'place'
const stamp=(ms:number)=>new Date(ms).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'})+' UTC'
const left=(end:number,now:number)=>`<time data-until="${end}">${clock(end-now)}</time>`
const profile=(b:Board,id:number,details='')=>`<div class="realm-id">${avatar(id)}
  <span><strong>${creators[id].handle}</strong><small>${creators[id].home} · ${bracket(id)}${isNpc(id)?' · NPC':''} ${details}</small></span>
  <b>${icon('Hexagon',16)} ${count(b.territory,id)}</b></div>`
const back=`<button class="realm-back" data-action="map">${icon('MapIcon',16)} <span>Back<span class="back-label"> to border</span></span></button>`
const stakeSize=(n:number)=>n===1?'1 tile':n+' tiles'

function slotsView(slots:Slot[],editable=false) {
  const enemy=garrison(slots)
  return `<div class="world-slots">${slots.map(({card,tile,tier,value},i)=>`<div class="${card}">
    <i class="mini-card"><img alt="" src="/defenses.webp" draggable="false"></i>
    <div><strong>${tile==='—'?'Support':tile} · Slot ${i+1}</strong>
    <p>${effect(card,enemy)}</p>
    ${editable?`<small>${value===null?'Unavailable':fmt(value)} ${labels[card]} · Tier ${tier}</small>`:''}</div>
    ${editable?`<select data-slot="${i}" aria-label="Slot ${i+1} defense">${cards.map(c=>`<option ${c===card?'selected':''}>${c}</option>`).join('')}</select>`:
      `<span>${card}<small>Tier ${tier}</small></span>`}
  </div>`).join('')}</div>`
}
function seatPicker(b:Board,target:number|null,now:number,compact=false) {
  const options=testSeats.map(id=>{
    const rivals=neighbors(b,id,now)
    const count=rivals.filter(n=>!n.reason).length
    const reason=target===null||b.active ? '' : target===id ? 'Your castle' :
      rivals.find(n=>n.id===target)?.reason ?? 'No shared border.'
    const review=target!==null&&!b.active&&!reason
    return {id,count,reason,review}
  }).sort((a,b)=>Number(b.review)-Number(a.review))
  const hint=target===null||b.active?'Choose a castle to play.':
    options.some(o=>o.review)?'Choose your attacker to review the raid.':'Choose a castle to find another target.'
  return `<div class="seat-picker"><p>${publicSeats?'Choose a shared test castle. Everyone plays with the same land and resources.':hint}</p>
    ${options.map(({id,count,reason,review},index)=>`<button data-action="seat" data-seat="${id}"
      ${review?`data-review="${target}"`:''} class="${index===0?'primary':''}">
      ${publicSeats?avatar(id):icon(review?'Swords':'Castle',19)}<span>${review?'Review raid as ':publicSeats&&compact?'':'Play as '}${creators[id].handle}
      ${review||b.active?'':`<small>${reason?reason.replace(/\.$/,'')+' · ':''}${count} ${count===1?'raid':'raids'} available</small>`}</span>
    </button>`).join('')}</div>`
}

function summary(id:number|null,status:string,title='Shared world') {
  return `<button type="button" class="summary" data-action="details" aria-expanded="false" aria-controls="arena">
    ${id===null?icon('Castle',24):avatar(id)}
    <span><strong>${id===null?title:creators[id].handle} ${icon('ChevronDown',15)}</strong>
    <small>${status}</small></span></button>`
}

export function panel(b:Board,seat:Seat|null,screen:Screen,now:number,selected:number|null,draft?:Card[],canResume=false,compact=false) {
  const localGuest=seat===null&&(publicSeats||import.meta.env.VITE_LOCAL_SEATS)
  const active=b.active
  const nearby=seat===null?[]:neighbors(b,seat,now)
  const locked=active?.run.loadout
  const mine=seat===null?'':`<div class="my-castle">
    <span>${icon('Crown',17)} ${creators[seat].home} · ${count(b.territory,seat)} hexes</span>
    <button data-action="relocate" ${locked&&(seat===locked.defender||seat===locked.attacker)?'disabled':''}>${icon('Move',16)} Move castle</button>
    </div>`
  const title=screen==='nearby'?'Neighbors':screen==='log'?'Battle log':screen==='defense'?'My defense':localGuest?'Spectating':seat===null?'Shared world':'Castle raid'
  const header=`<div class="world-heading">${onPhone.matches&&screen==='map'&&!active?back:`<h2>${title}</h2>`}
    ${screen==='map'?`<div class="realm-actions">
      ${seat!==null&&!active?`<button data-action="nearby">${icon('Castle',16)} Nearby <b>${nearby.filter(n=>!n.reason).length}</b></button>`:''}
      <button data-action="log" aria-label="Battle log">${icon('History',20)} Log</button></div>`:back}</div>`
  const log=b.recent.map(e=>`<div class="world-log">
    <strong style="color:${creators[e.winner].color}">${creators[e.winner].handle}</strong> ${e.cells.length?'took '+e.cells.join(' · '):'won · No land changed'}
    <p>${e.cells.length?'from':'against'} ${creators[e.loser].handle} · ${stamp(e.at)}${e.expired?' · Time expired':''}</p></div>`)
  if (screen==='log') return header+(log.join('') || '<p>No territory has changed hands yet.</p>')
  if (screen==='nearby') {
    return header+mine+`<p>${nearby.length?'Pick a neighboring castle. Crossed swords mark the ones you can raid now.':'No neighbors yet. Move closer to another castle to raid it.'}</p>
      <div class="neighbor-list">${nearby.map(({id,reason})=>`<button data-action="select" data-id="${id}">
        ${avatar(id)}<span><strong>${creators[id].handle}</strong><small>${creators[id].home} · ${isNpc(id)?'NPC':'Player'} · ${defense(id).tier} garrison</small>
        ${reason?`<small>${reason==='Shielded'?`Shielded · ${left(b.shields[id],now)}`:reason}</small>`:''}</span>
        ${icon(reason?'LockKeyhole':'Swords',18)}</button>`).join('')}</div>`
  }
  if (seat===null) {
    const personal=personalKey()
    const home=`<button class="${localGuest?'realm-back':'primary'}" data-action="${personal?'rejoin':'found'}">
      ${icon('Castle',20)} ${personal?'Return to my castle':'Found a castle'}</button>`
    if(compact) {
      const info=publicSeats?summary(selected,'Shared progress','Play as'):
        summary(selected,selected===null?'Spectating':creators[selected].home+' · Spectating')
      if(localGuest) return info+home+seatPicker(b,selected,now,true)
      return info+'<button class="quick-action" data-action="invite">Join</button>'+home
    }
    return header+`<span class="defender-art"></span>
      ${localGuest?'':home}
      ${selected===null?(localGuest?'':`<div>${profile(b,0)}${profile(b,1)}</div>`):`<div>${profile(b,selected)}
        <p>${fmt(creators[selected].followers)} followers · ${defense(selected).tier} garrison</p></div>`}
      ${active?`<div class="world-status">Raid in progress · ${left(active.expires,now)}</div>`:''}
      ${localGuest?seatPicker(b,selected,now)+home:''}
      ${log[0]??'<p>You’re watching the frontier. Captures appear here as they happen.</p>'}
      ${localGuest?'':
      `<form id="world-join"><label for="invite">Have a castle invite?</label>
        <div><input id="invite" type="password" name="invite" autocomplete="off" required placeholder="Private link or code"><button type="submit">Join</button></div>
      </form>`}
      <p class="fine-print">${creators.length} castles · ${creators.length-realms.length+2} players · ${realms.length-2} fictional rivals</p>`
  }
  const opponent=screen==='defense'?(nearby.find(r=>!r.reason)?.id??nearby[0]?.id??rival(seat)):selected??rival(seat)
  const game=asGame(b,seat,opponent)
  const {stakes,tier,reason}=previewRaid(game)
  const castle=screen==='defense'?seat:opponent
  const stats=castleSummary(b,castle,now)
  const info=lineup(game.schedules[castle],now)
  const source=`${stats.source}${stale(stats,now)?' · Stale':''} · ${stamp(stats.at)}`
  if (screen==='defense') {
    const slots=buildSlots(draft??info.queued??info.active,stakes.loss,stats,bracket(seat))
    return header+profile(b,seat)+mine+`<p>${info.locked?'Today’s cards are locked. Edit tomorrow’s lineup.':'Choose three cards for the Stag King. Slot 1 is strongest. Selecting an equipped card swaps slots.'}</p>
      ${slotsView(slots,true)}
      <p class="world-source">${source}<br>${stats.baselineId?'24h change · '+(stats.matched+stats.fresh)+' posts':pendingLabel}</p>
      ${info.locked?`<p>Today · ${info.active.join(' → ')}</p>`:''}
      <button class="primary" data-action="lock">${icon('ShieldCheck')} ${info.locked?'Save for tomorrow':'Lock defense'}</button>
      <p class="fine-print">Resets at 00:00 UTC · Active raids keep their original cards.</p>
      ${seat>=realms.length?`<button class="realm-back" data-action="copy-link">${icon('LockKeyhole',16)} Copy private castle link</button>
      <p class="fine-print">Keep this link private. Anyone with it controls your castle.</p>`:''}`
  }
  if (active) {
    const {attacker,defender}=active.run.loadout!
    const mine=attacker===seat
    return header+`<span class="defender-art"></span>
      <h3>${mine?'Your raid is in progress':seat===defender?'Your castle is under attack':creators[attacker].handle+' is raiding'}</h3>
      ${profile(b,defender)}
      <div class="world-status">Deadline in ${left(active.expires,now)}</div>
      ${slotsView(active.run.loadout!.slots)}
      ${mine?`${canResume?'<button class="primary" data-action="resume">Resume raid</button>':'<p>Return to the tab where you started the raid.</p>'}
      <button class="realm-back" data-action="forfeit">Forfeit${active.run.stakes.loss.length?' · Lose '+stakeSize(active.run.stakes.loss.length):''}</button>`:'<p>The border will update when the raid ends.</p>'}`
  }
  if(compact) {
    const count=nearby.filter(n=>!n.reason).length
    const canRaid=selected!==null && !reason && !(b.shields[opponent]>now)
    const status=selected===null?'No neighbors yet':b.shields[opponent]>now?
      `Shielded · ${left(b.shields[opponent],now)}`:reason || `${creators[opponent].home} · ${tier} garrison`
    return summary(selected??seat,status)+
      `<button class="${canRaid?'quick-action':'primary'}" data-action="nearby">Nearby <b>${count}</b></button>`+
      (canRaid?`<button class="primary" data-action="confirm" aria-label="Review raid">Raid</button>`:'')
  }
  if(selected===null) return header+profile(b,seat)+mine+`<p>No neighboring castles yet. Select a castle on the map to inspect its defenses.</p>`
  const shield=b.shields[opponent]>now
  const slots=buildSlots(info.active,stakes.win,stats,bracket(opponent))
  const confirm=screen==='confirm' && !shield && !reason
  const line=(side:'win'|'loss')=>`<div class="stake-line ${side==='win'?'capture':'risk'}" style="--tone:${creators[side==='win'?opponent:seat].color}">
    ${icon(side==='win'?'Flag':'Shield',16)}<strong>${side==='win'?'Capture':'At risk'}</strong><span class="coords">${coords(stakes[side])}</span></div>`
  const size=stakes.win.length
  const tiles=size?`<div class="raid-stakes">${line('win')}${line('loss')}</div>`:
    '<p class="world-status">Protected border · No land at stake on either side.</p>'
  const warning=`<p class="world-warning">Stag King · 120s. Defeat the king and all guards.${size?
    (size===1?' Narrow border.':'')+' Each side risks '+stakeSize(size)+'. Forfeit or timeout counts as defeat.':''}</p>`
  if(confirm && onPhone.matches) {
    return `<div class="review-scroll">
      <div class="world-heading"><div class="realm-id">${avatar(opponent)}
        <span><strong>${creators[opponent].handle}</strong><small>${creators[opponent].home} · ${bracket(opponent)} · ${tier}</small></span>
      </div>${back}</div>
      ${tiles}${warning}
      <div class="review-source"><h3>Enemy defense</h3><span>${source}</span></div>
      ${slotsView(slots)}
    </div><button class="primary" data-action="start">${icon('Swords',20)} Start raid</button>`
  }
  return header+`<div class="rival-hero"><span class="defender-art"></span>
    <span class="garrison">${icon('Shield',14)} ${tier} garrison</span>${profile(b,opponent,onPhone.matches?'· '+tier+' garrison':'')}</div>
    ${shield?`<div class="world-status">${icon('ShieldCheck')} Shielded · ${left(b.shields[opponent],now)}</div>`:
      reason?`<p class="world-status">${reason}</p>`:tiles}
    ${confirm?warning:''}
    ${!shield&&!reason?`<button class="primary" data-action="${confirm?'start':'confirm'}">${icon('Swords',20)} ${confirm?'Start raid':'Review raid'}</button>`:''}
    ${!confirm && (shield||reason)?`<button class="primary" data-action="nearby">${icon('Castle',18)} Find nearby castles</button>`:''}
    ${confirm?'':mine}
    <div><h3>Enemy defense</h3>${slotsView(slots)}<p class="world-source">${source}</p></div>
    ${b.shields[seat]>now?`<p>Your shield · ${left(b.shields[seat],now)}</p>`:''}
    <p class="fine-print">${fmt(creators[opponent].followers)} followers · ${isNpc(opponent)?'Fictional rival':'Demo profile'}</p>`
}
