import { creators, count } from '../map.ts'
import { avatar, icon, coords, clock, fmt, onPhone } from '../ui.ts'
import { bracket } from '../duel.ts'
import { previewRaid } from '../raid/state.ts'
import { buildSlots, cards, lineup, modifier, phases, labels, stale, type Card, type Slot } from '../defense/lineup.ts'
import { pendingLabel } from '../defense/metrics.ts'
import { asGame, rival, type Seat, type Board } from './protocol.ts'

export type Screen='map'|'defense'|'confirm'|'log'
const stamp=(ms:number)=>new Date(ms).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'})+' UTC'
const left=(end:number,now:number)=>`<time data-until="${end}">${clock(end-now)}</time>`
const profile=(b:Board,id:Seat,details='')=>`<div class="realm-id">${avatar(id)}
  <span><strong>${creators[id].handle}</strong><small>${creators[id].home} · ${bracket(id)} ${details||"bracket"}</small></span>
  <b>${icon('Hexagon',16)} ${count(b.territory,id)}</b></div>`
const back=`<button class="realm-back" data-action="map">${icon('MapIcon',16)} Back to border</button>`

function slotsView(slots:Slot[],editable=false) {
  return `<div class="world-slots">${slots.map(({card,tile,tier,value},i)=>`<div class="${card}">
    <i class="mini-card"></i>
    <div><strong>${tile} · ${phases[i]}</strong>
    <p>${modifier(card,tier)}</p>
    ${editable?`<small>${value===null?'Unavailable':fmt(value)} ${labels[card]} · Tier ${tier}</small>`:''}</div>
    ${editable?`<select data-slot="${i}" aria-label="${phases[i]} defense">${cards.map(c=>`<option ${c===card?'selected':''}>${c}</option>`).join('')}</select>`:
      `<span>${card}<small>Tier ${tier}</small></span>`}
  </div>`).join('')}</div>`
}
export function panel(b:Board,seat:Seat|null,screen:Screen,now:number,draft?:Card[],canResume=false) {
  const active=b.active
  const header=`<div class="world-heading"><h2>${screen==='log'?'Battle log':screen==='defense'?'My defense':seat===null?'Shared world':'Castle raid'}</h2>
    ${screen==='map'?`<button data-action="log" aria-label="Battle log">${icon('History',20)} Log</button>`:back}</div>`
  const log=b.recent.map(e=>`<div class="world-log">
    <strong style="color:${creators[e.winner].color}">${creators[e.winner].handle}</strong> took ${e.cells.join(' · ')}
    <p>from ${creators[e.loser].handle} · ${stamp(e.at)}${e.expired?' · Time expired':''}</p></div>`)
  if (screen==='log') return header+(log.join('') || '<p>No territory has changed hands yet.</p>')
  if (seat===null) {
    return header+`<span class="defender-art"></span>
      <div>${profile(b,0)}${profile(b,1)}</div>
      ${active?`<div class="world-status">Raid in progress · ${left(active.expires,now)}</div>`:''}
      ${log[0]??'<p>You’re watching the frontier. Captures appear here as they happen.</p>'}
      ${import.meta.env.VITE_LOCAL_SEATS?`<div class="seat-picker"><h3>Choose a local castle</h3>
        ${[0,1].map(id=>`<button data-action="seat" data-seat="${id}">${icon('Castle',17)} Play as ${creators[id].handle}</button>`).join('')}</div>`:
      `<form id="world-join"><label for="invite">Have a castle invite?</label>
        <div><input id="invite" type="password" name="invite" autocomplete="off" required placeholder="Private link or code"><button type="submit">Join</button></div>
      </form>`}
      <p class="fine-print">Test world · Demo identities · Two playable castles</p>`
  }
  const opponent=rival(seat)
  const {stakes,tier,reason}=previewRaid(asGame(b,seat))
  const castle=screen==='defense'?seat:opponent
  const stats=b.summaries[castle]
  const info=lineup(b.schedules[castle],now)
  const source=`${stats.source}${stale(stats,now)?' · Stale':''} · ${stamp(stats.at)}`
  if (screen==='defense') {
    const slots=buildSlots(draft??info.queued??info.active,stakes.loss,stats,bracket(seat))
    return header+profile(b,seat)+`<p>${info.locked?'Today’s cards are locked. Edit tomorrow’s lineup.':'Choose a card for each room. Picking an equipped card swaps the two.'}</p>
      ${slotsView(slots,true)}
      <p class="world-source">${source}<br>${stats.baselineId?'24h change · '+(stats.matched+stats.fresh)+' posts':pendingLabel}</p>
      ${info.locked?`<p>Today · ${info.active.join(' → ')}</p>`:''}
      <button class="primary" data-action="lock">${icon('ShieldCheck')} ${info.locked?'Save for tomorrow':'Lock defense'}</button>
      <p class="fine-print">Resets at 00:00 UTC · Active raids keep their original cards.</p>`
  }
  if (active) {
    const mine=active.run.loadout!.attacker===seat
    return header+`<span class="defender-art"></span>
      <h3>${mine?'Your raid is in progress':'Your castle is under attack'}</h3>
      ${profile(b,mine?opponent:seat)}
      <div class="world-status">Deadline in ${left(active.expires,now)}</div>
      ${slotsView(active.run.loadout!.slots)}
      ${mine?`${canResume?'<button class="primary" data-action="resume">Resume raid</button>':'<p>Return to the tab where you started the raid.</p>'}
      <button class="realm-back" data-action="forfeit">Forfeit · Lose 3 tiles</button>`:'<p>The border will update when the raid ends.</p>'}`
  }
  const shield=b.shields[opponent]>now
  const slots=buildSlots(info.active,stakes.win,stats,bracket(opponent))
  const confirm=screen==='confirm' && !shield && !reason
  const line=(side:'win'|'loss')=>`<div class="stake-line ${side==='win'?'capture':'risk'}" style="--tone:${creators[side==='win'?opponent:seat].color}">
    ${icon(side==='win'?'Flag':'Shield',16)}<strong>${side==='win'?'Capture':'At risk'}</strong><span class="coords">${coords(stakes[side])}</span></div>`
  return header+`<div class="rival-hero"><span class="defender-art"></span>
    <span class="garrison">${icon('Shield',14)} ${tier} garrison</span>${profile(b,opponent,onPhone.matches?'· '+tier+' garrison':'')}</div>
    ${log[0] && !confirm?log[0]:''}
    ${shield?`<div class="world-status">${icon('ShieldCheck')} Shielded · ${left(b.shields[opponent],now)}</div>`:
      reason?`<p>${reason}</p>`:`<div class="raid-stakes">${line('win')}${line('loss')}</div>`}
    ${confirm?`<p class="world-warning">This raid changes the shared map. Win to take 3 tiles. Defeat, forfeiting or running out of time costs you 3. You have 10 minutes, including pauses.</p>`:''}
    ${!shield&&!reason?`<button class="primary" data-action="${confirm?'start':'confirm'}">${icon('Swords',20)} ${confirm?'Start raid':'Review raid'}</button>`:''}
    <div><h3>Enemy defense</h3>${slotsView(slots)}<p class="world-source">${source}</p></div>
    ${b.shields[seat]>now?`<p>Your shield · ${left(b.shields[seat],now)}</p>`:''}
    <p class="fine-print">Shared frontier · Demo profiles</p>`
}
