import { byId, PITCH, type Territory } from '../map.ts'

// One model per keep. Scale follows the full estate, including conquered
// cells. Smaller parcels have a steeper growth curve to show early wins.
export const sizeCap=45
export function castleSize(hexes:number,nearest=Infinity){
  const area=Math.min(sizeCap,Math.max(1,hexes))
  const size=area<=18?.64+.02*(area-1):.98+.01*(area-18)
  // A pair of neighboring bases must fit between the two tile centers.
  return size*Math.min(1,nearest*.425)
}

export function holdings(homes:string[],territory:Territory){
  const totals=homes.map(()=>0)
  for(const owner of Object.values(territory))if(owner!==undefined)totals[owner]++
  const occupied=new Set(homes)
  // Only the first two rings can possibly constrain a castle.
  const sizes=homes.map((id,i)=>{
    const center=byId[id]
    let nearest=Infinity
    for(const next of center.neighbors){
      if(occupied.has(next)){nearest=1;break}
      if(!byId[next])continue
      for(const other of byId[next].neighbors){
        if(other===id||!occupied.has(other))continue
        const c=byId[other]
        nearest=Math.min(nearest,Math.hypot(center.x-c.x,center.y-c.y)/PITCH)
      }
    }
    return castleSize(totals[i],nearest)
  })
  return {sizes,totals}
}
