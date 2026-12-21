import { bindGraphics, graphicsMenu } from '../raid/live/quality.ts'
import { createElement, Crosshair, MoveHorizontal, ShieldCheck, SlidersHorizontal, Sword, Sparkles } from 'lucide'
import { clock, icon, titleCase, touchScreen } from '../ui.ts'
import { createBattle, counterTarget, idle, inside, replay, tick } from './battle.ts'
import { buttons, stag, hz, maxTicks, isRaid, usesKingCombat, type Attack, type Battle, type Effect, type Frame, type Setup, type Point } from './stag.ts'
import { battleScene } from './battleScene.ts'
import { battleControls } from './battleInputs.ts'
import { battleSound } from './battleSound.ts'
import { chargeGuide } from './chargeGuide.ts'
import { lineups, type GuardCount } from './lineup.ts'
import { bashTarget, facesSwing, shieldBash, thrusting } from './duel.ts'
import './battle.css'
export { prepareBattle } from './battleScene.ts'

type Handlers={
  setup:Setup
  practice?:boolean
  noLand?:boolean
  retrying?:boolean
  retry?:()=>void
  selectGuards?:(count:GuardCount)=>void
  changeLineup?:()=>void
  initial:Frame[]
  elapsed:()=>number
  defender:string
  checkpoint:(frames:Frame[])=>void
  finish:(frames:Frame[],battle:Pick<Battle,'outcome'|'stats'>)=>void
  forfeit:()=>void
}
// Remember the player's presentation preferences across practice retries.
const preferences={hints:true,zones:false,numbers:true,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
  sound:true,tempo:false}
const settings=[
  ['hints','Timing hints'],['zones','Contact zones'],['tempo','Practice speed'],
  ['numbers','Damage numbers'],['reduced','Reduced effects'],['sound','Sound']
] as const
const skillLabel=(name:string)=>name==='dodge'?'Dash':titleCase(name)
function commands(){
  const C=stag.combat
  return [
  ['light','Swords','Hold / J',C.lightCost],
  ['heavy','Sword','RMB / K',C.heavyCost],
  ['dodge','Wind','Space',C.dashCost],
  ['block','Shield','Q',C.blockCost],
  ['sprint','Footprints','Shift',C.sprintPerSec],
  ['spell','Sparkles','E',C.spellCost],
] as const
}
function markup(s:Setup,practice=false,retry=false,noLand=false,choose=false) {
  const moves=commands()
  const duel=s.mode==='duel'
  return `
    <div class="sb-frame"></div>
    <div class="sb-stage"><canvas width="1536" height="1024" aria-label="Stag King battlefield"></canvas></div>
    <div class="sb-shade"></div>
    <div class="sb-compass" aria-hidden="true"></div>
    <div class="sb-hud">
      <button class="sb-settings" aria-label="Battle settings" aria-expanded="false" aria-controls="sb-options" title="Battle settings">
        ${createElement(SlidersHorizontal,{width:19,height:19,'aria-hidden':'true'}).outerHTML}</button>
      <div class="sb-bars">
        <div>${icon('Heart',16)}<span><em></em><i></i></span><b id="sb-hp"></b></div>
        <div>${icon('Wind',16)}<span><i></i><em></em></span><b id="sb-sp"></b></div>
      </div>
      <div class="sb-clock">${icon(s.mode==='targets'?'Crosshair':'Clock3',15)}<strong>${s.mode==='targets'?'∞':'02:00'}</strong><small hidden>×0.65</small></div>
      <div class="sb-enemy">
        <div>${icon('Crown',16)}<strong>The Stag King</strong><b></b></div>
        <span><i></i></span>
        <small><em></em><b></b></small>
      </div>
      <button class="sb-exit" aria-label="Leave battle" title="Leave battle (Esc)">${icon('X',20)}</button>
    </div>
    <div class="sb-effects"></div>
    <div class="sb-feedback" role="status"></div>
    <div class="sb-warning" hidden>
      ${[Crosshair,MoveHorizontal,ShieldCheck,Sword].map((icon,i)=>createElement(icon,
        {width:17,height:17,'aria-hidden':'true','data-cue':['track','escape','clear','counter'][i]}).outerHTML).join('')}
      <span role="status"></span><b></b><i aria-hidden="true"></i>
    </div>
    <div class="sb-console">
      <div class="sb-buttons">
        <div class="sb-stick" data-stick="move" role="group" aria-label="Drag to move">
          <i class="sb-thumb">${icon('Move',24)}</i><strong>Move</strong>
        </div>
        <div class="sb-stick" data-stick="cast" role="group" aria-label="Hold for a light combo, drag to aim">
          <i class="sb-thumb">${icon('Swords',24)}</i><strong>Hold Light</strong>
        </div>
        <div class="sb-wasd"><kbd>WASD</kbd> Move &amp; turn</div>
        ${moves.map(([name,art,key,cost])=>{
          const glyph=art==='Sword'||art==='Sparkles'
            ?createElement(art==='Sword'?Sword:Sparkles,{width:20,height:20,'aria-hidden':'true'}).outerHTML
            :icon(art,20)
          const locked=name==='spell' && !s.hero.spell
          const shield=usesKingCombat(s)&&name==='block'
          return `<button data-skill="${name}" aria-label="${shield?'Shield · Bash, parry or hold to block':skillLabel(name)}"
            title="${shield?'Tap Q during a close windup to delay the hit · Tap on flash to parry · Hold to guard':locked?'Spell power is zero':skillLabel(name)+' · '+cost+' stamina'+(name==='block'?' per hit · Tap just before a weapon hit to parry':name==='sprint'?' per second':name==='dodge'?' · Move to steer or stand still to dash back':'')}" ${locked?'disabled':''}>
            ${locked?icon('LockKeyhole',19):glyph}<span>${skillLabel(name)}</span><small></small><kbd>${key}</kbd></button>`
        }).join('')}
      </div>
      <div class="sb-belt">${s.items.map((item,i)=>
        `<button data-slot="${i+1}" data-item="${item}" aria-label="${titleCase(item)}${item==='phoenix'?' (automatic)':''}">
         ${icon(item==='phoenix'?'HeartPulse':'FlaskConical',19)}<span>${titleCase(item)}</span>
         <kbd>${item==='phoenix'?'Auto':i+1}</kbd></button>`).join('')}</div>
    </div>
    <div id="sb-options" role="group" aria-label="Battle settings" hidden>
      ${settings.filter(([id])=>practice || id!=='tempo' && id!=='zones').map(([id,label])=>
        `<button data-option="${id}">${label}<b></b></button>`).join('')}
      ${graphicsMenu}
      ${choose?'<button data-change-lineup>Change opponents</button>':''}
      ${practice && retry?`<button data-retry>Retry ${icon('RotateCcw',15)}<b>R</b></button>`:''}
    </div>
    ${duel?`<div class="sb-ready">
        ${choose?'':'<div class="sb-crest">'+icon('Swords',20)+'</div>'}
        <h1>King’s Duel</h1>
        <p>Line up the guards, then dash sideways.<br>Tap ${touchScreen.matches?'the shield':'Q'} on green to bash, on gold to parry. Hold to block.</p>
        ${choose?`<div class="sb-lineups" role="group" aria-label="King’s guards">
          ${lineups.map(({name,guards})=>`<button data-guards="${guards}" aria-pressed="${guards===s.enemy.guards}">
            ${name}<small>${guards} ${guards===1?'guard':'guards'}</small>
          </button>`).join('')}
        </div>`:''}
        <button data-duel-start>Start duel ${icon('ChevronRight',17)}</button>
      </div>`:''}
    <div class="sb-confirm" role="dialog" aria-modal="true" aria-label="Leave battle" hidden>
      <div><h2>Leave battle?</h2>
      <p>${duel?'End this duel?':practice?'Practice does not affect land or items.':s.pve?'You will forfeit this attempt.':noLand?'You will lose the raid. No land is at stake.':'You will lose your staked land.'} ${s.mode==='targets'||duel?'':'The battle continues while you decide.'}</p>
      <button class="sb-stay">Keep fighting</button><button class="sb-forfeit">${practice?'Leave':'Forfeit'}</button></div>
    </div>`
}
const set=(el:Element,text:string)=>{ if (el.textContent!==text) el.textContent=text }

const attackNames:Record<Attack,string>={
  sweep:'Sweep',charge:'Charge',combo:'Combo',roar:'Roar',slam:'Slam',
  sword:'Sword',spear:'Spear',shield:'Bash',bow:'Arrow',signal:'Burst',
}

function hud(root:HTMLElement,s:Battle,opts:Handlers,view:typeof preferences) {
  const find=(query:string)=>root.querySelector<HTMLElement>(query)!
  const h=s.setup.hero,king=s.foes[0],C=stag.combat,moves=commands()
  const duel=usesKingCombat(s.setup),raid=isRaid(s.setup)
  const hp=find('#sb-hp'),stamina=find('#sb-sp')
  const [hpBar,spBar]=root.querySelectorAll<HTMLElement>('.sb-bars i')
  const [lost,cost]=root.querySelectorAll<HTMLElement>('.sb-bars em')
  const boss=find('.sb-enemy div b'),bossBar=find('.sb-enemy i'),guards=find('.sb-enemy small b')
  const timer=find('.sb-clock strong'),pace=find('.sb-clock small'),warning=find('.sb-warning'),buffs=find('.sb-effects')
  const cue=find('.sb-warning span'),time=find('.sb-warning b'),meter=find('.sb-warning i')
  const nameplate=find('.sb-enemy strong'),feedback=find('.sb-feedback')
  const belt=[...root.querySelectorAll<HTMLButtonElement>('.sb-belt button')].map(el=>({el,label:el.querySelector('span')!}))
  const actions=[...root.querySelectorAll<HTMLButtonElement>('[data-skill]')].map(el=>
    ({el,label:el.querySelector('span')!,price:el.querySelector('small')!}))
  const light=find('[data-stick=cast]'),stickLabel=find('[data-stick=cast] strong')
  find('.sb-enemy em').textContent=s.setup.mode==='duel'?'King’s Duel':s.setup.pve && !opts.practice?'Training':opts.defender
  const bar=(el:HTMLElement,value:number)=>{
    const transform='scaleX('+Math.max(0,Math.min(1,value))+')'
    if (el.style.transform!==transform) el.style.transform=transform
  }
  const countdown=(end:number)=>Math.ceil((end-s.time)/1000)
  const display=(value:number)=>value>0?Math.max(.1,Math.round(value*10)/10):0
  let costEnd=0,needed=0,noticeEnd=0,notice=''
  function effect(e:Effect) {
    if(duel&&view.hints){
      const tip=e.kind==='trample'?'Guard trampled':e.kind==='break'?'Shield broken':
        e.kind==='evade'?'Perfect dash':e.kind==='counter'?'Counter hit':
        e.kind==='bash'?'Bash · +'+shieldBash.delay/1000+'s':e.kind==='parry'?'Parried':e.kind==='miss'?e.label:undefined
      if(tip){
        notice=tip
        noticeEnd=s.time+650
      }
    }
    if(s.setup.mode==='targets'&&view.hints){
      if(e.kind==='miss'){
        noticeEnd=s.time+950
        notice=e.label??'Miss'
      }else if(e.kind==='hit'||e.kind==='critical'){
        noticeEnd=s.time+700
        notice=(e.kind==='hit'?'Hit':'Critical')+' · '+display(e.amount??0)+' damage'
      }
    }
    if(e.kind==='shield'&&view.hints){
      noticeEnd=s.time+850
      notice=touchScreen.matches?'Shield · Use Heavy':'Shield · Right click or K'
    }
    if (e.kind!=='cost') return
    if (!e.amount) {
      noticeEnd=s.time+1100
      notice=e.label??''
      return
    }
    costEnd=s.time+600
    needed=e.amount
    bar(cost,needed/h.stamina)
  }
  function guide(openUntil:number,canCounter:boolean,canBash:boolean) {
    const touch=touchScreen.matches
    const heavy=touch?'Heavy':'RMB / K',parry=touch?(duel?'Shield':'Block'):'Q',dash=touch?'Dash':'Space'
    const attacker=s.foes.find(e=>e.hp>0 && e.windup),z=attacker?.windup
    let state='hint',text='',remaining=0,parryFlash=false
    if (view.hints && openUntil>s.time && !s.outcome && s.action?.kind!=='counter') {
      state='counter'
      text=(canCounter?'Counter':'Get close & aim')+' · '+heavy
      remaining=openUntil-s.time
      meter.style.setProperty('--charge',100*Math.min(1,remaining/C.openingMs)+'%')
    } else if (view.hints && z?.kind==='charge' && attacker) {
      const {locked,clear}=chargeGuide(s.player,attacker,z,s.time)
      state=clear?'clear':locked?'escape':'track'
      text='Charge · '+(clear?'Clear':locked?'Sidestep now':duel&&s.foes[1]?.hp?'Line up the guard':'Wait for lock')
      // Count down to the first safe sidestep, not the start of travel.
      if(!locked){
        remaining=z.lock-s.time
        meter.style.setProperty('--charge',100*(s.time-z.start)/(z.lock-z.start)+'%')
      }
    } else if (view.hints && z) {
      const {kind}=z,locked=s.time>=z.lock
      const unblockable=kind==='slam' || kind==='signal'
      const span=z.impact-z.start
      remaining=Math.max(0,z.impact-s.time)
      const lead=unblockable?C.invulnerableMs:C.parryMs
      const now=duel?remaining<=lead:remaining<lead
      const clear=kind!=='roar' && locked && !inside(s.player,z)
      state=clear?'hint':now?'now':'danger'
      let hint=''
      if (clear) hint='Clear'
      else if (unblockable) hint=s.stamina<C.dashCost?'Move out':touch?'Dash':dash+' · Dash'
      else if (kind==='roar') hint=heavy+' to interrupt'
      else if (kind==='bow') hint=s.stamina<C.blockCost?'Sidestep':'Hold '+parry+' or sidestep'
      else if (duel&&!facesSwing(s,attacker)) hint='Face attacker'
      else if (s.parryEnd>s.time) hint='Parrying'
      else if (canBash) hint=touch?'Tap Bash':'Q to bash'
      else if ((s.blocking || s.parryReady>s.time) && s.stamina<C.blockCost) hint='Move out'
      else if (s.blocking) hint='Guard up'
      else if (s.parryReady>s.time) hint='Hold '+parry
      else if (duel&&!now) hint=z.bashed?'Delayed':'Wait for flash'
      else {
        parryFlash=duel&&now&&s.action?.kind!=='dodge'
        hint=duel&&touch?'Parry now':parry+' · Parry'+(now?' now':'')
      }
      text=(duel&&kind==='shield'?'Guard':attackNames[kind])+(kind==='combo'?' '+((z.index??0)+1):'')+' · '+hint
      meter.style.setProperty('--window',100*lead/span+'%')
      meter.style.setProperty('--charge',100*(1-remaining/span)+'%')
    } else if (view.hints && s.arrows.length) text='Arrow · Sidestep or hold '+parry
    else if (view.hints && s.setup.mode==='targets') {
      if(s.time<5500)text=touch?'Hold Light · 3-hit combo':'Hold left click or J · 3-hit combo · R to reset'
    }
    else if (duel) {
      if(view.hints&&raid&&!king.hp)text='Finish the guards'
      else if(view.hints&&s.time<900)text=touch?'Drag Light to aim · Tap to strike':'WASD to move · Click to strike'
    }
    else if (view.hints && s.setup.mode==='parry' && !s.feedback) text='Tap '+parry+' at the blade flash'
    else if (view.hints && s.setup.mode==='charge') text='Dash sideways after lock'
    if (warning.dataset.state!==state) warning.dataset.state=state
    if (warning.hidden===!!text) warning.hidden=!text
    set(cue,text)
    set(time,remaining && view.hints?(remaining/1000).toFixed(2)+'s':'')
    set(feedback,s.time<noticeEnd?notice:s.feedback??'')
    return {parryFlash,escape:state==='escape'}
  }
  function paint(aim?:Point) {
    let n=0,openUntil=0,garrisonHp=0,garrisonMax=0
    for (const e of s.foes) {
      if(e.role!=='king'){garrisonHp+=e.hp;garrisonMax+=e.max}
      if (e.hp<=0) continue
      if (e.role!=='king') n++
      if(!e.counterSpent)openUntil=Math.max(openUntil,e.openUntil)
    }
    const costWarning=costEnd>s.time
    set(hp,display(s.hp)+' / '+h.hp)
    set(stamina,costWarning?'Need '+needed:Math.floor(s.stamina+1e-9)+' / '+h.stamina)
    const cleanup=raid&&!king.hp&&garrisonMax>0
    set(boss,cleanup?display(garrisonHp)+' / '+display(garrisonMax):king.hp>0?display(king.hp)+' / '+display(king.max):'Down')
    set(nameplate,cleanup?'Garrison':s.phase===2?'Stag King · II':'Stag King · I')
    root.classList.toggle('sb-fury',s.phase===2 && king.hp>0)
    set(guards,duel&&!n?'Solo':n+(n===1?' guard':' guards'))
    if(s.setup.mode!=='targets')set(timer,clock((maxTicks-s.ticks)*1000/hz).slice(3))
    root.classList.toggle('sb-low',s.hp<=h.hp*.25)
    root.classList.toggle('sb-cost',costWarning)
    bar(hpBar,s.hp/h.hp)
    bar(lost,s.hp/h.hp)
    bar(spBar,s.stamina/h.stamina)
    bar(bossBar,cleanup?garrisonHp/garrisonMax:king.hp/king.max)
    const counter=(openUntil>s.time) && s.action?.kind!=='counter' && !!counterTarget(s,aim)
    const canBash=!!bashTarget(s)
    const {parryFlash,escape}=guide(openUntil,counter,canBash)
    const effects=[]
    if (pace.hidden===view.tempo) pace.hidden=!view.tempo
    if (s.perfectEnd>s.time) effects.push('Hit +'+C.perfectBonus*100+'% '+countdown(s.perfectEnd)+'s')
    if (s.rageEnd>s.time) effects.push('Rage '+countdown(s.rageEnd)+'s')
    if (s.shieldEnd>s.time) effects.push('Shield '+countdown(s.shieldEnd)+'s')
    if (s.poisonEnd>s.time) effects.push('Poison '+countdown(s.poisonEnd)+'s')
    if (s.roarEnd>s.time) effects.push('Guards +25% '+countdown(s.roarEnd)+'s')
    set(buffs,effects.join(' · '))
    belt.forEach(({el,label},i)=>{
      const item=s.bag[i], auto=item==='phoenix', wait=countdown(s.potionReady)
      const full=item==='health'&&s.hp>=h.hp || item==='energy'&&s.stamina>=h.stamina
      const disabled=!item || auto || wait>0 || full
      if (el.disabled!==disabled) el.disabled=disabled
      el.classList.toggle('sb-used',!item)
      set(label,!item?'Used':!auto && wait>0?wait+'s':titleCase(item))
    })
    actions.forEach(({el,label,price},i)=>{
      const [name,,,normalCost]=moves[i]
      const cost=name==='heavy'&&counter?0:normalCost
      const heavy=name==='heavy',melee=heavy || name==='light'
      const shield=duel&&name==='block',jab=shield&&thrusting(s)
      const active=s.action?.kind===name || heavy && s.action?.kind==='counter' ||
        name==='sprint'&&s.sprint || name==='block'&&(s.blocking || s.parryEnd>s.time || jab)
      const queued=melee&&s.queue?.key===(heavy?buttons.heavy:buttons.light)
      el.classList.toggle('sb-queued',queued)
      const cooldown=shield?s.bash?.ready??0:name==='spell'?s.spellReady:melee && !(heavy && counter)?s.attackReady:0
      const wait=Math.ceil((cooldown-s.time)/100)
      const low=name==='sprint'?s.exhausted:name==='block'?s.parryReady>s.time && s.stamina<cost:s.stamina<cost
      el.classList.toggle('sb-active',active)
      el.classList.toggle('sb-evade',name==='dodge'&&escape&&!active&&!low)
      el.classList.toggle('sb-riposte',heavy&&counter&&view.hints&&!low)
      el.classList.toggle('sb-counter',heavy && (openUntil>s.time && s.action?.kind!=='counter' || king.windup?.kind==='roar'))
      el.classList.toggle('sb-bash',shield&&canBash&&view.hints)
      el.classList.toggle('sb-parry',shield&&parryFlash)
      el.classList.toggle('sb-wait',!active && (low || !shield&&wait>0))
      const value=el.disabled?'0 power':wait>0?(wait/10).toFixed(1)+'s':!cost?'Free':String(cost)+(name==='sprint'?'/s':'')
      set(price,queued?'Queued':shield&&parryFlash?'Now':shield&&wait>0&&!jab?'Bash '+Math.ceil(wait/10)+'s':value)
      set(label,heavy && counter?'Counter':name==='block' && (s.parryEnd>s.time||parryFlash)?'Parry':
        shield?(canBash&&view.hints||jab?'Bash':s.blocking?'Block':'Shield'):skillLabel(name))
      if (name==='light') {
        light.classList.toggle('sb-wait',wait>0 || low)
        light.classList.toggle('sb-queued',queued)
        set(stickLabel,queued?'Queued':'Hold Light')
      }
    })
  }
  return {effect,paint}
}

export function playBattle(root:HTMLElement,opts:Handlers):()=>void {
  const events=new AbortController()
  const {signal}=events
  const frames=opts.initial.map(f=>[...f])
  const s=replay(createBattle(opts.setup),frames)
  const targets=s.setup.mode==='targets'
  const duel=s.setup.mode==='duel'
  let waiting=duel&&!!opts.practice&&!opts.retrying&&!s.ticks
  const view={...preferences,tempo:!!opts.practice && preferences.tempo,zones:targets||!!opts.practice && preferences.zones}
  let raf=0,done=false,sent=s.ticks
  const retry=opts.practice && opts.retry ? ()=>{
    if (done) return
    done=true
    opts.retry?.()
  }:undefined
  root.classList.add('sb-arena')
  root.classList.toggle('sb-duel',duel)
  root.classList.toggle('sb-raid',isRaid(s.setup))
  root.classList.toggle('sb-waiting',waiting)
  const choose=duel&&!!opts.practice&&!!opts.selectGuards&&!!opts.changeLineup
  root.innerHTML=markup(opts.setup,opts.practice,!!retry,opts.noLand,choose)
  const touch=()=>root.classList.toggle('sb-touch',touchScreen.matches)
  touch()
  touchScreen.addEventListener('change',touch,{signal})
  const find=(query:string)=>root.querySelector<HTMLElement>(query)!
  const panel=find('.sb-confirm'),options=find('#sb-options'),settingsButton=find('.sb-settings')
  bindGraphics(options)
  // Anchor both clocks whenever the tempo changes so that only future
  // practice ticks are slowed. Server battles always use the full elapsed time.
  let wall=0,game=0
  const rate=()=>view.tempo ? .65 : 1
  const elapsed=(now:number)=>game+(now-wall)*rate()
  // Free practice has no deadline or replay upload. Pause it in a hidden tab
  // instead of simulating the entire absence on return.
  let hiddenAt:number|undefined=waiting?0:undefined
  const limit=()=>Math.min(targets?Infinity:maxTicks,Math.max(0,elapsed(hiddenAt??opts.elapsed())*hz))
  if(targets)document.addEventListener('visibilitychange',()=>{
    if(document.hidden)hiddenAt=opts.elapsed()
    else if(hiddenAt!==undefined){
      wall+=opts.elapsed()-hiddenAt
      hiddenAt=undefined
    }
  },{signal})
  function checkpoint() {
    if (targets || sent===s.ticks || done) return
    sent=s.ticks
    opts.checkpoint(frames)
  }
  // Preserve the exact byte prefix of the previous checkpoint. In particular,
  // never grow its final run if the same input is held across a transmission.
  function advance(f:Frame) {
    if(targets){tick(s,f);return}
    const last=frames.at(-1)
    if (sent<s.ticks && last && f.every((v,i)=>!i||v===last[i])) last[0]++
    else frames.push(f)
    tick(s,f)
  }
  const resume=Math.floor(limit())
  while (!s.outcome && s.ticks<resume) advance(idle())
  const scene=battleScene(root,s,signal,view)
  const controls=battleControls(root,s,scene,signal,toggle,retry,sync)
  const display=hud(root,s,opts,view)
  const sound=battleSound(signal,view.sound,true)
  // Only this local duel is pausable. A server battle always uses wall time.
  function pauseDuel(){
    if(!duel)return
    const paused=waiting||document.hidden||!panel.hidden||!options.hidden
    if(paused&&hiddenAt===undefined){
      hiddenAt=opts.elapsed()
      // A synthesized tap can dispatch click after the final pointerup.
      // Finish the pre-pause ticks now, before clearing the original input.
      sync()
    }
    else if(!paused&&hiddenAt!==undefined){
      wall+=opts.elapsed()-hiddenAt
      hiddenAt=undefined
    }
    controls.pause(paused)
  }
  if(duel){
    if(waiting)controls.pause(true)
    if(choose){
      find('[data-change-lineup]').onclick=()=>{if(!done)opts.changeLineup?.()}
      const buttons=root.querySelectorAll<HTMLButtonElement>('[data-guards]')
      buttons.forEach((button,i)=>{
        button.onclick=()=>{
          const count=lineups[i].guards
          if(!waiting||!panel.hidden||!options.hidden||count===s.setup.enemy.guards)return
          // The hero and king are already bound to the HUD. Replace just
          // the guard roster at tick zero, retaining the warm renderer.
          s.setup.enemy.guards=count
          s.foes.splice(1,s.foes.length-1,...createBattle(s.setup).foes.slice(1))
          buttons.forEach(el=>el.setAttribute('aria-pressed',String(el===button)))
          opts.selectGuards?.(count)
          pausedPaint=-Infinity
        }
      })
    }
    const start=()=>{
      if(!waiting||!panel.hidden||!options.hidden)return
      waiting=false
      root.classList.remove('sb-waiting')
      pauseDuel()
      controls.frame() // consume the reset from the pre-fight screen
    }
    find('[data-duel-start]').onclick=start
    window.addEventListener('keydown',e=>{
      if(waiting&&e.code==='Enter'&&panel.hidden&&options.hidden&&!e.repeat&&
          !(e.target instanceof Element&&e.target.closest('button'))){
        e.preventDefault()
        start()
      }
    },{signal})
    document.addEventListener('visibilitychange',pauseDuel,{signal})
  }
  const visual=s.effect
  s.effect=e=>{
    visual?.(e)
    display.effect(e)
    sound.play(e)
  }
  function menu(open:boolean) {
    options.hidden=!open
    settingsButton.setAttribute('aria-expanded',String(open))
    pauseDuel()
  }
  function toggle() {
    if (done) return
    if (!options.hidden) { menu(false); return }
    panel.hidden=!panel.hidden
    if(duel)pauseDuel()
    else controls.pause(!panel.hidden)
    if (!panel.hidden) find('.sb-stay').focus({preventScroll:true})
  }
  settingsButton.onclick=()=>menu(options.hidden)
  root.addEventListener('pointerdown',e=>{
    if (!options.hidden && !(e.target as Element).closest('#sb-options,.sb-settings')) menu(false)
  },{signal})
  for (const el of options.querySelectorAll<HTMLButtonElement>('button[data-option]')) {
    const id=el.dataset.option as keyof typeof preferences
    function update() {
      el.setAttribute('aria-pressed',String(view[id]))
      set(el.querySelector('b')!,id==='tempo'?(view.tempo?'×0.65':'×1'):view[id]?'On':'Off')
    }
    el.onclick=()=>{
      if (id==='tempo') {
        const now=hiddenAt??opts.elapsed()
        game=elapsed(now)
        wall=now
      }
      view[id]=!view[id]
      if(!targets||id!=='zones')preferences[id]=view[id]
      if (id==='sound') sound.mute(!view.sound)
      update()
    }
    update()
  }
  if (retry) find('[data-retry]').onclick=retry
  find('.sb-exit').onclick=toggle
  find('.sb-stay').onclick=toggle
  find('.sb-forfeit').onclick=()=>{
    if (done || s.outcome) return
    checkpoint()
    done=true
    opts.forfeit()
  }
  function sync() {
    if (done || signal.aborted) return 0
    const target=limit(),until=Math.floor(target+1e-8)
    // Skip stale presentation cues after a long scheduling gap, without
    // stretching the timer or losing a recorded blur or release.
    const effect=s.effect
    if (until-s.ticks>hz) s.effect=undefined
    while (!s.outcome && s.ticks<until) advance(controls.frame())
    s.effect=effect
    return Math.max(0,target-until)
  }
  let pausedPaint=-Infinity
  function loop() {
    if (done || signal.aborted) return
    // A paused duel has a static simulation. Keep resize and menu feedback
    // responsive without continuously drawing a full 3D scene on a phone.
    const paused=duel&&hiddenAt!==undefined
    if(paused&&performance.now()-pausedPaint<100){
      raf=requestAnimationFrame(loop)
      return
    }
    pausedPaint=paused?performance.now():-Infinity
    const alpha=sync()
    const aim=scene.paint(controls.pointer(),alpha,paused)
    display.paint(aim)
    if (s.outcome || !targets && s.ticks>=maxTicks) {
      done=true
      panel.hidden=true
      opts.finish(frames,s)
      return
    }
    if (!targets && s.ticks-sent>=hz*2) checkpoint()
    raf=requestAnimationFrame(loop)
  }
  window.addEventListener('pagehide',checkpoint,{signal})
  document.addEventListener('visibilitychange',()=>{if (document.hidden) checkpoint()},{signal})
  raf=requestAnimationFrame(loop)
  return ()=>{
    done=true
    events.abort()
    cancelAnimationFrame(raf)
    s.effect=undefined
    root.classList.remove('sb-arena','sb-touch','sb-low','sb-fury','sb-cost','sb-duel','sb-raid','sb-waiting')
    root.replaceChildren()
  }
}
