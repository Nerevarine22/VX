import { roll } from '../atlas.ts'
import { profileFor } from '../../map.ts'
import { supportsSite, autumn, clamp, eastFork, ford, ground, height, locations, moisture, noise,
  crowded, distanceToKeep, patches, patchWidth, patchRows, plinth, rowStep, seedLocations } from './land.ts'

export type MovingProp = 'flag'|'rotor'|'gull'|'fish'|'stag'
export type Prop = MovingProp|'pine'|'oak'|'grove'|'stone'|'houses'|'fence'|'wheel'|'tower'|'bridge'|'round'|'square'|'sail'
export type Site = {kind:Prop;x:number;y:number;z:number;size:number;tint:number}
export type Road = {x:number;z:number}
const start=seedLocations[0].z
const spans=[start-3.87,start+.045,start+3.46,7.67].map(z=>({x:ford(z),z})).concat(
  [12.3,16.82,24.3,40.3,49.76,59.5].map(z=>({x:eastFork(z),z})))
const bridgeOk=(x:number,z:number)=>height(x,z)<0&&height(x-.57,z)>0&&height(x+.57,z)>0
const dyes=[0x1d7277,0xa53929,0x375887,0x664679,0x4f7139,0x8e3441]
const pines=[0x245e52,0x397250,0x29585b,0x497642]
const oaks=[0x67914a,0x93933f,0x547e46,0xae8339]
const copper=[0xad552d,0xcc822a,0x983f2d,0xb96225]
const oakBrush=[0x77854b,0x54704a,0x828345]
const pineBrush=[0x457059,0x536b45,0x637843]
function livery(id:number){
  if(dyes[id])return dyes[id]
  const color=parseInt(profileFor(id).fill.slice(1),16)
  const band=(k:number)=>Math.round((color>>k&255)*.72+17)<<k
  return band(16)|band(8)|band(0)
}

// Sample the roads once for both the terrain material and tree clearance.
function roads(){
  // Historic roads do not jump when a player moves a fortress.
  const locations=seedLocations
  const path:Road[]=[]
  // Join each pier to a castle on the corresponding bank. The first
  // crossing has a hand-shaped approach aligned with the gatehouse stairs.
  for(const span of spans)for(const side of [-1,1]){
    if(span.z===start+.045||!bridgeOk(span.x,span.z))continue
    const distance=(p:{x:number;z:number})=>Math.hypot(p.x-span.x,p.z-span.z)
    const end=locations.filter(p=>(p.x-span.x)*side>1).sort((a,b)=>distance(a)-distance(b))[0]
    if(!end||distance(end)>7.5)continue
    const x=span.x+side*.452,dx=end.x-x,dz=end.z-span.z,length=Math.hypot(dx,dz)
    for(let k=0;k<length*42;k++){
      const t=k/(length*42)
      path.push({x:x+dx*t,z:span.z+dz*t*t*(3-2*t)})
    }
  }
  for(const [i,p] of locations.entries())for(const [j,q] of locations.entries()){
    if(i>=j)continue
    const dx=q.x-p.x,dz=q.z-p.z,length=Math.hypot(dx,dz)
    if(length>8.65 || (j!==1 && (length>6.2||i<8) && roll(i,j)<.64))continue
    const bend=(roll(i,j)-.5)*.59
    const begin=path.length
    for(let k=0;k<=length*42;k++){
      const t=k/(length*42),x=p.x+dx*t,z=p.z+dz*t
      if(i===0 && j===1){
        const u=clamp((Math.abs(x-17.5)-.44)/1.69)
        path.push({x,z:z+.045+.716*u*u*(3-2*u)+.049*Math.sin(6.28*u)})
      }else{
        const curve=(bend*Math.sin(t*6.28)+.064*Math.sin(t*15.71))/length
        const u=x+dz*curve,v=z-dx*curve
        // Avoid parallel roads that would end in open water or a cliff.
        if(k%6===0){
          const y=height(u,v)
          if(y<.057||y>.682){path.length=begin;break}
        }
        path.push({x:u,z:v})
      }
    }
  }
  return path
}

// All placement is deterministic and runs in the terrain worker. The bins
// also contain neighboring obstacles, so forests cross chunk seams cleanly.
export function scenery(){
  const paths=roads(),sites:Site[]=[]
  const bins=new Map<number,{x:number;z:number;r:number}[]>()
  const bin=(x:number,z:number)=>Math.floor(x)+128*Math.floor(z)
  function reserve(x:number,z:number,r:number){
    const key=bin(x,z)
    let list=bins.get(key)
    if(!list){list=[];bins.set(key,list)}
    list.push({x,z,r})
  }
  function clear(x:number,z:number,r:number){
    const key=bin(x,z)
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      const list=bins.get(key+128*a+b)
      if(list)for(const p of list)if((x-p.x)**2+(z-p.z)**2<(p.r+r)**2)return false
    }
    return true
  }
  function place(kind:Prop,x:number,z:number,size=1,tint=0xffffff,y=ground(x,z),radius=.29*size) {
    sites.push({kind,x,y,z,size,tint})
    reserve(x,z,radius)
  }
  locations.forEach(({x,z},id)=>place(id%2?'square':'round',x,z,crowded(id)?.54:id<2?.98:.864,livery(id),plinth,.71))
  for(const {x,z} of spans){
    if(!bridgeOk(x,z)||distanceToKeep(x,z)<1.34)continue
    const y=Math.max(.128,(ground(x-.54,z)+ground(x+.54,z))*.5)
    place('bridge',x,z,1,0xffffff,y,.61)
  }
  for(let i=0;i<paths.length;i+=5)reserve(paths[i].x,paths[i].z,.119)
  // Landmark sites: coastal signal beacons, windmills and little groups of
  // cottages on flatter ground. These are scenery, never new capitals.
  function suitable(x:number,z:number,r:number){
    if(distanceToKeep(x,z)<1.15 || !clear(x,z,r))return false
    const y=height(x,z)
    return y>.17 && y<.46 && Math.abs(height(x+.2,z)-y)<.066 && Math.abs(height(x,z-.18)-y)<.078
  }
  for(const [x,z] of [[11.24,13.21],[22.76,15.08],[30.7,47.21],[64.65,31.3],[45.7,43.02],[40.5,30.08],[70.55,51.18],[23.27,8.83],[29.25,12.41],[36.96,21.29],[11.39,21.86],[15.36,17.43]]){
    for(let j=0;j<18;j++){
      const a=x+.53*Math.cos(j*2.4),b=z+.53*Math.sin(j*2.4)
      if(!suitable(a,b,.44))continue
      if(Math.abs(b-start)<1.87 && Math.abs(a-17.5)<1.37)continue
      // The sail reaches past the mill's stone base. Keep the blade arc
      // clear even when saplings are placed in the second pass.
      const hubX=a+.324*Math.sin(.22),hubZ=b+.324*Math.cos(.22)
      place('wheel',a,b)
      reserve(hubX,hubZ,.51)
      break
    }
  }
  for(const [x,z] of [[2.04,2.77],[3.23,13.75],[41.96,11.8],[41.39,21.85],[13.42,25.12],[27.54,10.58]]){
    for(let j=0;j<20;j++){
      const a=x+.058*j*Math.cos(j*2.4),b=z+.058*j*Math.sin(j*2.4)
      const y=height(a,b)
      if(y<.11||!clear(a,b,.38)||distanceToKeep(a,b)<1.51)continue
      place('tower',a,b)
      break
    }
  }
  for(let i=0;i<locations.length;i++){
    const c=locations[i]
    for(let j=0;j<9;j++){
      const a=roll(i,322+j)*Math.PI*2,x=c.x+1.51*Math.cos(a),z=c.z+1.38*Math.sin(a)
      const size=.86+.29*roll(i,334)
      if(i<2 && Math.abs(x-17.5)<2.65 || !suitable(x,z,.406*size))continue
      place('houses',x,z,size,0xffffff,ground(x,z),.406*size)
      break
    }
  }
  for(let i=0;i<730;i++){
    const x=1+roll(i,488)*95,z=3+roll(i,489)*61
    if(suitable(x,z,.405)&&height(x,z)<.29)place('fence',x,z,.82+.28*roll(i,490))
  }
  for(const p of patches)if(p.land)for(let j=0;j<152;j++){
    const k=p.id*160+j
    const x=p.x+patchWidth*(roll(k,114)-.5),z=p.z+patchRows*rowStep*(roll(k,115)-.5)
    const y=height(x,z),d=distanceToKeep(x,z),v=roll(k,116),s=roll(k,117)
    if(d<1.08 || y<.05||y>1.25)continue
    // A clear sightline between the first two gatehouses.
    if(Math.abs(z-start)<1.87 && Math.abs(x-17.5)<1.37)continue
    const wet=moisture(x,z)
    if(y>.146 && y<.84 && wet+.27+noise(x*.22,z*.22)*.57>v*.68){
      const size=.48+s*.62
      if(!clear(x,z,.323*size))continue
      const autumnal=autumn(x,z)+noise(x*.88,z*.88)*.43
      const oak=x<71&&y<.43 && roll(k,121)<.29+.51*autumnal
      const hue=oak?(autumnal+roll(k,125)*.72>.734?copper:oaks):pines
      place(oak?'oak':'pine',x,z,size,hue[k%4],y-.034)
    }else if(y<.9 && (v<.103 || y>.46 || y<.123)&&clear(x,z,.131)){
      const tint=y<.15?0xb3d0dc:y>.46?(k%3?0x818695:0x9c9b97):0xdbcfb6
      place('stone',x,z,(y>.46?.45:.255)+s*(y>.46?.547:.344),tint,y-.043)
    }
  }
  // A broken strand of cobbles at the two riverbanks.
  for(let i=0;i<294;i++){
    const z=.68+roll(i,711)*62
    const x=(z<21 && i%3!==0?ford(z):eastFork(z))+(i%2?1:-1)*(.262+roll(i,712)*.13)
    const y=height(x,z)
    if(y>-.073 && y<.099 && clear(x,z,.061)){
      const size=.162+roll(i,713)*.188
      place('stone',x,z,size*1.18,y<.014?0x97b4cb:0xd2e1de,Math.max(0,y)-.017,.29*size)
    }
  }
  for(const [x,z] of [[52.4,32.2],[36.1,26.7],[29.5,46.2],[50.25,53.9]]){
    if(height(x,z)<-.23)place('sail',x,z,.87,0xffffff,0)
  }
  // Isolated clearings for grazing stags. Check the ground at the feet
  // before reserving space, including when a player moves a keep.
  const graze=(x:number,z:number,i:number)=>{
    if(!suitable(x,z,.34)||distanceToKeep(x,z)<1.52)return false
    const y=height(x,z)
    for(const dx of [-.13,.13])for(const dz of [-.1,.1])
      if(Math.abs(height(x+dx,z+dz)-y)>.033)return false
    place('stag',x,z,.84+roll(i,901)*.21,0xffffff,y-.008,.64)
    return true
  }
  for(const p of patches){
    if(!p.land||roll(p.id,842)>.54)continue
    for(let n=0;n<8;n++){
      const k=p.id*8+n
      if(graze(p.x+(roll(k,865)-.5)*4,p.z+(roll(k,908)-.5)*3,k))break
    }
  }
  // Keep a few habitats along the starter route, clear of the raid markers.
  for(const [x,z] of [[18.4,13.8],[15.6,18.35],[21.34,16.88]]){
    for(let n=0;n<12;n++)if(graze(x+.49*Math.cos(n*2.4),z+.48*Math.sin(n*2.4),n))break
  }

  // A second pass fills out clumps of trees without moving the roads,
  // livestock or large trees. Never seed a new clump from a sapling.
  const mature=sites.length
  for(let i=0;i<mature;i++){
    const p=sites[i]
    if(p.kind!=='pine' && p.kind!=='oak')continue
    if(roll(i,960)>.64)continue
    const first=roll(i,961)*6.28,r=p.size*.31+.24
    for(let j=0;j<4;j++){
      const angle=first+j*2.4
      const x=p.x+r*Math.cos(angle),z=p.z+r*Math.sin(angle)
      if(!clear(x,z,.212)||distanceToKeep(x,z)<1.19)continue
      const y=height(x,z)
      if(y<.132||Math.abs(y-p.y)>.14)continue
      if(Math.abs(z-start)<1.87 && Math.abs(x-17.5)<1.37)continue
      const brush=p.kind==='oak'?oakBrush:pineBrush
      place('grove',x,z,.54+.62*roll(i,962),brush[i%3],y-.032,.235)
      break
    }
  }

  // Each flock or school shares a phase so the animals travel together.
  // Offsets are world-space anchors. None of them reserve or own a hex.
  function group(kind:'gull'|'fish',x:number,y:number,z:number,seed:number){
    const phase=Math.floor(roll(seed,923)*255)<<16
    const count=kind==='fish'?5:3
    for(let n=0;n<count;n++){
      const side=n%2===0?1:-1,k=Math.ceil(n/2)
      const step=kind==='fish'?.124:.39
      sites.push({kind,x:x-k*step,y:y+n*.008,z:z+side*k*step*.87,
        size:(kind==='gull'?.68:1)*(1-.11*k)*(.95+roll(seed+n,921)*.13),tint:phase|(n*45<<8)})
    }
  }
  group('gull',17.67,2.56,start+.37,5)
  for(let i=0;i<16;i++){
    const x=4+roll(i,855)*93,z=5+roll(i,856)*58
    if(Math.hypot(x-17.67,z-start)>10)group('gull',x,x>62?3.86:2.39,z,i+70)
  }
  // A full school fits in a radius of 1.3. Only use uninterrupted water.
  const waters=(x:number,z:number)=>{
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8
      if(height(x+1.36*Math.cos(a),z+1.36*Math.sin(a))>-.14)return false
    }
    return true
  }
  for(const [x,z] of [[86.1,34.84],[7.3,23.8],[34.9,26.7],[50.2,54.2],[19.8,37.1],[56.2,6.6]]){
    if(height(x,z)>-.36||!waters(x,z))continue
    reserve(x,z,1.45)
    group('fish',x,.023,z,x*100)
  }
  for(let i=0;i<260;i++){
    const x=1+roll(i,903)*101,z=roll(i,904)*69
    if(height(x,z)>-.36||!waters(x,z))continue
    if(!clear(x,z,1.45))continue
    reserve(x,z,1.45)
    group('fish',x,.023,z,i)
  }
  // Reserve boulders last, so extra rock never displaces a hamlet, a
  // crossing, wildlife or an existing stand. Group slabs on the exposed
  // side of a bank rather than laying an even chain along the waterline.
  for(const patch of patches)if(patch.land){
    for(let i=0;i<36;i++){
      const id=patch.id*36+i
      const x=patch.x+(roll(id,1112)-.5)*patchWidth,z=patch.z+(roll(id,1113)-.5)*patchRows*rowStep
      const y=height(x,z)
      const bank=y>-.029&&y<.106
      if((!bank&&(y<.68||y>1.53||i%4!==0))||distanceToKeep(x,z)<1.2)continue
      if(bank&&Math.min(height(x-.19,z),height(x+.19,z),height(x,z-.19),height(x,z+.19))>0)continue
      const size=bank?.32+.48*roll(id,1114):.58+.49*roll(id,1114)
      if(clear(x,z,.263*size))place('stone',x,z,size,bank?0xb4c6be:0xc2c6d2,y-.093*size,.247*size)
    }
  }
  return {sites:sites.filter(s=>s.kind==='gull'||supportsSite(s.x,s.z)),paths}
}
