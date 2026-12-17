import test from 'node:test'
import assert from 'node:assert/strict'
import { fit, home, overview, projection, gesture, shortest, blend } from '../src/world/relief/camera.ts'
import { scenery } from '../src/world/relief/scenery.ts'
import { designs } from '../src/world/relief/models.ts'
import { ford, eastFork, depth, width, plinth, height, patches, locations, patchRows, patchWidth } from '../src/world/relief/land.ts'
import { columns,rows } from '../src/world/atlas.ts'
import { worldCells, realms, byId, gridIndex } from '../src/map.ts'

const near=(u,v)=>assert.ok(Math.abs(u-v)<1e-7,`${u} != ${v}`)
const screenSizes=[{w:390,h:406},{w:1047,h:824},{w:2112,h:1364}]
test('terrain patches cover every cell and every castle has a level, dry foundation',()=>{
  const seen=new Set()
  for(const p of patches)for(let i=0;i<patchWidth;i++)for(let j=0;j<patchRows;j++){
    const key=[p.col+i,p.row+j].join(',')
    assert.ok(!seen.has(key))
    seen.add(key)
  }
  assert.equal(seen.size,columns*rows)
  assert.equal(worldCells.length,5040)
  const reachable=new Set([worldCells[0].id])
  for(const id of reachable)for(const n of byId[id].neighbors)if(byId[n])reachable.add(n)
  assert.equal(reachable.size,worldCells.length)
  for(const [i,c] of worldCells.entries())assert.equal(gridIndex[c.r*columns+c.c-1],i)
  assert.ok(gridIndex.includes(-1))
  assert.ok(worldCells.filter(c=>height(c.x/96,c.y/96)>1&&c.x/96>62).length>100)
  assert.ok(worldCells.every(c=>c.x/96>=62||height(c.x/96,c.y/96)<.65))
  assert.equal(locations.length,realms.length)
  for(const p of locations){
    for(const t of [0,1,2,3,4,5,6])near(height(p.x+.5*Math.cos(t),p.z+.5*Math.sin(t)),plinth)
  }
})
test('rotated projection round trips and a pinch keeps its midpoint anchored',()=>{
  for(const size of screenSizes)for(const yaw of [0,1.24,Math.PI,-2.9]){
    const v={...home(size,size.w<700),x:width/2,z:depth/2,yaw}
    const from={x:.43*size.w,y:.38*size.h},to={x:.54*size.w,y:.42*size.h}
    const p=projection(v,size).plane(from.x,from.y)
    const reverse=projection(v,size).screen(p.x,p.z)
    near(reverse.x,from.x);near(reverse.y,from.y)
    const target=gesture(v,size,from,to,1.47,.72)
    const dest=projection(target,size).screen(p.x,p.z)
    near(dest.x,to.x);near(dest.y,to.y)
    near(shortest(target.yaw-v.yaw),.72)
  }
})
test('overview fits every castle and north reset takes the shorter turn',()=>{
  for(const size of screenSizes){
    const v=overview(size)
    near(v.scale,fit(size))
    for(const p of locations){
      const {x,y}=projection(v,size).screen(p.x,p.z)
      assert.ok(x>0 && x<size.w && y>0 && y<size.h)
    }
    const midway=blend({...v,yaw:3.1},{...v,yaw:-3.1},.5)
    near(midway.yaw,Math.PI)
  }
})

test('Frontier keeps every capital, navigable waterways and ocean outside the world',()=>{
  const {sites,paths}=scenery()
  const keeps=sites.filter(p=>p.kind==='square'||p.kind==='round')
  assert.deepEqual(keeps.map(({x,z})=>({x,z})),locations)
  assert.deepEqual(sites,scenery().sites)
  for(const keep of keeps) {
    near(keep.y,plinth)
    for(let i=0;i<12;i++){
      const r=keep.size*.81
      near(height(keep.x+r*Math.cos(i*Math.PI/6),keep.z+r*Math.sin(i*Math.PI/6)),plinth)
    }
  }
  assert.ok(paths.length>0)
  const spans=sites.filter(p=>p.kind==='bridge')
  assert.ok(spans.some(s=>Math.abs(s.z-locations[0].z)<.1 && s.x>locations[0].x && s.x<locations[1].x))
  for(const s of spans){
    assert.ok(height(s.x,s.z)<0)
    for(const side of [-1,1])assert.ok(height(s.x+side*.57,s.z)>0)
  }
  let river=0
  for(let z=0;z<depth;z+=.08){
    if(height(eastFork(z),z)<0)river++
    if(z<21&&Math.abs(z-locations[0].z)<1.6)assert.ok(height(ford(z),z)<0)
    assert.ok(height(-.4,z)<0 && height(width+1,z)<0)
  }
  assert.ok(river>depth/.08*.7)
  for(let x=0;x<=width;x+=.1){
    assert.ok(height(x,-1.2)<0 && height(x,depth+1.2)<0)
  }
})

test('the overview uses lighter silhouettes and every instance has a valid mesh',()=>{
  const design=designs()
  const kinds=new Set(scenery().sites.map(p=>p.kind))
  for(const kind of kinds){
    const close=design(kind,false),far=design(kind,true)
    if(['square','round','pine','oak'].includes(kind))assert.ok(far.indices.length<close.indices.length*.2)
    for(const mesh of new Set([close,far])){
      assert.equal(mesh.positions.length/3,mesh.colors.length/4)
      assert.ok(mesh.positions.every(Number.isFinite))
      assert.ok(mesh.colors.every(Number.isFinite))
      assert.equal(mesh.indices.length%3,0)
      assert.ok(mesh.indices.length && mesh.indices.every(i=>i>=0 && i<mesh.positions.length/3))
    }
  }
})
