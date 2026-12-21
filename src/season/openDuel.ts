import { playBattle, prepareBattle } from './battleView.ts'
import { guardCount, duelURL } from './lineup.ts'
import { trainingSetup } from './battle.ts'
import { duelResult } from './duelResult.ts'
import './duelResult.css'

// Keep the selected guard count through a retry, without changing the map URL.
export function openDuel(root:HTMLElement,leave?:()=>void){
  let guards=guardCount(location.search)
  const events=new AbortController()
  const {signal}=events
  let stop:(()=>void)|undefined,loading=false
  const back=()=>leave?leave():void start(false)
  function message(content:string){
    root.innerHTML=`<div id="ks-screen"><section class="ks-paper">${content}</section></div>`
    root.querySelector<HTMLButtonElement>('[data-do=practice]')?.addEventListener('click',()=>void start(true))
    root.querySelector<HTMLButtonElement>('[data-do=lineup]')?.addEventListener('click',()=>void start(false))
    root.querySelector<HTMLButtonElement>('[data-do=practice-exit]')?.addEventListener('click',back)
  }
  async function start(retrying:boolean){
    if(loading||signal.aborted)return
    loading=true
    stop?.()
    stop=undefined
    message('Preparing the arena…')
    try{
      await prepareBattle(signal)
      if(signal.aborted)return
      const zero=performance.now()
      stop=playBattle(root,{
        setup:trainingSetup('duel',guards),practice:true,retrying,initial:[],defender:'Stag King',
        retry:()=>void start(true),forfeit:back,
        changeLineup:()=>void start(false),
        selectGuards:count=>{
          guards=count
          if(leave)history.replaceState(history.state,'',location.pathname+duelURL(guards)+location.hash)
        },
        elapsed:()=>(performance.now()-zero)/1000,checkpoint:()=>{},
        finish:(_,b)=>{
          stop?.()
          stop=undefined
          message(duelResult(b.outcome==='win'?'Victory':b.stats.timedOut?'Time expired':'Defeat',
            b.stats,leave?'Return to map':'Back to start',guards))
        },
      })
    }catch{
      message(`Could not open the arena.<button class="ks-primary" data-do="practice-exit">${leave?'Return to map':'Try again'}</button>`)
    }finally{loading=false}
  }
  window.addEventListener('keydown',e=>{
    if(!stop&&!loading&&e.code==='KeyR'&&!e.repeat)void start(true)
  },{signal})
  void start(false)
  return ()=>{events.abort();stop?.();root.replaceChildren()}
}
