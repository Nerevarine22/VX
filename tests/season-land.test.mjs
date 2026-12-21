import test from 'node:test'
import assert from 'node:assert/strict'
import { byId, worldCells, PITCH, initialCastles } from '../src/map.ts'
import { height, setLocations } from '../src/world/relief/land.ts'
import { scenery } from '../src/world/relief/scenery.ts'
import { cfg } from '../src/season/economy.ts'
import { castles, types, initialOwners, neighbors, reserve, bridges, canBuy,
  rescueOptions, stakes, validStakes, frontSettlements, raidNeighbors, raidPlan, validRaidPlan } from '../src/season/land.ts'

const start = () => ({owners:{...initialOwners},locks:{}})

test('each castle can raid both local rivals and new neighbors across passable edges',()=>{
  const l=start()
  for(const [a] of castles.entries()){
    const near=raidNeighbors(l,a)
    assert.equal(near.length,2)
    for(const b of near){
      assert.notEqual(a,b)
      const p=raidPlan(l,a,b)
      assert.deepEqual(p,stakes(l,a,b,1))
      assert(validRaidPlan(l,a,b,p))
    }
  }
  assert.equal(raidPlan(l,0,0),null)
  assert.equal(raidPlan(l,0,3),null)
  // An outside castle gains a border with the protected keep only.
  for(const n of neighbors('E7'))delete l.owners[n]
  l.owners.F7=3
  assert(raidNeighbors(l,0).includes(3))
  assert.deepEqual(raidPlan(l,0,3),{own:[],target:[]})
  l.owners.F7=0
  assert.equal(raidPlan(l,0,3),null)
})

test('fallback stakes are deterministic, symmetric, skip locks, and cannot be replaced with valuable inland tiles',()=>{
  const l=start()
  for(const id of ['C7','C6'])l.owners[id]=0
  const p=raidPlan(l,0,1)
  assert.deepEqual(p.target,['B8'])
  assert.deepEqual(raidPlan(l,1,0),{target:p.own,own:p.target})
  assert.equal(raidPlan(l,0,1,2),null)
  assert(!validRaidPlan(l,0,1,{...p,own:['F7']}))
  assert(!validRaidPlan(l,0,1,{...p,target:['B7']}))
  l.locks[p.own[0]]='battle'
  assert(!validRaidPlan(l,0,1,p))
  assert.equal(raidPlan(l,0,1).own.length,1)
  l.locks.B8='battle'
  assert.deepEqual(raidPlan(l,0,1),{own:[],target:[]})
})
const owned = (l,a) => Object.keys(l.owners).filter(id=>l.owners[id]===a)
const slots = castles.map((_,i)=>i)

test('the seasonal mask matches terrain, with dry neighbors and three bridge crossings', () => {
  assert.equal(worldCells.length,5040)
  assert.equal(Object.keys(types).length,5040)
  setLocations([])
  try {
    const dry = new Set(worldCells.filter(c=>height(c.x/PITCH,c.y/PITCH)>.07).map(c=>c.id))
    const crossings = new Set()
    for (const c of worldCells) {
      const expected = c.neighbors.filter(n=>{
        if (!dry.has(c.id) || !dry.has(n)) return false
        const v = byId[n]
        const passable = [.25,.5,.75].every(t=>
          height((c.x*(1-t)+v.x*t)/PITCH,(c.y*(1-t)+v.y*t)/PITCH)>.03)
        const edge = [c.id,n].sort().join('-')
        if (!passable && bridges.has(edge)) crossings.add(edge)
        return passable || bridges.has(edge)
      })
      assert.deepEqual(neighbors(c.id),expected,c.id)
      assert.equal(types[c.id]==='water',expected.length===0,c.id)
    }
    assert.deepEqual(crossings,new Set(['G6-H6','AP7-AQ8','AQ35-AR35']))
    setLocations(castles.map(c=>c.home))
    const spans = scenery().sites.filter(s=>s.kind==='bridge')
    for(const edge of crossings) {
      const [a,b]=edge.split('-').map(id=>byId[id])
      const x=(a.x+b.x)/2/PITCH,z=(a.y+b.y)/2/PITCH
      assert.ok(spans.some(s=>Math.hypot(s.x-x,s.z-z)<.65),edge)
    }
  } finally {
    setLocations(initialCastles.map(c=>c.home))
  }
  const open = new Set(['D6'])
  for (const id of open) for (const n of neighbors(id)) if (!reserve.has(n)&&types[n]!=='castle') open.add(n)
  assert.equal(open.size,3471)
  assert.ok(worldCells.every(({id})=>open.has(id)||reserve.has(id)||types[id]==='water'||types[id]==='castle'))
})

test('48 connected starts have a mine, a linking plain and two legal rivals at ×1 and ×2', () => {
  const l = start(), upgraded = start(), fronts = []
  assert.equal(castles.length,48)
  assert.equal(Object.keys(l.owners).length,192)
  assert.deepEqual(slots.slice(0,3).map(a=>owned(l,a)),[
    ['E7','D7','E6','F7'],['B7','C6','C7','B8'],['D4','D5','C5','C3'],
  ])
  for (const a of slots) {
    const {home} = castles[a], cells = owned(l,a)
    assert.deepEqual(cells.map(id=>types[id]),['castle',...cfg.economy.starter])
    assert.ok(cells.slice(1).every(id=>neighbors(home).includes(id)))
    const free = cells.flatMap(neighbors).filter(id=>canBuy(l,a,id,false))
    assert.ok(free.some(id=>types[id]==='mine'))
    assert.ok(new Set(free.map(id=>types[id])).size>=4)
    const link = free.find(id=>types[id]==='plain' &&
      neighbors(id).includes(cells[2]) && neighbors(id).includes(cells[3]))
    assert.ok(link && canBuy(upgraded,a,link,false))
    if (a===0) assert.equal(link,'F6')
    upgraded.owners[link]=a
    const rivals = slots.filter(b=>stakes(l,a,b,1))
    assert.equal(rivals.length,2)
    for (const b of rivals) {
      fronts.push([a,b])
      for (const k of [1,2]) {
        const p = stakes(l,a,b,k)
        assert.equal(p.own.length,k)
        assert.ok(validStakes(l,a,b,p))
      }
      assert.equal(stakes(l,a,b,3),null)
    }
  }
  assert.equal(fronts.length,96)
  for (const [a,b] of fronts) assert.ok(validStakes(upgraded,a,b,stakes(upgraded,a,b,3)))
})

test('two lost borders can be reopened by the suggested settlements, without staking the keep',()=>{
  const l=start()
  Object.assign(l.owners,{D7:1,E6:2,F8:0,G6:0})
  for(const [rival,plot] of [[1,'E8'],[2,'F6']]){
    assert.equal(stakes(l,0,rival,1),null)
    assert.deepEqual(frontSettlements(l,0,rival),[plot])
    assert.ok(canBuy(l,0,plot,false))
    assert.deepEqual(frontSettlements({...l,locks:{[plot]:'reserved'}},0,rival),[])
    const restored={...l,owners:{...l.owners,[plot]:0}}
    const parcel=stakes(restored,0,rival,1)
    assert.deepEqual(parcel.own,[plot])
    assert.ok(validStakes(restored,0,rival,parcel))
  }
  assert.deepEqual(frontSettlements(l,0,3),[])
})

test('stake preview and authorization agree on inland, duplicate, locked and forged selections', () => {
  const l = start()
  l.owners.F6=0
  l.owners.C8=1
  const parcel={own:['F6','D7','E6'],target:['C8','C6','C7']}
  assert.ok(validStakes(l,0,1,parcel))
  const result = stakes(l,0,1,3,{own:['F6'],target:['C8']})
  assert.ok(result.own.includes('F6') && result.target.includes('C8'))
  assert.ok(validStakes(l,0,1,result))
  for (const [own,target] of [
    [[],[]], [['D7'],['C7','C6']], [['E7'],['C7']], [['D7'],['B7']], [['D7'],['D7']],
    [['D7','D7'],['C7','C6']], [['D7','F7'],['C7','C6']], [['D7'],['D6']],
    [['F6'],['C8']], [['F0'],['C7']], [['__proto__'],['C7']], [['D7',null],['C7','C6']],
  ]) assert.equal(validStakes(l,0,1,{own,target}),false)
  assert.equal(validStakes(l,0,0,parcel),false)
  assert.equal(validStakes(l,0,1,null),false)
  for (const k of [0,1.5,4,NaN]) assert.equal(stakes(l,0,1,k),null)
  l.locks.D7='A'
  assert.equal(validStakes(l,0,1,parcel),false)
  assert.equal(stakes(l,0,1,1,{own:['D7']}),null)
  assert.ok(stakes(l,0,2,1))
  delete l.locks.D7
  l.locks.C7='B'
  assert.equal(validStakes(l,0,1,parcel),false)
})

test('settlement and stakes both honor water, bridges, protected keeps and locked approaches', () => {
  const l={owners:{E7:0,F4:0,G6:0},locks:{}}
  assert.ok(canBuy(l,0,'F6',false))
  for (const id of ['E7','B7','F3','G4','G5','G20','constructor']) assert.equal(canBuy(l,0,id,false),false)
  assert.ok(canBuy(l,0,'H6',false))
  l.locks.G6='A'
  assert.equal(canBuy(l,0,'H6',false),false)
  delete l.locks.G6
  l.owners.H6=1
  l.owners.G4=1
  l.owners.D7=1
  assert.equal(canBuy(l,0,'H6',false),false)
  assert.deepEqual(stakes(l,0,1,1),{own:['G6'],target:['H6']})
  delete l.owners.H6
  assert.equal(stakes(l,0,1,1),null)
})

test('rescue returns all nearest free plains and the coast covers the entire season', () => {
  assert.deepEqual(rescueOptions(start(),0),[])
  const l={owners:{E7:0,D7:1,E6:2},locks:{}}
  const nearest = rescueOptions(l,0)
  assert.ok(nearest.includes('F6') && nearest.includes('F7'))
  assert.ok(nearest.every(id=>neighbors('E7').includes(id) && canBuy(l,0,id,true)))
  assert.equal(canBuy(l,0,'D6',true),false)
  assert.equal(canBuy(l,0,'G6',true),false)
  const held = [...reserve][0]
  const approach = neighbors(held)[0]
  assert.equal(canBuy({owners:{[approach]:0},locks:{}},0,held,false),false)
  assert.equal(canBuy(l,0,held,true),false)
  for (const {id} of worldCells) if (!reserve.has(id) && types[id]==='plain') l.owners[id]=1
  assert.equal(reserve.size,castles.length*cfg.seasonDays)
  for (let i=0;i<reserve.size;i++) {
    const [option]=rescueOptions(l,0)
    assert.ok(reserve.has(option) && types[option]==='plain')
    assert.equal(l.owners[option],undefined)
    l.owners[option]=1
  }
  assert.deepEqual(rescueOptions(l,0),[])
  assert.equal(l.owners.E7,0)
})
