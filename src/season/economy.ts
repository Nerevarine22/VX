import balance from './balance.json' with { type:'json' }

export const cfg = balance
const { economy:E, hero:H, raid:R, combat:C } = cfg
export type Plot = keyof typeof E.plots
export type Skill = keyof typeof H.skills
export type Potion = keyof typeof cfg.potions
export type Hero = Record<Skill,number>
export type Points = Partial<Hero>
export type Inventory = Partial<Record<Potion,number>>
export type Wallet = number[]
export type Player = {
  wallet:Wallet, carry:Wallet, rate100:Wallet, lastSec:number, order:string[],
  learned:Record<string,number>, active:Record<string,number>, inventory:Record<string,number>,
  items:string[], reserved?:string[], glory:number,
}
export type Daily = { settlementsUsed:number, rescueUsed:boolean, pveWins:number, tradesUsed:number }

export function check(ok:unknown, message:string):asserts ok {
  if (!ok) throw new Error(message)
}
const whole = (n:number) => Number.isSafeInteger(n) && n>=0
const vector = (v:Wallet) => v.length===E.units.length && v.every(whole)
const own = <T extends object>(obj:T,key:unknown):key is keyof T & string =>
  typeof key==='string' && Object.hasOwn(obj,key)

// Validate the versioned data once at startup on both client and server.
export function validateBalance(data:typeof cfg) {
  const { economy:e, hero:h, defense:d, combat:c, raid:r } = data
  const positive = (n:number) => Number.isFinite(n) && n>0
  check(data.version && whole(data.seasonDays) && data.seasonDays>0 &&
    whole(data.dayStartUtcHour) && data.dayStartUtcHour<24 &&
    whole(data.epochSeconds) && data.epochSeconds>0, 'Invalid season clock.')
  check(e.units.join(',')==='gold,wood,iron,food,herbs,crystal', 'Unexpected resource order.')
  const costs = [e.start,e.castlePerDay,e.rescueCost,e.pveReward,e.ruinFirstClaim,e.packSizes]
  for (const plot of Object.values(e.plots)) costs.push(plot.cost,plot.daily)
  check(e.starter.every(p=>own(e.plots,p)) && e.packSizes.slice(1).every(positive) &&
    e.neutralMultipliersPct.length>0 && e.neutralMultipliersPct.every(p=>whole(p) && p>0) &&
    [e.buyGold,e.sellGold,e.marketMaxTrades,e.pveDailyWins,e.pveGlory].every(whole), 'Invalid prices or quotas.')
  check(e.bands.length>0 && e.bands.every(([end,pct],i) =>
    whole(end) && end>(e.bands[i-1]?.[0]??0) && whole(pct) && pct<=(e.bands[i-1]?.[1]??100)), 'Invalid production bands.')
  check(whole(h.maxActivePoints), 'Invalid point limit.')
  for (const skill of Object.values(h.skills)) {
    check(skill.values.length===skill.costs.length+1 && skill.values.every((v,i) =>
      Number.isFinite(v) && v>=0 && (!i || v>skill.values[i-1])), 'Invalid skill levels.')
    costs.push(...skill.costs)
  }
  for (const item of Object.values(data.potions)) {
    check(positive(item.value) && whole(item.seconds) && item.effect, 'Invalid potion.')
    costs.push(item.cost)
  }
  check(costs.every(vector), 'Expected six whole resource amounts.')
  check(d.slots===3 && whole(d.maxStaleEpochs) && positive(d.minimumViewsForER) &&
    [...Object.values(d.caps),...Object.values(d.base)].every(positive) &&
    Object.values(d.bonus).every(n=>Number.isFinite(n) && n>=0) && d.bonus.armor<1, 'Invalid defense balance.')
  check(whole(r.maxStake) && r.maxStake>0 && r.feesGold.length===r.maxStake && r.feesGold.every(whole) &&
    [r.seconds,r.settlementGraceSeconds,r.gloryPerWin,r.gloryPerDefense].every(whole) && r.seconds>0 &&
    Object.values(c).every(positive) && c.blockReduction<=1 && c.dodgeInvulnerable<=c.dodgeSeconds &&
    h.skills.armor.values.every(x=>x<1) && h.skills.crit.values.every(x=>x<=1), 'Invalid raid balance.')
}
validateBalance(cfg)

export const zero = ():Wallet => E.units.map(()=>0)
export const add = (a:Wallet,b:Wallet) => a.map((v,i)=>v+b[i])
export const sub = (a:Wallet,b:Wallet) => a.map((v,i)=>v-b[i])
export const scale = (a:Wallet,factor:number) => a.map(v=>v*factor)
export const canPay = (wallet:Wallet,cost:Wallet) =>
  vector(wallet) && vector(cost) && wallet.every((v,i)=>v>=cost[i])
function spend(wallet:Wallet,cost:Wallet) {
  check(canPay(wallet,cost), 'Insufficient resources.')
  return sub(wallet,cost)
}

export const epoch = (seconds:number) => Math.floor((seconds-3600*cfg.dayStartUtcHour)/cfg.epochSeconds)
export const epochStart = (n:number) => n*cfg.epochSeconds+3600*cfg.dayStartUtcHour
export const epochKey = (season:string,n:number,a:string|number,b:string|number) => JSON.stringify([season,n,a,b])

export function weight(rank:number) {
  check(whole(rank) && rank>=1, 'Invalid production rank.')
  return E.bands.find(([end])=>rank<=end)?.[1]??0
}
export function rate100(plots:readonly string[]) {
  let rank=0, rate=scale(E.castlePerDay,100)
  for (const plot of plots) {
    check(own(E.plots,plot), 'Unknown land type.')
    if (plot!=='ruin') rate=add(rate,scale(E.plots[plot].daily,weight(++rank)))
  }
  return rate
}
export const daily = (plots:readonly string[]) => rate100(plots).map(n=>n/100)

// The numerator belongs to the player, even when the producing plot changes hands.
function credit(wallet:Wallet,carry:Wallet,rate:Wallet,seconds:number) {
  check(whole(seconds), 'Invalid production interval.')
  const denominator=cfg.epochSeconds*100
  check(vector(wallet) && vector(rate) && vector(carry) && carry.every(v=>v<denominator), 'Invalid production state.')
  const total=add(carry,scale(rate,seconds))
  const next=add(wallet,total.map(v=>Math.floor(v/denominator)))
  check(vector(total) && vector(next), 'Resource overflow.')
  return {wallet:next,carry:total.map(v=>v%denominator)}
}
export const accrueBy = (wallet:Wallet,carry:Wallet,plots:readonly string[],dt:number) =>
  credit(wallet,carry,rate100(plots),dt)
export function accrue(p:Player,now:number) {
  Object.assign(p,credit(p.wallet,p.carry,p.rate100,now-p.lastSec),{lastSec:now})
}
export function newPlayer(order:string[],plots:string[],now:number):Player {
  check(whole(now) && order.length===plots.length && new Set(order).size===order.length, 'Invalid starting lands or time.')
  return {wallet:[...E.start],carry:zero(),rate100:rate100(plots),lastSec:now,order:[...order],
    learned:{},active:{},inventory:{},items:[],glory:0}
}
export const newDay = ():Daily => ({settlementsUsed:0,rescueUsed:false,pveWins:0,tradesUsed:0})

export function settlementCost(type:string,used:number,rescue=false) {
  check(own(E.plots,type), 'Unknown land type.')
  if (rescue) {
    check(type==='plain', 'Recovery requires a plain.')
    return [...E.rescueCost]
  }
  check(whole(used) && used<E.neutralMultipliersPct.length, 'Daily settlement limit reached.')
  return E.plots[type].cost.map(v=>Math.ceil(v*E.neutralMultipliersPct[used]/100))
}
export function trade(wallet:Wallet,unit:string,buy:boolean,used:number) {
  check(whole(used) && used<E.marketMaxTrades, 'Daily trade limit reached.')
  const i=E.units.indexOf(unit)
  check(i>0 && typeof buy==='boolean', 'Invalid market pack.')
  const cost=zero(), reward=zero()
  cost[buy?0:i]=buy?E.buyGold:E.packSizes[i]
  reward[buy?i:0]=buy?E.packSizes[i]:E.sellGold
  const next=add(spend(wallet,cost),reward)
  check(vector(next), 'Resource overflow.')
  return next
}

function validatePoints(points:unknown):asserts points is Points {
  check(points && typeof points==='object' && !Array.isArray(points), 'Invalid skill selection.')
  for (const [key,value] of Object.entries(points)) {
    check(own(H.skills,key) && whole(value) && value<H.skills[key].values.length, 'Invalid skill or level.')
  }
}
export const usedPoints = (points:Points) => Object.values(points).reduce((sum,n)=>sum+n,0)
export function hero(active:Points={},learned:Points=active):Hero {
  validatePoints(active)
  validatePoints(learned)
  const stats={} as Hero
  for (const key of Object.keys(H.skills) as Skill[]) {
    const step=active[key]??0
    check(step<=(learned[key]??0), 'Learn that level before equipping it.')
    stats[key]=H.skills[key].values[step]
  }
  check(usedPoints(active)<=H.maxActivePoints, 'Too many active skill points.')
  return stats
}
export function upgradeCost(key:string,step:number) {
  check(own(H.skills,key) && whole(step) && step<H.skills[key].costs.length, 'Invalid skill or maximum level reached.')
  return [...H.skills[key].costs[step]]
}
function validateItems(items:unknown,capacity:number):asserts items is Potion[] {
  check(Array.isArray(items) && whole(capacity) && items.length<=capacity, 'Potion bag is full.')
  check(items.filter(x=>x==='phoenix').length<=1, 'Only one Phoenix can be equipped.')
  for (const key of items) check(own(cfg.potions,key), 'Unknown potion.')
}
export function loadoutCost(items:string[],capacity:number) {
  validateItems(items,capacity)
  return items.reduce((cost,key)=>add(cost,cfg.potions[key].cost),zero())
}
function stockAfterPacking(p:Player,items:unknown) {
  validateItems(items,hero(p.active,p.learned).capacity)
  const inventory={...p.inventory}
  for (const key of items) {
    check(inventory[key]>0, 'Craft more potions before equipping them.')
    inventory[key]--
  }
  return {inventory,items:[...items]}
}
export function reserve(p:Player):string[] {
  check(!p.reserved, 'The hero is in battle.')
  const packed=stockAfterPacking(p,p.items)
  p.inventory=packed.inventory
  p.reserved=packed.items
  return [...packed.items]
}
export function refund(p:Player,unused:string[]) {
  check(p.reserved, 'No potions reserved.')
  const remaining=[...p.reserved], inventory={...p.inventory}
  for (const key of unused) {
    const index=remaining.indexOf(key)
    check(index>=0, 'Potion was not reserved.')
    remaining.splice(index,1)
    inventory[key]++
  }
  p.inventory=inventory
  const available={...inventory}
  p.items=p.items.filter(key=>available[key]-- > 0)
  delete p.reserved
}

// The caller credits production to the transaction time first. Validate the complete
// change before writing anything, including changes to priority, items or counters.
export function manage(p:Player,d:Daily,cmd:Record<string,unknown>,types:Record<string,string>) {
  switch (cmd.action) {
    case 'upgrade': {
      const key=cmd.skill
      check(!p.reserved, 'The hero is in battle.')
      check(own(H.skills,key), 'Unknown skill.')
      const step=p.learned[key]??0
      check(cmd.from===undefined || cmd.from===step, 'The skill level changed. Check the new price.')
      p.wallet=spend(p.wallet,upgradeCost(key,step))
      p.learned[key]=step+1
      if ((p.active[key]??0)===step && usedPoints(p.active)<H.maxActivePoints) p.active[key]=step+1
      return
    }
    case 'equip': {
      check(!p.reserved, 'The hero is in battle.')
      validatePoints(cmd.active)
      const stats=hero(cmd.active,p.learned)
      check(stats.capacity>=p.items.length, 'Remove excess potions before shrinking the bag.')
      p.active={...cmd.active}
      return
    }
    case 'trade': {
      check(typeof cmd.unit==='string' && typeof cmd.buy==='boolean', 'Invalid trade.')
      p.wallet=trade(p.wallet,cmd.unit,cmd.buy,d.tradesUsed)
      d.tradesUsed++
      return
    }
    case 'craft': {
      const key=cmd.potion
      check(own(cfg.potions,key), 'Unknown potion.')
      p.wallet=spend(p.wallet,cfg.potions[key].cost)
      p.inventory[key]=(p.inventory[key]??0)+1
      return
    }
    case 'loadout': {
      check(!p.reserved, 'The hero is in battle.')
      p.items=stockAfterPacking(p,cmd.items).items
      return
    }
    case 'priority': {
      const order=cmd.order, owned=new Set(p.order)
      check(Array.isArray(order) && order.length===owned.size && new Set(order).size===owned.size &&
        order.every(id=>typeof id==='string' && owned.has(id)), 'Choose each of your lands once.')
      p.rate100=rate100(order.map(id=>types[id]))
      p.order=[...order]
      return
    }
    default: throw new Error('Unknown castle action.')
  }
}

// Continuous light attacks and a fixed dodge cadence, used only for balance checks.
export function benchmark(points:Points,enemy:{ehp:number},period=5) {
  const s=hero(points), seconds=R.seconds, dodges=Math.floor(seconds/period)
  const available=(seconds-C.dodgeSeconds*dodges)*s.speed/C.lightSeconds
  const affordable=(s.stamina+s.regen*seconds-C.dodgeCost*dodges)/C.lightCost
  const hits=Math.max(0,Math.floor(Math.min(available,affordable)))
  const dps=hits/seconds*s.damage*(1+s.crit*(C.critMultiplier-1))
  return {hits,dps,clearSeconds:enemy.ehp/dps,heroEhp:s.hp/(1-s.armor)}
}
