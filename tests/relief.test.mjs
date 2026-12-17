import test from 'node:test'
import assert from 'node:assert/strict'
import { fit, home, overview, projection, gesture, shortest, blend } from '../src/world/relief/camera.ts'
import { depth, width, plinth, height, patches, locations, patchRows, patchWidth } from '../src/world/relief/land.ts'
import { worldCells, realms } from '../src/map.ts'

const near=(u,v)=>assert.ok(Math.abs(u-v)<1e-7,`${u} != ${v}`)
const screenSizes=[{w:390,h:406},{w:1047,h:824},{w:2112,h:1364}]
test('terrain patches cover every cell and every castle has a level, dry foundation',()=>{
  const seen=new Set()
  for(const p of patches)for(let i=0;i<patchWidth;i++)for(let j=0;j<patchRows;j++){
    const key=[p.col+i,p.row+j].join(',')
    assert.ok(!seen.has(key))
    seen.add(key)
  }
  assert.equal(seen.size,worldCells.length)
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
