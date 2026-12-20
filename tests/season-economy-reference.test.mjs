import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  cfg, rate100, daily, accrue, settlementCost, newPlayer, newDay, upgradeCost, manage,
  benchmark, add, scale, canPay, sub,
} from '../src/season/economy.ts'
import { defenders, defaultSlots, metricKeys } from '../src/season/metrics.ts'

const {economy:E,defense:D}=cfg
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const make=plots=>newPlayer(plots.map((_,i)=>String(i)),plots,0)
const eq=assert.deepEqual

test('all 35 defense combinations and 15 benchmark encounters match kit results.json',()=>{
  const cases=[]
  for (const [i,a] of metricKeys.entries()) for (const [j,b] of metricKeys.entries()) {
    if (i>=j) continue
    for (const c of metricKeys.slice(j+1)) {
      const slots=[a,b,c]
      cases.push({slots,...defenders(D.caps,slots)})
    }
  }
  eq(cases.length,35)
  eq(digest(cases),'9843f6daed16d92f1c9320d46c74413fb1f478659c85fd712fc3d5ee1266ae12')
  const standard=cases.filter(c=>!c.slots.includes('smartFollowers'))
  eq(standard.length,20)
  eq(Math.max(...standard.map(c=>c.ehp)),600)
  eq(Math.max(...standard.map(c=>c.pressure)),19)
  const best=k=>cases.toSorted((a,b)=>b[k]-a[k])[0].slots
  const builds=[{}, {damage:2,stamina:1,regen:1,hp:1}, {damage:4,crit:4,speed:4,regen:4}]
  const encounters=[
    ['base',defaultSlots,{}],['mid',defaultSlots,{views:10000,likes:100,replies:25}],
    ['high',defaultSlots,D.caps],['maxEhp',best('ehp'),D.caps],['maxPressure',best('pressure'),D.caps],
  ].map(([name,slots,raw])=>{
    const stats=defenders(raw,slots)
    return {name,slots,raw,stats,benchmarks:builds.map(build=>benchmark(build,stats))}
  })
  eq(digest(encounters),'df4a7d91f7c07470f48444b114af7834670b95388a0684f58ae1d3287ab65343')
})

// Recreate the kit's fixed purchase queue through the live castle commands.
// Each SHA-256 covers the complete results.json scenario.timeline array, including
// all 28 wallet and carry vectors. Tests do not depend on the extracted archive.
const cycle=n=>Array.from({length:n},(_,i)=>['forest','mountain','plain','mine','herb'][i%5])
const plan=['damage','stamina','regen','hp','damage','armor','capacity','stamina','speed','damage','regen','hp','crit','capacity','damage','stamina']

test('production profiles and every one of the kit’s settlement quotes',()=>{
  const profiles=[0,3,5,10,20,40].map(n=>({n,perDay:daily(cycle(n))}))
  eq(digest(profiles),'16519e90a8243a87dc29c636365cbbd864a1a99421c4f83c4c1c8bf14e28ca09')
  const sellValue=v=>v.reduce((sum,amount,i)=>sum+(i?amount*E.sellGold/E.packSizes[i]:amount),0)
  const quotes=Object.keys(E.plots).map(type=>{
    const first=settlementCost(type,0), second=settlementCost(type,1)
    const value=sellValue(first), dailyValue=sellValue(E.plots[type].daily)
    return {type,first,second,value,dailyValue,proxyDays:dailyValue?value/dailyValue:null}
  })
  eq(digest(quotes),'bdacb832022d531682636ef24beab605ab65c773fa74f5699166284c76de4e2a')
})

function simulate(name,n,actions={},wins=2,saveHerbs=true) {
  let plots=cycle(n), points=0
  const p=make(plots), timeline=[],events=[],landLog=[]
  function train(day) {
    while (points<plan.length) {
      const skill=plan[points]
      if (!canPay(p.wallet,upgradeCost(skill,p.learned[skill]??0))) break
      manage(p,newDay(),{action:'upgrade',skill},{})
      points++
      events.push({day,key:skill,level:p.learned[skill]+1})
    }
  }
  train(0)
  for (let day=1;day<=cfg.seasonDays;day++) {
    if (actions[day]===0) plots=[]
    else for (const [used,plot] of (actions[day]??[]).entries()) {
      const cost=settlementCost(plot,used)
      assert(canPay(p.wallet,cost))
      p.wallet=sub(p.wallet,cost)
      plots.push(plot)
      landLog.push({day,kind:plot,cost})
    }
    p.rate100=rate100(plots)
    accrue(p,day*cfg.epochSeconds)
    p.wallet=add(p.wallet,scale(E.pveReward,wins))
    p.glory+=E.pveGlory*wins
    const saved=saveHerbs && plan.slice(points).includes('capacity') ? upgradeCost('capacity',p.learned.capacity??0)[4] : 0
    let made=0
    while (made<2 && p.wallet[4]>=saved+cfg.potions.health.cost[4]) {
      manage(p,newDay(),{action:'craft',potion:'health'},{})
      made++
    }
    train(day)
    timeline.push({day,lands:plots.length,points,wallet:p.wallet,carry:p.carry,glory:p.glory,made,skills:{...p.learned}})
  }
  const milestone=level=>events.find(event=>event.key==='damage' && event.level===level)?.day??null
  return {
    name,landLog,day7:timeline[6].points,day14:timeline[13].points,day28:timeline[27].points,
    damageIII:milestone(3),damageIV:milestone(4),damageV:milestone(5),
    finish:events[plan.length-1]?.day??null,events,timeline,
  }
}
const scenarios=[
  ['fixed-0',[0],'df872d5dd9438aeb972f68d1d50f28b8b5711c744ac996f02ea45e63eb3a2cd7'],
  ['fixed-3',[3],'22be2b1c9d5a874c4b4323be8a5d3fb65e1773499f3acac7bf6eac3d2a4efa23'],
  ['fixed-5',[5],'10da1e532e805534cd122a876f5de86163d7d99b73abd3cf3436d957f6d14ddf'],
  ['fixed-10',[10],'4bc2b99318f61d2e84984fcb3b03fbac1297c83a001c05b28c0b2ee3fcbc20ad'],
  ['fixed-20',[20],'ecfdbee92f607bf6c285e60b4e1c9dd4ca2df44ad23fc728403eae77b28890f2'],
  ['fixed-40',[40],'35efb3847e00573b3bc88474565216d5cd86d68624a8b8d9c218070e9a090ae4'],
  ['all-lost-on-8',[5,{8:0}],'00b52197090b735e049de4b5f2efdbcbce2eba26b5ed71dd4e5eb314fea55abf'],
  ['two-settlements',[3,{6:['mine'],7:['herb']}],'14f9f0098bb87369477ca3d5699efe1bbe6132f49fb7cf4128d7c9fa7edab57e'],
  ['castle-no-pve',[0,{},0],'6603cfde555fd82363e5d89b71fcfd2afbeeede32b791d5f14d9527ff3fb6f35'],
  ['no-reserve',[0,{},0,false],'0d2cedc0d8ba3376f03cb68bcac3f8187fecbe8fdfcc077edb69b6c241537734'],
  ['iron-first',[3,{4:['mountain'],6:['mine']}],'ddca148a7335677ad0b24223f8e2878d33f6da8dbc46d8578a817a4684687d4f'],
]
for (const [name,args,expected] of scenarios) {
  test('28-day reference timeline • '+name,()=>eq(digest(simulate(name,...args).timeline),expected))
}
test('complete kit scenarios including upgrades, settlement logs and milestones',()=>{
  const results=scenarios.map(([name,args])=>simulate(name,...args))
  eq(digest(results),'9d4a41cb56276822bd3cbfb3f3a3e9386709f69d285fdd83ab6d3b153f107fb7')
})
