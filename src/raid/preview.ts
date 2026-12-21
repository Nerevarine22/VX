import { bracket } from '../duel.ts'
import type { Game } from '../duel.ts'
import { roster as creators } from '../world/roster.ts'
import { avatar, icon, clock, coords, followers, onPhone, raidMarks, type RaidMark } from '../ui.ts'
import { tiers, defense } from './defense.ts'
import { previewRaid } from './state.ts'
import type { Receipt } from './state.ts'
import { rooms } from './combat.ts'
import { strip } from '../defense/screen.ts'

export function raidPanel(game: Game, now: number) {
  const { defender:id, attacker, tier, reason, stakes } = previewRaid(game)
  const c = creators[id]
  const home=game.siegeHome
  const compact=onPhone.matches
  const line=(key:RaidMark)=>{
    const mark=raidMarks[key]
    const owner=creators[key==='capture'?id:attacker]
    const tiles=key==='capture'?stakes.win:stakes.loss
    return `<div class="stake-line ${key}" style="--tone:${owner.color}" role="group" aria-label="${mark.label} · ${owner.handle}">
      ${icon(mark.icon,16)}<strong>${compact?mark.compact:mark.label}</strong><span class="coords">${coords(tiles)}</span>
    </div>`
  }
  return `<section class="match raid-preview">
    <div class="panel-title"><h2>${home?'Test your defense':'Castle raid'}</h2>
      <button data-action="help" aria-label="How to play">${icon('CircleHelp',19)}</button></div>
    <div class="rival-hero">
      <button class="defender opponent" data-action="creators" aria-label="Choose defender">
        <span class="defender-art"></span>
        <span class="defender-id">${avatar(id)}<span><strong>${c.handle} ${icon('ChevronDown',15)}</strong>
        <small>${followers(id)}${compact?'':' followers'} · ${bracket(id)} bracket</small></span></span>
      </button>
      <button class="garrison" data-action="defense" aria-label="${tier} garrison details">
        ${icon('Shield',15)} ${tier}${compact?'':' garrison'}
      </button>
    </div>
    ${reason?`<div class="blocked"><h3>${icon('LockKeyhole')} Raid unavailable</h3><p>${reason} Your bracket is ${bracket(0)}.</p>
        <button class="choose-rival" data-action="creators">Choose another rival ${icon('ChevronRight',16)}</button></div>`:
      `<div class="raid-stakes">${line('capture')}${line('risk')}</div>
      ${strip(game,id,stakes.win,now)}`}
    <div class="raid-actions">
      <button class="primary" data-action="raid-start" ${reason?'disabled':''}>${icon(reason?'LockKeyhole':'Swords',21)}
        ${reason?'Raid unavailable':home?'Raid as '+creators[game.opponent].handle:'Start raid'}</button>
      ${home ? `<button class="switch-mode" data-action="raid-mode">Back to rival castle</button>`:
        `<small>Practice · Replay anytime · No saves</small>`}
    </div>
  </section>`
}

export function raidControls(game: Game) {
  const demo=new Date(Date.now()+game.offset).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'})
  return `<section id="demo" class="raid-demo">
    <div class="section-title"><h3>${icon('FlaskConical',17)} Demo controls</h3>
      <button class="reset" data-action="reset">${icon('RotateCcw',14)} Reset demo</button></div>
    <div class="scenario"><span>Garrison</span>
      <div role="group" aria-label="Demo garrison tier">
        ${['Auto',...tiers].map(t => `<button data-tier="${t}" aria-pressed="${(game.override ?? 'Auto') === t}">${t}</button>`).join('')}
      </div>
    </div>
    <div class="action-pair">
      <button data-action="raid-hour">${icon('Clock3',16)} Advance 1h</button>
      <button data-action="raid-day">${icon('FastForward',16)} Advance 24h</button>
    </div>
    <p class="disclosure">Demo clock · ${demo} UTC</p>
  </section>`
}

export function explainDefense(game: Game) {
  const id=game.siegeHome ? 0 : game.opponent
  const { score, benchmark, count, tier, ratio } = defense(id)
  return `<h3>${creators[id].handle} · ${tier}</h3>
    <p>Base garrisons use fictional demo posts, separate from defense cards. Median engagement is ${score} across the last 10 original posts. Each like, reply, repost and quote counts once. The median of ${count} peer medians in the ${bracket(id)} bracket is ${benchmark}.</p>
    <h3>${score} ÷ ${benchmark} = ${ratio.toFixed(2)}×</h3>
    <p>Light falls below 0.80×. Standard runs from 0.80× through 1.20×. Heavy is above 1.20×.</p>
    <p>Auto uses the profile score. Demo overrides change only the guards and boss patterns. Your chosen tier stays fixed for this raid.</p>`
}

export function reportScreen(r: Receipt, shared=false) {
  const success = r.outcome === 'win'
  const change = (success ? 1 : -1) * r.transferred.length
  const {attacker,defender}=r.loadout ?? {attacker:0,defender:r.opponent}
  const enemy = creators[defender].handle
  return `<section class="raid-card ${r.outcome}">
    <div class="report-seal">${icon(success ? 'Crown' : 'Shield',32)}</div>
    <div class="eyebrow">Castle Raid · ${r.tier}</div>
    <h2>${success ? 'Victory' : 'Defeat'}</h2>
    <p>${r.stag?'Stag King':rooms[r.checkpoint.room]} · ${r.checkpoint.kills} defeated · ${clock(1000*r.checkpoint.seconds).slice(3)}</p>
    <div class="receipt">
      <strong>${!change ? 'No territory changed' : (success ? 'Captured ' : 'Lost ') + r.transferred.join(' · ')}</strong>
      <div>${avatar(attacker)}${creators[attacker].handle}<b>${r.before} → ${r.before+change}</b>${icon('Hexagon',16)}</div>
      <div>${avatar(defender)}${enemy}<b>${r.enemyBefore} → ${r.enemyBefore-change}</b>${icon('Hexagon',16)}</div>
    </div>
    <p>${shared?'Shared map updated. Check the new border before your next raid.':'Practice only · Your saved map stays the same.'}</p>
    <div class="practice-actions">
      <button data-action="raid-return">${icon('MapIcon',17)} Return to map</button>
      ${shared?'':`<button class="primary" data-action="raid-replay">${icon('RotateCcw',17)} Play again</button>`}
    </div>
  </section>`
}
