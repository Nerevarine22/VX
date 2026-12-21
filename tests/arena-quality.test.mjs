import {test} from 'node:test'
import assert from 'node:assert/strict'
import {settings,quality,adaptive} from '../src/raid/live/quality.ts'
import {court} from '../src/raid/live/court.ts'
import {lights} from '../src/raid/live/light.ts'
import {Texture} from 'three'

test('arena quality defaults to Medium on touch, High on desktop and validates overrides',()=>{
  assert.equal(settings({},true).preset,'medium')
  assert.equal(settings({},false).preset,'high')
  const saved=settings({preset:'low',shadows:'high',vegetation:42,particles:null},true)
  assert.equal(saved.shadows,'high')
  assert.equal(saved.vegetation,'low')
  assert.equal(saved.particles,'low')
  assert.equal(settings({preset:'other'},true).post,'medium')
})

test('adaptive pixels ignore pause, recover with headroom and reapply a selected tier',()=>{
  const prev=quality.resolution
  try{
    quality.resolution='high'
    const a=adaptive(),width=()=>a.width(2220,false)
    const initial=width()
    for(let i=0;i<10;i++)a.frame(400)
    assert.equal(width(),initial)
    for(let i=0;i<36;i++)a.frame(38)
    assert(width()<initial)
    for(let i=0;i<540;i++)a.frame(16)
    assert.equal(width(),initial)
    quality.resolution='low'
    assert(a.frame(0))
    assert.equal(width(),1056)
  }finally{quality.resolution=prev}
})

test('court batches foliage and releases all owned geometry and materials',()=>{
  const a=new Texture(),b=new Texture()
  const stage=court(lights(true).uniforms,a,b)
  assert.equal(stage.live.children.length,2)
  let released=0
  for(const mesh of stage.live.children){
    for(const item of [mesh.geometry,mesh.material])item.addEventListener('dispose',()=>released++)
  }
  stage.dispose()
  assert.equal(released,4)
  a.dispose();b.dispose()
})
