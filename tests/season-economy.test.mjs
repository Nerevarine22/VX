import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  cfg, validateBalance, zero, daily, weight, rate100, accrue, accrueBy, settlementCost, trade,
  epoch, epochStart, epochKey, newPlayer, newDay, hero, manage,
  reserve, refund, loadoutCost, canPay, sub,
} from '../src/season/economy.ts'
import {
  defenders, validateSlots, defaultSlots, MockMetricsProvider,
  mockDefense, publishDefense, engagementRate,
} from '../src/season/metrics.ts'

const {economy:E}=cfg
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const make=(plots=E.starter)=>newPlayer(plots.map((_,i)=>String(i)),plots,0)
const eq=assert.deepEqual

test('versioned configuration matches Raid Economy Kit 0.1.0 and validates before use',()=>{
  eq(digest(cfg),'90910cc6b81a99005f4a90fad195eb9083ed1addad8b10a051bcae3c9a2f03a0')
  for (const change of [
    c=>c.economy.bands.reverse(), c=>c.economy.start.pop(), c=>c.raid.feesGold.push(0),
    c=>c.hero.skills.armor.costs.pop(), c=>c.potions.health.cost[2]=-1, c=>c.defense.caps.likes=0,
    c=>c.combat.lightSeconds=0, c=>c.epochSeconds=0,
  ]) {
    const copy=structuredClone(cfg)
    change(copy)
    assert.throws(()=>validateBalance(copy))
  }
})

test('one-second clock boundaries and directional raid keys',()=>{
  const day=epoch(1797465600), midnight=epochStart(day)
  eq([epoch(midnight-1),epoch(midnight),epoch(midnight+1)],[day-1,day,day])
  eq(epochStart(day+cfg.seasonDays),midnight+28*86400)
  assert.notEqual(epochKey('s',day,0,1),epochKey('s',day,1,0))
  assert.notEqual(epochKey('s',day,0,1),epochKey('s',day+1,0,1))
})

test('castle income, production bands, ruins and landless recovery',()=>{
  eq(daily([]),E.castlePerDay)
  eq(daily(['ruin',...E.starter]),[100,40,20,40,5,0])
  eq([1,5,6,10,11,20,21,30,31,40,41].map(weight),[100,100,75,75,40,40,20,20,10,10,0])
  eq(daily(Array(6).fill('mine'))[0],387.5)
  eq(daily(Array(40).fill('mine')),daily(Array(44).fill('mine')))
  eq(settlementCost('mountain',1),[98,23,0,0,0,0])
  eq(settlementCost('plain',2,true),[25,5,0,0,0,0])
  assert(canPay(accrueBy(zero(),zero(),[],21600).wallet,E.rescueCost))
  assert(!canPay(accrueBy(zero(),zero(),[],21599).wallet,E.rescueCost))
  assert.throws(()=>settlementCost('forest',1,true))
  assert.throws(()=>settlementCost('mountain',2))
  assert.throws(()=>rate100(['castle']))
})

test('integer carry survives 1,000+ short updates and midnight without extra credit',()=>{
  const plots=Array(10).fill('mine'), p=make(plots)
  for (let now=71;now<86400;now+=71) accrue(p,now)
  accrue(p,86400)
  accrue(p,86400)
  eq({wallet:p.wallet,carry:p.carry},accrueBy(E.start,zero(),plots,86400))
  eq(p.wallet[0],637)
  accrue(p,2*86400)
  eq(p.wallet[0],1175)
  eq(p.carry,zero())
  assert.throws(()=>accrue(p,p.lastSec-1))
  assert.throws(()=>accrue(p,Number.MAX_SAFE_INTEGER))
  assert.throws(()=>accrue(p,p.lastSec+0.5))
})

test('both owners earn exactly half a mine on a noon transfer',()=>{
  for (const initial of [[],['mine']]) {
    const p=make(initial)
    accrue(p,43200)
    p.rate100=rate100(initial.length?[]:['mine'])
    accrue(p,86400)
    eq(p.wallet[0],225)
  }
})

test('priority changes prospective production and requires a permutation',()=>{
  const plots=['plain','forest','forest','ruin','forest','forest','mine']
  const p=make(plots), types={...plots}
  accrue(p,43200)
  eq(p.rate100[0],13750)
  const order=[...p.order].reverse()
  manage(p,newDay(),{action:'priority',order},types)
  eq(p.rate100[0],15000)
  accrue(p,86400)
  eq(p.wallet[0],243)
  for (const bad of [null,['0'],[...order.slice(1),'4'],[...order.slice(1),'foreign']]) {
    assert.throws(()=>manage(p,newDay(),{action:'priority',order:bad},types))
    eq(p.order,order)
  }
})

test('market buy and sell share a two-trade quota and cannot generate gold',()=>{
  const p=make(), d=newDay()
  for (const unit of E.units.slice(1)) eq(trade(trade(p.wallet,unit,true,0),unit,false,1),[50,30,10,20,10,0])
  for (const buy of [true,false]) manage(p,d,{action:'trade',unit:'iron',buy},{})
  eq(p.wallet,[50,30,10,20,10,0])
  eq(d.tradesUsed,2)
  assert.throws(()=>manage(p,d,{action:'trade',unit:'iron',buy:false},{}))
  assert.throws(()=>trade(p.wallet,'gold',false,0))
})

test('unlock sequentially, equip at most 16 steps and keep learned skills',()=>{
  const p=make(), d=newDay()
  for (const skill of ['damage','stamina']) manage(p,d,{action:'upgrade',skill,from:0},{})
  eq(p.wallet,[0,30,0,0,10,0])
  eq(hero(p.active,p.learned).damage,12)
  p.wallet=p.wallet.map(()=>100000)
  for (const [skill,s] of Object.entries(cfg.hero.skills)) {
    for (let from=p.learned[skill]??0;from<s.costs.length;from++) {
      manage(p,d,{action:'upgrade',skill,from},{})
    }
    assert.throws(()=>manage(p,d,{action:'upgrade',skill},{}))
  }
  eq(Object.values(p.active).reduce((a,b)=>a+b),16)
  const active={damage:4,armor:4,spell:4,hp:4}
  manage(p,d,{action:'equip',active},{})
  eq(hero(p.active,p.learned).spell,75)
  eq(p.learned.capacity,3)
  assert.throws(()=>hero({...active,speed:1},p.learned))
  assert.throws(()=>hero({damage:2},{damage:1}))
  assert.throws(()=>hero({damage:null}))
})

test('invalid actions and insufficient funds leave both records intact',()=>{
  const p=make(), d=newDay()
  for (const cmd of [
    {action:'upgrade',skill:'spell'}, {action:'upgrade',skill:'hp',from:1}, {action:'upgrade',skill:'constructor'},
    {action:'craft',potion:'phoenix'}, {action:'craft',potion:'__proto__'}, {action:'trade',unit:'iron',buy:'yes'},
    {action:'equip',active:{damage:1}}, {action:'equip',active:{damage:NaN}}, {action:'equip',active:[]},
    {action:'equip',active:JSON.parse('{"__proto__":1}')}, {action:'loadout',items:['health']},
  ]) {
    assert.throws(()=>manage(p,d,cmd,{}))
    eq(p,make())
    eq(d,newDay())
  }
})

test('six recipes, bag limits, reserved stock, unused returns and cancellation',()=>{
  const p=make(), d=newDay()
  const act=cmd=>manage(p,d,cmd,{})
  p.wallet=p.wallet.map(()=>1000)
  for (let from=0;from<3;from++) act({action:'upgrade',skill:'capacity',from})
  const recipes=[...Object.keys(cfg.potions),'health']
  const initial=[...p.wallet]
  for (const potion of recipes) act({action:'craft',potion})
  eq(p.wallet,sub(initial,loadoutCost(recipes,recipes.length)))
  assert.throws(()=>loadoutCost(['phoenix','phoenix'],2))
  assert.throws(()=>loadoutCost(['rage','health'],1))
  assert.throws(()=>act({action:'loadout',items:['energy','energy']}))
  const items=['health','phoenix','rage','health']
  act({action:'loadout',items})
  assert.throws(()=>act({action:'equip',active:{capacity:1}}))
  const before=structuredClone(p)
  eq(reserve(p),items)
  eq(p.inventory.health,0)
  assert.throws(()=>reserve(p))
  assert.throws(()=>act({action:'loadout',items:[]}))
  assert.throws(()=>refund(p,['rage','rage']))
  refund(p,items)
  eq(p,before)
  assert.throws(()=>refund(p,items))
  reserve(p)
  refund(p,['health','rage'])
  eq(p.items,['health','rage'])
  eq(p.inventory.health,1)
  eq(p.inventory.phoenix,0)
})

test('local defense snapshots, one stale day, missing coverage, late data and real zeros',()=>{
  const provider=new MockMetricsProvider()
  const sample=provider.read(1,5)
  const first=publishDefense(6,defaultSlots,sample)
  eq(first.enemy.hp,300)
  sample.values.likes=-1
  eq(first.raw.likes,100)
  eq(publishDefense(6,defaultSlots,provider.read(2,5),first),first)
  const invalid=provider.read(2,6)
  invalid.values.views=-1
  const stale=publishDefense(7,defaultSlots,invalid,first)
  eq(stale.status,'stale')
  eq(stale.received.values.views,-1)
  eq(stale.enemy,first.enemy)
  const base=publishDefense(8,defaultSlots,null,stale)
  eq(base.status,'base')
  eq(base.enemy.ehp,290)
  eq(mockDefense(0,8).status,'fresh')
  eq(mockDefense(0,8).raw.views,0)
  eq(mockDefense(2,8).enemy.ehp,600)
  const partial=provider.read(2,6)
  eq(publishDefense(7,defaultSlots,{...partial,coverage:.5}).status,'base')
  delete partial.values.likes
  eq(publishDefense(7,defaultSlots,partial).status,'base')
  eq(publishDefense(7,['views','replies','reposts'],partial).status,'fresh')
})

test('ER derives from a single period, gates at 500 views and ignores untrusted ratios',()=>{
  const slots=['views','quotes','engagementRate']
  const sample=new MockMetricsProvider().read(2,5)
  sample.values={views:499,likes:9,replies:5,reposts:4,quotes:2,engagementRate:0.9}
  eq(engagementRate(sample.values),0)
  eq(publishDefense(6,slots,sample).enemy.swingSeconds,2.5)
  sample.values.views++
  eq(engagementRate(sample.values),.04)
  eq(publishDefense(6,slots,sample).enemy.swingSeconds,2)
  delete sample.values.reposts
  eq(publishDefense(6,slots,sample).status,'base')
  assert.throws(()=>defenders({likes:-1},defaultSlots))
  assert.throws(()=>validateSlots(['likes','likes','views']))
  assert.throws(()=>validateSlots(['likes','views','toString']))
})
