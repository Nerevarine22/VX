import type {Player,Daily} from './economy.ts'
import type {Defense} from './metrics.ts'
import {battleVersion,type BattleStats,type Frame,type Setup} from './battle.ts'
import type {Lands,Parcel} from './land.ts'

// New combat rules require matching clients but keep the current map and economy.
export const campaignVersion='frontier-economy-01'
export const seasonVersion=campaignVersion+'-'+battleVersion
export type Command=Record<string,unknown>
export type Outcome='win'|'loss'|'timeout'|'void'
export interface Offer extends Parcel {
  tag:string; fee:number; gain:number[]; risk:number[]
  defense:Defense; defender:number
}
export type Purchase={cell:string;cost:number[];loot:number[];gain:number[];tag:string;rescue:boolean}
export interface Expedition extends Parcel {
  id:string; attacker:number; defender:number; started:number; epoch:number
  deadline:number; settleBy:number; fee:number; setup:Setup; defense:Defense
  version:string; trace:Frame[]
}
export interface Report {
  stats?:BattleStats
  id:string; at:number; attacker:number; defender:number; outcome:Outcome; cells:string[]
  to:number|null; glory:number; reward:number[]; rateDelta:number[]; spent:string[]; hp:number
}
export type Change=Pick<Report,'id'|'at'|'attacker'|'defender'|'outcome'|'cells'|'to'>
export type Update={
  revision:number; season:string; lock?:string; cells:string[]; owner?:number
  change?:Change; captured?:string[]; actor?:number; resetSeat?:number
}
export interface Session extends Lands {
  season:string; now:number; seat:number; starts:number; ends:number|null; epoch:number; revision:number
  player:Player; daily:Daily; defense:Defense; nextSlots:string[]
  limitOncePerRivalPerDay:boolean; used:number[]; recent:Change[]; ranks:{seat:number;glory:number}[]
  run:Expedition|null; last:Report|null; captured:string[]; version:number
}
export interface Reply {
  error?:string; status?:number; now?:number; session?:Session; offer?:Offer; purchase?:Purchase
  report?:Report; run?:Expedition; update?:Update; wake?:number; ack?:number; done?:boolean
}
