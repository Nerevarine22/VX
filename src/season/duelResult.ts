import type { GuardCount } from './lineup.ts'
import { icon } from '../ui.ts'
import type { BattleStats } from './battle.ts'

export function combatStats(stats:BattleStats,practice=false){
  const n=(v:number)=>+v.toFixed(1)
  return `${stats.duration!=null?`<small>${n(stats.duration/1000)}s · ${n(stats.dealt)} dealt · ${n(stats.taken)} taken</small>`:''}<div class="ks-combat-stats">
    <span><b>${stats.parries}</b>Parries</span>
    <span><b>${stats.evades}</b>Perfect dashes</span>
    <span><b>${stats.counters}</b>Counters hit</span></div>
    ${stats.used?`<small>Guards trampled · ${stats.trampled}${stats.bashes?' · Shield bashes · '+stats.bashes:''}${practice?` · Items used · ${stats.used.join(", ")||"None"}`:""}</small>`:""}
    ${stats.cause?`<p class="ks-note">${stats.cause}</p>`:""}`
}

export function duelResult(heading:string,stats:BattleStats,back='Return to map',guards?:GuardCount){
  return `<div class="ks-medal">${icon(heading==='Victory'?'Crown':'Shield',34)}</div>
    <small>King’s Duel${guards?' · '+guards+(guards===1?' guard':' guards'):''}</small><h1>${heading}</h1>
    ${combatStats(stats)}
    ${!stats.trampled?'<p class="ks-note">Keep the guard in the charge lane. Dash sideways when the lines lock.</p>':''}
    <button class="ks-primary" data-do="practice">Fight again</button>
    ${guards?'<button class="ks-link" data-do="lineup">Change opponents</button>':''}
    <button class="ks-link" data-do="practice-exit">${back}</button>`
}
