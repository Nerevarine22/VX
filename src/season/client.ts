import '../style.css'
import {avatar,icon} from '../ui.ts'
import {accrue,epoch,hero} from './economy.ts'
import {mockDefense} from './metrics.ts'
import {castles,types,reserve,canBuy,raidPlan,raidNeighbors,stakes,type Parcel} from './land.ts'
import {mountField} from './field.ts'
import {mountCastle} from './castle.ts'
import {secondsToUnit,unitTime} from './guidance.ts'
import {day,label,home,rivalPanel,property,journal,result,practiceResult,wallet} from './view.ts'
import {send,identity,signedIn,useInvite,watch,local,publicSeats,now} from './network.ts'
import {testSeats,testSeat} from '../world/testAccess.ts'
import type {Session,Command,Offer,Purchase,Expedition,Report,Update} from './protocol.ts'
import {raidSetup,trainingSetup,type Setup,type Frame} from './battle.ts'
import './season.css'

document.body.innerHTML=`<div id="ks-shell" hidden>
  <div id="ks-bar">
    <button data-do="locate" class="ks-brand" aria-label="Center my castle"><img src="/crest.svg" alt="">Timeline Tactics</button>
    <div id="ks-stores" role="group" aria-label="Resources and income"></div>
    <div class="ks-nav"><button id="ks-day" data-do="settings"></button>
    <button data-do="rank" class="ks-icon" aria-label="Standings">${icon('Trophy')}</button>
    <button data-do="settings" class="ks-icon" title="How to play and settings" aria-label="How to play and settings">${icon('CircleHelp')}</button></div>
  </div>
  <div id="ks-lower"><div id="ks-map"></div><div id="ks-side">
    <button data-do="toggle" aria-label="Toggle map panel" id="ks-grip"></button>
    <div id="ks-brief"></div><div id="ks-detail"></div>
  </div></div></div>
  <div id="ks-castle" hidden></div><div id="ks-fight" hidden></div>
  <dialog id="ks-reset" aria-labelledby="ks-reset-title">
    <h2 id="ks-reset-title">Reset stats?</h2>
    <p id="ks-reset-label"></p>
    <p>Restore starting resources, hero, potions, defense, Glory and daily allowances. Land and battle history stay unchanged.</p>
    <div class="ks-quick"><button data-do="cancel-reset" autofocus>Cancel</button><button data-do="confirm-reset">Reset stats</button></div>
  </dialog>
  <div id="ks-screen"><div class="ks-paper">Opening the frontier…</div></div>
  <div id="ks-toast" role="status" hidden></div>`
const el=(id:string)=>document.getElementById('ks-'+id)!
const entryTarget=new URLSearchParams(location.search).get('raid')
const shell=el('shell'), detail=el('detail'), side=el('side'), castle=el('castle'), fight=el('fight'), screen=el('screen')
const resetDialog=el('reset') as HTMLDialogElement
let resetRequest:Command|undefined
resetDialog.onclose=()=>{resetRequest=undefined}
let field:ReturnType<typeof mountField>
let s:Session
let source=0, walletKey=''
let mode:'home'|'rival'|'plot'|'rank'|'log'|'settings'='home'
let plots=false,defender:number|null=null,cell:string|null=null,k=1
const blank=():Parcel=>({own:[],target:[]})
let group:Parcel|null=null,pins=blank(),price:Purchase|null=null,offer:Offer|null=null
let reason='',tab='',serial=0,busy=false,pendingRefresh=false,watching=false,online=false
let refresh:Promise<void>|undefined
let running='',stop:(()=>void)|undefined,showing:Report|undefined
const warn=(e:unknown)=>e instanceof Error?e.message:String(e)
let timer=0
function toast(message:string){
  clearTimeout(timer)
  const tip=el('toast')
  tip.textContent=message
  tip.hidden=false
  timer=window.setTimeout(()=>tip.hidden=true,3500)
}
function overlay(html:string) {
  screen.innerHTML=`<div class="ks-paper">${html}</div>`
  screen.hidden=false
}
function draw(changed:string[]=[]){
  if(!s||shell.hidden)return
  field.draw(s,s.seat,defender,group,cell,changed)
}
function projected(){
  const p=structuredClone(s.player)
  accrue(p,Math.max(p.lastSec,Math.min(Math.floor(now()/1000),s.ends??Infinity)))
  return p
}
function bar(p=projected()){
  const key=p.wallet.join()
  if(walletKey!==key){
    el('stores').innerHTML=wallet({...s,player:p})
    walletKey=key
  }
  el('day').innerHTML=`<i class="${online?'live':''}"></i>${day(s)}<small>${online?'Raid test':'Reconnecting'}</small>`
}
function panel(reset=false){
  if(!s||shell.hidden)return
  const current={...s,player:projected()}
  bar(current.player)
  const brief=el('brief')
  const summary=mode==='rival'&&defender!==null?label(defender):mode==='plot'?cell:label(s.seat)
  brief.innerHTML=`<button data-do="toggle">${avatar(defender??s.seat)}<b>${summary}</b>${icon('ChevronDown',14)}</button>
    ${mode==='home'?`<button data-do="castle">${icon('Castle',17)}Castle</button><button data-do="quick-raid">${icon('Swords',17)}Raid</button>`:`<button data-do="toggle">${mode==='rival'?'Raid':'Details'}</button><button data-do="back">Close</button>`}`
  const expanded=!reset&&detail.querySelector('.ks-enemy[open]')
  const scroll=reset?0:detail.querySelector('.ks-preview-scroll')?.scrollTop
  detail.innerHTML=mode==='home'?home(current,plots):mode==='rival'?rivalPanel(current,defender!,k,group,pins,offer,reason):
    mode==='plot'?property(current,cell!,price,reason):journal(current,mode)
  if(expanded)detail.querySelector('.ks-enemy')?.setAttribute('open','')
  if(scroll)detail.querySelector('.ks-preview-scroll')?.scrollTo(0,scroll)
  if(reset)detail.scrollTop=0
}
function clear(){
  ++serial
  defender=null;cell=null;group=null;price=null;offer=null;reason='';pins=blank()
}
function main(compact=true){
  clear()
  mode='home'
  side.classList.toggle('compact',compact)
  panel(true)
  draw()
}
function pickList(land:boolean){
  plots=land
  main(false)
  if(matchMedia('(max-width:790px), (max-height:600px)').matches){
    const choices=detail.querySelector<HTMLElement>('.ks-tabs')
    if(choices)detail.scrollTop+=choices.getBoundingClientRect().top-detail.getBoundingClientRect().top
  }
}
function closeCastle(){
  castle.hidden=true
  shell.hidden=false
  if(mode==='rival'&&defender!==null)void quote(true)
  else if(mode==='plot'&&cell)void inspect(cell,!!price?.rescue)
  else main()
}
function showCastle(){
  if(castle.hidden)return
  const player=projected()
  bar(player)
  mountCastle(castle,{...s,player,types,tab,source,
    returnLabel:mode==='rival'?'Back to raid':mode==='plot'?'Back to land':undefined,
    close:closeCastle,
    expand:()=>{castle.hidden=true;shell.hidden=false;pickList(true)},
    send:async cmd=>{
      if(busy)throw Error('Please wait for the previous action.')
      await work(async()=>{
        if(cmd.action==='pve')return begin({action:'pve'})
        await change(cmd)
        await sync()
      })
    }})
}
function openCastle(next='',unit=0){
  tab=next
  source=unit
  shell.hidden=true
  castle.hidden=false
  showCastle()
}
async function sync(){
  const next=(await send({action:'view'})).session!
  if(s&&next.seat===s.seat&&(next.revision<s.revision||next.version<s.version))return
  const refreshOffer=s&&(s.version!==next.version||s.epoch!==next.epoch||next.revision!==s.revision)
  s=next
  if(s.run&&!running&&!showing){
    running=s.run.id
    await launch(s.run)
  }else if(!running&&!showing){
    if(!castle.hidden)showCastle()
    else if(mode==='rival'&&refreshOffer){pins=blank();k=1;void quote()}
    else {panel();draw()}
  }
}
function scheduleSync(){
  if(busy||running||showing){pendingRefresh=true;return}
  const task=work(sync)
  refresh=task
  void task.catch(e=>toast(warn(e))).finally(()=>{if(refresh===task)refresh=undefined})
}
function patch(pkt:Update){
  if(!s||pkt.season!==s.season||pkt.revision<=s.revision)return
  if(running||busy||showing){pendingRefresh=true;return}
  if(pkt.revision!==s.revision+1){scheduleSync();return}
  if(pkt.resetSeat!==undefined){
    if(pkt.resetSeat===s.seat)toast('This castle’s stats were reset.')
    scheduleSync()
    return
  }
  s.revision=pkt.revision
  for(const id of pkt.cells){
    if(pkt.owner!==undefined)s.owners[id]=pkt.owner
    if(pkt.lock)s.locks[id]=pkt.lock
    else delete s.locks[id]
  }
  const change=pkt.change
  if(change){
    if(change.to!==null)for(const id of change.cells)s.owners[id]=change.to
    s.recent.unshift(change)
    s.captured=[...new Set([...s.captured,...change.cells])]
    if(change.defender===s.seat||change.attacker===s.seat){
      toast(change.to===null?(change.outcome==='void'?'Raid cancelled':'Raid complete · No land changed'):label(change.to)+' captured '+change.cells.join(' · '))
      scheduleSync()
    }
  }
  if(cell&&pkt.cells.includes(cell)||group&&pkt.cells.some(id=>group!.own.includes(id)||group!.target.includes(id))){
    main()
    toast('The border changed. Review your selection.')
  }
  panel()
  draw(pkt.captured??[])
}
async function work(fn:()=>Promise<void>){
  if(busy)return
  busy=true
  shell.setAttribute('aria-busy','true')
  try{await fn()}
  finally{
    busy=false
    shell.removeAttribute('aria-busy')
    if(pendingRefresh&&!running&&!showing){
      pendingRefresh=false
      scheduleSync()
    }
  }
}
function change(command:Command){
  return send({...command,epoch:s.epoch,version:s.version,id:crypto.randomUUID()})
}
async function quote(reset=false){
  const mark=++serial
  offer=null;reason=''
  group=s.used.includes(defender!)?null:raidPlan(s,s.seat,defender!,k,pins)
  panel(reset);draw()
  if(!group||s.used.includes(defender!))return
  try{
    const res=await send({action:'quote',defender,...group})
    if(mark===serial){offer=res.offer!;panel()}
  }catch(err){
    if(mark===serial){reason=warn(err);panel()}
  }
}
function pin(id:string){
  if(!stakes(s,s.seat,defender!,1)){
    toast(group?.own.length?'This raid uses the nearest available tiles.':'No land is at stake in this raid.')
    return
  }
  const name=s.owners[id]===s.seat?'own':'target'
  const old=pins[name]
  const next=old.includes(id)?old.filter(n=>n!==id):[...old,id].slice(-k)
  const candidate={...pins,[name]:next}
  if(!raidPlan(s,s.seat,defender!,k,candidate)){
    toast('Choose connected lands touching the same border.')
    return
  }
  pins=candidate
  void quote()
}
async function inspect(id:string,rescue=false){
  clear()
  mode='plot';cell=id
  const mark=serial
  panel(true);draw()
  if(s.owners[id]!==undefined)return
  if(!canBuy(s,s.seat,id,rescue)&&!rescue){
    reason=reserve.has(id)?'Reserved for a castle without land.':types[id]==='water'?'Water cannot be settled.':'Choose free land beside your castle or an unlocked plot.'
  }else{
    try{
      const res=await send({action:'inspect',cell:id,rescue})
      if(mark!==serial)return
      price=res.purchase!
    }catch(err){if(mark!==serial)return;reason=warn(err)}
  }
  panel()
}
function preview(seat:number){
  clear()
  mode='rival';defender=seat;k=1
  side.classList.remove('compact')
  void quote(true)
}
function openFront(target:string|null){
  if(!target||running||showing)return
  // A shortcut only opens a preview. Starting a fight always requires a tap.
  const options=raidNeighbors(s,s.seat).filter(i=>!s.used.includes(i))
  const id=target==='auto'
    ?options.find(i=>raidPlan(s,s.seat,i)?.own.length)??options[0]??-1
    :castles.findIndex(c=>c.home===target)
  if(id<0||id===s.seat){pickList(false);return}
  preview(id)
  field.focus(target==='auto'?castles[s.seat].home:castles[id].home)
}
function pick(id:string){
  if(busy||!s||!types[id]||shell.hidden)return
  const owner=s.owners[id]
  if(types[id]==='castle'){
    if(s.seat===owner)openCastle()
    else preview(owner)
    return
  }
  if(mode==='rival'&&group&&(owner===defender||owner===s.seat)){
    pin(id)
    return
  }
  side.classList.remove('compact')
  if(owner!==undefined&&owner!==s.seat)preview(owner)
  else void inspect(id)
}
async function begin(cmd:Command){
  const {prepareBattle}=await import('./battleView.ts')
  await prepareBattle()
  const {run}=await change(cmd)
  if(!run)throw Error('Could not confirm the battle.')
  running=run.id
  await launch(run)
}
// Demo sparring uses the normal raid simulation and a copy of the loadout.
// It never creates a server expedition, reserves inventory or submits a trace.
const drills={
  duel:{name:'King’s Duel',mode:'duel',quick:true},
  parry:{name:'Parry',mode:'parry',quick:false},
  charge:{name:'Charge',mode:'charge',quick:false},
  full:{name:'Full fight',mode:'full',quick:false,compare:'quick'},
  quick:{name:'Quick combat',mode:'full',quick:true,compare:'full'},
  targets:{name:'Targets',mode:'targets',quick:true,compare:'standardTargets'},
  standardTargets:{name:'Targets',mode:'targets',quick:false,compare:'targets'},
} as const
function isDrill(name:string|null):name is keyof typeof drills{return !!name&&Object.hasOwn(drills,name)}
let retryPractice:(()=>void)|undefined
function leavePractice(){
  stop?.();stop=retryPractice=undefined
  running=''
  screen.hidden=fight.hidden=true
  if(!s){raidLobby();return}
  shell.hidden=false
  const url=new URL(location.href)
  if(url.searchParams.has('drill')){
    url.searchParams.delete('drill')
    history.replaceState(null,'',url)
  }
  main()
  scheduleSync()
}
async function practice(d:number|keyof typeof drills){
  const {prepareBattle,playBattle}=await import('./battleView.ts')
  await prepareBattle()
  const p=s?.player
  const drill=typeof d==='number'?undefined:drills[d]
  const name=typeof d==='number'?label(d):drills[d].name
  const setup:Setup=typeof d==='number'?raidSetup('practice',{
    hero:hero(p?.active,p?.learned),enemy:(offer?.defender===d?offer.defense:mockDefense(d,s?.epoch??epoch(Math.floor(now()/1000)))).enemy,
    items:p?.items??[],pve:false,seed:crypto.getRandomValues(new Uint32Array(1))[0]}):
    trainingSetup(drills[d].mode,drills[d].quick)
  function retry(){
    if(busy)return
    void work(async()=>{
      // Compile the next arena before its first parry window starts.
      try{await prepareBattle();start(true)}
      catch(e){leavePractice();toast(warn(e))}
    })
  }
  const compare=drill&&'compare' in drill?()=>{
    void work(async()=>{
      try{await practice(drill.compare)}
      catch(e){leavePractice();toast(warn(e))}
    })
  }:undefined
  function start(retrying=false){
    stop?.();stop=undefined
    if(typeof d==='string'){
      const url=new URL(location.href)
      url.searchParams.set('drill',d)
      history.replaceState(null,'',url)
    }
    running='practice'
    shell.hidden=screen.hidden=true
    fight.hidden=false
    const at=performance.now()
    stop=playBattle(fight,{setup,compare,practice:true,retrying,initial:[],defender:'Practice · '+name,retry,
      elapsed:()=>(performance.now()-at)/1000,checkpoint:()=>{},
      finish:(_frames,b)=>{
        stop?.();stop=undefined;fight.hidden=true
        overlay(practiceResult(name,b.outcome==='win'?'Victory':b.stats.timedOut?'Time expired':'Defeat',b.stats))
      },forfeit:leavePractice})
  }
  retryPractice=retry
  try{start()}catch(err){leavePractice();throw err}
}
window.addEventListener('keydown',e=>{
  if(e.code==='KeyR'&&!e.repeat&&running==='practice'&&!stop&&!busy)retryPractice?.()
})
const reportKey=()=>s.season+'.'+s.seat+'.pending-result'
function unread(){
  try{return sessionStorage.getItem(reportKey())}catch{return null}
}
async function launch(r:Expedition){
  resetDialog.close()
  try{sessionStorage.setItem(reportKey(),r.id)}catch{/* The session is still recoverable on the server. */}
  shell.hidden=castle.hidden=screen.hidden=true
  fight.hidden=false
  const {playBattle,prepareBattle}=await import('./battleView.ts')
  await prepareBattle()
  let queue=Promise.resolve()
  const initialMs=now()-r.started,at=performance.now()
  function submit(action:'checkpoint'|'finish'|'forfeit',frames?:Frame[]){
    const trace=frames?.map(f=>f.slice())
    if(action!=='checkpoint')overlay('<h2>Resolving battle…</h2>')
    queue=queue.then(async()=>{
      if(running!==r.id)return
      const res=await send({action,raid:r.id,trace})
      if(res.report){await conclude(res.report);return}
      if(action!=='checkpoint'){
        const delay=Math.max(250,r.settleBy-now()+200)
        window.setTimeout(()=>{if(running===r.id)submit('finish')},delay)
      }
    }).catch(err=>{
      if(action==='checkpoint'){toast('Saving delayed. Retrying on the next checkpoint.');return}
      overlay('<h2>Waiting for the server</h2><p id="ks-failure"></p><button class="ks-primary" id="ks-retry">Retry submission</button>')
      el('failure').textContent=warn(err)
      el('retry').onclick=()=>submit(action,trace)
    })
  }
  stop=playBattle(fight,{setup:r.setup,initial:r.trace,gloryOnly:r.defender>=0&&!r.own.length,elapsed:()=>(initialMs+performance.now()-at)/1000,
    defender:label(r.defender),checkpoint:frames=>submit('checkpoint',frames),finish:frames=>submit('finish',frames),forfeit:()=>submit('forfeit')})
}
async function conclude(report:Report){
  stop?.();stop=undefined
  fight.hidden=true
  // The snapshot already includes the transfer and any earlier socket events.
  pendingRefresh=false
  const reply=await send({action:'view'})
  s=reply.session!
  showing=report;running=''
  overlay(result(s,report))
}
async function connect(seat?:number){
  const data=await send({action:'view'},seat===undefined?undefined:await identity(seat))
  s=data.session!
  screen.hidden=castle.hidden=true
  shell.hidden=false
  field??=mountField(el('map'),pick)
  plots=false
  main()
  if(s.run){
    running=s.run.id
    await launch(s.run)
  }
  if(!s.run&&s.last&&s.last.id===unread()){
    showing=s.last
    overlay(result(s,showing))
  }
  if(!watching){
    watching=true
    watch(patch,ok=>{online=ok;bar();if(ok)scheduleSync()})
  }
}
async function action(btn:HTMLElement){
  const a=btn.dataset.do!,n=Number(btn.dataset.n),id=btn.dataset.cell!
  if(running==='practice' && !stop && !busy){
    if(a==='practice-exit')leavePractice()
    else if(a==='practice')retryPractice?.()
    else if(local&&isDrill(a))return work(()=>practice(a))
    return
  }
  if(a==='seat'&&!running&&!showing&&!busy&&(local||publicSeats)){
    const entering=!s
    if(entering&&publicSeats)el('reason').textContent='Opening castle…'
    return work(async()=>{
      await connect(n)
      if(entering&&publicSeats)openFront(entryTarget)
    }).catch(e=>{if(!s)startError(e);else toast(warn(e))})
  }
  if(!s&&a==='guest-raid'&&!running)return work(async()=>{
    btn.textContent='Preparing arena…'
    try{await practice(1)}finally{btn.textContent='Start practice raid'}
  })
  if((a==='continue'||a==='rematch')&&showing){
    try{sessionStorage.removeItem(reportKey())}catch{/* Optional result marker. */}
    const {cells,defender:opponent}=showing
    showing=undefined;screen.hidden=true;shell.hidden=false
    main()
    draw(cells)
    if(a==='rematch'&&opponent>=0){
      if(pendingRefresh){
        pendingRefresh=false
        await work(sync)
        if(running||busy)return
      }
      if(!raidPlan(s,s.seat,opponent))return work(()=>practice(opponent))
      // The last transfer changed the border. Always get a new one-tile
      // preview and wait for an explicit start before reserving land.
      preview(opponent)
      field.focus(castles[s.seat].home)
      return
    }
    scheduleSync()
    return
  }
  if(!s||running||showing)return
  if(a==='cancel-reset'){resetDialog.close();return}
  if(a==='confirm-reset'&&resetDialog.open&&resetRequest){
    if(busy)return toast('Syncing the castle. Try again in a moment.')
    const request=resetRequest
    resetDialog.close()
    return work(async()=>{
      await send(request)
      try{sessionStorage.removeItem(reportKey())}catch{/* Optional marker. */}
      main()
      await sync()
      toast('Stats reset · Land kept')
    })
  }
  // A socket reconnect can start a background view just as Start is tapped.
  // Wait for it only while the player is looking at the same confirmed offer.
  if(a==='start'&&busy&&refresh&&offer){
    const selected=offer
    btn.textContent='Checking raid…'
    btn.setAttribute('disabled','')
    await refresh
    if(running||showing||document.hidden||offer!==selected||mode!=='rival')return
  }
  if(busy&&a!=='quick-raid')return toast('Syncing the castle. Try again in a moment.')
  if(a==='reset-stats'&&s.ends===null){
    resetRequest={action:'resetStats',epoch:s.epoch,version:s.version,id:crypto.randomUUID(),confirmSeat:s.seat}
    el('reset-label').textContent='This affects everyone playing as '+label(s.seat)+'. It cannot be undone.'
    resetDialog.showModal()
    return
  }
  if(local&&isDrill(a)&&!s.run)return work(()=>practice(a))
  if(a==='toggle'){side.classList.toggle('compact');return}
  if(a==='back'||a==='locate'){
    main()
    if(a==='locate')field.focus(castles[s.seat].home)
    return
  }
  side.classList.remove('compact')
  if(a==='income')return openCastle('lands',n)
  if(a==='quick-raid')return openFront('auto')
  if(a==='castle'||['hero','defense','alchemy','market','pve'].includes(a))return openCastle(a==='castle'?'':a)
  if(a==='raidlist'||a==='landlist')return pickList(a==='landlist')
  if(a==='rival'||a==='switch-rival'){preview(n);field.focus(castles[s.seat].home);return}
  if(a==='stake'){k=n;pins=blank();return quote()}
  if(a==='pin')return pin(id)
  if(a==='log'||a==='settings'||a==='rank'){clear();mode=a;panel(true);draw();return}
  if(a==='land'||a.startsWith('return-')){
    const chosen=id||a.slice(7)
    field.focus(chosen)
    await inspect(chosen,a!=='land')
    return
  }
  if(a==='start'&&offer){
    const {own,target,defender,tag}=offer
    btn.textContent='Preparing raid…'
    btn.setAttribute('disabled','')
    return work(()=>begin({action:'start',own,target,defender,tag}))
  }
  if(a==='practice' && mode==='rival' && defender!==null && !s.run){
    const d=defender
    return work(()=>practice(d))
  }
  if(a==='buy'&&price){
    const {cell,tag,rescue}=price
    return work(async()=>{
      await change({action:'buy',cell,tag,rescue})
      await sync()
      main()
      draw([cell])
      toast('Settled '+cell+' · Production updated')
    })
  }
  if(a==='hour'||a==='day')return work(async()=>{
    const data=await send({action:'advance',hours:a==='hour'?1:24})
    s=data.session!
    main()
    toast(a==='hour'?'Advanced one hour':'New day · Defenses and daily limits updated')
  })
}
document.body.addEventListener('click',e=>{
  const button=(e.target as HTMLElement).closest<HTMLElement>('[data-do]')
  if(!button)return
  void action(button).catch(err=>{toast(warn(err));if(s&&!running){main();scheduleSync()}})
})
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!resetDialog.open&&!busy&&s&&!running&&!showing){
    if(!castle.hidden){
      castle.querySelector<HTMLButtonElement>('[data-close]')?.click()
      return
    }
    main()
  }
})
// Update the clock without touching inputs or the scroll position every second.
window.setInterval(()=>{
  if(!s||castle.hidden||document.hidden||busy||running)return
  const p=projected()
  if(p.wallet.join()!==walletKey){showCastle();return}
  const timer=castle.querySelector<HTMLElement>('[data-credit]')
  if(!timer)return
  const seconds=secondsToUnit(p,Number(timer.dataset.credit))
  if(seconds!==null)timer.textContent=unitTime(seconds)
},1000)
window.setInterval(()=>{
  if(!s||running||showing||busy)return
  if(castle.hidden){
    const player=projected()
    if((mode==='rival'||mode==='plot')&&player.wallet.join()!==walletKey)panel()
    else bar(player)
  }
  if(epoch(Math.floor(now()/1000))!==s.epoch&&(s.ends===null||now()<s.ends*1000))scheduleSync()
},5000)
window.setInterval(()=>{if(s&&!document.hidden&&!running&&!showing&&!busy)scheduleSync()},60000)
function raidLobby(message=''){
  shell.hidden=true
  overlay(`<div class="ks-raid-banner"><h1>Castle raid</h1></div>
    ${publicSeats?`<section id="ks-join">
      <b>Choose a test castle</b>
      <small>Land and resources are shared with other testers.</small>
      ${testSeats.map(i=>`<button class="ks-enter" data-do="seat" data-n="${i}">${avatar(i)}${label(i)}${icon('ChevronRight',18)}</button>`).join('')}
      <p id="ks-reason" role="alert"></p>
    </section>`:`<form id="ks-join">
      <label for="ks-invite">Raid for territory</label>
      <small>Scan your castle QR or paste your private invite below.</small>
      <div><input id="ks-invite" type="password" required autocomplete="off" placeholder="Castle link or code">
      <button class="ks-primary" type="submit">Join</button></div>
      <p id="ks-reason" role="alert"></p>
    </form>`}
    <div class="ks-guest">
      <b>${icon('Swords',17)} The Stag King</b>
      <small>Guest battle · 120 seconds · No land or items at risk</small>
      <button class="ks-primary" data-do="guest-raid">Start practice raid</button>
    </div>
    <a href="/?world">Classic world</a>`)
  el('reason').textContent=message
  if(publicSeats)return
  el('join').onsubmit=e=>{
    e.preventDefault()
    if(busy||running)return
    void work(async()=>{
      const input=el('invite') as HTMLInputElement
      useInvite(input.value)
      input.value=''
      el('reason').textContent='Opening castle…'
      await connect()
      openFront('auto')
    }).catch(e=>raidLobby(warn(e)))
  }
}
function startError(e:unknown){
  if(!local&&!s)return raidLobby(warn(e))
  shell.hidden=true
  overlay('<h1>Raid playtest</h1><p id="ks-reason"></p>'+(local?'<button class="ks-primary" data-do="seat" data-n="0">Enter as '+label(0)+'</button>':'')+'<a href="/?world">Classic world</a>')
  el('reason').textContent=warn(e)
}
async function openSeason(){
  const url=new URL(location.href)
  const seat=url.searchParams.get('seat')
  const selected=local||publicSeats?testSeat(seat):undefined
  // Keep a selected profile in this tab. Never replay a switch on refresh.
  if(seat!==null || entryTarget!==null){
    url.searchParams.delete('seat')
    url.searchParams.delete('raid')
    history.replaceState(null,'',url)
  }
  if(!local&&selected===undefined&&!signedIn())return raidLobby()
  await connect(selected??(local&&!signedIn()?0:undefined))
  const drill=url.searchParams.get('drill')
  if(local&&isDrill(drill)&&!running&&!showing)return practice(drill)
  openFront(entryTarget)
}
void openSeason().catch(startError)
