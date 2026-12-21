import './atlas.css'
import { count, initialCastles, protectedFor, seedWorld, type Territory } from '../map.ts'
import { avatar, icon, region } from '../ui.ts'
import { base, watch } from './watch.ts'
import { roster, syncRoster } from './roster.ts'
import { centerMap, focusCastle, initMap, paintMap } from './relief/board.ts'

document.body.classList.add('shared')
const board=region('#board')
const info=document.createElement('aside')
info.id='castle-info'
info.hidden=true
board.append(info)
let territory=seedWorld(),selected:number|undefined
function select(id?:number){
  selected=id
  info.hidden=id===undefined
  if(id===undefined)return
  const castle=roster[id]
  info.innerHTML=`${avatar(id)}<div><strong>${castle.handle}</strong>
    <small>${castle.home} · ${count(territory,id)} hexes</small></div>
    <button data-do="duel" aria-label="King’s Duel">${icon('Swords',21)}</button>
    <button aria-label="Close castle" data-close>${icon('X',18)}</button>`
  info.querySelector('button[data-close]')!.addEventListener('click',()=>select())
}
region('.brand').onclick=()=>{select();centerMap()}
initMap(id=>{select(id);focusCastle(id,null)},()=>{})

// The world feed is read-only. Local builds also work without a Worker.
function draw(land:Territory,castles=initialCastles,captured:string[]=[]){
  territory=land
  syncRoster(castles)
  paintMap({mode:'frontier',territory,protectedCells:protectedFor(castles)},'win',undefined,
    {seat:null,captured,showStakes:false})
  if(selected!==undefined)select(roster[selected]?selected:undefined)
}
draw(territory)
if(base){
  let revision=-1
  watch(({board:snapshot})=>{
    if(snapshot.revision<=revision)return
    revision=snapshot.revision
    board.dataset.revision=String(revision)
    draw(snapshot.territory,snapshot.castles,snapshot.captured)
  },()=>{})
}
