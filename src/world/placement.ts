import { byId, count, PITCH, worldCells, worldHeight, worldWidth } from '../map.ts'
import { icon } from '../ui.ts'
import { roll } from './atlas.ts'
import type { Board, Seat } from './protocol.ts'
import { roster } from './roster.ts'
import { availableCell, planSite, starterArea, type SitePlan } from './settlement.ts'

export type Placement = {plan?:SitePlan; warning?:boolean; error?:string; id:string}
const area=(n:number)=>n+(n===1?' hex':' hexes')
// Spread suggestions between regions and prefer the interior over coastal
// margins. Keep the order stable so Next site cycles through the whole map.
const sites=worldCells.map(({id,x,y},i)=>({
  id,priority:roll(i,127)+(Math.min(x,y,worldWidth-x,worldHeight-y)<PITCH*3?1:0),
})).sort((a,b)=>a.priority-b.priority)

// Search in short batches so a heavily occupied map never stalls panning.
// Prefer a site with no loss and a playable border. Manual picks have no
// such restrictions, including isolated islands and the edge of the map.
export async function suggest(board:Board,seat:Seat|null,after:string|undefined,now:number) {
  const start=sites.findIndex(c=>c.id===after)+1
  const goal=seat===null?starterArea:count(board.territory,seat)
  let best:SitePlan|undefined
  let batch=performance.now()
  for(let i=0;i<sites.length;i++){
    const {id}=sites[(i+start)%sites.length]
    if(!availableCell(board,id))continue
    const plan=planSite(board,seat,id,now)!
    if(plan.cells.length===goal&&plan.targets.length)return plan
    if(!best||plan.cells.length>best.cells.length)best=plan
    if(performance.now()-batch>9){
      await new Promise(resolve=>setTimeout(resolve,0))
      batch=performance.now()
    }
  }
  return best
}

export function pick(board:Board,seat:Seat|null,cell:string,now:number):Placement {
  const plan=planSite(board,seat,cell,now)
  const error=plan?undefined:Object.hasOwn(byId,cell)?cell+' is occupied. Choose a bright, empty hex.':'That hex is outside the map.'
  return {plan,error,id:crypto.randomUUID()}
}

export function sitePanel(board:Board,seat:Seat|null,{plan,warning,error}:Placement) {
  const moving=seat!==null
  const loss=plan?.loss??0
  const home=plan?.castle.home
  const header=`<div class="world-heading"><h2>${warning?'Confirm move':moving?'Move castle':'Found a castle'}</h2>
    <button data-action="cancel-site">${icon('X',16)} Cancel</button></div>`
  const size=plan?.cells.length??0
  const description=moving?`Your castle at ${roster[seat].home} holds ${area(count(board.territory,seat))}. Choose any bright hex to preview your new border.`:
    `Choose any bright hex on the map. Your castle starts with up to ${starterArea} connected hexes.`
  const search=`<form id="site-search">
    <input name="cell" aria-label="Hex coordinate" autocomplete="off" autocapitalize="characters" maxlength="5" placeholder="Hex · E0" required value="${home??''}">
    <button type="submit">Locate</button>
    <button type="button" data-action="suggest">${icon('Crosshair',16)} ${plan?'Next site':'Find a site'}</button>
  </form>`
  const stats=plan?`<div class="site-stats ${loss?'shrinks':''}" aria-live="polite">
    <strong>${icon('Castle',20)} ${moving?plan.from+' → ':''}${home}</strong>
    <b>${icon('Hexagon',16)} ${moving?plan.previous.length+' → ':''}${area(size)}</b></div>`:''
  if(warning && loss) return header+stats+`
    <p class="loss-alert" role="alert">You will permanently lose ${area(loss)}. The old castle will be removed and any land outside your new border will become neutral.</p>
    <button class="primary accept-loss" data-action="accept-loss">Move and lose ${area(loss)}</button>
    <button class="another-site" data-action="another-site">Choose another site</button>`
  const outcome=plan?loss?`Only ${area(size)} ${size===1?'fits':'fit'}. Moving here costs ${area(loss)}.`:
    moving?`Keep all ${area(size)}. Land outside the new border becomes neutral.`:
    `Start with ${area(size)} at ${home}.`:''
  const n=plan?.targets.length??0
  const options=size<5?'Too small to raid. You need at least 5 hexes.':size<8&&n?'One defeat will leave too few hexes to raid.':n?`${n} nearby ${n===1?'castle':'castles'} to raid`:'No valid raid targets here'
  return header+`<div class="site-key"><span>Free</span><span>New land</span>${moving?'<span>Released</span>':''}</div>`+
    (plan?stats+`<div><p class="${loss?'loss-alert':'site-outcome'}">${outcome}</p>
      <p class="site-rivals">${icon('Swords',15)} ${options}</p></div>`:
      `<p>${description}</p>${error?`<p class="loss-alert" role="alert">${error}</p>`:''}`)+search+
    `<button class="primary" data-action="place" ${plan?'':'disabled'}>${icon(loss?'ArrowRight':'Castle',19)}
      ${loss?'Review loss of '+area(loss):moving?'Move castle':'Build castle'}${plan&&!loss?' · '+home:''}</button>`
}
