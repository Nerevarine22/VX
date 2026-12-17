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

// The west ford passes between E6 and J6. The same curves drive the water,
// the crossings and the tracks so their positions do not depend on patch order.
const sq=(x:number)=>x*x
const bell=(x:number)=>Math.exp(-sq(x))
export function ford(z:number) {
  const t=z-locations[0].z
  const meander=7.5+.65*Math.sin(t*1.25)-.21*Math.sin(t*2.46)
  const bypass=6.11+.29*Math.sin(z*1.69)+.14*Math.sin(z*2.89)
  return mix(meander,bypass,t<0?smooth(1.42,2.88,-t):smooth(.91,3.07,t))
}
export const inlet=(x:number)=>10.26+.37*Math.sin(x*1.08)+.08*Math.sin(x*2.63)
export const eastFork=(z:number)=>27.13+.47*Math.sin(z*.82)+.21*Math.cos(z*1.49)+1.41*bell((z-2)/2.21)+.54*bell((z-13)/1.74)-1.16*bell((z-9.56)/1.55)
const tarn=(x:number,z:number,cx:number,cz:number,a:number,b:number)=>
  (Math.sqrt(sq((x-cx)/a)+sq((z-cz)/b))-1)*Math.min(a,b)
function river(x:number,z:number) {
  const fork=ford(z),branch=inlet(x)
  const delta=Math.min(Math.sqrt(sq(x-fork)+sq(Math.max(0,z-branch))),
    Math.sqrt(sq(Math.max(0,x-fork))+sq(z-branch)))
  const west=delta-.319-.041*Math.cos(3.1*z)-.04*Math.sin(1.6*z)
  const east=Math.abs(x-eastFork(z))-.277-.079*Math.sin(1.3*z)
  // Glacial lake, a chain of tarns and a rocky island in the eastern basin.
  const lake=Math.max(tarn(x,z,27.22,10.45,2.15,1.2),-tarn(x,z,27.54,10.58,.43,.29))
  const tarns=Math.min(tarn(x,z,13.1,18.9,1.23,.69),tarn(x,z,34.9,3.68,1.3,.65),
    tarn(x,z,6.97,21.21,1.17,1.65),tarn(x,z,37.2,16.55,1.68,.76))
  return Math.min(west,east,lake,tarns)+noise(x*2,z*2)*.061+noise(x*5,z*5)*.032
}
function shore(x:number,z:number) {
  // Cut bays into the neutral margins, leaving every keep on solid ground.
  const northEdge=.45+.51*Math.sin(.51*x)+1.37*bell((x-13.9)/1.4)
  const southEdge=depth-.26+.43*Math.cos(.98*x)-2.21*bell((x-22.6)/1.58)
  const west=1.4+.44*Math.sin(.59*z)+1.32*bell((z-13.3)/2.3)
  const east=width-.36-.54*Math.cos(z*.83)-1.86*bell((z-20.1)/2.16)
  return Math.min(x-west,east-x,z-northEdge,southEdge-z)
    +noise(x*.93,z*.93)*.53+noise(x*2.64,z*2.64)*.18
}

const ridge=(t:number)=>Math.max(0,1-t*t)
function range(x:number,z:number) {
  const n=noise(x*.94,z*.94)
  const north=ridge((z-1.02-.54*Math.cos(x*.81)-.32*n)/1.54)*(.69+.6*noise(x*.43,0))
  const spine=ridge((x-17.62-1.56*Math.sin(z*.69)-.55*n)/2.31)
  const coast=ridge((x-2.39-.39*n)/1.51)*ridge((z-4.35)/2.73)
  const divide=ridge((z-11.42-1.14*Math.sin(x*.53)-.46*n)/1.94)
  const highlands=ridge((z-19.29-1.38*Math.sin(x*.59)-.52*n)/2.14)
  const bluff=ridge((x-33.04-1.18*Math.sin(z*.81)-.42*n)/1.67)
  // Low saddles, exposed cliffs and separated snowy peaks instead of a wall.
  const peaks=Math.max(north,coast*1.14,spine*(1+.3*Math.sin(z*1.4)),
    divide*(.8+.42*Math.sin(x*.91)),highlands*(.98+.38*Math.cos(x*.89)),
    bluff*(.64+.51*Math.cos(z*.95)))
  const strata=.99+.29*n+.21*noise(x*2.14,z*2.14)+.087*noise(x*5.17,z*5.17)
  return Math.min(1.72,peaks*peaks*strata)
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
export const plinth=.235
export function height(x:number,z:number) {
  const d=distanceToKeep(x,z)
  if(d<.81)return plinth
  const bank=river(x,z),land=shore(x,z)
  const wet=Math.min(bank,land)
  if(wet<-.08 && d>1.62)return Math.max(-.68,wet*.83)
  const lawn=.236+.128*noise(x*.68,z*.68)+.047*noise(x*1.82,z*1.82)
  const h=lawn+range(x,z)*smooth(.16,.93,wet)*smooth(1.08,2.37,d)
  // Soft banks have a shallow sand shelf. Leave negative depths for shading.
  const shoreHeight=wet<0?wet*.83:mix(Math.min(h,.038+wet*.96),h,smooth(.05,.44,wet))
  return mix(plinth,shoreHeight,smooth(.81,1.58,d))
}
export const ground=(x:number,z:number)=>Math.max(0,height(x,z))
export function moisture(x:number,z:number) {
  return noise(x*.67,z*.67)*.68+noise(x*1.71,z*1.71)*.32
}
export function autumn(x:number,z:number) {
  return smooth(18,38,x+6*noise(x*.22,z*.22))*.72+.21*smooth(8,23,z)
}

export type TerrainData = {
  id:number
  positions:Float32Array
  colors:Uint8Array
  sides:Float32Array
  triangles:Uint16Array
  cover:Uint8Array
}
