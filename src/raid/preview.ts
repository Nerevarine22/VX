import { bracket } from '../duel.ts'
import type { Game } from '../duel.ts'
import { creators } from '../map.ts'
import { avatar, icon, clock, coords, followers, onPhone, touchScreen } from '../ui.ts'
import { tiers, defense } from './defense.ts'
import { previewRaid } from './state.ts'
import type { Receipt } from './state.ts'
import { rooms } from './combat.ts'
import { strip } from '../defense/screen.ts'

const descriptions = {
  Light: 'Fewer archers and two boss attacks.',
  Standard: 'Guards, archers and three boss attacks.',
  Heavy: 'Extra archers, reinforcements and Solar storm.',
}

export function raidPanel(game: Game, now: number, disclosure: string) {
  const id = game.siegeHome ? 0 : game.opponent
  const c = creators[id]
  const { tier, stats, reason, stakes } = previewRaid(game)
  const compact = onPhone.matches
  const phone = touchScreen.matches
  const name = game.siegeHome ? 'Raid as '+creators[game.opponent].handle : 'Start raid'
  return `<section class="match raid-preview">
    <div class="panel-title"><h2>${icon('Castle',24)}Castle Raid</h2>
      <button data-action="help" aria-label="How to play">${icon('CircleHelp',20)}</button></div>
    <button class="defender opponent" data-action="creators" aria-label="Choose defender" style="--rival:${c.color}">
      <span class="defender-art"></span>
      <span class="defender-id">${avatar(id)}<span><strong>${c.handle} ${icon('ChevronDown',15)}</strong>
      <small>${followers(id)}${compact ? '' : ' followers'} · ${bracket(id)} bracket</small></span></span>
    </button>
    <button class="garrison" data-action="defense" aria-label="${tier} garrison details">
      <span class="section-title"><strong>${icon('Shield',18)} ${tier}${compact ? '' : ' garrison'}</strong>
        <span>${game.override ? 'Demo tier' : stats.ratio.toFixed(2)+'× mock peers'} ${icon('ChevronRight',15)}</span></span>
      <small>${game.siegeHome?'Demo attacker · '+creators[game.opponent].handle:descriptions[tier]}</small>
    </button>
    ${reason ? `<div class="blocked"><h3>${icon('LockKeyhole')} Raid unavailable</h3><p>${reason} Your bracket is ${bracket(0)}.</p></div>` :
      `<div class="stakes raid-stakes">
      <div class="section-title"><h3>Territory at stake</h3><span>${icon('Repeat2',15)} Practice · No saves</span></div>
      <div class="stake-line capture">${icon('Flag')}<strong>Capture +3</strong><span class="coords">${coords(stakes.win)}</span></div>
      <div class="stake-line risk">${icon('Shield')}<strong>At risk −3</strong><span class="coords">${coords(stakes.loss)}</span></div>
    </div>`}
    ${strip(game,id,stakes.win,now)}
    <div class="raid-actions">
      ${compact ? '' : `<p class="input-guide">${icon(phone ? 'Gamepad2' : 'Keyboard',16)} ${phone ? 'Left stick to move · Right to cast · Tap Dodge' : 'WASD to move · Mouse to attack · Space to dodge'}</p>`}
      ${compact && reason ? `<button class="primary" data-action="creators">${icon('Users',20)} Choose rival</button>` :
      `<button class="primary" data-action="raid-start" ${reason ? 'disabled' : ''}>${icon(reason ? 'LockKeyhole' : 'Castle',21)}
        ${reason ? 'Raid unavailable' : name}${compact && !game.siegeHome ? '<small>Practice</small>' : ''}</button>`}
      ${compact ? '' : `<button class="subtle switch-mode" data-action="duel-mode">${icon('Swords',16)} 24-hour duel demo ${icon('ChevronRight',15)}</button>`}
    </div>
  </section>${compact ? '' : raidControls(game,disclosure)}`
}

export function raidControls(game: Game, disclosure = '') {
  return `<section id="demo" class="raid-demo">
    <div class="section-title"><h3>${icon('FlaskConical',17)} Demo Controls</h3>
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
    ${disclosure ? `<p class="disclosure">${disclosure}</p>` : ''}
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

export function reportScreen(r: Receipt) {
  const success = r.outcome === 'win'
  const change = (success ? 1 : -1) * r.transferred.length
  const {attacker,defender}=r.loadout ?? {attacker:0,defender:r.opponent}
  const enemy = creators[defender].handle
  return `<section class="raid-card ${r.outcome}">
    <div class="report-seal">${icon(success ? 'Crown' : 'Shield',32)}</div>
    <div class="eyebrow">Castle Raid · ${r.tier}</div>
    <h2>${success ? 'Victory' : 'Defeat'}</h2>
    <p>${rooms[r.checkpoint.room]} · ${r.checkpoint.kills} defeated · ${clock(1000*r.checkpoint.seconds).slice(3)}</p>
    <div class="receipt">
      <strong>${!change ? 'No territory changed' : (success ? 'Captured ' : 'Lost ') + r.transferred.join(' · ')}</strong>
      <div>${avatar(attacker)}${creators[attacker].handle}<b>${r.before} → ${r.before+change}</b>${icon('Hexagon',16)}</div>
      <div>${avatar(defender)}${enemy}<b>${r.enemyBefore} → ${r.enemyBefore-change}</b>${icon('Hexagon',16)}</div>
    </div>
    <p>Practice only · Your saved map stays the same.</p>
    <div class="practice-actions">
      <button data-action="raid-return">${icon('MapIcon',17)} Return to map</button>
      <button class="primary" data-action="raid-replay">${icon('RotateCcw',17)} Play again</button>
    </div>
  </section>`
}
