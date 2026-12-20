import {resourceGuide,secondsToUnit,unitTime,sources,skillPreview,skillHelp} from './guidance.ts'
import { pursuit, quick, raidStat } from './stag.ts'
import {
  createElement, ArrowLeft, Coins, Anvil, Wheat, Leaf, Gem, ArrowUp, ArrowDown,
  Swords, ShieldCheck, FlaskConical, Store, Sword, Shield, Crosshair, HeartPulse,
  Zap, Wind, Footprints, Timer, Backpack, WandSparkles, Plus, Minus, Trophy, CircleCheck,
  Eye, Heart, MessageCircle, Repeat2, Quote, ChartNoAxesCombined, UserRoundCheck, Crown, Skull,
  Flame, Feather, Mountain, Trees, Sprout, Pickaxe, Landmark, ChevronRight, ArrowRight, Clock3, ArrowRightLeft,
} from 'lucide'
import {
  cfg, canPay, hero, usedPoints, weight, trade, type Daily, type Player, type Plot, type Skill, type Potion,
} from './economy.ts'
import { defenders, metricKeys, type Defense, type Metric } from './metrics.ts'
import './castle.css'

type Props = {
  player:Player, daily:Daily, types:Record<string,string>, defense:Defense, nextSlots:string[],
  epoch:number, seat?:number, tab:string, source?:number, expand?:()=>void, returnLabel?:string, send:(cmd:Record<string,unknown>)=>Promise<void>, close:()=>void
}
const {economy:E,hero:H,combat:C,defense:D}=cfg
const tabs={
  lands:['Income',Coins], hero:['Hero',Sword], alchemy:['Potions',FlaskConical],
  market:['Market',Store], defense:['Defense',ShieldCheck], pve:['Training',Swords],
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
function wallet(p:Player,view:View) {
  return `<div class="ct-wallet" role="group" aria-label="Treasury and daily production">${E.units.map((unit,i)=>
    `<button data-resource="${i}" aria-pressed="${view.tab==='lands'&&view.unit===i}" aria-label="${number(p.wallet[i])} ${unit}, earning ${number(p.rate100[i]/100)} per day. Show income and uses.">
    ${resource(i,19)}<span>${title(unit)}</span><strong>${number(p.wallet[i])}</strong>
    <small>+${number(p.rate100[i]/100)}/d</small></button>`).join('')}</div>`
}
function heading(label:string,note:string) {
  return `<div class="ct-heading"><h3>${label}</h3><span>${note}</span></div>`
}
function income({player:p,daily:d,types,expand}:Props,i:number){
  const entry=resourceGuide[i],unit=E.units[i],rate=p.rate100[i]/100,sec=secondsToUnit(p,i)
  const [land]=plots[entry.land]
  const src=sources(p,types,i).map(x=>`<div class="ct-pair"><span>${x.id==='Castle'?'Castle':plots[types[x.id] as Plot][0]+' · '+x.id}</span><b>+${number(x.rate)} / day</b></div>`).join('')
  const rewards=E.pveDailyWins-d.pveWins
  const methods=[
    `${land} · +${E.plots[entry.land].daily[i]} per day at full output`,
    ...(E.ruinFirstClaim[i]?['Unclaimed ruins · +'+E.ruinFirstClaim[i]+' once']:[]),
    ...(E.pveReward[i]?['Training · +'+E.pveReward[i]+' per win ('+rewards+' left today)']:[]),
    i===0?'Sell supplies · +'+E.sellGold+' per pack':'Market · '+E.packSizes[i]+' for '+E.buyGold+' gold',
  ]
  return `<div class="ct-side ct-income">
    <div class="ct-banner">${resource(i,22)} ${title(unit)} <strong>+${number(rate)} / day</strong></div>
    ${src||'<p>No passive income yet.</p>'}
    ${sec===null?'':`<div class="ct-time">${icon(Clock3,15)} Next ${unit} in <strong data-credit="${i}">${unitTime(sec)}</strong></div>`}
    <p>${entry.use}</p>
    <h4>How to get ${unit}</h4>
    <ul>${methods.map(m=>'<li>'+m+'</li>').join('')}</ul>
    <div class="ct-shortcuts">
      ${button('data-tab="market" data-unit="'+Math.max(1,i)+'"','Open market',icon(Store,16)+'Market')}
      ${E.pveReward[i]&&rewards?button('data-tab="pve"','Earn '+unit+' in training',icon(Swords,16)+'Training'):''}
      ${button('data-tab="'+entry.action+'" data-use="'+i+'"',entry.link,entry.link)}
    </div>
    ${expand?button('class="ct-link" data-expand','See available land','Find land to settle '+icon(ChevronRight,16)):''}
  </div>`
}
function lands(props:Props,i:number) {
  const {player:p,daily:d,types}=props
  const order=p.order.filter(id=>types[id]!=='ruin'), ruins=p.order.filter(id=>types[id]==='ruin')
  const quota=E.neutralMultipliersPct.length-d.settlementsUsed
  const rows=order.map((id,i)=>{
    const key=types[id] as Plot, share=weight(i+1), [name,glyph]=plots[key]
    const yieldPerDay=E.plots[key].daily.map(v=>v*share/100)
    return `<div class="ct-row ct-land"><span class="ct-rank">${i+1}</span>
      <span class="ct-land-art">${icon(glyph,20)}</span>
      <div class="ct-grow"><b>${name}</b><small>${id} · ${share}%</small></div>
      <strong>${share?amounts(yieldPerDay)+'<small>per day</small>':'Idle'}</strong>
      <div class="ct-step">${button(`data-up="${i}"`,'Move '+id+' up',icon(ArrowUp),i===0)}
        ${button(`data-down="${i}"`,'Move '+id+' down',icon(ArrowDown),i===order.length-1)}</div></div>`
  }).join('')
  return `<div class="ct-split ct-yield">${income(props,i)}<div>
    ${heading('Land income',order.length+' plot'+(order.length===1?'':'s'))}
    <p>Resources arrive automatically, even while you’re away. Select a resource above to see its sources and uses.</p>
    <div class="ct-list">${rows || '<p>Your castle still earns its full income.</p>'}</div>
    ${ruins.length?`<p>Looted ruins · ${ruins.join(', ')}. They take no production slots.</p>`:''}
    <p>Use the arrows to prioritize land. The first ${E.bands[0][0]} plots earn full income.</p>
    <details><summary>Production by rank</summary>${E.bands.map(([end,pct],j)=>
      `<div class="ct-pair">Plots ${(E.bands[j-1]?.[0]??0)+1}–${end}<b>${pct}%</b></div>`).join('')}
      <div class="ct-pair">Later plots<b>0%</b></div></details>
    ${heading('Settle new land',quota+' left today')}
    <p>${!p.order.length && !d.rescueUsed?'Return to the nearest plain for '+fullCost(E.rescueCost)+'. This uses a separate daily allowance.':
      quota?'Pick a free plot on your border. The second settlement costs '+E.neutralMultipliersPct[1]+'% of its base price.':
      'Your settlement allowance resets at '+reset+'.'}</p>
    ${button('class="ct-link" '+(props.expand?'data-expand':'data-close'),'View map','View available land '+icon(ChevronRight,16))}
    </div></div>`
}
function stat(key:Skill,value:number) {
  if (key==='crit' || key==='armor') return percent(value)
  if (key==='speed' || key==='move') return number(value)+'×'
  if (key==='regen') return number(value)+'/s'
  return key==='spell' && !value?'Off':number(value)
}
function building(p:Player,building:string,name:string) {
  const skills=keys(H.skills).filter(k=>H.skills[k].building===building)
  const rows=skills.map(key=>{
    const {values}=H.skills[key]
    const [label,glyph]=skillLabels[key]
    const {active,learned,cost,auto,free,missing,current,next}=skillPreview(p,key)
    const shrink=key==='capacity' && p.items.length>=values[active]
    const control=learned?`<div class="ct-step">${button(`data-less="${key}"`,'Lower '+label,icon(Minus),!active || shrink || !!p.reserved)}
      ${button(`data-more="${key}"`,'Raise '+label,icon(Plus),active>=learned || !free || !!p.reserved)}</div>`:''
    const units={damage:'power',hp:'HP',stamina:'stamina',capacity:'slots',spell:'damage'} as Partial<Record<Skill,string>>
    const diff=next!==null?` ${icon(ArrowRight,13)} <em>${stat(key,next)}</em>`:''
    const short=missing.findIndex(v=>v>0)
    return `<div class="ct-row ct-skill" data-stat="${key}">
      <div class="ct-skill-main">
        <span class="ct-glyph">${icon(glyph,19)}</span>
        <div class="ct-grow"><b>${label} <span>${levels[active]}</span></b>
          <small class="ct-stat">${stat(key,current)}${diff} ${units[key]??''}</small>
        </div>
        ${cost?purchase(p,`data-upgrade="${key}"`,(auto?'Upgrade ':'Learn ')+levels[learned+1],label,cost):'<small>Max level</small>'}
      </div>
      ${learned?`<div class="ct-equipped"><span>Equipped ${levels[active]} · Learned ${levels[learned]}</span>${control}</div>`:''}
      ${cost&&!auto?`<small>${free?'Equip every learned level with + to activate the next upgrade.':'Free a point with − to equip more levels.'}</small>`:''}
      ${shrink?'<small>Unpack a potion before shrinking the bag.</small>':''}
      ${short>=0?button('class="ct-need" data-resource="'+short+'"','Find '+E.units[short],'Need '+fullCost(missing)+' '+icon(ChevronRight,14)):''}
      <small>${skillHelp[key]}</small>
    </div>`
  }).join('')
  return `<div class="ct-group"><h4>${name}</h4><div class="ct-list">${rows}</div></div>`
}
function heroPanel(p:Player) {
  const used=usedPoints(p.active)
  return `<div class="ct-intro">${heading('Hero upgrades',used+' / '+H.maxActivePoints+' points equipped')}
    <div class="ct-pips" aria-hidden="true">${Array.from({length:H.maxActivePoints},(_,i)=>`<i class="${i<used?'ct-on':''}"></i>`).join('')}</div>
    <p>Pay once to learn a level. It equips automatically if you have room. Each level above I uses one point. Switch learned levels with − and + for free.</p></div>
    <div class="ct-columns"><div>${building(p,'forge','Weapons & armor')}${building(p,'tower','Magic')}
      <p>Cast for ${C.spellCost} stamina · ${C.spellCooldown}s cooldown.</p>
      ${building(p,'alchemy','Potion bag')}</div>
      <div>${building(p,'training','Health & movement')}
      <h4>Combat costs</h4>
      <p>Light is free. Heavy costs ${quick.combat.heavyCost} stamina, Dodge ${quick.combat.rollCost} and Bash ${quick.combat.blockCost}.</p></div></div>`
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
function market({player:p,daily:d}:Props,view:View) {
  const left=E.marketMaxTrades-d.tradesUsed
  const unit=E.units[view.marketUnit],i=view.marketUnit,count=E.packSizes[i]
  const buy=view.buy,price=buy?E.buyGold:E.sellGold
  const give=buy?0:i,receive=buy?i:0,qty=buy?price:count,gain=buy?count:price
  const short=Math.max(0,qty-p.wallet[give])
  const enabled=!!left&&!short
  const next=enabled?trade(p.wallet,unit,buy,d.tradesUsed):null
  const rows=E.units.slice(1).map((u,j)=>{
    const n=j+1, selected=n===i
    return `<button class="ct-product" data-product="${n}" aria-pressed="${selected}">
      ${resource(n,22)}<span>${title(u)}<small>${number(p.wallet[n])} in stock</small></span>
      <b>${E.packSizes[n]} / pack</b>${icon(ChevronRight,16)}</button>`
  }).join('')
  const balance=(idx:number)=>`<div class="ct-pair">${title(E.units[idx])} <b>${number(p.wallet[idx])} ${next?' → '+number(next[idx]):''}</b></div>`
  return `<div class="ct-split ct-market"><div>
    ${heading('Market',left+' of '+E.marketMaxTrades+' trades left')}
    <p>Pick a resource, then choose Buy or Sell. Each trade moves one pack.</p>
    <div class="ct-products">${rows}</div>
    </div><div class="ct-side">
    <div class="ct-choice">${[true,false].map(b=>button('data-direction="'+(b?'buy':'sell')+'" aria-pressed="'+(b===buy)+'"',(b?'Buy ':'Sell ')+unit,b?'Buy':'Sell')).join('')}</div>
    <div class="ct-exchange">
      <div><small>You pay</small>${resource(give,26)}<b>${qty} ${E.units[give]}</b></div>
      ${icon(ArrowRightLeft,20)}
      <div><small>You receive</small>${resource(receive,26)}<b>${gain} ${E.units[receive]}</b></div>
    </div>
    ${balance(0)}${balance(i)}
    ${button(`class="ct-main" data-trade="${buy?'buy':'sell'}-${unit}"`,(buy?'Buy ':'Sell ')+count+' '+unit+' for '+price+' gold',
      !left?'Daily limit reached':short?'Need '+short+' more '+E.units[give]:(buy?'Buy ':'Sell ')+count+' '+unit+' for '+price+' gold',!enabled)}
    ${left&&short?button('class="ct-link" data-resource="'+give+'"','Find '+E.units[give],'How to get '+E.units[give]+' '+icon(ChevronRight,15)):''}
    <p>Buying costs ${E.buyGold} gold. Selling pays ${E.sellGold}. Both use the same daily limit, renewed at ${reset}.</p>
    </div></div>`
}

function metricEffect(key:Metric,def:Defense) {
  const e=defenders(def.raw,[key,...metricKeys.filter(k=>k!==key).slice(0,D.slots-1)])
  const bonus={
    views:[e.hp-D.base.hp,'boss HP'], likes:[number(e.armor*100),'% armor'],
    replies:[e.guards-D.base.guards,'guards'],reposts:[e.damage-D.base.damage,'boss damage'],
    quotes:[e.spellDamage,'spell damage'],smartFollowers:[e.elites,'elite guards'],
    engagementRate:[number((pursuit(e.swingSeconds)-1)*100),'% pursuit speed'],
  }[key]
  const effect=String(bonus[1])
  return Number(bonus[0])?'+'+bonus[0]+(effect.startsWith('%')?'':' ')+effect:title(effect.replace('% ',''))
}
function defensePanel({defense:def,nextSlots}:Props,view:View) {
  const {enemy:e,sample}=def
  const plan=view.selection, planned=defenders(def.raw,plan)
  const value=(key:Metric)=>{
    const raw=def.raw[key]
    return raw==null?'No data':key==='engagementRate'?percent(raw):number(raw)
  }
  const slots=plan.map((key,i)=>`<button class="ct-slot" data-metric="${key}" aria-pressed="${i===view.slot}" aria-label="Change slot ${i+1}, ${metricLabels[key][0]}">
    <small>Slot ${i+1}</small>${icon(metricLabels[key][1],19)}<b>${metricLabels[key][0]}</b><small>${value(key)}</small><span>${metricEffect(key,def)}</span>
  </button>`).join('')
  const metrics=metricKeys.filter(key=>!plan.includes(key)).map(key=>{
    return `<button class="ct-metric" data-metric="${key}">
      ${icon(metricLabels[key][1])}<span class="ct-grow"><b>${metricLabels[key][0]}</b>
      <small>${value(key)} · ${metricEffect(key,def)}</small></span>${icon(ArrowRightLeft,16)}</button>`
  }).join('')
  const saved=nextSlots.every(key=>plan.includes(key as Metric))
  const base=metricKeys.every(key=>!def.raw[key])
  const stats=(set:typeof e)=>[number(set.hp),percent(set.armor),number(set.guards),number(set.elites),number(set.damage),number(set.spellDamage),number(pursuit(set.swingSeconds))+'×']
  const active=stats(e),future=stats(planned)
  const labels=['King HP','Armor','Guards','Elite guards','Hit damage','Spell / '+D.base.spellSeconds+'s','Pursuit']
  const summary=labels.flatMap((label,i)=>active[i]===future[i]?[]:[label+' '+active[i]+' → '+future[i]]).join(' · ')
  const changes=labels.map((name,i)=>
    `<div class="ct-compare${active[i]!==future[i]?' ct-different':''}"><span>${name}</span><span>${active[i]}</span><b>${future[i]}</b></div>`).join('')
  const info=sample?'Mock X · '+sample.profile+' · '+new Date(sample.startSec*1000).toISOString().slice(0,10)+' UTC':'No eligible data'
  return `<div class="ct-split ct-defense-grid"><div>
    ${heading('Plan tomorrow’s defense',saved?'Saved':'Unsaved')}
    <p>Choose a slot and a replacement below. Each card uses a mock X stat to strengthen your garrison while you’re away.</p>
    <div class="ct-slots">${slots}</div>
    <div class="ct-replace">${icon(ArrowRightLeft,16)} Replace ${metricLabels[plan[view.slot]][0]} in slot ${view.slot+1}</div>
    <div class="ct-metrics">${metrics}</div>
    ${base?'<p class="ct-notice">Mock X activity is zero. Your guards still fight, but cards add no bonus.</p>':
      summary?`<p class="ct-notice ct-changes" role="status">${summary}</p>`:''}
    <div class="ct-save">${button('class="ct-main" data-save-defense','Save defense for next day',saved?icon(CircleCheck,18)+' Saved for tomorrow':'Save for tomorrow',saved)}
      ${!saved?button('data-revert','Discard changes','Undo'):''}</div>
    <p>Activates at ${reset}. You can edit the plan until then.</p>
    </div><div class="ct-side">
    <div class="ct-banner ct-defense">${icon(Crown,22)}Garrison</div>
    <b>Active today</b><p>${def.slots.map(k=>metricLabels[k][0]).join(' · ')}</p>
    <div class="ct-compare ct-captions"><span>Stats</span><span>Today</span><b>Plan</b></div>${changes}
    <p>${info}${def.status==='stale'?' · Previous sample':''}</p>
    <p>Preview based on today’s mock X activity. Engagement needs ${D.minimumViewsForER} views.</p>
    </div></div>`
}
function pve({player:p,daily:d}:Props) {
  const h=hero(p.active,p.learned), left=E.pveDailyWins-d.pveWins
  return `<div class="ct-split"><div>
    <div class="ct-banner ct-arena">${icon(Swords,25)}Training grounds</div>
    ${heading('Training battle',cfg.raid.seconds+' seconds')}
    <p>Defeat the boss and both guards. No land or raid attempts are at stake. Used potions are spent.</p>
    <div class="ct-pair">Boss<b>${D.base.hp*C.pveHpFactor} HP</b></div>
    <div class="ct-pair">${D.base.guards} guards<b>${D.base.guardHp*C.pveHpFactor} HP each</b></div>
    <h4>${left?left+' rewarded win'+(left===1?'':'s')+' left today':'Practice only · rewards reset at '+reset}</h4>
    ${left?`<div class="ct-flow">${fullCost(E.pveReward)} · ${icon(Trophy,16)} +${E.pveGlory} Glory</div>`:''}
    ${button('class="ct-main" data-pve','Start PvE battle',icon(Swords)+(left?'Start training battle':'Train without rewards'),!!p.reserved)}
    <h4>Combat tips</h4>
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

type View = { tab:Tab, requested:string, selection:Metric[], slot:number, unit:number, marketUnit:number, buy:boolean, saved:string, epoch:number, seat?:number, busy:boolean }
const views=new WeakMap<HTMLElement,View>()

export function mountCastle(root:HTMLElement,props:Props) {
  const {player:p,types,tab,epoch,seat,nextSlots}=props
  const saved=nextSlots.join(',')
  const old=views.get(root)
  const view:View=old && old.requested===tab && old.seat===seat ? old :
    {tab:Object.hasOwn(tabs,tab)?tab as Tab:'lands',requested:tab,selection:[...nextSlots] as Metric[],slot:0,unit:props.source??0,marketUnit:1,buy:true,saved,epoch,seat,busy:false}
  if (view.saved!==saved || view.epoch!==epoch) Object.assign(view,{saved,epoch,selection:[...nextSlots]})
  views.set(root,view)
  const content=()=>{
    switch (view.tab) {
      case 'lands': return lands(props,view.unit)
      case 'hero': return heroPanel(p)
      case 'alchemy': return alchemy(p)
      case 'defense': return defensePanel(props,view)
      case 'market': return market(props,view)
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
      ${button('data-close',props.returnLabel??'Back to map',icon(ArrowLeft,20))}
      <h2>${props.returnLabel??'My castle'}</h2><span>${icon(Trophy,17)}${number(p.glory)} Glory</span></div>
      ${wallet(p,view)}
      <div class="ct-tabs" role="group" aria-label="Castle menu">${nav}</div>
      <div class="ct-body">${content()}</div><div class="ct-status" role="status"></div><div class="ct-error" role="alert"></div>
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
    const active=cmd.action==='upgrade'&&skillPreview(p,cmd.skill as Skill).auto
    const frame=root.querySelector<HTMLElement>('.ct-frame')!
    frame.setAttribute('aria-busy','true')
    view.busy=true
    try {
      await props.send(cmd)
      if (cmd.action==='pve' && root.hidden) views.delete(root)
      const status=root.querySelector<HTMLElement>('.ct-status')
      if(!status||root.hidden)return
      if(cmd.action==='upgrade'){
        const key=cmd.skill as Skill
        const step=Number(cmd.from)+1
        status.textContent=skillLabels[key][0]+' '+levels[step]+(active?' equipped':' learned')
      }else if(cmd.action==='trade'){
        const unit=String(cmd.unit)
        status.textContent=(cmd.buy?'Bought ':'Sold ')+E.packSizes[E.units.indexOf(unit)]+' '+unit+' for '+(cmd.buy?E.buyGold:E.sellGold)+' gold'
      }else if(cmd.action==='defense')status.textContent='Defense saved · Active tomorrow at '+reset
      else if(cmd.action==='craft')status.textContent=title(String(cmd.potion))+' crafted · Pack it for battle'
      else if(cmd.action==='loadout')status.textContent='Potion bag updated'
      else if(cmd.action==='priority')status.textContent='Production order updated'
      if(status.textContent)window.setTimeout(()=>{status.textContent=''},2400)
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
    } else if ('expand' in b) {
      views.delete(root)
      props.expand?.()
    } else if ('resource' in b) {
      view.unit=Number(b.resource)
      view.tab='lands'
      paint(true)
    } else if (b.product || b.direction) {
      if(b.product)view.marketUnit=Number(b.product)
      else view.buy=b.direction==='buy'
      paint()
    } else if (b.tab) {
      if(b.unit){view.marketUnit=Number(b.unit);view.buy=true}
      view.tab=b.tab as Tab
      paint(true)
      if (b.use) root.querySelector('[data-stat="'+['damage','armor','damage','hp','','spell'][Number(b.use)]+'"]')?.scrollIntoView({block:'center'})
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
      const key=b.metric as Metric
      const i=view.selection.indexOf(key)
      if(i>=0)view.slot=i
      else view.selection[view.slot]=key
      paint()
    } else if ('revert' in b) {
      view.selection=[...props.nextSlots] as Metric[]
      paint()
    } else if ('saveDefense' in b) {
      void submit({action:'defense',slots:[...view.selection]})
    } else if ('pve' in b) void submit({action:'pve'})
  }
  paint(view!==old)
}
