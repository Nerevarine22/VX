import { byId, initialCastles, isNpc, protectedFor, type Castle, type CreatorId, type Territory } from '../map.ts'
import type { Run, Receipt } from '../raid/state.ts'
import { cards, type Schedules } from '../defense/lineup.ts'
import { roll } from './atlas.ts'
import { fixture, type Summary } from '../defense/metrics.ts'
import { challenge, newGame } from '../duel.ts'

// The first two seats and the seeded NPC IDs are stable across maps.
export type Seat = number
export const rival = (seat:Seat):Seat => seat === 0 ? 1 : 0
export const raidWindow = 10 * 60 * 1000
export const rulesVersion = 2
export type Change = { id:string; at:number; winner:CreatorId; loser:CreatorId; cells:string[]; expired:boolean }
export type Board = {
  region:string
  castles?:Castle[]
  captured?:string[]
  atlasVersion?:number
  revision:number
  territory:Territory
  schedules:Schedules
  summaries:[Summary, Summary]
  shields:number[]
  active:null | {run:Run; expires:number}
  recent:Change[]
}
export type Result = {board:Board; seat?:Seat; receipt?:Receipt; now:number}
export function castleSummary(board:Board,id:CreatorId,now:number) {
  return board.summaries[id] ?? fixture(id,now)
}

function guards(id:CreatorId) {
  const pool=cards.slice()
  const today=[0,1,2].map(i=>pool.splice(Math.floor(roll(id,i+20)*pool.length),1)[0])
  return {day:0,today}
}

export function asGame(board:Board, seat:Seat, opponent:CreatorId=rival(seat)) {
  const schedules=!isNpc(opponent) ? board.schedules : {...board.schedules,[opponent]:guards(opponent)}
  return {...newGame(),territory:board.territory,protectedCells:protectedFor(board.castles??initialCastles),flexibleBorders:true,schedules,worldSeat:seat,opponent}
}

export function neighbors(board:Board,seat:Seat,now:number) {
  const protectedCells=protectedFor(board.castles??initialCastles)
  const adjacent=new Set<number>()
  for (const [cell,owner] of Object.entries(board.territory)) {
    if (owner!==seat) continue
    for (const neighbor of byId[cell].neighbors) {
      const id=board.territory[neighbor]
      if (id!==undefined && id!==seat) adjacent.add(id)
    }
  }
  return [...adjacent].map(id=>{
    const shielded=board.shields[id]>now
    const info=challenge(board.territory,id,seat,protectedCells,true)
    return {id,reason:shielded ? 'Shielded' : info.reason,tiles:info.stakes.win.length}
  }).sort((a,b)=>Number(!!a.reason)-Number(!!b.reason) || b.tiles-a.tiles || a.id-b.id)
}
