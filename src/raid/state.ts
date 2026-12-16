import { bracket, challenge, lastResult, newGame } from '../duel.ts'
import { buildSlots, dayNumber, lineup, lock } from '../defense/lineup.ts'
import type { Card, Loadout, Schedules } from '../defense/lineup.ts'
import { fixture } from '../defense/metrics.ts'
import type { Summary } from '../defense/metrics.ts'
import type { Game, Side, Stakes } from '../duel.ts'
import { count, legalTrio, transfer } from '../map.ts'
import type { CreatorId } from '../map.ts'
import { DAY } from '../engagement.ts'
import { defense } from './defense.ts'
import type { Tier } from './defense.ts'

export type Room = 0 | 1 | 2
export interface Checkpoint {
  room: Room
  hp: number
  seconds: number
  kills: number
}
export interface Run {
  id: string
  opponent: CreatorId
  started: number
  tier: Tier
  stakes: Stakes
  checkpoint: Checkpoint
  // Older in-progress raids have no defense cards and keep their original fight.
  loadout?: Loadout
}
export interface Receipt extends Run {
  outcome: Side
  transferred: string[]
  before: number
  enemyBefore: number
  shieldUntil: number
}
export interface RaidFields {
  siegeHome?: boolean
  schedules?: Schedules
  mode: 'raid' | 'duel'
  raid: Run | null
  raidLog: Receipt[]
  report: boolean
  override: Tier | null
}

// Same storage key and original board. A v1 duel already in progress stays
// open. If a newly reserved cell was staked, replace only that unsafe trio.
export function migrate(saved: Game): Game {
  const game = { ...newGame(), ...saved }
  if (game.match) {
    game.mode = 'duel'
    if (!lastResult(game)) {
      const { stakes, opponent } = game.match
      const fallback = challenge(game.territory,opponent).stakes
      game.match = { ...game.match, stakes: {
        win: legalTrio(game.territory,opponent,0,stakes.win) ? stakes.win : fallback.win,
        loss: legalTrio(game.territory,0,opponent,stakes.loss) ? stakes.loss : fallback.loss,
      }}
    }
  }
  return game
}

export function remainingShield(game: Game, id: CreatorId, now: number) {
  const last = game.raidLog.find(r => (r.loadout?.defender ?? r.opponent) === id)
  return Math.max(0, (last?.shieldUntil ?? 0) - (now + game.offset))
}

export function previewRaid(game: Game, now: number) {
  const info = challenge(game.territory, game.opponent)
  const defender = game.siegeHome ? 0 : game.opponent
  const attacker = game.siegeHome ? game.opponent : 0
  const stakes = game.siegeHome ? {win:info.stakes.loss,loss:info.stakes.win} : info.stakes
  const shield = remainingShield(game,defender,now)
  const stats = defense(defender)
  const reason = game.raid || game.report ? 'Finish your current raid first.' :
    game.match ? 'Finish the duel first.' : shield ? 'Castle shield active.' : info.reason
  return { ...info, defender, attacker, stakes, reason, stats, shield, tier: game.override ?? stats.tier }
}

export function schedule(game:Game, id:CreatorId, cards:Card[], now:number):Game {
  if (game.raid || game.report || game.match) return game
  const entry=lock(game.schedules?.[id],cards,now+game.offset)
  if (!entry) return game
  return {...game,schedules:{...game.schedules,[id]:entry}}
}

export function startRaid(game: Game, now: number, source?:Summary): Game {
  const { stakes, tier, reason, defender, attacker } = previewRaid(game,now)
  if (reason) return game
  const time=now+game.offset
  const {active,locked}=lineup(game.schedules?.[defender],time)
  const snapshot=structuredClone(source ?? fixture(defender,now))
  const slots=buildSlots(active,stakes.win,snapshot,bracket(defender))
  const prepared=locked ? game : schedule(game,defender,active,now)
  return { ...prepared, mode: 'raid', raid: {
    id: crypto.randomUUID(), started: now + game.offset, opponent: game.opponent, tier, stakes,
    loadout:{attacker,defender,day:dayNumber(time),slots,snapshot},
    checkpoint: { room: 0, hp: 100, seconds: 0, kills: 0 },
  }}
}

export function checkpoint(game: Game, id: string, next: Checkpoint): Game {
  if (!game.raid || game.raid.id !== id || next.room !== game.raid.checkpoint.room + 1) return game
  return { ...game, raid: { ...game.raid, checkpoint: { ...next } } }
}

// The receipt is the shield clock and settlement key. Ownership, checkpoint
// removal and result display are written in the very same localStorage value.
export function settleRaid(game: Game, id: string, outcome: Side, now: number, final: Checkpoint): Game {
  const { raid, raidLog, territory } = game
  if (!raid || raid.id !== id || raidLog.some(r => r.id === id)) return game
  if (outcome === 'win' && (raid.checkpoint.room !== 2 || final.room !== 2)) return game
  const { opponent, stakes } = raid
  const attacker=raid.loadout?.attacker ?? 0
  const defender=raid.loadout?.defender ?? opponent
  const from = outcome === 'win' ? defender : attacker
  const to = outcome === 'win' ? attacker : defender
  const next = transfer(territory,from,to,stakes[outcome])
  const receipt: Receipt = {
    ...raid, checkpoint: { ...final }, outcome, before: count(territory,attacker), enemyBefore: count(territory,defender),
    transferred: next === territory ? [] : stakes[outcome], shieldUntil: now + game.offset + DAY,
  }
  return { ...game, territory: next, raid: null, raidLog: [receipt, ...raidLog], report: true }
}

export function advanceRaidClock(game: Game, amount: number): Game {
  if (game.match || game.raid || game.report || amount <= 0) return game
  return { ...game, offset: game.offset + amount }
}
