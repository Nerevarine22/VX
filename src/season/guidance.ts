import {cfg,weight,usedPoints,type Player,type Plot,type Skill} from './economy.ts'
import {raidStat} from './stag.ts'

const {economy:E,hero:H}=cfg
export const resourceGuide=[
  {land:'mine', use:'Pay for upgrades, new territory, market purchases and larger raids.', action:'hero', link:'Upgrade hero'},
  {land:'forest', use:'Settle land, enlarge your potion bag and upgrade armor or speed.', action:'hero', link:'Upgrade hero'},
  {land:'mountain', use:'Improve your sword, armor, critical chance and attack speed.', action:'hero', link:'Visit the forge'},
  {land:'plain', use:'Raise your health, stamina, recovery and movement speed.', action:'hero', link:'Train your hero'},
  {land:'herb', use:'Craft healing and combat potions or enlarge your potion bag.', action:'alchemy', link:'Brew potions'},
  {land:'shrine', use:'Unlock the hero’s spell and increase its damage. It ignores armor.', action:'hero', link:'Upgrade spell'},
] as const

// The server keeps the fractional remainder when a tile changes hands.
export function secondsToUnit(p:Player,i:number){
  return p.rate100[i] ? Math.ceil((cfg.epochSeconds*100-p.carry[i])/p.rate100[i]) : null
}
export function unitTime(seconds:number){
  const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60
  return hours?hours+'h '+minutes+'m':minutes?minutes+'m '+rest+'s':rest+'s'
}
export function sources(p:Player,types:Record<string,string>,i:number){
  const rows=[{id:'Castle',rate:E.castlePerDay[i]}]
  let rank=0
  for(const id of p.order){
    const type=types[id] as Plot
    if(type==='ruin')continue
    const rate=E.plots[type].daily[i]*weight(++rank)/100
    if(rate)rows.push({id,rate})
  }
  return rows.filter(row=>row.rate)
}

export const skillHelp={
  damage:'Base damage with your sword. Heavy attacks scale with it.',
  armor:'Reduces damage you take in battle.',
  crit:'Chance for a physical hit to deal double damage.',
  hp:'Maximum health at the start of each battle.',
  stamina:'Spend stamina on dodges, heavy attacks, shield moves and sprinting.',
  regen:'Recover more stamina each second.',
  move:'Walk and sprint faster to escape attack zones.',
  speed:'Shorten the time between sword attacks.',
  capacity:'Carry more potions into battle. Craft and pack them in Potions.',
  spell:'Deal damage through armor. Use E or the spell button in combat.',
} as const

export function skillPreview(p:Player,key:Skill){
  const {values,costs}=H.skills[key]
  const active=p.active[key]??0, learned=p.learned[key]??0, cost=costs[learned]
  const free=H.maxActivePoints-usedPoints(p.active)
  const auto=active===learned&&free>0
  const missing=cost?.map((price,i)=>Math.max(0,price-p.wallet[i]))??[]
  return {active,learned,cost,auto,free,missing,
    current:raidStat(key,values[active]),next:cost?raidStat(key,values[learned+1]):null}
}
