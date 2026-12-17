import { spans, west, northRows } from './world/coast.ts'
import { columns, rows, lords, oldHomes, roll } from './world/atlas.ts'

// Point-up hexes, with odd rows offset east by half a cell.
export const creators = [
  { handle: '@fabriziodegeno', followers: 24800, color: '#5de0cd', fill: '#008c81', home: 'E6' },
  { handle: '@CrypoTerri',     followers: 31200, color: '#ff9074', fill: '#cf5038', home: 'J6' },
  { handle: '@kaelverse',      followers: 16400, color: '#94b9e6', fill: '#4573a7', home: 'D2' },
  { handle: '@inkbyrin',       followers: 38500, color: '#c4a8e5', fill: '#805aad', home: 'L2' },
  { handle: '@rowanwood',      followers: 78300, color: '#adc791', fill: '#68833c', home: 'D10' },
  { handle: '@miraquill',      followers:  8200, color: '#d79ea7', fill: '#a6536a', home: 'L10' },
] as const

// The small practice board keeps its original landmarks.
const valleys=['E6','J6','D2','K1','C9','M11']
export const realms = [...creators.map((c,i)=>({...c,home:valleys[i]})), ...lords]
export type Realm = {handle:string;followers:number;color:string;fill:string;home:string}
export type Castle = {home:string;foundation?:string}
export const isNpc=(id:number)=>id>=2 && id<realms.length

// New players use a generated demo identity, independent of map position.
// No user-supplied strings enter castle labels or the paid X collector.
export function profileFor(id:number):Realm {
  if(realms[id])return realms[id]
  const lord=lords[Math.floor(roll(id,61)*lords.length)]
  return {...lord,handle:'@ranger'+(id-realms.length+1),followers:10000+Math.floor(roll(id,94)*379)*100,home:''}
}
export type CreatorId = number
export const player = 0
export const rivals: CreatorId[] = [1, 2, 3, 4, 5]
export type CellId = string
export type Territory = Partial<Record<CellId, CreatorId>>

// One founding hex beside each capital, in creator order. Protection follows
// the cell ID, including on imported boards that have already changed hands.
export const foundingTiles = ['D6','K6','C2','M3','E10','M10'] as const
export const protectedTiles: ReadonlySet<CellId> = new Set([
  ...creators.map(c => c.home), ...foundingTiles,
])

export const WIDTH = 1536
export const HEIGHT = 1024
export const PITCH = 96
const RADIUS = PITCH / Math.sqrt(3)

function idFor(c: number, r: number) {
  let name = ''
  while (c>0) {
    c--
    name=String.fromCharCode(65+c%26)+name
    c=Math.floor(c/26)
  }
  return name+r
}

// Keep the original A0..AP29 keys. New strips north and west use the
// remaining coordinate labels. Geography always comes from the grid indices.
function key(c:number,r:number) {
  if(c<1||r<0||c>columns||r>=rows)return ''
  return idFor(1+(c-1-west+columns)%columns,(r-northRows+rows)%rows)
}
function makeCell(c: number, r: number, shared=false) {
  const label=shared?key:idFor
  const odd = Math.abs(r % 2)
  const x = (c + odd / 2) * PITCH
  const y = 521 + (r - 6) * RADIUS * 1.5
  const corners = Array.from({length: 6}, (_, i) => {
    const angle = (i * 60 - 30) * Math.PI / 180
    return [x + RADIUS * Math.cos(angle), y + RADIUS * Math.sin(angle)] as const
  })
  // Each direction corresponds to the edge from corner i to i+1.
  const neighbors = [[1,0], [odd,1], [odd-1,1], [-1,0], [odd-1,-1], [odd,-1]]
    .map(([dc, dr]) => label(c + dc, r + dr))
  return { id: label(c, r), c,r,x, y, corners, neighbors }
}
export type Cell = ReturnType<typeof makeCell>
export const worldWidth = (columns+1)*PITCH
export const worldHeight = Math.round(521+(rows-7)*RADIUS*1.5+RADIUS)
export const worldCells: Cell[] = []
export const cells: Cell[] = []
export const gridIndex=new Int16Array(columns*rows).fill(-1)
for (let r=0;r<rows;r++){
  for(let i=0;i<spans[r].length;i+=2){
    for(let c=spans[r][i];c<spans[r][i+1];c++){
      gridIndex[r*columns+c-1]=worldCells.length
      worldCells.push(makeCell(c,r,true))
    }
  }
  if(r<=12)for(let c=1;c<=16;c++)cells.push(makeCell(c,r))
}
export const byId: Record<CellId, Cell> = Object.fromEntries(worldCells.map(cell => [cell.id, cell]))

// Each band describes one row of a contiguous province. Unclaimed cells stay neutral.
const provinces: [CreatorId, number, string[]][] = [
  [0, 4, ['EF', 'DEFG', 'CDEFG', 'CDEFG', 'EF']],
  [1, 4, ['IJ', 'HIJK', 'HIJKL', 'HIJ', 'IJ']],
  [2, 1, ['CD', 'BCDE', 'BCDEF', 'CD']],
  [3, 1, ['KL', 'JKLM', 'KLMN', 'LMN']],
  [4, 8, ['CD', 'BCDE', 'CDEFG', 'DE']],
  [5, 8, ['LM', 'JKLM', 'JKLMN', 'KLM']],
]

export function seedMap(): Territory {
  const territory: Territory = {}
  for (const [owner, start, bands] of provinces) {
    bands.forEach((band, i) => {
      for (const col of band) territory[col + (start + i)] = owner
    })
  }
  return territory
}

const holdings = lords.map(({home},i) => [home, i===0 ? 'H1' : i===1 ? 'H11' : byId[home].neighbors[0]])
export const initialCastles:Castle[]=realms.map(({home},i)=>({
  home,foundation:foundingTiles[i]??holdings[i-creators.length]?.[1],
}))
export const legacyCastles:Castle[]=initialCastles.map((c,i)=>{
  if(i<creators.length)return {...c,home:creators[i].home}
  const home=oldHomes[i-creators.length]
  return {home,foundation:i<=7?c.foundation:byId[home].neighbors[0]}
})
export const protectedFor=(castles:Castle[]):ReadonlySet<string>=>new Set(
  castles.flatMap(c=>c.foundation?[c.home,c.foundation]:[c.home]))
export const worldProtectedTiles=protectedFor(initialCastles)

// Expand outwards from each keep. Leave unclaimed ground on the coast
// and in the passes. Nothing may overwrite an original province.
const oldBoard=({c,r}:Cell)=>c>west&&c<=west+42&&r>=northRows&&r<northRows+30
export function legacyWorld(): Territory {
  const territory = seedMap()
  const claim = (id:CreatorId, ids:CellId[]) => {
    for (const tile of ids) territory[tile] ??= id
  }
  legacyCastles.forEach(({home,foundation},i)=>claim(i,[home,foundation!]))
  claim(3,['J3','K4'])
  claim(6,['G3','H3','I3','G4','H4'])
  claim(7,['F9','G9','H9','I9','G8','H8'])
  claim(13,['L5','M5','M6','L7','K7','K8'])
  const origins = oldHomes.map((home,i)=>({center:byId[home],id:i+creators.length,radius:2.22+roll(i,5)*.64}))
  worldCells.filter(oldBoard).forEach(({id,x,y},index)=>{
    if (territory[id]!==undefined || x<PITCH*2) return
    let best=Infinity
    for (const {center,id:owner,radius} of origins) {
      const distance=Math.hypot(center.x-x,center.y-y)/PITCH + roll(index,owner)*.32
      if (distance<radius && distance<best) {
        best=distance
        territory[id]=owner
      }
    }
  })
  return territory
}

// A simultaneous flood from each keep gives continuous provinces of
// different shapes. Contested edges form naturally between nearby keeps.
export function seedWorld():Territory {
  const land=legacyWorld()
  const pioneers=new Set<number>()
  for(const [i,c] of initialCastles.entries())if(!oldBoard(byId[c.home]))pioneers.add(i)
  for(const [cell,id] of Object.entries(land))if(pioneers.has(id!))delete land[cell]
  const queue:string[]=[]
  for(const id of pioneers){
    const {home,foundation}=initialCastles[id]
    land[home]=land[foundation!]=id
    queue.push(home,foundation!)
  }
  for(let i=0;i<queue.length;i++){
    const c=byId[queue[i]],id=land[c.id]!,origin=byId[initialCastles[id].home]
    for(const n of c.neighbors){
      const next=byId[n]
      if(!next||land[n]!==undefined||oldBoard(next))continue
      const dx=(next.x-origin.x)/PITCH,dz=(next.y-origin.y)/PITCH
      const radius=3.1+roll(id,87)*1.52+.44*Math.sin(dx*1.9+dz+id)+.24*Math.cos(dz*3.1)
      if(Math.hypot(dx*(.86+roll(id,64)*.32),dz)>radius)continue
      land[n]=id
      queue.push(n)
    }
  }
  // A small free valley between three forts in the east.
  for(const cell of ['AY5','AZ7','AY6','BA5','BA6','AY7','BB6','AZ8'])delete land[cell]
  return land
}

export function count(territory: Territory, owner: CreatorId) {
  return Object.values(territory).filter(value => value === owner).length
}

export function frontier(territory: Territory, owner: CreatorId, rival: CreatorId) {
  return worldCells.filter(cell => territory[cell.id] === owner &&
    cell.neighbors.some(neighbor => territory[neighbor] === rival))
}

// Find three connected, non-capital cells along the current shared edge.
// Prefer the authored front on round one, then follow the border as it moves.
export function borderTrio(edge: Cell[], preferred: CellId[], protectedCells=protectedTiles): CellId[] {
  const ids = new Set(edge.map(cell => cell.id))
  for (const id of protectedCells) ids.delete(id)
  if (preferred.length === 3 && preferred.every((id, i) => ids.has(id) && (!i || byId[preferred[i - 1]].neighbors.includes(id)))) return preferred
  let best: CellId[] = []
  let bestLength = 0
  for (const middle of ids) {
    const ends = byId[middle].neighbors.filter(id => ids.has(id))
    for (const a of ends) {
      for (const b of ends) {
        const length = Math.hypot(byId[a].x - byId[b].x, byId[a].y - byId[b].y)
        if (length > bestLength) {
          bestLength = length
          best = [a, middle, b]
        }
      }
    }
  }
  return best
}

export function legalTrio(territory: Territory, from: CreatorId, to: CreatorId, ids: CellId[], protectedCells=protectedTiles) {
  return ids.length === 3 && new Set(ids).size === 3 && ids.every((id, index) =>
    !protectedCells.has(id) && territory[id] === from &&
    byId[id]?.neighbors.some(n => territory[n] === to) &&
    (!index || byId[id].neighbors.includes(ids[index-1])))
}

export function transfer(territory: Territory, from: CreatorId, to: CreatorId, ids: CellId[], protectedCells=protectedTiles) {
  if (!legalTrio(territory, from, to, ids, protectedCells)) return territory
  const next = { ...territory }
  for (const cell of ids) next[cell] = to
  return next
}
