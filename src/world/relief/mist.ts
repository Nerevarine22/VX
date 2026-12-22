import { DataTexture, LinearFilter, RGFormat } from 'three'
import { PITCH, worldCells } from '../../map.ts'
import chart from './chart/world.json' with {type:'json'}

// One sample per hex pitch. Red is distance to detailed land, green is
// the first discovery stage containing that outpost, in units of 3 lift.
export function detailField(){
  const {W,H,step,lords}=chart
  const pixels=new Uint8Array(W*H*2).fill(255)
  function clearing(x:number,z:number,radius:number,unlock:number){
    const range=radius+6
    for(let j=Math.max(0,Math.floor((z-range)/step));j<=Math.min(H-1,(z+range)/step);j++){
      const dz=(j+.5)*step-z
      for(let i=Math.max(0,Math.floor(x-range));i<=Math.min(W-1,x+range);i++){
        const dx=i+.5-x,k=(j*W+i)*2
        const d=Math.round(Math.max(0,Math.sqrt(dx*dx+dz*dz)-radius)*42.5)
        if(d>=pixels[k])continue
        pixels[k]=d
        pixels[k+1]=unlock
      }
    }
  }
  for(const {x,y} of worldCells)clearing(chart.ox+x/PITCH,chart.oz+y/PITCH,0,0)
  for(const site of lords.slice(1)){
    const unlock=chart.opening.find(lift=>site.rank<lift)!
    clearing(site.x,site.y,1.26,Math.floor(unlock/3))
  }
  const field=new DataTexture(pixels,W,H,RGFormat)
  field.minFilter=field.magFilter=LinearFilter
  field.needsUpdate=true
  return field
}
