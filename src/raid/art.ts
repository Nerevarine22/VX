import court from './art/court.webp'
import march from './art/march.webp'
import pass from './art/pass.webp'
import rise from './art/rise.webp'
import hero from './art/hero.webp'
import guard from './art/guard.webp'
import archer from './art/archer.webp'
import king from './art/king.webp'
import shade from './art/shade.webp'
import type { Role } from './poses.ts'
import type { BladePose } from './combat.ts'

export const backdrops = [march,pass,rise]
document.documentElement.style.setProperty('--gate-art','url('+march+')')

export const sprites:Partial<Record<Role,HTMLImageElement>>={}
export const shadow=new Image()
type Gear='hero'|NonNullable<BladePose['gear']>
export const bladeSprites:Partial<Record<Gear,HTMLImageElement>>={}
let blades:Promise<unknown>|undefined
export function prepareBlades(){
  if(!blades){
    const images=import.meta.glob<string>('./art/stag-*.webp',{eager:true,query:'?url',import:'default'})
    const load=(src:string)=>{
      const image=new Image()
      image.src=src
      return image
    }
    const actors=(['hero','king','shield','sword','spear','bow'] as const).map(key=>
      bladeSprites[key]=load(images['./art/stag-'+key+'.webp']))
    blades=Promise.allSettled([...actors,load(court)].map(img=>img.decode()))
  }
  return blades
}
let prepared:Promise<unknown>|undefined
// Keep the sheets out of the map's initial download and decoded memory.
// Cache one copy per role, including on immediate replay.
export function prepareArt() {
  if (!prepared) {
    const sheets={hero,guard,archer,king}
    const load=(src:string)=>{
      const img=new Image()
      img.decoding='async'
      img.src=src
      return img
    }
    const fields=backdrops.map(load)
    const actors=(Object.keys(sheets) as Role[]).map(kind=>sprites[kind]=load(sheets[kind]))
    shadow.src=shade
    prepared=Promise.allSettled([...actors,shadow,...fields].map(img=>img.decode()))
  }
  return prepared
}
