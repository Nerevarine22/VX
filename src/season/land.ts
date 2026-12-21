import { byId, worldCells } from '../map.ts'
import { roll } from '../world/atlas.ts'
import { cfg, type Plot } from './economy.ts'

export type Lands = { owners:Record<string,number>, locks:Record<string,string> }
export type Parcel = { own:string[], target:string[] }

// Freeze the season's riverbanks independently of the renderer and its moving
// castle terraces. The terrain tests regenerate this mask from ungraded heights.
const water = new Set(`E75 F76 F77 F78 F0 F1 F2 F3 AR3 AS4 AR5 AR6 AQ7 AP8 F9 F10 AP10 CT11 C11
D11 F11 A12 F12 AQ12 AQ14 AQ15 AQ16 X17 Y17 Z17 AA17 AB17 AQ17 W18 X18 Y18 Z18 AA18
AB18 AC18 AR18 W19 X19 Y19 Z19 AA19 AB19 AR19 BO19 X20 Y20 Z20 AA20 AB20 AT20 BN20 BO20
BP20 AT21 BN21 BO21 BP21 AU22 AP23 AT23 AN24 AO24 AP24 AQ24 AR24 AS24 AT24 AM25 AN25 AO25 AP25
AQ25 AR25 AS25 AT25 AN26 AO26 AP26 AQ26 AR26 AS26 AT26 AT27 AU28 BA28 BB28 BC28 BD28 AU29 AZ29
BD29 BE29 BF29 BG29 AU30 AW30 AY30 AT31 AU31 AS32 AT32 AR33 AR34 AR36 S38 T38 AQ38 R39 S39
T39 AP39 S40 T40 AP40 R41 S41 T41 AO41 R42 S42 T42 AP42 R43 S43 T43 AP43 S44 T44
AQ44 S45 AQ45 AQ46 AM47 AN47 AO47 AQ47 AM48 AN48 AO48 AP48 AQ48 AL49 AM49 AN49 AO49 AQ49 AL50
AM50 AN50 AO50 AP50 AS50 AL51 AM51 AN51 AO51 AS51 AM52 AN52 AO52 AP52 AT52 AM53 AN53 AO53 AT53
AU54 AT55 AT56 AT57 AT59 AU59`.split(/\s+/))
const rivers = new Set(`E79-F79 F4-G4 F5-G5 F5-G4 G5-G6 G6-H6 G7-H7 G7-H8 G7-H6
H7-H8 AP7-AQ8 G8-H8 G8-G9 AO9-AP9 A11-B12 B11-C12 B11-B12 E11-E12
AO11-AP11 AP11-AP12 CX12-CX13 AP13-AQ13 AS19-AS20 BP19-BQ20 AY29-AZ30 AV30-AV31 AX30-AX31
AW31-AX30 AQ35-AR35 AQ37-AR37 AQ37-AR38 AR49-AR50`.split(/\s+/))
// Only a bridge joining two neighboring dry hexes creates a playable crossing.
export const bridges = new Set(['G6-H6','AP7-AQ8','AQ35-AR35'])
const graph = new Map<string,string[]>()
for (const {id,neighbors} of worldCells) {
  if (water.has(id)) continue
  graph.set(id,neighbors.filter(n=>{
    const edge = id<n ? id+'-'+n : n+'-'+id
    return byId[n] && !water.has(n) && (!rivers.has(edge) || bridges.has(edge))
  }))
}
export function neighbors(id:string):string[] { return graph.get(id) ?? [] }

export const types:Record<string,Plot|'castle'|'water'> = Object.create(null)
export const initialOwners:Record<string,number> = {}
export const castles:{home:string}[] = []
const neutral = (i:number):Plot => {
  // This stream leaves at least four different neutral types at every start.
  const p = roll(i,39566)
  return p<.32?'plain':p<.56?'forest':p<.73?'mountain':p<.85?'herb':
    p<.92?'mine':p<.97?'shrine':'ruin'
}
for (const [i,{id}] of worldCells.entries()) types[id] = water.has(id)?'water':neutral(i)

// Each site is the first keep and orientation of a proven three-way front.
// Follow the board's offset rows, never arithmetic on wrapped map labels.
const sites:[string,number][] = [
  ['E7',3], ['CF47',2], ['AI60',2], ['BA79',5],
  ['CX49',4], ['AF23',1], ['BY14',0], ['BD35',0],
  ['Z73',1], ['BC56',1], ['K25',1], ['R50',5],
  ['AO7',3], ['BE15',1], ['AK41',1], ['T11',0],
]
const step = (id:string,dir:number):string => byId[id].neighbors[dir%6]
const third = (id:string,dir:number) => step(step(step(id,dir),dir),dir)
const protectedStart = new Set<string>()
for (const [origin,angle] of sites) {
  // A shared mine at the center. The neutral plain between the mountain
  // and rear plain opens a three-tile stake without risking the castle.
  types[step(step(origin,angle),angle+1)] = 'mine'
  const homes = [origin,third(origin,angle),third(origin,angle+1)]
  for (const [j,home] of homes.entries()) {
    const owner = castles.length, dir = angle+j*2
    castles.push({home})
    const cells = [home,step(home,dir),step(home,dir+1),step(home,dir+3)]
    for (const [i,id] of cells.entries()) {
      initialOwners[id] = owner
      types[id] = (['castle','forest','mountain','plain'] as const)[i]
      protectedStart.add(id)
    }
    const link = step(home,dir+2)
    types[link] = 'plain'
    protectedStart.add(link)
  }
}

// Keep one fallback plain for every possible player-day, away from the
// starting routes. Visit rows inland from the coastline by breadth first
// search. A claimed reserve is an ordinary, transferable plot thereafter.
export const reserve = new Set<string>()
const capacity = castles.length*cfg.seasonDays
for (let i=0;i<3;i++) {
  for (const id of [...protectedStart]) for (const n of neighbors(id)) protectedStart.add(n)
}
const coast = new Set(worldCells.filter(cell=>cell.neighbors.some(n=>!byId[n])).map(c=>c.id))
for (const id of coast) {
  for (const n of byId[id].neighbors) if (byId[n]) coast.add(n)
  if (!graph.has(id) || protectedStart.has(id)) continue
  reserve.add(id)
  types[id] = 'plain'
  if (reserve.size===capacity) break
}
if (reserve.size!==capacity) throw new Error('Insufficient rescue plains for this season.')

function distance(a:string,b:string) {
  const x = byId[a], y = byId[b], dr = x.r-y.r
  const dq = x.c-Math.floor(x.r/2)-y.c+Math.floor(y.r/2)
  return Math.max(Math.abs(dq),Math.abs(dr),Math.abs(dq+dr))
}

export function rescueOptions(l:Lands,a:number):string[] {
  const home = castles[a]?.home
  if (!home || Object.keys(l.owners).some(id=>l.owners[id]===a && id!==home)) return []
  const options:string[] = []
  for (const fallback of [false,true]) {
    let best = Infinity
    for (const id of graph.keys()) {
      if (types[id]!=='plain' || reserve.has(id)!==fallback ||
          l.owners[id]!==undefined || l.locks[id]!==undefined) continue
      const d = distance(home,id)
      if (d<best) { best=d; options.length=0 }
      if (d===best) options.push(id)
    }
    if (options.length) break
  }
  return options
}

export function canBuy(l:Lands,a:number,id:string,rescue:boolean) {
  if (!castles[a] || !graph.has(id) || types[id]==='castle' ||
      l.owners[id]!==undefined || l.locks[id]!==undefined) return false
  if (rescue) return rescueOptions(l,a).includes(id)
  return !reserve.has(id) && neighbors(id).some(n=>l.owners[n]===a && l.locks[n]===undefined)
}

const eligible = (l:Lands,a:number,id:string) =>
  graph.has(id) && types[id]!=='castle' && l.owners[id]===a && l.locks[id]===undefined

// A keep can open a settlement route, but it cannot be staked. Recommend
// only purchases that would immediately create a legal one-tile front.
export function frontSettlements(l:Lands,a:number,b:number) {
  const options=new Set<string>()
  if(a===b || !castles[a] || !castles[b])return []
  for(const id of Object.keys(l.owners)){
    if(!eligible(l,b,id))continue
    for(const n of neighbors(id))if(canBuy(l,a,n,false))options.add(n)
  }
  return [...options].sort()
}

// Grow from one endpoint of a common edge. A partial selection can include
// an inland plot even before the player chooses the intervening plot.
function group(l:Lands,a:number,ids:string[],pinned:string[],k:number):string[]|null {
  const missing = pinned.filter(id=>!ids.includes(id))
  if (ids.length+missing.length>k) return null
  if (ids.length===k) return ids
  for (const id of ids) for (const n of neighbors(id)) {
    if (ids.includes(n) || !eligible(l,a,n)) continue
    if (ids.length+missing.length===k && !missing.includes(n)) continue
    const result = group(l,a,[...ids,n],pinned,k)
    if (result) return result
  }
  return null
}

export function stakes(l:Lands,a:number,b:number,k:number,partial:Partial<Parcel>={}):Parcel|null {
  if (!Number.isInteger(k) || k<1 || k>cfg.raid.maxStake || a===b || !castles[a] || !castles[b]) return null
  const {own=[],target=[]} = partial
  const possible = (ids:string[],seat:number) => Array.isArray(ids) && ids.length<=k &&
    new Set(ids).size===ids.length && ids.every(id=>eligible(l,seat,id))
  if (!possible(own,a) || !possible(target,b)) return null
  // Stable order, independent of database JSON key order and locale.
  const border = Object.keys(l.owners).filter(id=>eligible(l,a,id)).sort()
  for (const x of border) for (const y of neighbors(x)) {
    if (!eligible(l,b,y)) continue
    const left = group(l,a,[x],own,k)
    if (!left) continue
    const right = group(l,b,[y],target,k)
    if (right) return { own:left, target:right }
  }
  return null
}

export function validStakes(l:Lands,a:number,b:number,p:Parcel):boolean {
  return Array.isArray(p?.own) && Array.isArray(p?.target) && p.own.length===p.target.length &&
    stakes(l,a,b,p.own.length,p)!==null
}

// Each starting site contains three neighboring keeps. They stay neighbors
// as the border moves. Expansion can add rivals at any passable shared edge,
// including an edge against a protected keep.
export function raidNeighbors(l:Lands,a:number):number[]{
  if(!Number.isInteger(a)||!castles[a])return []
  const site=Math.floor(a/3)*3
  const near=new Set([site,site+1,site+2])
  for(const [id,owner] of Object.entries(l.owners)){
    if(owner!==a)continue
    for(const other of neighbors(id)){
      const b=l.owners[other]
      if(b!==undefined)near.add(b)
    }
  }
  near.delete(a)
  return [...near].sort((x,y)=>x-y)
}

// Keep the normal border picker for all regular stakes. When a conquest
// breaks the front, allow exactly one deterministic free rematch stake.
// A castle without any available plot can still fight for Glory alone.
export function raidPlan(l:Lands,a:number,b:number,k=1,pins:Partial<Parcel>={}):Parcel|null {
  if(!raidNeighbors(l,a).includes(b))return null
  if(k!==1)return stakes(l,a,b,k,pins)
  const border=stakes(l,a,b,1)
  if(border)return pins.own?.length||pins.target?.length?stakes(l,a,b,1,pins):border
  const ids=Object.keys(l.owners).sort()
  function closest(owner:number,rival:number){
    let best:string|undefined,dist=Infinity
    for(const id of ids)if(eligible(l,owner,id)){
      const d=distance(id,castles[rival].home)
      if(d<dist){best=id;dist=d}
    }
    return best
  }
  const x=closest(a,b),y=closest(b,a)
  const plan=x&&y?{own:[x],target:[y]}:{own:[],target:[]}
  for(const side of ['own','target'] as const){
    const selected=pins[side]
    if(selected?.length&&(selected.length!==1||selected[0]!==plan[side][0]))return null
  }
  return plan
}

export function validRaidPlan(l:Lands,a:number,b:number,p:Parcel):boolean {
  if(!Array.isArray(p?.own)||!Array.isArray(p.target)||p.own.length!==p.target.length)return false
  const plan=raidPlan(l,a,b,p.own.length||1,p)
  return !!plan&&plan.own.length===p.own.length
}
