import { CloudUpload, createElement } from 'lucide'
import { fmt, icon } from '../../ui.ts'
import { notify } from '../../board.ts'
import './atlasUI.css'

type AtlasOptions = {
  // Index zero is the unrevealed world. The first playable stage is 1.
  counts:readonly number[]
  reveal:(stage:number)=>void
  stage?:number
}

// The controls sit outside the gesture surface. The existing compass, World
// and camera controls stay mounted while the projection changes.
export function atlasUI(board:HTMLElement,opts:AtlasOptions){
  const cloud=createElement(CloudUpload,{width:18,height:18,'stroke-width':1.7,'aria-hidden':'true'}).outerHTML
  const world=board.querySelector<HTMLButtonElement>('[data-camera=all]')!
  const home=board.querySelector<HTMLButtonElement>('[data-camera=center]')!
  const original={markup:world.innerHTML,label:world.ariaLabel,home:home.ariaLabel,title:home.title}
  world.innerHTML=`${icon('Maximize',17)} World`
  world.ariaLabel='World map'
  home.ariaLabel=home.title='Return to 3D home'
  const hud=document.createElement('div')
  hud.id='atlas-hud'
  hud.innerHTML=`
    <div class="atlas-progress">
      <div class="atlas-caption">Discovered lands</div>
      <div class="atlas-readout"><b id="atlas-percent"></b><span id="atlas-amount"></span></div>
      <div class="atlas-track"><div></div></div>
    </div>
    <div class="atlas-action">
      <div class="atlas-caption" id="atlas-stage"><span>Frontier </span><b></b></div>
      <div class="atlas-actions">
        <button data-atlas="reveal">${cloud}<span></span></button>
        <button data-atlas="reset" aria-label="Reset discovery" title="Reset discovery">${icon('RotateCcw')}</button>
      </div>
    </div>`
  hud.inert=true
  board.append(hud)
  const {counts}=opts,last=counts.length-1
  const reveal=hud.querySelector<HTMLButtonElement>('[data-atlas=reveal]')!
  const reset=hud.querySelector<HTMLButtonElement>('[data-atlas=reset]')!
  let stage=0,visible=false
  function update(next:number){
    if(next===stage)return
    stage=next
    const percent=counts[stage]/counts[last]*100
    hud.dataset.stage=String(stage)
    hud.querySelector('#atlas-stage b')!.textContent=`${stage} / ${last}`
    hud.querySelector('#atlas-percent')!.textContent=+percent.toFixed(1)+'%'
    hud.querySelector('#atlas-amount')!.textContent=`${fmt(counts[stage])} / ${fmt(counts[last])} hexes`
    hud.querySelector<HTMLElement>('.atlas-track div')!.style.width=percent+'%'
    reveal.querySelector('span')!.textContent=stage===last?'Start over':'Lift the clouds'
  }
  function open(next:number){
    const added=counts[next]-counts[stage]
    update(next)
    opts.reveal(next)
    notify(added>0?'+'+fmt(added)+' hexes revealed':'Returned to the first frontier')
  }
  reveal.onclick=()=>open(stage===last?1:stage+1)
  reset.onclick=()=>open(1)
  update(opts.stage??1)

  function show(on:boolean){
    if(on===visible)return
    visible=on
    hud.inert=!on
    board.classList.toggle('atlas-mode',on)
  }
  function dispose(){
    show(false)
    hud.remove()
    world.innerHTML=original.markup
    world.ariaLabel=original.label
    home.ariaLabel=original.home
    home.title=original.title
  }
  return {show,update,dispose}
}
