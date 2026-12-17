import {test} from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { company } from '../src/raid/live/actors.ts'
import { lights, zOf } from '../src/raid/live/light.ts'
import { createCombat, step, STEP } from '../src/raid/combat.ts'

test('live skins follow simulation positions and death effects without changing replay state',()=>{
  const s=createCombat('Heavy',{room:2,seconds:0,hp:100,kills:0},
    Array.from({length:3},()=>({tile:'H5',card:'Reach',tier:2})))
  const u=lights()
  const actors=company(u.uniforms,false)
  const refresh=()=>{
    const before=structuredClone(s)
    u.update(s,false)
    actors.update(s,false)
    actors.actors.updateMatrixWorld(true)
    assert.deepEqual(s,before)
    return actors.actors.children.filter(mesh=>mesh.visible)
  }
  try{
    const [hero,boss,first,second]=refresh()
    assert.ok(hero.isSkinnedMesh&&boss.isSkinnedMesh)
    for(const skin of [hero,boss,first,second]){
      const indices=skin.geometry.attributes.skinIndex
      assert.ok(skin.skeleton.bones.every(node=>node.isBone))
      for(let i=0;i<indices.count;i++)assert.ok(skin.skeleton.bones[indices.getX(i)])
    }
    assert.equal(first.geometry,second.geometry)
    assert.notEqual(first.skeleton,second.skeleton)
    const start=actors.crystal.clone()
    for(let i=0;i<20;i++){
      step(s,{move:{x:1,y:0},aim:{x:812,y:500},dodge:false,fire:true})
      refresh()
    }
    assert.equal(hero.position.x,s.player.x-768)
    assert.equal(hero.position.z,zOf(s.player.y+14))
    assert.ok(start.distanceTo(actors.crystal)>5)
    const removed=s.enemies.pop()
    s.fx.push({kind:'death',age:.08,x:removed.x,y:removed.y})
    assert.equal(refresh().length,4)
    s.fx.at(-1).age=.5
    assert.equal(refresh().length,3)
  }finally{actors.dispose()}
})

test('reduced motion keeps poses still during idle frames and responsive when aiming',()=>{
  const s=createCombat('Standard',{room:0,seconds:0,hp:100,kills:0})
  const actors=company(lights().uniforms,true)
  const crystal=()=>{
    actors.update(s,true)
    return new Vector3().copy(actors.crystal)
  }
  try{
    const atRest=crystal()
    s.seconds+=23*STEP
    s.cast=.22
    assert.deepEqual(crystal(),atRest)
    s.face=0
    assert.ok(crystal().distanceTo(atRest)>1)
  }finally{actors.dispose()}
})
