import { bracket, challenge, lastResult, newGame } from '../duel.ts'
import { buildSlots, dayNumber, lineup, lock } from '../defense/lineup.ts'
import type { Card, Loadout, Schedules } from '../defense/lineup.ts'
import { fixture } from '../defense/metrics.ts'
import type { Summary } from '../defense/metrics.ts'
import type { Game, Side, Stakes } from '../duel.ts'
import { byId, count, legalTrio, transfer } from '../map.ts'
import type { CreatorId } from '../map.ts'
import { defense } from './defense.ts'
import type { Tier } from './defense.ts'
import type { Setup } from '../season/stag.ts'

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
  // Historical battle log entries can predate defense cards.
  loadout?: Loadout
  // Absent on local mage practice and reservations from older clients.
  stag?: { version:string; setup:Setup }
}
export interface Receipt extends Run {
  outcome: Side
  transferred: string[]
  before: number
  enemyBefore: number
}
export interface RaidFields {
  worldSeat?: CreatorId
  flexibleBorders?: boolean
  protectedCells?: ReadonlySet<string>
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
  // The old board, past results, duel and defense editor still belong to the
  // player. A pending raid or a result overlay must never take over on load.
  const game = { ...newGame(), ...saved, raid: null, report: false }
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

export function previewRaid(game: Game) {
  const info = challenge(game.territory, game.opponent, game.worldSeat, game.protectedCells, game.flexibleBorders)
  const defender = game.siegeHome ? 0 : game.opponent
  const attacker = game.siegeHome ? game.opponent : game.worldSeat ?? 0
  const stakes = game.siegeHome ? {win:info.stakes.loss,loss:info.stakes.win} : info.stakes
  const stats = defense(defender)
  const reason = game.raid || game.report ? 'Finish your current raid first.' :
    game.match ? 'Finish the duel first.' : info.reason
  return { ...info, defender, attacker, stakes, reason, stats, tier: game.override ?? stats.tier }
}

export function schedule(game:Game, id:CreatorId, cards:Card[], now:number):Game {
  if (game.raid || game.report || game.match) return game
  const entry=lock(game.schedules?.[id],cards,now+game.offset)
  if (!entry) return game
  return {...game,schedules:{...game.schedules,[id]:entry}}
}

// IDs only need to distinguish attempts within this tab. No secure context
// or writable browser storage is needed for practice on a local network.
let attempt = 0
export function startRaid(game: Game, now: number, source?:Summary): Game {
  const { stakes, tier, reason, defender, attacker } = previewRaid(game)
  if (reason) return game
  const time=now+game.offset
  const {active}=lineup(game.schedules?.[defender],time)
  const snapshot=structuredClone(source ?? fixture(defender,now))
  const slots=buildSlots(active,stakes.win,snapshot,bracket(defender))
  return { ...game, mode: 'raid', raid: {
    id: 'practice-'+(++attempt), started: time, opponent: game.opponent, tier, stakes,
    loadout:{attacker,defender,day:dayNumber(time),slots,snapshot},
    checkpoint: { room: 0, hp: 100, seconds: 0, kills: 0 },
  }}
}

export function checkpoint(game: Game, id: string, next: Checkpoint): Game {
  if (!game.raid || game.raid.id !== id || next.room !== game.raid.checkpoint.room + 1) return game
  return { ...game, raid: { ...game.raid, checkpoint: { ...next } } }
}

// The server commits this result for shared raids. Practice discards the copy.
export function settleRaid(game: Game, id: string, outcome: Side, final: Checkpoint): Game {
  const { raid, raidLog, territory } = game
  if (!raid || raid.id !== id || raidLog.some(r => r.id === id)) return game
  if (outcome === 'win' && (raid.checkpoint.room !== 2 || final.room !== 2)) return game
  const { opponent, stakes } = raid
  const attacker=raid.loadout?.attacker ?? 0
  const defender=raid.loadout?.defender ?? opponent
  const from = outcome === 'win' ? defender : attacker
  const to = outcome === 'win' ? attacker : defender
  const pick=stakes[outcome][0]
  const single=raid.stag && game.protectedCells && stakes.win.length===1 && stakes.loss.length===1 &&
    territory[pick]===from && !game.protectedCells.has(pick) && byId[pick]?.neighbors.some(n=>territory[n]===to)
  const next = single ? {...territory,[pick]:to} : transfer(territory,from,to,stakes[outcome],game.protectedCells)
  const receipt: Receipt = {
    ...raid, checkpoint: { ...final }, outcome, before: count(territory,attacker), enemyBefore: count(territory,defender),
    transferred: next === territory ? [] : stakes[outcome],
  }
  return { ...game, territory: next, raid: null, raidLog: [receipt, ...raidLog], report: true }
}

export function advanceRaidClock(game: Game, amount: number): Game {
  if (game.match || game.raid || game.report || amount <= 0) return game
  return { ...game, offset: game.offset + amount }
}
