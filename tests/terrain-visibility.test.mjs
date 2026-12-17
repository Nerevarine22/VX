import test from 'node:test'
import assert from 'node:assert/strict'
import { worldCells, PITCH } from '../src/map.ts'
import { columns } from '../src/world/atlas.ts'
import { home, projection } from '../src/world/relief/camera.ts'
import { patches, patchRows, patchWidth, ground } from '../src/world/relief/land.ts'
import { patchVisibility } from '../src/world/relief/scene.ts'

const sizes=[{w:390,h:688},{w:1047,h:824},{w:2112,h:1364}]
test('local terrain loads less than the old six-hex margin around the home camera',()=>{
  for(const size of sizes){
    const v=home(size,size.w<700), prior=projection(v,size).visible, show=patchVisibility(v,size)
    const count=patches.filter(p=>p.land&&show(p.id)).length
    assert.ok(count>0 && count<patches.filter(p=>p.land&&prior(p.x,p.z)).length)
  }
})

test('tilt and rotation never cull visible hex centers or corners, including the mountain crest',()=>{
  const samples=[]
  for(const cell of worldCells){
    const id=Math.floor((cell.c-1)/patchWidth)+Math.floor(cell.r/patchRows)*(columns/patchWidth)
    for(let k=0;k<=6;k++){
      const a=(k/3-1/6)*Math.PI,r=k===6?0:1/Math.sqrt(3)
      const x=cell.x/PITCH+r*Math.cos(a),z=cell.y/PITCH+r*Math.sin(a)
      samples.push({x,z,y:ground(x,z),id})
    }
  }
  for(const size of sizes)for(const [x,z] of [[14,18],[56,35],[81,42],[78,12]]){
    for(const [yaw,tilt,scale] of [[0,.07,45],[1.2,.88,73],[-.73,.98,112],[Math.PI,.95,55]]){
      const v={x,z,yaw,tilt,scale},show=patchVisibility(v,size),{screen}=projection(v,size)
      for(const sample of samples){
        const p=screen(sample.x,sample.z,sample.y)
        if(p.x>=0 && p.y>=0 && p.x<=size.w && p.y<=size.h)assert.ok(show(sample.id))
      }
    }
  }
})
