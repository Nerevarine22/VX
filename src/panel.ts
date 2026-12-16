import { count, creators, rivals } from './map.ts'
import type { CreatorId } from './map.ts'
import { bracket, challenge, lastResult, scores } from './duel.ts'
import type { Game, Result, Side, Stakes } from './duel.ts'
import { DAY, scenarios, metrics } from './engagement.ts'
import type { PostScore } from './engagement.ts'
import { avatar, clock, coords, fmt, followers, icon, onPhone, titleCase, touchScreen } from './ui.ts'
import { explainDefense, raidControls, raidPanel } from './raid/preview.ts'

export const disclosure = 'Demo profiles and brackets · Account ownership unverified.'

export function header(game: Game) {
  const progress = game.xp % 1000
  return `<div class="brand"><img src="/crest.svg" alt="" /> <h1>Timeline Tactics</h1></div>
    ${onPhone.matches ? `<button class="open-menu" data-action="menu" aria-label="Game menu" aria-haspopup="dialog">${icon('Menu',23)}</button>` :
    `<nav aria-label="Game">
      <button data-action="home" class="current" aria-current="page">${icon('MapIcon', 19)}<span>World map</span></button>
      ${!game.match?`<button data-action="castle-defense" aria-label="Castle Defense" title="Edit home castle defense">${icon('ShieldCheck',19)}<span>Castle Defense</span></button>`:''}
      <button data-action="creators" aria-label="Creators">${icon('Users',19)}<span>Creators</span></button>
      <button data-action="history" aria-label="Battle log">${icon('History',19)}<span>Battle log</span></button>
    </nav>`}
    <div class="player-stats">
      <div class="total" aria-label="Your territory">${icon('Hexagon',20)}<b>${count(game.territory, 0)}</b> Hexes</div>
      <button class="identity" data-action="profile" aria-label="Your profile and XP">
        ${avatar(0)}
        <span><strong>${creators[0].handle}</strong>
        <span class="xp-line">Lv. ${Math.floor(game.xp / 1000)+1}<span class="xp-track"><i style="width:${progress/10}%"></i></span>
        <span>${progress} / 1,000 XP</span></span></span>
      </button>
    </div>`
}

function profile(id: CreatorId, mode: 'ready' | 'live' | 'done', score?: number) {
  const { color, handle } = creators[id]
  const change = !!id && mode === 'ready'
  const tag = change ? 'button' : 'div'
  return `<${tag} class="face ${id ? 'opponent' : 'player'}" style="--tone:${color}" ${change ? 'data-action="creators" aria-label="Choose opponent" title="Choose opponent"' : ''}>
    <span class="portrait">${avatar(id)}
      ${change ? `<span class="swap">${icon('ArrowRightLeft', 13)}</span>` : ''}
      ${!id && mode === 'ready' ? '<span class="you">YOU</span>' : ''}
    </span>
    <strong>${handle}${change ? icon('ChevronDown', 15) : ''}</strong>
    ${mode === 'ready' ? `<span class="followers">${followers(id)} followers</span>
      <span class="bracket">${bracket(id)} bracket</span>` :
      `<span class="points">${fmt(score ?? 0)}</span>`}
  </${tag}>`
}

function faces(game: Game, mode: 'ready' | 'live' | 'done', points?: {yours:number; theirs:number}) {
  const total = points ? points.yours + points.theirs : 0
  const fraction = total && points ? points.yours / total : .5
  return `<div class="matchup">
    ${profile(0, mode, points?.yours)}
    <span class="vs">VS</span>
    ${profile(game.opponent, mode, points?.theirs)}
  </div>
  ${points ? `<div class="score-track"><span style="width:${100*fraction}%"></span></div>` : ''}`
}

function demoControls(game: Game, live: boolean) {
  return `<section id="demo">
    <div class="section-title"><h3>${icon('FlaskConical',17)} Demo Controls</h3>
      <button class="reset" data-action="reset">${icon('RotateCcw', 14)} Reset demo</button>
    </div>
    <div class="scenario">
      <span>Scenario</span>
      <div role="group" aria-label="Demo outcome">
        ${scenarios.map(s => `<button data-scenario="${s}" aria-pressed="${game.scenario === s}" ${game.match ? 'disabled' : ''}>${titleCase(s)}</button>`).join('')}
      </div>
    </div>
    <div class="action-pair">
      <button data-action="hour" ${live ? '' : 'disabled'}>${icon('FastForward',16)} Advance 1h</button>
      <button data-action="resolve" ${live ? '' : 'disabled'}>${icon('Flag',15)} Resolve now</button>
    </div>
    <p class="disclosure">${disclosure}</p>
  </section>`
}

const headings = {win: 'Victory', loss: 'Defeat', tie: 'Draw'}
function heading(label: string, active = false) {
  return `<div class="panel-title"><h2>${icon('Swords', 24)}${label}</h2>
    ${active ? '<span class="live-tag"><i></i>Live</span>' : ''}
    <button data-action="help" aria-label="How to play" title="How to play">${icon('CircleHelp', 20)}</button></div>`
}

function stakeRow(side: Side, selected: Side, stakes: Stakes) {
  return `<button class="stake-row ${side}" data-side="${side}" aria-pressed="${selected === side}"
    title="Preview ${side === 'win' ? 'captured' : 'lost'} hexes">
    <span class="radio"></span><span>You ${side === 'loss' ? 'lose' : 'win'}</span>
    <b>${side === 'win' ? '+' : '−'}3 hexes</b>
    <span class="coords">${coords(stakes[side])}</span>
    ${icon('Eye',16)}
  </button>`
}

function ready(game: Game, side: Side) {
  const { reason, stakes, sameBracket, sharedBorder } = challenge(game.territory, game.opponent)
  const validation = (ok: boolean, label: string) => `<span class="${ok ? 'valid' : 'invalid'}">${icon(ok ? 'CircleCheck' : 'X', 15)} ${label}</span>`
  return `<div class="duel-menu">${heading('Border Duel')}<button class="subtle" data-action="raid-mode">${icon('Castle',16)} Castle Raid</button></div>
    <div class="contenders">
      ${faces(game, 'ready')}
      <div class="eligibility">${validation(sameBracket, sameBracket ? 'Same bracket' : 'Different brackets')}
        ${validation(sharedBorder, sharedBorder ? 'Shared border' : 'No shared border')}</div>
    </div>
    <div class="stakes">
      ${reason ? `<div class="blocked"><h3>${icon('Shield',17)} Opponent unavailable</h3><p>${reason} Choose a neighbor in the ${bracket(0)} bracket.</p></div>` :
      `<div class="section-title"><h3>${icon('Hexagon',18)} Territory at stake</h3>
        <span class="duration">${icon('Clock3',15)} 24h duel</span></div>
      <div class="stake-list" role="group" aria-label="Preview territory transfers">
        ${stakeRow('win',side,stakes)}${stakeRow('loss',side,stakes)}
      </div>`}
    </div>
    ${reason ? `<button class="primary" data-action="creators">${icon('Users',20)} Choose opponent</button>` :
      `<button class="primary" data-action="start">${icon('Swords',21)} Start duel</button>`}`
}

const postIcons = ['Heart', 'MessageCircle', 'Repeat2', 'Quote'] as const
function feed(posts: PostScore[], start: number) {
  return posts.map(post => {
    const minutes = Math.floor((post.publishedAt-start)/60000)
    const when = minutes === 0 ? 'Start' : `+${Math.floor(minutes/60)}h ${minutes%60}m`
    return `<article class="post" data-post="${post.id}">
      ${avatar(post.author)}
      <div><div class="post-title"><strong>${creators[post.author].handle}</strong><time>${when}</time></div>
      <p>${post.text}</p>
      <div class="metrics">
        ${metrics.map((name,i) => `<span aria-label="${post[name]} ${name}" title="${titleCase(name)}">${icon(postIcons[i],13)} ${post[name]}</span>`).join('')}
        <b>+${post.score}</b>
      </div></div></article>`
  }).join('')
}

function live(game: Game, side: Side, now: number) {
  const match = game.match!
  const tally = scores(match, now)
  return `${heading('Border Duel', true)}
    <div class="live-scores" aria-live="polite">${faces(game, 'live', tally)}</div>
    <div class="duel-clock">
      <span>${icon('Clock3', 18)} <b id="countdown">${clock(match.start + DAY - now)}</b> left</span>
      <button data-side="${side === 'win' ? 'loss' : 'win'}" title="Switch territory preview">${icon('Eye',15)} ${side === 'win' ? 'Win' : 'Loss'} · 3 hexes</button>
    </div>
    <div class="section-title feed-heading"><h3>${icon('ScrollText',17)} Post activity</h3>
      <button class="subtle" data-action="activity">View all ${icon('ChevronRight',14)}</button>
    </div>
    <div class="feed" tabindex="0" aria-label="Mock posts">${feed(tally.feed, match.start)}</div>`
}

function result(game: Game, settled: Result) {
  const { outcome, xp, before, enemyBefore, transferred, opponent } = settled
  const row = (id: CreatorId, n: number) => `<div class="change-row">${avatar(id)}${creators[id].handle}
    <span>${n} ${icon('ArrowRight',14)} <b style="color:${creators[id].color}">${count(game.territory, id)}</b> hexes</span></div>`
  return `${heading('Duel Result')}
    <div class="outcome ${outcome}"><h2>${icon(outcome === 'win' ? 'Trophy' : outcome === 'tie' ? 'ShieldCheck' : 'Shield',24)}${headings[outcome]}</h2>
      <span>${outcome === 'win' ? '+3 hexes' : outcome === 'loss' ? '−3 hexes' : 'No transfer'} &nbsp; · &nbsp; +${xp} XP</span></div>
    <div class="final-scores">${faces(game, 'done', settled)}</div>
    <div class="changes">
      <div class="section-title"><h3>Territory change</h3>
        ${transferred.length ? `<span class="coords">${coords(transferred)}</span>` : '<span>Unchanged</span>'}</div>
      ${row(0,before)}${row(opponent,enemyBefore)}
    </div>
    <div class="result-actions"><button class="subtle" data-action="activity">${icon('ScrollText',16)} Final score breakdown</button>
    <button class="primary" data-action="next">${icon('Swords',21)} New duel</button></div>`
}

export function panel(game: Game, side: Side, now: number) {
  if (!game.match && game.mode === 'raid') return raidPanel(game, now-game.offset, disclosure)
  const settled = lastResult(game)
  const active = !!game.match && !settled
  return `<section class="match ${settled ? 'done' : active ? 'live' : 'ready'}" style="--rival:${creators[game.opponent].color}">
    ${settled ? result(game,settled) : active ? live(game,side,now) : ready(game,side)}
  </section>${demoControls(game,active)}`
}

function creatorList(game: Game) {
  const info = (id: CreatorId) => `<span class="roster-info"><strong>${creators[id].handle}</strong>
    <span>${followers(id)} followers · ${bracket(id)} bracket</span></span>`
  return `<div class="your-row">${avatar(0)}${info(0)}<span>You</span></div>
    <p class="rule">${game.match ? 'Finish the current round before choosing another opponent.' : 'Choose a neighbor in your follower bracket.'}</p>
    <div class="roster">${rivals.map(id => {
      const {reason} = challenge(game.territory, id)
      return `<button data-pick="${id}" ${reason || game.match ? 'disabled' : ''} class="${reason ? 'locked' : ''}">
        ${avatar(id)}<span>${info(id)}<small>${reason || 'Eligible · Shared border'}</small></span>
        ${!reason && !game.match ? icon('ChevronRight',19) : ''}</button>`
    }).join('')}</div>`
}

function gameMenu(game:Game) {
  const raid = !game.match && game.mode === 'raid'
  return `<div class="game-menu">
    ${raid ? `<button data-action="duel-mode">${icon('Swords')} 24-hour duel</button>`
      : !game.match || lastResult(game) ? `<button data-action="raid-mode">${icon('Castle')} Castle Raid</button>` : ''}
    ${!game.match ? `<button data-action="castle-defense">${icon('ShieldCheck')} Castle Defense</button>` : ''}
    <button data-action="creators">${icon('Users')} Creators</button>
    <button data-action="history">${icon('History')} Battle log</button>
    <button data-action="help">${icon('CircleHelp')} How to play</button>
  </div>${raid ? raidControls(game) : ''}`
}

export type DialogType = 'menu' | 'creators' | 'history' | 'help' | 'profile' | 'activity' | 'defense'
export function dialogContent(type: DialogType, game: Game, now: number) {
  const title = {menu: 'Game menu', creators: 'Creators', history: 'Battle Log', help: 'How to Play', profile: 'Your Realm', activity: 'Post Activity', defense: 'Garrison Tier'}[type]
  let body = ''
  if (type === 'menu') body = gameMenu(game)
  if (type === 'creators') body = creatorList(game)
  if (type === 'defense') body = explainDefense(game)
  if (type === 'history') {
    body = game.history.length ? game.history.map(r =>
      `<div class="history-row ${r.outcome}">${avatar(r.opponent)}<span><strong>${headings[r.outcome]} · ${creators[r.opponent].handle}</strong>
      <small>${r.outcome === 'tie' ? 'No transfer' : (r.outcome === 'win' ? '+3' : '−3') + ' hexes · ' + r.transferred.join(' ')} · +${r.xp} XP</small></span>
      <b>${fmt(r.yours)} – ${fmt(r.theirs)}</b></div>`).join('') :
      (game.raidLog.length ? '' : '<p>Finished duels appear here. Practice raids are not saved.</p>')
    if (game.raidLog.length) body = '<h3>Previous castle raids</h3>' + game.raidLog.map(r =>
      `<div class="history-row ${r.outcome}">${avatar(r.loadout?.attacker ?? 0)}<span><strong>${headings[r.outcome]} · ${creators[r.loadout?.attacker ?? 0].handle}</strong>
      <small>vs ${creators[r.loadout?.defender ?? r.opponent].handle} · ${r.transferred.join(' ')}</small></span><b>${r.outcome === 'win' ? '+3' : '−3'} hexes</b></div>`
    ).join('') + (game.history.length ? '<h3>Border duels</h3>' : '') + body
  }
  if (type === 'profile') body = `<div class="your-row">${avatar(0)}<div><h3>${creators[0].handle}</h3>
    <p>${followers(0)} followers · ${bracket(0)} bracket</p></div></div>
    <h3>Level ${Math.floor(game.xp/1000)+1} · ${game.xp%1000} / 1,000 XP</h3>
    <p>${count(game.territory,0)} hexes held · ${game.history.length} duels completed</p>
    <p>Earn 120 XP for a victory, 70 for a draw and 40 for a defeat. Levels are cosmetic and have no effect on the score.</p>`
  if (type === 'help') body = `<div class="instructions">
    <h3>${icon('MapIcon')} Choose a neighbor</h3>
    <p>Tap a territory or open Creators. Rivals need a shared border, the same follower bracket and three connected border hexes on each side.</p>
    <h3>${icon('ShieldCheck')} Castle Defense</h3>
    <p>Choose your home castle E6 or rival J6. Select a defense card and then a phase to swap positions. Lock Defense sets today’s order. Edit tomorrow schedules a change for the next UTC demo day. Starting a raid locks the current lineup and snapshot for that run.</p>
    <p>Raid preview lets you attack either castle. When E6 defends, you play as @CrypoTerri and your home tiles are at stake. Demo accounts have no verified owners. Playing or advancing demo time never refreshes paid metrics.</p>
    <h3>${icon('Castle')} Raid the castle</h3>
    <p>Teal flags mark the three tiles you can take. Rust shields mark the three you can lose. Capitals and one founding hex per creator are protected. The defender can be offline.</p>
    <p>${touchScreen.matches ? 'Drag the left stick to move. Hold the right stick to cast at the nearest enemy or drag to aim. Tap Dodge to dash past danger. Rotate your phone for a wider view.' : 'Move with WASD. Aim and hold the left mouse button to cast. Press Space to dodge.'}</p>
    <p>Avoid marked attacks, clear the waves and walk through the north gate. In the keep, defeat the guards to break the Stag King’s ward.</p>
    <p>${touchScreen.matches ? 'Tap Pause to take a break.' : 'Escape pauses the raid.'} Raids are practice runs. Pause to restart or go back to the map. Play again after any result. The border change is temporary, and reloading ends the run.</p>
    <h3>${icon('Eye')} Preview duel stakes</h3>
    <p>Switch between “You win” and “You lose” to see the three hexes that would change hands. Drag to pan, then pinch or scroll to zoom.</p>
    <h3>${icon('Clock3')} Play a 24-hour duel</h3>
    <p>Select a demo scenario before starting. Each like, reply, repost and quote on a mock post published during the duel earns one point. Only engagement received by the deadline counts.</p>
    <p>Advance 1h moves the clock an hour. Resolve now jumps to the deadline. The higher score takes three hexes. A draw leaves both borders unchanged. Reset demo restores the starting map and clears local progress, including defense lineups.</p>
    </div>`
  if (type === 'activity' && game.match) {
    const { feed: posts, yours, theirs } = scores(game.match, now)
    body = `<p>Each like, reply, repost and quote is worth one point. The clock starts at publication and stops at the duel deadline.</p>
      <h3>${fmt(yours)} vs ${fmt(theirs)} · ${posts.length} mock posts</h3>
      <div class="feed full">${feed(posts,game.match.start)}</div>`
  }
  return `<div class="dialog-top"><h2 id="dialog-title">${title}</h2><button aria-label="Close" data-action="close">${icon('X',22)}</button></div>
    <section class="dialog-body">${body}</section><p class="disclosure">${disclosure}</p>`
}
