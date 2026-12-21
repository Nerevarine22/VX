import {duelURL, guardCount} from './season/lineup.ts'
import './style.css'
import './frontier.css'
import { icon, region } from './ui.ts'

const header=region('#masthead'),main=region('main'),battle=region('#battle')

let dispose:(()=>void)|undefined
let navigation=0
header.innerHTML=`<button class="brand" aria-label="Center map"><img src="/crest.svg" alt=""><h1>Timeline Tactics</h1></button>
  <div id="inspector" hidden></div>
  <button class="duel-link" data-do="duel">${icon('Swords',19)} King’s Duel</button>`

// All former drill links open the same encounter. Returning from a duel
// preserves the map camera, including browser Back and Forward.
function leave(){
  if(history.state?.fromMap)history.back()
  else {
    history.replaceState(null,'',location.pathname)
    void route()
  }
}
async function route(){
  const id=++navigation
  dispose?.()
  dispose=undefined
  const fighting=new URLSearchParams(location.search).has('drill')
  const path=location.pathname+(fighting?duelURL(guardCount(location.search)):'')
  if(location.search)history.replaceState(history.state,'',path+location.hash)
  header.inert=main.inert=fighting
  battle.hidden=!fighting
  if(!fighting){
    await import('./world/frontier.ts')
    return
  }
  battle.textContent='Preparing the arena…'
  try{
    const {openDuel}=await import('./season/openDuel.ts')
    if(id===navigation)dispose=openDuel(battle,leave)
  }catch{
    if(id!==navigation)return
    battle.innerHTML='<button>Could not load the duel. Return to map</button>'
    battle.querySelector('button')!.onclick=leave
  }
}
document.addEventListener('click',e=>{
  if(!battle.hidden||!(e.target as Element).closest('[data-do="duel"]'))return
  history.pushState({fromMap:true},'',duelURL())
  void route()
})
window.addEventListener('popstate',()=>void route())
void route()
