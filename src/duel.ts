import { borderTrio, count, profileFor, frontier, protectedTiles, seedMap, transfer } from './map.ts'
import type { RaidFields } from './raid/state.ts'
import type { CellId, CreatorId, Territory } from './map.ts'
import { DAY, HOUR, MockEngagementProvider, scoreDuel } from './engagement.ts'
import type { Scenario } from './engagement.ts'

export function bracket(id: CreatorId) {
  return followerBand(profileFor(id).followers)
}

export function followerBand(n: number) {
  if (n < 10_000) return '0–10K'
  if (n < 50_000) return '10K–50K'
  if (n < 100_000) return '50K–100K'
  return '100K+'
}

export type Side = 'win' | 'loss'
export type Stakes = Record<Side, CellId[]>

export function challenge(territory: Territory, opponent: CreatorId, attacker:CreatorId=0, protectedCells=protectedTiles, flexibleBorders=false) {
  const theirs = frontier(territory, opponent, attacker)
  const ours = frontier(territory, attacker, opponent)
  const preferred = (owner:CreatorId, other:CreatorId) =>
    owner===2 && other===0 ? ['D4','D3','E3'] : owner===0 && other===2 ? ['D5','E4','F4'] :
    owner===0 && other===1 ? ['G5','G6','G7'] : owner===1 && other===0 ? ['H5','H6','H7'] : []
  const stakes: Stakes = {
    win: borderTrio(theirs, preferred(opponent,attacker),protectedCells),
    loss: borderTrio(ours, preferred(attacker,opponent),protectedCells),
  }
  const sameBracket = bracket(opponent) === bracket(attacker)
  const sharedBorder = theirs.length > 0
  const reasons: string[] = []
  if (opponent === attacker) reasons.push('This is your own territory.')
  if (!sameBracket && !flexibleBorders) reasons.push('Different follower bracket.')
  if (!sharedBorder) reasons.push('No shared border.')
  if (!reasons.length && (stakes.win.length < 3 || stakes.loss.length < 3)) {
    // Shared Stag King raids remain playable along narrow or protected borders.
    // Keep the stakes symmetrical and prefer two cells that touch each other.
    if (flexibleBorders) {
      const free=theirs.filter(c=>!protectedCells.has(c.id))
      const ids=new Set(free.map(c=>c.id))
      const own=ours.filter(c=>!protectedCells.has(c.id))
      const risk=own.find(c=>c.neighbors.some(n=>ids.has(n))) ?? own[0]
      const target=risk?.neighbors.find(n=>ids.has(n)) ?? free[0]?.id
      stakes.win=risk && target ? [target] : []
      stakes.loss=risk && target ? [risk.id] : []
      return {sameBracket,sharedBorder,stakes,reason:''}
    }
    const whose = !stakes.win.length && !stakes.loss.length ? 'Neither side has' : !stakes.win.length ? 'The defender lacks' : 'You lack'
    reasons.push(whose + ' three linked, unprotected border hexes.')
  }
  return { sameBracket, sharedBorder, stakes, reason: reasons.join(' ') }
}

interface Match {
  id: number
  start: number
  opponent: CreatorId
  stakes: Stakes
  scenario: Scenario
}

export interface Result extends Match {
  yours: number
  theirs: number
  outcome: Scenario
  transferred: CellId[]
  xp: number
  before: number
  enemyBefore: number
}

export interface Game extends RaidFields {
  territory: Territory
  xp: number
  opponent: CreatorId
  scenario: Scenario
  offset: number
  match: Match | null
  history: Result[]
}

export function newGame(): Game {
  return { territory: seedMap(), xp: 3640, opponent: 1, scenario: 'win', offset: 0, match: null, history: [],
    mode: 'raid', raid: null, raidLog: [], report: false, override: null }
}

export function lastResult(game: Game) {
  const latest = game.history[0]
  return latest && latest.id === game.match?.id ? latest : null
}

export function startDuel(game: Game, now: number): Game {
  const { opponent, scenario, match, territory } = game
  const { reason, stakes } = challenge(territory, opponent)
  if (match || reason || game.raid || game.report) return game
  const id = (game.history[0]?.id ?? 0) + 1
  return { ...game, mode: 'duel', match: { id, start: now + game.offset, opponent, stakes, scenario } }
}

export function scores(match: Match, demoTime: number) {
  const { opponent, scenario, start } = match
  return scoreDuel(new MockEngagementProvider(start, opponent, scenario), opponent, start, demoTime)
}

// The board, XP and receipt are part of the same local save. A settled ID
// cannot transfer land or grant XP again, including during startup catch-up.
export function settle(game: Game, now: number): Game {
  const { match, history } = game
  if (!match || now + game.offset < match.start + DAY || history.some(result => result.id === match.id)) return game
  const { yours, theirs } = scores(match, match.start + DAY)
  const outcome = yours === theirs ? 'tie' : yours > theirs ? 'win' : 'loss'
  const targets = outcome === 'tie' ? [] : match.stakes[outcome]
  const territory = transfer(game.territory, outcome === 'win' ? match.opponent : 0, outcome === 'win' ? 0 : match.opponent, targets)
  const transferred = territory === game.territory ? [] : targets
  const xp = { win: 120, loss: 40, tie: 70 }[outcome]
  const result: Result = {
    ...match, yours, theirs, outcome, transferred, xp,
    before: count(game.territory, 0), enemyBefore: count(game.territory, match.opponent),
  }
  return { ...game, territory, xp: game.xp + xp, history: [result, ...history] }
}

export function advance(game: Game, now: number, mode: 'hour' | 'resolve'): Game {
  if (!game.match || lastResult(game)) return game
  const remaining = Math.max(0, game.match.start + DAY - now - game.offset)
  const offset = game.offset + (mode === 'hour' ? Math.min(remaining, HOUR) : remaining)
  return settle({ ...game, offset }, now)
}
