// Isolated LAN entrypoint for a phone. No map, seat, saves or network client.
import '../style.css'
import './season.css'
import { playBattle, prepareBattle } from './battleView.ts'
import { trainingSetup } from './battle.ts'
import { duelResult } from './duelResult.ts'

const arena=document.getElementById('ks-fight')!
const result=document.getElementById('ks-screen')!
const paper=result.querySelector('.ks-paper')!
let stop:(()=>void)|undefined
let loading=false

async function start(retrying:boolean){
  if(loading)return
  loading=true
  stop?.()
  stop=undefined
  result.hidden=false
  paper.textContent='Preparing the arena…'
  try{
    await prepareBattle()
    result.hidden=true
    arena.hidden=false
    const targets=location.hash==='#targets'
    const zero=performance.now()
    stop=playBattle(arena,{
      setup:trainingSetup(targets?'targets':'duel',true),practice:true,retrying,initial:[],defender:'Stag King',
      retry:()=>void start(true),forfeit:()=>{
        if(targets)history.replaceState(null,'',location.pathname)
        void start(false)
      },
      elapsed:()=>(performance.now()-zero)/1000,checkpoint:()=>{},
      finish:(_,b)=>{
        stop?.()
        stop=undefined
        arena.hidden=true
        paper.innerHTML=duelResult(b.outcome==='win'?'Victory':b.stats.timedOut?'Time expired':'Defeat',b.stats,'Back to start')
        result.hidden=false
      },
    })
  }catch{
    result.hidden=false
    paper.innerHTML='Could not open the arena.<button class="ks-primary" data-do="practice-exit">Try again</button>'
  }finally{loading=false}
}
result.addEventListener('click',e=>{
  const button=(e.target as HTMLElement).closest<HTMLElement>('[data-do]')
  if(button)void start(button.dataset.do==='practice')
})
window.addEventListener('keydown',e=>{
  if(!stop&&!loading&&e.code==='KeyR'&&!e.repeat)void start(true)
})
window.addEventListener('hashchange',()=>void start(false))
void start(false)
