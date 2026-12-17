import { PITCH, realms, byId, worldCells, gridIndex } from '../../map.ts'
import { columns, rows, roll } from '../atlas.ts'

// One unit is the distance between two neighboring tile centers, +Z points south.
export const rowStep = Math.sqrt(3)/2
export const north = 521/PITCH-6*rowStep
export const width = columns+1, depth = rows*rowStep
export const patchWidth=6, patchRows=5
export const patches = Array.from({length:columns/patchWidth * rows/patchRows},(_,id)=>{
  const col=(id%(columns/patchWidth))*patchWidth
  const row=Math.floor(id/(columns/patchWidth))*patchRows
  let land=false
  for(let j=row-1;j<=row+patchRows;j++)for(let k=col-1;k<=col+patchWidth;k++)
    if(k>=0&&k<columns&&gridIndex[j*columns+k]>=0)land=true
  return {land,id,col,row,x:col+patchWidth/2+.75,z:(row+patchRows/2-.5)*rowStep+north}
})

export const locations = realms.map(c=>({x:byId[c.home].x/PITCH,z:byId[c.home].y/PITCH}))
export const seedLocations=locations.slice()
export const indexOf = new Map(worldCells.map((c,i)=>[c.id,i]))
export const clamp=(v:number,a=0,b=1)=>Math.max(a,Math.min(b,v))
export function smooth(a:number,b:number,v:number) {
  const t=clamp((v-a)/(b-a))
  return t*t*(3-2*t)
}
const mix=(a:number,b:number,t:number)=>a+(b-a)*t
const hash=(x:number,z:number)=>roll(x,z)*2-1
export function noise(x:number,z:number) {
  const i=Math.floor(x),j=Math.floor(z)
  const u=smooth(0,1,x-i),v=smooth(0,1,z-j)
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v)
}

// The west ford passes between E6 and J6. The same curves drive the water,
// the crossings and the tracks so their positions do not depend on patch order.
const sq=(x:number)=>x*x
const bell=(x:number)=>Math.exp(-sq(x))
export function ford(z:number) {
  const t=z-seedLocations[0].z
  const meander=17.5+.65*Math.sin(t*1.25)-.21*Math.sin(t*2.46)
  const bypass=16.11+.29*Math.sin(z*1.69)+.14*Math.sin(z*2.89)
  return mix(meander,bypass,t<0?smooth(1.42,2.88,-t):smooth(.91,3.07,t))
}
export const inlet=(x:number)=>21+.74*Math.sin(x*.82)+.22*Math.sin(x*1.54)
export const eastFork=(z:number)=>54.6+2.28*Math.sin(z*.235)+.67*Math.sin(z*.92)+.14*Math.cos(z*2.69)
const tarn=(x:number,z:number,cx:number,cz:number,a:number,b:number)=>
  (Math.sqrt(sq((x-cx)/a)+sq((z-cz)/b))-1)*Math.min(a,b)
function river(x:number,z:number) {
  const fork=ford(z),branch=inlet(x)
  const west=Math.min(Math.hypot(x-fork,Math.max(0,z-branch)),Math.hypot(Math.max(0,x-fork),z-branch))-.316
  const east=Math.abs(x-eastFork(z))-.394-.077*Math.cos(z*2.1)
  const cut=36.3+1.5*Math.sin(x*.36)+.49*Math.cos(x*1.13)
  const valley=Math.hypot(z-cut,Math.max(0,eastFork(z)-x))-.34
  const lakes=Math.min(tarn(x,z,52.4,32.2,3.6,1.65),tarn(x,z,36.1,26.7,3.3,2.05),
    tarn(x,z,29.5,46.2,1.5,3.4),tarn(x,z,50.25,53.9,2.25,3.26),tarn(x,z,77.4,28.1,1.6,1.1))
  return Math.min(west,east,valley,lakes)+noise(x*2,z*2)*.047+noise(x*5,z*5)*.022
}
// Sample the same coast used by the rules on the staggered rows. The
// shoreline can meander between tile centers without adding ocean clicks.
function shore(x:number,z:number){
  const y=(z-north)/rowStep,r=Math.floor(y)
  const sample=(i:number)=>{
    const u=x-1-(i&1)*.5,c=Math.floor(u)
    const land=(j:number)=>Number(j>=0&&j<columns&&gridIndex[i*columns+j]>=0)
    return mix(land(c),land(c+1),u-c)
  }
  const density=mix(sample(r),sample(r+1),y-r)
  return (density-.46)*1.5+.15*noise(x*2,z*2)+.057*noise(x*5,z*5)
}

const ridge=(t:number)=>Math.max(0,1-t*t)
function range(x:number,z:number) {
  if(x<62)return 0
  const n=noise(x*.79,z*.79)
  const spine=x-80-3.8*Math.sin(z*.21)-1.5*Math.cos(z*.58)-.6*n
  const pass=1-.86*bell((z-22)/1.57)-.78*bell((z-52)/1.66)
  const west=ridge((spine+8+2.1*Math.sin(z*.55))/4.35)*(.64+.26*Math.sin(z*.64))
  const main=ridge(spine/6.6)*(.98+.27*Math.sin(z*1.14))
  const east=ridge((spine-7-2.3*Math.cos(z*.51))/4.8)*.76
  const peaks=Math.max(west,main,east)
  const strata=1.6+.54*n+.38*noise(x*1.88,z*1.88)+.18*noise(x*4,z*4)
  return Math.min(2.85,peaks**1.68*strata*pass)
}

// Flatten a small terrace under every keep, with a gradual slope at its foot.
const bins=()=>patches.map(p=>locations.filter(c=>Math.abs(c.x-p.x)<5.8 && Math.abs(c.z-p.z)<5.1))
let castles=bins()
export function setLocations(homes:string[]){
  const points=homes.map(id=>({x:byId[id].x/PITCH,z:byId[id].y/PITCH}))
  locations.splice(0,locations.length,...points)
  castles=bins()
}
export function crowded(id:number){
  const a=locations[id]
  return localCastles(a.x,a.z).some(b=>b!==a && (a.x-b.x)**2+(a.z-b.z)**2<1.1)
}
function localCastles(x:number,z:number){
  const i=clamp(Math.floor((x-.75)/patchWidth),0,columns/patchWidth-1)
  const j=clamp(Math.floor((z-north+rowStep*.5)/(patchRows*rowStep)),0,rows/patchRows-1)
  return castles[i+j*columns/patchWidth]
}
export function distanceToKeep(x:number,z:number){
  let d=9
  for(const c of localCastles(x,z)) d=Math.min(d,(c.x-x)**2+(c.z-z)**2)
  return Math.sqrt(d)
}
export const plinth=.235
export function height(x:number,z:number) {
  const d=distanceToKeep(x,z)
  if(d<.81)return plinth
  const bank=river(x,z),land=shore(x,z)
  const wet=Math.min(bank,land)
  if(wet<-.08 && d>1.62)return Math.max(-.68,wet*.83)
  const lawn=.255+.139*noise(x*.42,z*.42)+.043*noise(x*1.46,z*1.46)
  const h=lawn+range(x,z)*smooth(.16,.93,wet)*smooth(1.08,2.37,d)
  // Soft banks have a shallow sand shelf. Leave negative depths for shading.
  const shoreHeight=wet<0?wet*.83:mix(Math.min(h,.038+wet*.96),h,smooth(.05,.44,wet))
  return mix(plinth,shoreHeight,smooth(.81,1.58,d))
}
export const ground=(x:number,z:number)=>Math.max(0,height(x,z))
export function moisture(x:number,z:number) {
  return noise(x*.31,z*.31)*.52+noise(x*.76,z*.76)*.32+noise(x*1.71,z*1.71)*.16
}
export function autumn(x:number,z:number) {
  return smooth(26,56,z+12*noise(x*.16,z*.16))*.77+.19*noise(x*.37,z*.37)
}

export type TerrainData = {
  id:number
  positions:Float32Array
  colors:Uint8Array
  sides:Float32Array
  triangles:Uint16Array
  cover:Uint8Array
}
