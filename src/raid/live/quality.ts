// Local presentation settings. Never included in a setup, replay or saved world.
export const levels=['low','medium','high'] as const
export type Level=typeof levels[number]
const groups=['shadows','vegetation','particles','post','resolution'] as const
type Group=typeof groups[number]
type Options=Record<Group,Level>&{preset:Level}
const key='vx.arena.quality'
const valid=(v:unknown):v is Level=>levels.some(l=>v===l)
export function settings(raw:Partial<Options>,mobile:boolean):Options{
  const preset=valid(raw.preset)?raw.preset:mobile?'medium':'high'
  const options={preset} as Options
  for(const g of groups)options[g]=valid(raw[g])?raw[g]:preset
  return options
}
function restore(){
  let value
  try{value=JSON.parse(localStorage.getItem(key)??'{}')}catch{ /* Storage can be disabled. */ }
  return settings(value??{},typeof matchMedia!=='undefined'&&matchMedia('(pointer:coarse)').matches)
}
export const quality=restore()
const names={shadows:'Shadows',vegetation:'Vegetation',particles:'Particles',post:'Post-processing',resolution:'Resolution'}
const label=(s:string)=>s[0].toUpperCase()+s.slice(1)
const choices=levels.map(level=>'<option value="'+level+'">'+label(level)+'</option>').join('')
export const graphicsMenu=`<details class="sb-graphics"><summary>Graphics <b></b></summary>
  <label>Preset<select data-quality="preset">${choices}<option value="custom" disabled>Custom</option></select></label>
  ${groups.map(g=>'<label>'+names[g]+'<select data-quality="'+g+'">'+choices+'</select></label>').join('')}
</details>`
export function bindGraphics(panel:HTMLElement){
  const menu=panel.querySelector<HTMLDetailsElement>('.sb-graphics')!
  const text=menu.querySelector('b')!
  const fields=menu.querySelectorAll('select')
  function sync(){
    const preset=groups.every(g=>quality[g]===quality.preset)?quality.preset:'custom'
    text.textContent=label(preset)
    for(const select of fields){
      const g=select.dataset.quality as keyof Options
      select.value=g==='preset'?preset:quality[g]
    }
  }
  for(const select of fields)select.onchange=()=>{
    const g=select.dataset.quality as keyof Options
    const value=select.value
    if(!valid(value))return
    if(g==='preset')Object.assign(quality,settings({preset:value},false))
    else quality[g]=value
    try{localStorage.setItem(key,JSON.stringify(quality))}catch{ /* Session only. */ }
    sync()
  }
  sync()
}

// Evaluate sustained windows with hysteresis, including recovery after a slow
// section. Ignore tab switches, shader warmup, pauses and the initial resize.
export function adaptive(){
  let samples=0,misses=0,fast=0,scale=1,level=quality.resolution
  return {
    width(available:number,phone:boolean){
      const cap=level==='low'?1056:level==='medium'?(phone?1320:1536):(phone?1728:2160)
      return Math.max(690,Math.round(Math.min(cap,available)*scale/3)*3)
    },
    frame(ms:number){
      if(level!==quality.resolution){
        level=quality.resolution
        samples=misses=fast=0;scale=1
        return true
      }
      if(ms<=0||ms>240){samples=misses=fast=0;return false}
      const budget=level==='low'?33.4:16.7
      if(ms>budget*1.24)misses++
      if(++samples<36&&!(ms>65&&misses>=6))return false
      const prior=scale
      fast=misses===0?fast+1:0
      if(misses>=6)scale=Math.max(.55,scale*.81)
      else if(fast>=5&&scale<1){scale=Math.min(1,scale+.08);fast=0}
      samples=misses=0
      return prior!==scale
    }
  }
}
