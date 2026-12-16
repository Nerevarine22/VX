import type { Territory } from '../map.ts'
import type { Run, Receipt } from '../raid/state.ts'
import type { Schedules } from '../defense/lineup.ts'
import type { Summary } from '../defense/metrics.ts'
import { newGame } from '../duel.ts'

// The first region has two playable capitals and four neutral NPC provinces.
export type Seat = 0 | 1
export const rival = (seat:Seat):Seat => seat === 0 ? 1 : 0
export const raidWindow = 10 * 60 * 1000
export const rulesVersion = 1
export type Change = { id:string; at:number; winner:Seat; loser:Seat; cells:string[]; expired:boolean }
export type Board = {
  region:string
  revision:number
  territory:Territory
  schedules:Schedules
  summaries:[Summary, Summary]
  shields:[number, number]
  active:null | {run:Run; expires:number}
  recent:Change[]
}
export type Result = {board:Board; seat?:Seat; receipt?:Receipt; now:number}
export const asGame = (board:Board, seat:Seat) => ({
  ...newGame(),territory:board.territory,schedules:board.schedules,siegeHome:seat===1,
})
