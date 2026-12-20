import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buttons as B, createBattle,trainingSetup,tick,replay,idle,verifyBattle,maxTicks,countTicks,touchesBlade,range} from '../src/season/battle.ts'
import {forceAttack} from '../src/season/stagEnemies.ts'
import {scriptedBattle} from './season-battle-script.mjs'

const near=(v,w)=>assert.ok(Math.abs(v-w)<.001,v+' != '+w)
function game(mode='dummy',range=1.8){
  const setup=trainingSetup(mode==='dummy'?'parry':mode)
  setup.mode=mode
  setup.hero.crit=setup.hero.regen=0
  const s=createBattle(setup)
  if(mode==='dummy')s.foes[0].y=s.player.y-range
  return s
}
function at(s,ms,key=0,x=0,y=0,ax=0,ay=0,slot=0){
  assert(ms>=s.ticks*10)
  while(s.ticks*10<ms&&!s.outcome)tick(s,idle())
  tick(s,[1,x,y,ax,ay,key,slot])
}
function hold(s,ms,key,x=0,y=0){
  for(let i=0;i<ms/10;i++)tick(s,[1,x,y,0,0,key,0])
}
test('Duel and its targets share faster movement while diagonal speed stays normalized',()=>{
  for(const [mode,fast,walk,sprint] of [['targets',false,5.2,6.75],['targets',true,6.2,8],['duel',true,6.2,8]]){
    for(const [key,expected] of [[0,walk],[B.sprint,sprint]]){
      const s=createBattle(trainingSetup(mode,fast))
      s.player={x:0,y:6}
      const from={...s.player}
      hold(s,500,key,100,-100)
      near(range(from,s.player),expected*.5)
    }
  }
})
test('Longer dodge only in the duel and quick targets, with unchanged travel and recovery durations',()=>{
  for(const [mode,fast,distance] of [['targets',false,2.6],['full',true,2.6],['targets',true,3.4],['duel',true,3.4]]){
    const s=createBattle(trainingSetup(mode,fast))
    s.player={x:0,y:6}
    const from={...s.player}
    hold(s,400,B.dodge,100,0)
    near(range(from,s.player),distance)
    assert.equal(s.action.end,500)
    hold(s,100,0)
    near(range(from,s.player),distance)
    tick(s,idle())
    assert.equal(s.action,null)
  }
})
test('Melee checks the side, arc and rounded corner of the actual sword sector',()=>{
  const origin={x:0,y:0},aim={x:1,y:0}
  const contact=(x,y)=>touchesBlade(origin,aim,2,90,{hp:1,x,y,radius:.45})
  assert(contact(2.45,0))
  assert(!contact(2.451,0))
  assert(contact(.8,1.4))
  assert(!contact(.8,1.5))
  assert(contact(Math.SQRT2,Math.SQRT2+.44))
  assert(!contact(Math.SQRT2,Math.SQRT2+.5))
  assert(!contact(-1,0))
  const s=game('dummy',2.95)
  at(s,0,B.light);at(s,140);near(s.foes[0].hp,291)
  const miss=game('dummy',2.96)
  at(miss,0,B.light);at(miss,140);near(miss.foes[0].hp,300)
})
test('Targets remain fixed, have collision, never attack, respawn, and have no deadline',()=>{
  for(const fast of [false,true]){
    const s=createBattle(trainingSetup('targets',fast))
    const locations=()=>s.foes.map(({x,y})=>[x,y])
    const start=locations()
    const guard=s.foes.find(e=>e.role==='sword')
    s.player={x:guard.x,y:guard.y+1.9}
    s.setup.hero.crit=0
    s.combo=2;s.comboUntil=1000
    at(s,0,B.light);at(s,250)
    assert(guard.hp>0&&guard.hp<guard.max)
    assert.deepEqual(locations(),start)
    at(s,1100,B.heavy);at(s,1550)
    assert.equal(guard.hp,0)
    at(s,3100)
    assert.equal(guard.hp,guard.max)
    hold(s,1500,0,0,-100)
    near(range(guard,s.player),guard.radius+.45)
    at(s,124000)
    assert.equal(s.outcome,null)
    assert.equal(s.time,124000)
    assert.equal(s.hp,s.setup.hero.hp)
    assert.deepEqual(locations(),start)
    assert(s.foes.every(e=>!e.windup))
    assert.equal(s.arrows.length,0)
  }
})
test('T01 · three timed swings have separate contacts and no bonus on third',()=>{
  const s=game(),hits=[]
  s.effect=e=>{if(e.kind==='hit')hits.push(s.time)}
  for(const t of [0,1000,2000])at(s,t,B.light)
  at(s,2300)
  assert.deepEqual(hits,[130,1150,2210])
  near(s.foes[0].hp,273);near(s.stamina,70)
})
test('T02 · buffer, replacement, release, blur and holding a button',()=>{
  for(const ms of [870,880,890]){
    const s=game()
    at(s,0,B.light);at(s,ms,B.light);at(s,1000)
    assert.equal(s.stamina,ms===870?90:80)
  }
  const s=game()
  at(s,0,B.light);at(s,220,B.block);at(s,270)
  assert(!s.blocking&&s.parryEnd===0)
  at(s,890,B.light);at(s,940,B.heavy);at(s,1000)
  assert.equal(s.action.kind,'heavy')
  at(s,2550,B.light);at(s,2560,B.reset);at(s,2650)
  assert(!s.action)
  hold(s,3000,B.light)
  assert.equal(s.stamina,55)
})
test('T03 · committed heavy attack, insufficient stamina, haste and whiff',()=>{
  const s=game();at(s,0,B.heavy);at(s,100,0,0,0,0,100);at(s,420)
  near(s.foes[0].hp,280.2);near(s.stamina,75)
  const poor=game();poor.stamina=24;at(poor,0,B.heavy)
  assert(!poor.action);near(poor.stamina,24)
  const fast=game();fast.setup.hero.speed=1.2;at(fast,0,B.light,0,0,0,100)
  assert.equal(fast.action.impact,110);at(fast,110);near(fast.foes[0].hp,300)
})
test('T04 · sweep, early hold, facing and 80% chip reduction',()=>{
  for(const [q,back,hp,sp] of [[0,0,88,100],[B.block,0,97.6,85],[B.block,100,88,100]]){
    const s=game('parry')
    at(s,800,q,0,0,0,back);hold(s,380,q)
    near(s.hp,hp);near(s.stamina,sp)
  }
})
test('T05 · a tap parries, reservation in the last 10ms guarantees one paid hit',()=>{
  const s=game('parry');s.stamina=60
  at(s,1010,B.block);at(s,1180)
  near(s.hp,100);near(s.stamina,75)
  assert.equal(s.foes[0].openUntil,2380)
  s.attackReady=2990
  at(s,2370,B.heavy);assert.equal(s.action.kind,'counter')
  at(s,2550);near(s.foes[0].hp,280.2);near(s.stamina,50)
  assert.equal(s.stats.counters,1)
})
test('T05 · canceling a counter cannot spend an opening twice',()=>{
  const s=game('parry')
  at(s,1080,B.block);at(s,1190,B.heavy);at(s,1690,B.block)
  at(s,1910,B.heavy);at(s,2210)
  assert.equal(s.stats.counters,1);near(s.foes[0].hp,280.2)
})
test('T06 · half-open 180ms parry, 450ms rearm and cooldown after defensive cancel',()=>{
  for(const [sp,hp] of [[100,97.6],[14,88]]){
    const s=game('parry');s.stamina=sp
    at(s,1000,B.block);hold(s,180,B.block)
    near(s.hp,hp);assert.equal(s.stats.parries,0)
  }
  const s=game();at(s,0,B.light);at(s,270,B.block);at(s,300,B.light)
  assert.equal(s.attackReady,1000)
  at(s,700,B.block);assert.equal(s.parryReady,720)
  at(s,730,B.block);assert.equal(s.parryReady,1180)
})
test('T07 · threatened roll refunds once, next physical swing gets 30% once',()=>{
  const s=game();forceAttack(s,s.foes[0],'sweep')
  at(s,1080,B.dodge,0,-100);at(s,1180)
  near(s.stamina,90);near(s.hp,100)
  at(s,1580,B.heavy,0,0,0,100);at(s,2000)
  near(s.stamina,65);near(s.foes[0].hp,274.26)
  at(s,3230,B.heavy);at(s,3650);near(s.foes[0].hp,254.46)
})
test('T10 · an empty roll and identical slam at 340 / 350 ms',()=>{
  const empty=game();at(empty,0,B.dodge);at(empty,500)
  near(empty.stamina,80);assert(!empty.perfectEnd);near(empty.player.y,7.85)
  for(const ms of [340,350]){
    const s=game();forceAttack(s,s.foes[0],'slam')
    at(s,1350-ms,B.dodge,0,-100);at(s,1350)
    near(s.hp,ms===340?100:84)
  }
})
test('T11 · shield is not a hit, Heavy then Light breaks through',()=>{
  const s=game(),e=s.foes[0],events=[]
  Object.assign(e,{role:'shield',hp:25,max:25,armor:0})
  s.effect=e=>events.push(e.kind)
  at(s,0,B.light);at(s,130)
  assert.equal(e.hp,25);assert(events.includes('shield')&&!events.includes('hit'))
  at(s,1000,B.heavy);at(s,1420);near(e.hp,3)
  at(s,2650,B.light);at(s,2780);near(e.hp,0)
})
test('T15 · surviving guards, simultaneous death, Phoenix and final tick',()=>{
  const s=game('full');s.setup.mode='dummy'
  s.foes[0].hp=0;at(s,0);assert(!s.outcome)
  for(const e of s.foes)e.hp=0
  at(s,10);assert.equal(s.outcome,'win')
  for(const phoenix of [true,false]){
    const r=game();r.hp=12;r.foes[0].hp=9
    if(phoenix)r.bag=['phoenix']
    forceAttack(r,r.foes[0],'sweep')
    at(r,1050,B.light);at(r,1180)
    assert.equal(r.outcome,phoenix?'win':'loss');assert.equal(r.hp,phoenix?30:0)
    const snapshot=structuredClone(r)
    tick(r,idle());assert.deepEqual(r,snapshot)
  }
  const last=game();last.foes[0].hp=9
  at(last,119870,B.light);at(last,119990)
  assert.equal(last.time,120000);assert.equal(last.outcome,'win')
  assert.equal(replay(game(),[idle(maxTicks)]).outcome,'loss')
})
test('T16 · full victory, repeatable timeline across 30, 60, 144 fps and checkpoint recovery',()=>{
  const setup=trainingSetup('full'),fixture=structuredClone(setup)
  const trace=scriptedBattle(setup)
  const ref=verifyBattle(setup,trace)
  assert.equal(ref.outcome,'win');assert(ref.stats.parries&&ref.stats.counters)
  let baseline
  for(const fps of [30,60,144]){
    const s=createBattle(setup),events=[]
    s.effect=e=>events.push([s.time,e.kind,e.amount,e.source,e.target])
    let frame=1,i=0,n=0
    while(!s.outcome&&s.ticks<maxTicks){
      while(!s.outcome&&s.ticks<Math.floor(frame*100/fps)){
        tick(s,trace[i]);if(++n===trace[i][0]){i++;n=0}
      }
      frame++
    }
    const actual=[s.hp,s.stamina,s.time,s.stats,s.outcome,events]
    baseline??=actual;assert.deepEqual(actual,baseline)
    assert.deepEqual(s.stats,ref.stats)
  }
  const half=Math.floor(trace.length/2)
  const resumed=replay(replay(createBattle(setup),trace.slice(0,half)),trace.slice(half))
  assert.deepEqual(resumed.stats,ref.stats);assert.deepEqual(setup,fixture)
  assert.equal(verifyBattle(setup,[idle(maxTicks)]).outcome,'loss')
})
test('T17 · sprint, exhaustion latch, locked spell and full-health item',()=>{
  const s=game();hold(s,2000,B.sprint,100);near(s.stamina,80)
  at(s,2000,B.spell);at(s,2010,0,0,0,0,0,1)
  assert(!s.action&&!s.spellReady&&!s.potionReady);assert.equal(s.bag[0],'health')
  s.stamina=.1;s.setup.hero.regen=10;hold(s,1000,B.sprint,100)
  assert(s.exhausted&&!s.sprint);hold(s,10,0);hold(s,10,B.sprint,100);assert(s.sprint)
})
test('armor-free spell, finite poison, shield, rage, health and shared item cooldown',()=>{
  const s=game();s.setup.hero.spell=40
  at(s,0,B.spell);at(s,590);near(s.foes[0].hp,300)
  at(s,600);near(s.foes[0].hp,260);near(s.stamina,60);assert.equal(s.spellReady,12000)
  s.bag=['poison','health','rage','shield'];s.hp=50
  at(s,610,0,0,0,0,0,1);at(s,620,B.light);at(s,750)
  at(s,800,0,0,0,0,0,2);assert.equal(s.hp,50)
  at(s,5610,0,0,0,0,0,2);assert.equal(s.hp,90)
  at(s,21000);near(s.foes[0].hp,211)
  at(s,21010,0,0,0,0,0,3);at(s,21020,B.light);at(s,21150);near(s.foes[0].hp,199.75)
  at(s,26010,0,0,0,0,0,4);s.setup.hero.armor=.1
  forceAttack(s,s.foes[0],'sweep');at(s,27190);near(s.hp,90-12*.9*.7)
})
test('reject invalid frame size, axes, duration, masks and slots. PvE scales all actors',()=>{
  for(const frame of [[1],[0,0,0,0,0,0,0],idle(maxTicks+1),[1,101,0,0,0,0,0],[1,0,0,0,0,65,0],[1,0,0,0,0,0,5],[1,.1,0,0,0,0,0]])
    assert.throws(()=>countTicks([frame]),/BATTLE_INPUT/)
  const setup=trainingSetup('full');setup.pve=true;setup.enemy.elites=2
  assert.deepEqual(createBattle(setup).foes.map(e=>e.hp),[180,15,15,15,15,30,30])
})
