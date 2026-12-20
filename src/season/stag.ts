import { cfg } from './economy.ts'
import config from './stag.json' with {type:'json'}
import type { Arrow } from './stagEnemies.ts'

export const stag=config, stepMs=config.stepMs, hz=1000/stepMs, maxTicks=config.limitMs/stepMs
export const buttons={light:1,heavy:2,dodge:4,block:8,sprint:16,spell:32,reset:64}
// The optional first-drag correction is part of the King's Duel input format.
export const duelSteer=128,duelSteerMs=70
export const melee=[
  {hit:130,cancel:270,radius:2.15,angle:100},
  {hit:150,cancel:300,radius:2.15,angle:110},
  {hit:210,cancel:410,radius:2.35,angle:130},
  {hit:420,cancel:690,radius:2.65,angle:85},
  {hit:config.combat.counterContactMs,cancel:500,radius:3,angle:160}
]
export type Point={x:number,y:number}
export type Role='king'|'shield'|'sword'|'spear'|'bow'
export type Attack='sweep'|'charge'|'slam'|'combo'|'roar'|'shield'|'sword'|'spear'|'bow'|'signal'
export type Drill='parry'|'charge'|'full'|'targets'|'duel'
export type Setup={
  hero:Record<string,number>,enemy:Record<string,number>,items:string[],seed:number,pve:boolean,
  quick?:boolean,mode?:Drill|'practice'|'raid'|'dummy'
}
// Combat mechanics are independent of the objective, pause and settlement rules.
export const isRaid=(s:Setup)=>s.mode==='raid'||s.mode==='practice'
export const usesKingCombat=(s:Setup)=>s.mode==='duel'||isRaid(s)
export const usesDuelControls=(s:Setup)=>usesKingCombat(s)||s.mode==='targets'&&!!s.quick
// Optional local A/B test. Both variants use the same world, encounters and clock.
// Quick light swings distribute normal sword damage across a three-beat chain.
export const quick={
  stamina:120,regen:15,
  combat:{...stag.combat,inputBufferMs:210,lightCost:0,heavyCost:20,rollCost:16,
    blockCost:10,sprintPerSec:8,heavyMultiplier:1.9},
  attacks:[
    {hit:120,cycle:480,radius:2.45,angle:112,power:.55,step:.27},
    {hit:140,cycle:510,radius:2.55,angle:124,power:.65,step:.28},
    {hit:190,cycle:680,radius:2.75,angle:138,power:1,step:.43},
    {hit:320,cycle:1120,radius:2.85,angle:100,power:1.9,step:.58},
    {hit:140,cycle:680,radius:3,angle:160,power:2.2,step:0}
  ],
}
// Timings in ms from each press to contact and to the next legal strike.
// The finisher keeps a longer recovery. Heavy and counter retain Quick timing.
export const duelAttacks=[
  {...quick.attacks[0],hit:100,cycle:400},
  {...quick.attacks[1],hit:120,cycle:420},
  {...quick.attacks[2],hit:160,cycle:600},
  ...quick.attacks.slice(3),
]
export const combatFor=(setup:Setup)=>setup.quick?quick.combat:stag.combat
// Keep the duel's starting stamina budget and add every equipped upgrade.
export function raidStat(key:string,value:number){
  if(key==='stamina'||key==='regen')return value+quick[key]-cfg.hero.skills[key].values[0]
  return value
}
export function raidSetup(mode:'raid'|'practice',loadout:Pick<Setup,'hero'|'enemy'|'items'|'seed'|'pve'>):Setup {
  const {hero,enemy,items,seed,pve}=loadout
  return {mode,quick:true,seed,pve,enemy:{...enemy},items:[...items],
    hero:{...hero,stamina:raidStat('stamina',hero.stamina),regen:raidStat('regen',hero.regen)}}
}
export const attackFor=(setup:Setup,stage:number)=>
  (usesDuelControls(setup)?duelAttacks:setup.quick?quick.attacks:melee)[stage-1]
export type Frame=number[]
export type Zone=Point & {
  kind:Attack,start:number,lock:number,impact:number,end:number,aim:Point,radius:number,half:number,
  width?:number,shape:'sector'|'circle'|'lane',index?:number,bashed?:boolean
}
export type Foe=Point & {
  id:number,counterSpent?:boolean,recovery?:number,role:Role,elite:boolean,hp:number,max:number,damage:number,armor:number,period:number,radius:number,
  prev:Point,face:Point,windup:Zone|null,openUntil:number,brokenUntil:number,poisonNext:number,poisonEnd:number,ready:number
}
export type Contact={source:Foe,kind:Attack,damage:number,dir:Point,victim?:Foe,hit:boolean,perfect:boolean}
export type Effect=Point & {
  kind:'tell'|'impact'|'wall'|'roar'|'shot'|'trample'|'swing'|'strike'|'spell'|'hit'|'critical'|'poison'|'death'|'hurt'|'block'|'bash'|'burst'|'revive'|'potion'|'roll'|'parry'|'evade'|'counter'|'break'|'shield'|'miss'|'cost'|'phase',
  amount?:number,label?:string,zone?:Zone,origin?:Point,heavy?:boolean,empowered?:boolean,
  attack?:Attack,source?:number,target?:number,direction?:Point,stage?:number
}
export type BattleStats={parries:number,bashes?:number,evades:number,counters:number,dealt:number,taken:number,trampled:number,duration:number,timedOut?:boolean,used:string[],cause:string}
export type Action={kind:'light'|'heavy'|'counter'|'spell'|'dodge',start:number,impact:number,end:number,cancel:number,direction:Point,origin:Point,stage:number,target?:number,rewarded?:boolean,step?:number,steered?:boolean}
export type Battle={
  duelMove?:Point,
  bash?:{start:number,ready:number,direction:Point},
  lastDamage?:number,lastImpact?:number,feedback?:string,setup:Setup,ticks:number,time:number,outcome:'win'|'loss'|null,rng:number,
  player:Point,prev:Point,face:Point,hp:number,stamina:number,sprint:boolean,blocking:boolean,exhausted:boolean,
  action:Action|null,held:number,slot:number,queue:{key:number,until:number,slot:number,direction?:Point,pressedAt?:number}|null,
  attackReady:number,parryEnd:number,parryReady:number,perfectEnd:number,combo:number,comboUntil:number,
  stats:BattleStats,phase:1|2,spellReady:number,potionReady:number,bag:(string|null)[],
  rageEnd:number,shieldEnd:number,poisonEnd:number,
  foes:Foe[],arrows:Arrow[],guardReady:number,roarEnd:number,effect?:(event:Effect)=>void
}
export const range=(a:Point,b:Point)=>Math.sqrt((a.x-b.x)**2+(a.y-b.y)**2)
export const unit=(x:number,y:number)=>{const r=Math.sqrt(x*x+y*y)||1;return {x:x/r,y:y/r}}
export const toward=(a:Point,b:Point)=>unit(b.x-a.x,b.y-a.y)
export const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y
export function travel(p:Point,dir:Point,d:number){p.x+=d*dir.x;p.y+=d*dir.y;return p}

// Reach, facing and timings independent of the hero's progression.
export const technique={
  comboGap:450,knockback:.9,guardAngle:160,shieldAngle:120,breakMs:2000,
  spellRadius:7,spellAngle:30,rollTravel:400,rollDistance:2.6,
  blockMove:.5,windupMove:.4,recoveryMove:.75,counterStop:1.6,counterMps:3.5,
  heroStart:5.25,kingStart:-3.45,parryDistance:2.3,
  targets:[[-3.8,-2.6],[3.8,-2.6],[-3.8,2.7],[3.8,2.7]],targetResetMs:1500,
  formation:[[-2.3,1.6],[4.2,.1],[-5.1,-1.1],[3.7,-4.6],[-3.4,-5],[5.9,-2.9],[-6.5,2.6],[6.3,3.5]],
}
// Closest point of a finite sword sector to a circular body. Outside the
// angle the nearest point lies on a side segment, possibly at its very tip.
// Expanding the angle and radius independently would hit past those corners.
export function touchesBlade(origin:Point,aim:Point,reach:number,degrees:number,foe:Foe){
  const x=foe.x-origin.x,y=foe.y-origin.y
  const d2=x*x+y*y
  if(foe.hp<=0 || d2>(reach+foe.radius)**2+1e-9)return false
  const forward=x*aim.x+y*aim.y,half=degrees*Math.PI/360,c=Math.cos(half)
  if(forward>=Math.sqrt(d2)*c)return true
  const side=Math.abs(y*aim.x-x*aim.y)
  const along=forward*c+side*Math.sin(half)
  const nearest=Math.max(0,Math.min(reach,along))
  return d2+nearest*(nearest-2*along)<=foe.radius**2+1e-9
}
// Fast seasonal defenders close the gap faster. The minimum interval between
// tells remains intact even for a fully upgraded engagement card.
export const pursuit=(seconds:number)=>Math.max(1,stag.boss.minPatternIntervalMs/(seconds*1000))

// Combat distances are in metres. Angles here are full widths in degrees.
export const opposition = {
  guardSpeed:2.8, formationGap:350, firstCharge:8000, chargeRange:4,
  chargeSpeed:15, chargeDamage:25, arrowSpeed:8, bowMin:4, bowMax:8, buffMs:6000,
  turnLimit:35, shieldTurnPerSec:125, retreatMs:1450, kingStop:2.3,
  signalPeriod:cfg.defense.base.spellSeconds*1000,
}
type Pattern = {
  hits:number[], angles:number[], lead:number, radius:number, recovery:number, cooldown:number,
  width?:number, shape?:Zone['shape']
}
export const patterns:Record<Attack,Pattern> = {
  sweep:  {hits:[1180],angles:[110],lead:180,radius:2.8,recovery:650,cooldown:0},
  charge: {hits:[1150],angles:[],lead:90,radius:0,recovery:0,cooldown:12000,shape:'lane'},
  slam:   {hits:[1350],angles:[],lead:1350,radius:3.4,recovery:950,cooldown:8000,shape:'circle'},
  combo:  {hits:[900,1620,2520],angles:[85,100,130],lead:180,radius:2.8,recovery:1000,cooldown:9000},
  roar:   {hits:[1800],angles:[],lead:1800,radius:0,recovery:700,cooldown:16000,shape:'circle'},
  shield: {hits:[850],angles:[90],lead:180,radius:1.9,recovery:350,cooldown:0},
  sword:  {hits:[650],angles:[100],lead:180,radius:2,recovery:350,cooldown:0},
  spear:  {hits:[900],angles:[],lead:300,radius:3.6,width:.9,recovery:350,cooldown:0,shape:'lane'},
  bow:    {hits:[1000],angles:[],lead:180,radius:0,recovery:350,cooldown:0,shape:'lane'},
  signal: {hits:[800],angles:[],lead:800,radius:2.3,recovery:350,cooldown:opposition.signalPeriod,shape:'circle'},
}
