import { day, hour } from './metrics.ts'
import type { Field, Summary } from './metrics.ts'
import type { CreatorId } from '../map.ts'

export const cards = ['Reach','Conversation','Signal','Momentum'] as const
export type Card = typeof cards[number]
export type Level = 1|2|3
export const cardField:Record<Card,Field> = {
  Reach:'viewCount', Conversation:'replyCount', Signal:'quoteCount', Momentum:'retweetCount',
}
export const labels = { Reach:'views', Conversation:'replies', Signal:'quotes', Momentum:'reposts' }
export const thresholds:Record<string, Record<Card,[number,number]>> = {
  '0–10K': {Reach:[400,4000],Conversation:[4,20],Signal:[1,5],Momentum:[2,8]},
  '10K–50K': {Reach:[1000,10000],Conversation:[10,45],Signal:[2,12],Momentum:[3,15]},
  '50K–100K': {Reach:[5000,30000],Conversation:[20,90],Signal:[5,25],Momentum:[8,36]},
  '100K+': {Reach:[10000,60000],Conversation:[45,180],Signal:[10,50],Momentum:[15,70]},
}
export const phases = ['Gatehouse','Banner Hall','Crown Keep'] as const
export const defaultOrder:Card[] = ['Reach','Conversation','Signal']
export interface Schedule { day:number; today:Card[]; next?:Card[] }
export type Schedules = Partial<Record<CreatorId,Schedule>>
export type Slot = { card:Card; tier:Level; tile:string; value:number|null }
export interface Loadout {
  defender:CreatorId
  attacker:CreatorId
  day:number
  snapshot:Summary
  slots:Slot[]
}

export function level(card:Card,value:number|null,band:string):Level {
  const [two,three] = thresholds[band][card]
  return value===null || value<two ? 1 : value<three ? 2 : 3
}

export function modifier(card:Card,tier:Level) {
  switch(card) {
    case 'Reach': return '+'+tier+' archer'+(tier===1?'':'s')+' at entry'
    case 'Conversation': return '+1 wave of '+tier+' guard'+(tier===1?'':'s')
    case 'Signal': return tier+' blast zone'+(tier===1?'':'s')+' every 8s'
    case 'Momentum': return '+'+tier+' fast patrol guard'+(tier===1?'':'s')
  }
}

export const dayNumber=(time:number)=>Math.floor(time/day)
export const stale=(s:Summary,now:number)=>s.source!=='Mock' && now-s.at>26*hour
function legal(order:Card[]) {
  return order.length===3 && new Set(order).size===3 && order.every(card=>cards.includes(card))
}

export function lineup(saved:Schedule|undefined,time:number) {
  const today=dayNumber(time)
  const effective=saved?.next && today>saved.day ? saved.next : saved?.today
  const active=effective && legal(effective) ? effective : defaultOrder
  const locked=!!saved && (saved.day===today || (!!saved.next && saved.day+1===today))
  return {active,locked,queued:saved?.day===today ? saved.next : undefined}
}

export function lock(saved:Schedule|undefined,order:Card[],time:number):Schedule|undefined {
  if (!legal(order)) return saved
  const {active,locked}=lineup(saved,time)
  return {day:dayNumber(time),today:[...(locked ? active : order)],next:locked ? [...order] : undefined}
}

// Assign an unused card, or swap the displaced card into its old location.
export function assign(order:Card[],card:Card,slot:number) {
  if (!legal(order) || !cards.includes(card) || !Number.isInteger(slot) || slot<0 || slot>2) return order
  const next=order.slice(), was=next.indexOf(card)
  if (was>=0) next[was]=next[slot]
  next[slot]=card
  return next
}

export function buildSlots(order:Card[], tiles:string[], stats:Summary, band:string):Slot[] {
  return order.map((card,i)=>{
    const value=stats.values[cardField[card]]
    return {card,tile:tiles[i] ?? '—',value,tier:level(card,value,band)}
  })
}
