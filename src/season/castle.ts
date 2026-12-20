import { pursuit, quick, raidStat } from './stag.ts'
import {
  createElement, ArrowLeft, Coins, Anvil, Wheat, Leaf, Gem, ArrowUp, ArrowDown,
  Swords, ShieldCheck, FlaskConical, MapPinned, Store, Sword, Shield, Crosshair, HeartPulse,
  Zap, Wind, Footprints, Timer, Backpack, WandSparkles, Plus, Minus, Trophy, CircleCheck,
  Eye, Heart, MessageCircle, Repeat2, Quote, ChartNoAxesCombined, UserRoundCheck, Crown, Skull,
  Flame, Feather, Mountain, Trees, Sprout, Pickaxe, Landmark, ChevronRight,
} from 'lucide'
import {
  cfg, canPay, hero, usedPoints, weight, type Daily, type Player, type Plot, type Skill, type Potion,
} from './economy.ts'
import { defenders, metricKeys, type Defense, type Metric } from './metrics.ts'
import './castle.css'

type Props = {
  player:Player, daily:Daily, types:Record<string,string>, defense:Defense, nextSlots:string[],
  epoch:number, seat?:number, tab:string, send:(cmd:Record<string,unknown>)=>Promise<void>, close:()=>void
}
const {economy:E,hero:H,combat:C,defense:D}=cfg
const tabs={
  lands:['Lands',MapPinned], hero:['Hero',Sword], alchemy:['Potions',FlaskConical],
  market:['Market',Store], defense:['Defense',ShieldCheck], pve:['PvE',Swords],
} as const
type Tab=keyof typeof tabs
const skillLabels={
  damage:['Sword',Sword],armor:['Armor',Shield],crit:['Critical chance',Crosshair],
  hp:['Health',HeartPulse],stamina:['Stamina',Zap],regen:['Stamina regen',Wind],
  move:['Move speed',Footprints],speed:['Attack speed',Timer],
  capacity:['Potion bag',Backpack],spell:['Spell',WandSparkles],
} as const
const plots={
  forest:['Forest',Trees], mountain:['Mountain',Mountain], plain:['Plain',Wheat],
  mine:['Gold mine',Pickaxe], herb:['Herbs',Sprout], shrine:['Shrine',Gem], ruin:['Ruins',Landmark],
} as const
const metricLabels={
  views:['Views',Eye],likes:['Likes',Heart],replies:['Replies',MessageCircle],reposts:['Reposts',Repeat2],
  quotes:['Quotes',Quote],smartFollowers:['Smart followers',UserRoundCheck],engagementRate:['Engagement',ChartNoAxesCombined],
} as const
const icons=[Coins,Trees,Anvil,Wheat,Leaf,Gem]
const levels=['I','II','III','IV','V']
const number=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2})
const percent=(n:number)=>number(n*100)+'%'
const title=(s:string)=>s[0].toUpperCase()+s.slice(1)
const disabled=(condition:boolean)=>condition?' disabled':''
const keys=<T extends object>(o:T)=>Object.keys(o) as (keyof T & string)[]
const icon=(i:typeof Coins,size=18)=>createElement(i,{width:size,height:size,'stroke-width':1.8,'aria-hidden':'true'}).outerHTML
const resource=(i:number,size=15)=>`<span class="ct-unit ct-u${i}">${icon(icons[i],size)}</span>`
const button=(action:string,label:string,html:string,off=false)=>
  `<button ${action} aria-label="${label}" title="${label}"${disabled(off)}>${html}</button>`
const reset=String(cfg.dayStartUtcHour).padStart(2,'0')+':00 UTC'

function amounts(values:number[],wallet?:number[]) {
  return values.map((v,i)=>v?`<span class="ct-amount${wallet && wallet[i]<v?' ct-short':''}" title="${number(v)} ${E.units[i]}" aria-label="${number(v)} ${E.units[i]}">
    ${resource(i)}${number(v)}</span>`:'').join('')
}
const fullCost=(cost:number[])=>cost.map((n,i)=>n?n+' '+E.units[i]:'').filter(Boolean).join(', ')
function purchase(p:Player,action:string,label:string,item:string,cost:number[]) {
  const afford=canPay(p.wallet,cost)
  const why=afford?'':'. Need '+fullCost(cost.map((n,i)=>Math.max(0,n-p.wallet[i])))
  const description=label.startsWith('Learn ')?'Learn '+item+' '+label.slice(6):label+' '+item
  return button(`class="ct-buy" ${action}`,description+' for '+fullCost(cost)+why,
    `<b>${label}</b><span>${amounts(cost,p.wallet)}</span>`,!afford || !!p.reserved)
}
function wallet(p:Player) {
  return `<div class="ct-wallet" aria-label="Treasury and daily production">${E.units.map((unit,i)=>
    `<div>${resource(i,20)}<span>${title(unit)}</span><strong>${number(p.wallet[i])}</strong>
    <small>+${number(p.rate100[i]/100)}/d</small></div>`).join('')}</div>`
}
function heading(label:string,note:string) {
  return `<div class="ct-heading"><h3>${label}</h3><span>${note}</span></div>`
}
function lands({player:p,daily:d,types}:Props) {
  const order=p.order.filter(id=>types[id]!=='ruin'), ruins=p.order.filter(id=>types[id]==='ruin')
  const quota=E.neutralMultipliersPct.length-d.settlementsUsed
  const rows=order.map((id,i)=>{
    const key=types[id] as Plot, share=weight(i+1), [name,glyph]=plots[key]
    const yieldPerDay=E.plots[key].daily.map(v=>v*share/100)
    return `<div class="ct-row ct-land"><span class="ct-rank">${i+1}</span>
      <span class="ct-land-art">${icon(glyph,20)}</span>
      <div class="ct-grow"><b>${name}</b><small>${id} · ${share}%</small></div>
      <strong>${share?amounts(yieldPerDay):'Idle'}</strong>
      <div class="ct-step">${button(`data-up="${i}"`,'Move '+id+' up',icon(ArrowUp),i===0)}
        ${button(`data-down="${i}"`,'Move '+id+' down',icon(ArrowDown),i===order.length-1)}</div></div>`
  }).join('')
  return `<div class="ct-split"><div>
    ${heading('Production priority',order.length+' plot'+(order.length===1?'':'s'))}
    <p>Your first ${E.bands[0][0]} plots earn full income. Reorder them to choose which keep producing at full rate as you expand.</p>
    <div class="ct-list">${rows || '<p>Your castle still earns its full income.</p>'}</div>
    ${ruins.length?`<p>Looted ruins · ${ruins.join(', ')}. They take no production slots.</p>`:''}
    <details><summary>Production by rank</summary>${E.bands.map(([end,pct],i)=>
      `<div class="ct-pair">Plots ${(E.bands[i-1]?.[0]??0)+1}–${end}<b>${pct}%</b></div>`).join('')}
      <div class="ct-pair">Later plots<b>0%</b></div></details>
    </div><div class="ct-side">
    <div class="ct-banner">${icon(MapPinned,22)}${p.order.length} plot${p.order.length===1?'':'s'} held</div>
    ${heading('Settlements',quota+' left today')}
    <p>${!p.order.length && !d.rescueUsed?'Return to the nearest plain for '+fullCost(E.rescueCost)+'. This uses a separate daily allowance.':
      quota?'Choose free land along your border. The second settlement costs '+E.neutralMultipliersPct[1]+'% of its base price.':
      'Your settlement allowance resets at '+reset+'.'}</p>
    ${button('class="ct-main" data-close','Return to map','View map '+icon(ChevronRight))}
    <h4>Castle income per day</h4><div class="ct-flow">${amounts(E.castlePerDay)}</div>
    <p>Your treasury includes this income. Land keeps earning while you’re away.</p>
    </div></div>`
}
function stat(key:Skill,value:number) {
  value=raidStat(key,value)
  if (key==='crit' || key==='armor') return percent(value)
  if (key==='speed' || key==='move') return number(value)+'×'
  if (key==='regen') return number(value)+'/s'
  return key==='spell' && !value?'Off':number(value)
}
function building(p:Player,building:string,name:string) {
  const skills=keys(H.skills).filter(k=>H.skills[k].building===building)
  const level=Math.max(...skills.map(k=>p.learned[k]??0))
  const points=usedPoints(p.active)
  const rows=skills.map(key=>{
    const {values,costs}=H.skills[key]
    const [label,glyph]=skillLabels[key]
    const step=p.active[key]??0, learned=p.learned[key]??0, cost=costs[learned]
    const shrink=key==='capacity' && p.items.length>=values[step]
    const next=cost?` · Next ${stat(key,values[learned+1])}`:''
    const control=learned?`<div class="ct-step">${button(`data-less="${key}"`,'Lower '+label,icon(Minus),!step || shrink || !!p.reserved)}
      ${button(`data-more="${key}"`,'Raise '+label,icon(Plus),step>=learned || points>=H.maxActivePoints || !!p.reserved)}</div>`:''
    return `<div class="ct-row ct-skill"><span class="ct-glyph">${icon(glyph,20)}</span>
      <div class="ct-grow"><b>${label} ${levels[step]}</b><small>${stat(key,values[step])}${next}</small>
      ${learned>step?`<small>Learned ${levels[learned]}</small>`:''}</div>
      ${control}${cost?purchase(p,`data-upgrade="${key}"`,'Learn '+levels[learned+1],label,cost):'<small>Max level</small>'}</div>`
  }).join('')
  return `<div class="ct-group">${heading(name, 'Level '+levels[level])}<div class="ct-list">${rows}</div></div>`
}
function heroPanel(p:Player) {
  const used=usedPoints(p.active)
  const starter=!used && !usedPoints(p.learned) && p.wallet[0]===E.start[0]
  const firstCost=H.skills.damage.costs[0][0]+H.skills.stamina.costs[0][0]
  return `<div class="ct-intro">${heading('Hero skills',used+' / '+H.maxActivePoints+' active points')}
    <div class="ct-pips" aria-hidden="true">${Array.from({length:H.maxActivePoints},(_,i)=>`<i class="${i<used?'ct-on':''}"></i>`).join('')}</div>
    <p>${starter?`Sword II and Stamina II together cost ${firstCost} gold. A mine costs ${fullCost(E.plots.mine.cost)}. A ×1 raid stays free.`:
      'Use + and − to equip learned levels for free. Each step above I uses one point.'}</p></div>
    <div class="ct-columns"><div>${building(p,'forge','Forge')}${building(p,'tower','Magic tower')}
      <p>Spell II ignores armor · ${C.spellCost} stamina · ${C.spellCooldown}s cooldown.</p>
      ${building(p,'alchemy','Alchemy lab')}</div>
      <div>${building(p,'training','Training grounds')}
      <h4>On the battlefield</h4>
      <p>Hold Light for a free three-hit combo. Heavy costs ${quick.combat.heavyCost} stamina and deals ${quick.combat.heavyMultiplier}× damage. Dodge costs ${quick.combat.rollCost}. Bash costs ${quick.combat.blockCost}.</p></div></div>`
}
const potionIcons={health:HeartPulse,energy:Zap,rage:Flame,shield:Shield,poison:Skull,phoenix:Feather}
function potionEffect(key:Potion) {
  const {value,seconds}=cfg.potions[key]
  return {
    health:`Restore ${value} HP`,energy:`Restore ${value} stamina`,
    rage:`+${percent(value)} physical damage for ${seconds}s`,
    shield:`−${percent(value)} incoming damage for ${seconds}s`,
    poison:`Next hit within ${seconds}s deals ${value} extra damage/s for ${seconds}s`,
    phoenix:`Revive once at ${percent(value)} HP`,
  }[key]
}
function bag(p:Player,edit:boolean) {
  const size=hero(p.active,p.learned).capacity
  const contents=Array.from({length:size},(_,i)=>{
    const key=p.items[i] as Potion|undefined
    if (!key) return `<span class="ct-empty">${i+1} · Empty</span>`
    const label=icon(potionIcons[key])+title(key)
    return edit ? button(`data-unpack="${i}"`,'Unpack '+title(key),label+icon(Minus,15),!!p.reserved) : `<span>${label}</span>`
  }).join('')
  return `${heading('Battle bag',p.items.length+' / '+size+' packed')}<div class="ct-bag">${contents}</div>`
}
function alchemy(p:Player) {
  const full=p.items.length>=hero(p.active,p.learned).capacity
  const rows=keys(cfg.potions).map(key=>{
    const packed=p.items.filter(k=>k===key).length
    const left=(p.inventory[key]??0)-packed
    const off=left<=0 || full || (key==='phoenix' && packed>0) || !!p.reserved
    return `<div class="ct-row ct-potion"><span class="ct-glyph">${icon(potionIcons[key],20)}</span>
      <div class="ct-grow"><b>${title(key)} · ${left} spare</b><small>${potionEffect(key)}</small></div>
      ${button(`class="ct-pack" data-pack="${key}"`,'Pack '+title(key),'Pack',off)}
      ${purchase(p,`data-craft="${key}"`,'Craft',title(key),cfg.potions[key].cost)}</div>`
  }).join('')
  return `<div class="ct-split"><div class="ct-side ct-bag-side">${bag(p,true)}
    <p>${full?'Tap a packed potion to remove it.':'Craft potions, then pack them for your next battle.'}
      Pack up to one Phoenix. Unused items return after battle.</p>
    ${button('data-tab="hero" data-bag-link class="ct-link"','Upgrade potion bag','Upgrade bag '+icon(ChevronRight,16))}
    </div><div>${heading('Alchemy lab','Recipes')}<p>Manual potions share a ${C.potionCooldown}s cooldown. Phoenix activates automatically.</p>
    <div class="ct-list">${rows}</div></div></div>`
}
function market({player:p,daily:d}:Props) {
  const left=E.marketMaxTrades-d.tradesUsed
  const rows=E.units.slice(1).map((unit,j)=>{
    const i=j+1, count=E.packSizes[i]
    const offer=(buy:boolean)=>{
      const price=buy?E.buyGold:E.sellGold, verb=buy?'Buy':'Sell'
      return button(`data-trade="${buy?'buy':'sell'}-${unit}"`,verb+' '+count+' '+unit+' for '+price+' gold',
        verb+' '+resource(0)+price,!left || (buy?p.wallet[0]<price:p.wallet[i]<count))
    }
    return `<div class="ct-row ct-trade">${resource(i,22)}<div class="ct-grow"><b>${count} ${unit}</b>
      <small>${number(p.wallet[i])} in stock</small></div>${offer(true)}${offer(false)}</div>`
  }).join('')
  return `<div class="ct-split"><div>${heading('Market',left+' trades left')}
    <p>Buy or sell one pack per trade. Both directions share the same daily limit.</p>
    <div class="ct-list">${rows}</div></div>
    <div class="ct-side"><div class="ct-banner">${icon(Coins,24)}${number(p.wallet[0])} gold</div>
      ${heading('Gold balance','After one trade')}
      <div class="ct-pair">Buy a pack<b>${left && p.wallet[0]>=E.buyGold?number(p.wallet[0]-E.buyGold):'Unavailable'}</b></div>
      <div class="ct-pair">Sell a pack<b>${left && p.wallet.some((v,i)=>i && v>=E.packSizes[i])?number(p.wallet[0]+E.sellGold):'Unavailable'}</b></div>
      <p>New trades open at ${reset}. Keep ${cfg.raid.feesGold[2]} gold for a ×3 raid or ${cfg.raid.feesGold[1]} for ×2. A ×1 raid is free.</p></div></div>`
}
function metricEffect(key:Metric,def:Defense) {
  const value=def.raw[key]
  if (value==null) return 'Missing'
  const slots=[key,...metricKeys.filter(k=>k!==key).slice(0,D.slots-1)]
  const e=defenders(def.raw,slots)
  return {
    views:'+'+(e.hp-D.base.hp)+' boss HP', likes:percent(e.armor)+' armor',
    replies:'+'+(e.guards-D.base.guards)+' guards',reposts:'+'+(e.damage-D.base.damage)+' damage',
    quotes:e.spellDamage+' spell damage',smartFollowers:'+'+e.elites+' elites',
    engagementRate:number(pursuit(e.swingSeconds))+'× pursuit',
  }[key]
}
function defensePanel({defense:def,nextSlots}:Props,selection:string[]) {
  const {enemy:e,sample}=def
  const metrics=metricKeys.map(key=>{
    const on=selection.includes(key), raw=def.raw[key]
    const value=raw==null?'—':key==='engagementRate'?percent(raw):number(raw)
    return `<button class="ct-metric" data-metric="${key}" aria-pressed="${on}"${disabled(!on && selection.length===D.slots)}>
      ${icon(metricLabels[key][1])}<span class="ct-grow"><b>${metricLabels[key][0]}</b><small>${value} · ${metricEffect(key,def)}</small></span>
      ${on?icon(CircleCheck):icon(Plus)}</button>`
  }).join('')
  const saved=nextSlots.every(key=>selection.includes(key))
  const source=sample?`${sample.source} · ${sample.profile} · ${new Date(sample.startSec*1000).toISOString().slice(0,10)} UTC`:'No eligible sample'
  const current=def.slots.map(k=>metricLabels[k][0]).join(' · ')
  const update=def.status==='stale'?'Using the previous day’s sample.':def.status==='base'?'Base defense only.':''
  return `<div class="ct-split"><div>
    ${heading('Next defense',selection.length+' / '+D.slots+' selected')}
    <p>Remove a selected card to choose another. Changes take effect at ${reset}.</p>
    <div class="ct-metrics">${metrics}</div>
    ${button('class="ct-main" data-save-defense','Save defense for next day',saved?'Scheduled for next day':'Save defense',saved || selection.length!==D.slots)}
    </div><div class="ct-side"><div class="ct-banner ct-defense">${icon(Crown,22)}Today’s defense</div>
    <b>${current}</b><p>${source} ${update}</p>
    <div class="ct-pair">Boss<b>${e.hp} HP · ${percent(e.armor)} armor</b></div>
    <div class="ct-pair">Guards<b>${e.guards} regular · ${e.elites} elite</b></div>
    <div class="ct-pair">Boss attack<b>${e.damage} · ${number(pursuit(e.swingSeconds))}× pursuit</b></div>
    <div class="ct-pair">Area spell<b>${e.spellDamage?e.spellDamage+' every '+D.base.spellSeconds+'s':'Off'}</b></div>
    <p>These effects apply to every defense today. Engagement needs ${D.minimumViewsForER} views. Test profiles use simulated X data.</p>
    </div></div>`
}
function pve({player:p,daily:d}:Props) {
  const h=hero(p.active,p.learned), left=E.pveDailyWins-d.pveWins
  return `<div class="ct-split"><div>
    <div class="ct-banner ct-arena">${icon(Swords,25)}Training grounds</div>
    ${heading('PvE battle',cfg.raid.seconds+' seconds')}
    <p>Defeat the boss and both guards. No land or raid attempts are at stake. Used potions are spent.</p>
    <div class="ct-pair">Boss<b>${D.base.hp*C.pveHpFactor} HP</b></div>
    <div class="ct-pair">${D.base.guards} guards<b>${D.base.guardHp*C.pveHpFactor} HP each</b></div>
    <h4>${left?left+' rewarded win'+(left===1?'':'s')+' left today':'Practice only · rewards reset at '+reset}</h4>
    ${left?`<div class="ct-flow">${amounts(E.pveReward)} ${icon(Trophy,16)} +${E.pveGlory} Glory</div>`:''}
    ${button('class="ct-main" data-pve','Start PvE battle',icon(Swords)+(left?'Start PvE battle':'Start practice'),!!p.reserved)}
    <h4>Perfect defense</h4>
    <p>Tap Q or the shield on green to delay a swing and keep your combo. Tap on gold to parry, then use Heavy within 1.2s and 3 m for a free counter.</p>
    <p>Avoid ground slams and charges. Step aside when the charge lane locks, then strike at the wall.</p>
    </div><div class="ct-side">${heading('Your hero',h.hp+' HP')}
    <div class="ct-pair">Stamina<b>${raidStat('stamina',h.stamina)} · +${raidStat('regen',h.regen)}/s</b></div>
    <div class="ct-pair">Sword<b>${h.damage} · ${percent(h.crit)} crit</b></div>
    <div class="ct-pair">Armor<b>${percent(h.armor)}</b></div>
    <div class="ct-pair">Spell<b>${h.spell || 'Off'}</b></div>
    ${button('data-tab="hero" class="ct-link"','Manage hero','Manage hero '+icon(ChevronRight,16))}
    ${bag(p,false)}
    ${button('data-tab="alchemy" class="ct-link"','Pack potions','Pack potions '+icon(ChevronRight,16))}
    </div></div>`
}

type View = { tab:Tab, requested:string, selection:string[], saved:string, epoch:number, seat?:number, busy:boolean }
const views=new WeakMap<HTMLElement,View>()

export function mountCastle(root:HTMLElement,props:Props) {
  const {player:p,types,tab,epoch,seat,nextSlots}=props
  const saved=nextSlots.join(',')
  const old=views.get(root)
  const view:View=old && old.requested===tab && old.seat===seat ? old :
    {tab:Object.hasOwn(tabs,tab)?tab as Tab:'lands',requested:tab,selection:[...nextSlots],saved,epoch,seat,busy:false}
  if (view.saved!==saved || view.epoch!==epoch) Object.assign(view,{saved,epoch,selection:[...nextSlots]})
  views.set(root,view)
  const content=()=>{
    switch (view.tab) {
      case 'lands': return lands(props)
      case 'hero': return heroPanel(p)
      case 'alchemy': return alchemy(p)
      case 'defense': return defensePanel(props,view.selection)
      case 'market': return market(props)
      case 'pve': return pve(props)
    }
  }
  const paint=(resetScroll=false)=>{
    const scroll=resetScroll?0:root.querySelector('.ct-body')?.scrollTop??0
    const details=!resetScroll && root.querySelector('.ct-body details[open]')
    const focus=root.querySelector<HTMLButtonElement>('button:focus-visible')
    const key=focus?.getAttributeNames().find(k=>k.startsWith('data-'))
    const nav=keys(tabs).map(key=>`<button data-tab="${key}" aria-pressed="${view.tab===key}">
      ${icon(tabs[key][1],19)}${tabs[key][0]}</button>`).join('')
    root.innerHTML=`<div class="ct-shell"><div class="ct-frame" role="dialog" aria-modal="true" aria-label="My castle">
      <div class="ct-head">
      ${button('data-close','Back to map',icon(ArrowLeft,20))}
      <h2>My castle</h2><span>${icon(Trophy,17)}${number(p.glory)} Glory</span></div>
      ${wallet(p)}
      <div class="ct-tabs" role="group" aria-label="Castle menu">${nav}</div>
      <div class="ct-body">${content()}</div><div class="ct-error" role="alert"></div>
      </div></div>`
    if (details) root.querySelector('.ct-body details')?.setAttribute('open','')
    root.querySelector('.ct-body')!.scrollTop=scroll
    const frame=root.querySelector<HTMLElement>('.ct-frame')!
    frame.onclick=click
    frame.onkeydown=event=>{
      if (event.key==='Escape') {
        event.stopPropagation()
        if (!view.busy) frame.querySelector<HTMLButtonElement>('[data-close]')!.click()
      }
    }
    const tab=root.querySelector<HTMLButtonElement>('.ct-tabs [aria-pressed="true"]')!
    if (focus && key) {
      const match=root.querySelector<HTMLButtonElement>(`button[${key}="${CSS.escape(focus.getAttribute(key)!)}"]:enabled`)
      ;(match??tab).focus({preventScroll:true})
    } else if (view!==old) tab.focus({preventScroll:true})
  }
  async function submit(cmd:Record<string,unknown>) {
    const frame=root.querySelector<HTMLElement>('.ct-frame')!
    frame.setAttribute('aria-busy','true')
    view.busy=true
    try {
      await props.send(cmd)
      if (cmd.action==='pve' && root.hidden) views.delete(root)
    } catch (error) {
      const message=root.querySelector('.ct-error')
      if (message) message.textContent=error instanceof Error?error.message:'Castle update failed.'
    } finally {
      view.busy=false
      frame.removeAttribute('aria-busy')
    }
  }
  function click(event:MouseEvent) {
    const target=(event.target as Element).closest('button')
    if (!target || target.disabled || view.busy) return
    const b=target.dataset
    if ('close' in b) {
      views.delete(root)
      props.close()
    } else if (b.tab) {
      view.tab=b.tab as Tab
      paint(true)
      if ('bagLink' in b) root.querySelector('[data-upgrade="capacity"],[data-less="capacity"]')?.scrollIntoView({block:'center'})
    } else if (b.upgrade) {
      void submit({action:'upgrade',skill:b.upgrade,from:p.learned[b.upgrade]??0})
    } else if (b.more || b.less) {
      const key=(b.more||b.less)!
      void submit({action:'equip',active:{...p.active,[key]:(p.active[key]??0)+(b.more?1:-1)}})
    } else if (b.craft) {
      void submit({action:'craft',potion:b.craft})
    } else if (b.pack || b.unpack) {
      const items=b.pack?[...p.items,b.pack]:p.items.filter((_,i)=>i!==Number(b.unpack))
      void submit({action:'loadout',items})
    } else if (b.up || b.down) {
      const order=[...p.order], active=order.filter(id=>types[id]!=='ruin')
      const i=Number(b.up??b.down), j=i+(b.up?-1:1)
      const a=order.indexOf(active[i]), z=order.indexOf(active[j])
      ;[order[a],order[z]]=[order[z],order[a]]
      void submit({action:'priority',order})
    } else if (b.trade) {
      const [direction,unit]=b.trade.split('-')
      void submit({action:'trade',unit,buy:direction==='buy'})
    } else if (b.metric) {
      const key=b.metric
      view.selection=view.selection.includes(key)?view.selection.filter(k=>k!==key):[...view.selection,key]
      paint()
    } else if ('saveDefense' in b) {
      void submit({action:'defense',slots:[...view.selection]})
    } else if ('pve' in b) void submit({action:'pve'})
  }
  paint(view!==old)
}
