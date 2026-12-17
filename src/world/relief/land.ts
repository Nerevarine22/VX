import { PITCH, realms, byId, worldCells } from '../../map.ts'
import { columns, rows, roll } from '../atlas.ts'

// One unit is the distance between two neighboring tile centers, +Z points south.
export const rowStep = Math.sqrt(3)/2
export const north = worldCells[0].y/PITCH
export const width = columns+1, depth = rows*rowStep
export const patchWidth=6, patchRows=5
export const patches = Array.from({length:columns/patchWidth * rows/patchRows},(_,id)=>{
  const col=(id%(columns/patchWidth))*patchWidth
  const row=Math.floor(id/(columns/patchWidth))*patchRows
  return {id,col,row,x:col+patchWidth/2+.75,z:(row+patchRows/2-.5)*rowStep+north}
})

export const locations = realms.map(c=>({x:byId[c.home].x/PITCH,z:byId[c.home].y/PITCH}))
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

// Winding rivers, glacial ridges and the coastal shelf use absolute coordinates.
// Neither the detail level nor the order in which patches arrive affects the seed.
export const ford=(z:number)=>6.42+.37*Math.cos(z*1.54)+1.25*Math.exp(-((z-5.45)**2)/3.1)
function river(x:number,z:number) {
  const fork=ford(z)
  const branch=10.12+.32*Math.sin(x*1.08)+.08*Math.sin(x*2.63)
  const west=Math.hypot(x-fork,Math.max(0,z-branch))
  const delta=Math.hypot(Math.max(0,x-fork),z-branch)
  const east=Math.abs(x-26.4-.66*Math.sin(z*.72)-.34*Math.cos(z*1.44))
  return Math.min(west,delta,east)
}
function shore(x:number,z:number) {
  return Math.min(x-1.28, width-x+.29, z+1.57,depth+.66-z)
    +noise(x*.68,z*.68)*.44+noise(x*2.14,z*2.14)*.18
}

const ridge=(t:number)=>Math.max(0,1-t*t)
function range(x:number,z:number) {
  const n=noise(x*1.2,z*1.2)
  const polar=ridge((z-.05-.32*Math.sin(x*1.78))/1.26)*(.84+.36*noise(x*.62,0))
  const spine=ridge((x-17.9-1.24*Math.sin(z*.8)-.42*n)/2.3)
  const coast=ridge((x-2.8-.3*n)/1.55)*ridge((z-4.15)/1.5)
  const south=ridge((z-11.54-.71*Math.sin(x*.78)-.37*n)/1.68)
  const high=ridge((z-18-.89*Math.sin(x*.83)-.3*n)/2.2)
  const r=Math.max(polar,coast*1.19,south*.9,high*.89,spine*1.02)
  return r*r*Math.max(.08,.82+.45*n+.26*noise(x*3.84,z*3.84))
}

// Flatten a small terrace under every keep, with a gradual slope at its foot.
const castles=patches.map(p=>locations.filter(c=>Math.abs(c.x-p.x)<5.4 && Math.abs(c.z-p.z)<4.8))
export function distanceToKeep(x:number,z:number){
  const i=clamp(Math.floor((x-.75)/patchWidth),0,columns/patchWidth-1)
  const j=clamp(Math.floor((z-north+rowStep*.5)/(patchRows*rowStep)),0,rows/patchRows-1)
  let d=9
  for(const c of castles[i+j*columns/patchWidth]) d=Math.min(d,(c.x-x)**2+(c.z-z)**2)
  return Math.sqrt(d)
}
export const plinth=.245
export function height(x:number,z:number) {
  const d=distanceToKeep(x,z)
  if(d<.55)return plinth
  const bank=river(x,z)+.035*noise(x*4,z*4)
  const land=shore(x,z)
  const h=.189+.071*noise(x*.84,z*.84)+.029*noise(x*2.63,z*2.63)+range(x,z)*smooth(.08,.68,bank)
  const ground=h*smooth(-.2,.34,bank-.12)
  const water=ground-.155*(1-smooth(.07,.31,bank))
  return mix(plinth,Math.min(water,land*.44),smooth(.55,1.16,d))
}
export const ground=(x:number,z:number)=>Math.max(0,height(x,z))
export function moisture(x:number,z:number) {
  return noise(x*.87,z*.87)*.64+noise(x*2.04,z*2.04)*.36
}
export function autumn(x:number,z:number){
  return smooth(14,36,x+5*noise(x*.22,z*.22))*.94+.18*smooth(7,13,z)
}
// Use one layout for the instanced roofs and the shadows baked by the worker.
export const villages=locations.flatMap((c,id)=>[-1,1].flatMap(dir=>{
  const x=c.x+(.83+.3*roll(id,dir+55))*dir,z=c.z+roll(id,dir+32)*1.15-.645
  const y=ground(x,z)
  if(y<.148||y>.28||Math.abs(ground(x+.14,z)-y)>.052||roll(id,dir+47)<.3)return []
  return [{x,y,z,size:.88+roll(id,dir+40)*.36}]
}))

export type TerrainData = {
  id:number
  positions:Float32Array
  colors:Uint8Array
  sides:Float32Array
  triangles:Uint16Array
  forest:Float32Array
  stones:Float32Array
  cover:Uint8Array
}
