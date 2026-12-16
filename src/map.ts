// Point-up hexes, with odd rows offset east by half a cell.
export const creators = [
  { handle: '@fabriziodegeno', followers: 24800, color: '#5de0cd', fill: '#008c81', home: 'E6' },
  { handle: '@CrypoTerri',     followers: 31200, color: '#ff9074', fill: '#cf5038', home: 'J6' },
  { handle: '@kaelverse',      followers: 16400, color: '#94b9e6', fill: '#4573a7', home: 'D2' },
  { handle: '@inkbyrin',       followers: 38500, color: '#c4a8e5', fill: '#805aad', home: 'L2' },
  { handle: '@rowanwood',      followers: 78300, color: '#adc791', fill: '#68833c', home: 'D10' },
  { handle: '@miraquill',      followers:  8200, color: '#d79ea7', fill: '#a6536a', home: 'L10' },
] as const

export type CreatorId = 0 | 1 | 2 | 3 | 4 | 5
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
  return String.fromCharCode(64 + c) + r
}

function makeCell(c: number, r: number) {
  const odd = Math.abs(r % 2)
  const x = (c + odd / 2) * PITCH
  const y = 521 + (r - 6) * RADIUS * 1.5
  const corners = Array.from({length: 6}, (_, i) => {
    const angle = (i * 60 - 30) * Math.PI / 180
    return [x + RADIUS * Math.cos(angle), y + RADIUS * Math.sin(angle)] as const
  })
  // Each direction corresponds to the edge from corner i to i+1.
  const neighbors = [[1,0], [odd,1], [odd-1,1], [-1,0], [odd-1,-1], [odd,-1]]
    .map(([dc, dr]) => idFor(c + dc, r + dr))
  return { id: idFor(c, r), x, y, corners, neighbors }
}
export type Cell = ReturnType<typeof makeCell>
export const cells: Cell[] = []
for (let r = 0; r <= 12; r++) {
  for (let c = 1; c <= 16; c++) cells.push(makeCell(c, r))
}
export const byId: Record<CellId, Cell> = Object.fromEntries(cells.map(cell => [cell.id, cell]))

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

export function count(territory: Territory, owner: CreatorId) {
  return Object.values(territory).filter(value => value === owner).length
}

export function frontier(territory: Territory, owner: CreatorId, rival: CreatorId) {
  return cells.filter(cell => territory[cell.id] === owner &&
    cell.neighbors.some(neighbor => territory[neighbor] === rival))
}

// Find three connected, non-capital cells along the current shared edge.
// Prefer the authored front on round one, then follow the border as it moves.
export function borderTrio(edge: Cell[], preferred: CellId[]): CellId[] {
  const ids = new Set(edge.map(cell => cell.id))
  for (const id of protectedTiles) ids.delete(id)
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

export function legalTrio(territory: Territory, from: CreatorId, to: CreatorId, ids: CellId[]) {
  return ids.length === 3 && new Set(ids).size === 3 && ids.every((id, index) =>
    !protectedTiles.has(id) && territory[id] === from &&
    byId[id]?.neighbors.some(n => territory[n] === to) &&
    (!index || byId[id].neighbors.includes(ids[index-1])))
}

export function transfer(territory: Territory, from: CreatorId, to: CreatorId, ids: CellId[]) {
  if (!legalTrio(territory, from, to, ids)) return territory
  const next = { ...territory }
  for (const cell of ids) next[cell] = to
  return next
}
