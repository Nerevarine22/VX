import { byId, initialCastles, protectedFor, type Castle } from '../map.ts'
import { challenge } from '../duel.ts'
import type { Board, Seat } from './protocol.ts'

export type SitePlan = {
  castle:Castle
  from?:string
  cells:string[]
  previous:string[]
  loss:number
  targets:number[]
}

export function availableCell(board:Board,cell:unknown):cell is string {
  return typeof cell==='string' && Object.hasOwn(byId,cell) && board.territory[cell]===undefined
}

// Leave room for a three-hex loss and a playable frontier after moving.
export const starterArea=10
// Grow through neutral land and the moving player's own cells, nearest first.
// The frontier only contains cells touching the parcel. Never jump across a
// neighbor's territory, even if there is space on the other side.
export function planSite(board:Board,seat:Seat|null,cell:string,now:number):SitePlan|undefined {
  if(!availableCell(board,cell))return
  const castles=board.castles??initialCastles
  const id=seat??castles.length
  const from=castles[id]?.home
  const territory={...board.territory}
  const previous=seat===null?[]:Object.keys(territory).filter(c=>territory[c]===seat)
  for(const c of previous)delete territory[c]
  const goal=seat===null?starterArea:previous.length
  const cells:string[]=[]
  const fringe=new Set([cell])
  const center=byId[cell]
  const distance=(c:string)=>Math.round((byId[c].x-center.x)**2+(byId[c].y-center.y)**2)
  while(fringe.size && cells.length<goal){
    const next=[...fringe].sort((a,b)=>distance(a)-distance(b))[0]
    fringe.delete(next)
    cells.push(next)
    territory[next]=id
    for(const n of byId[next].neighbors){
      if(Object.hasOwn(byId,n)&&territory[n]===undefined)fringe.add(n)
    }
  }
  const rivals=new Set<number>()
  const exposure=(c:string)=>byId[c].neighbors.filter(n=>{
    const owner=territory[n]
    if(owner===undefined||owner===id)return false
    rivals.add(owner)
    return true
  }).length
  const borders=cells.map(c=>({c,edges:exposure(c)}))
  const foundation=borders.slice(1).sort((a,b)=>a.edges-b.edges)[0]?.c
  const castle={home:cell,foundation}
  const next=castles.slice()
  next[id]=castle
  const locks=protectedFor(next)
  const targets=borders.filter(p=>p.edges&&!locks.has(p.c)).length<3?[]:
    [...rivals].filter(rival=>!(board.shields[rival]>now)&&!challenge(territory,rival,id,locks).reason)
  return {castle,from,cells,previous,loss:Math.max(0,previous.length-cells.length),targets}
}
