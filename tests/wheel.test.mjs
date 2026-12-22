import test from 'node:test'
import assert from 'node:assert/strict'
import { WheelZoom } from '../src/world/relief/wheel.ts'
import { atlasHome, gesture, projection, transitionStart } from '../src/world/relief/camera.ts'

const limit=scale=>Math.max(1,Math.min(200,scale))
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`)

test('a notch starts gently, coasts past 115 ms, and settles at the original magnification',()=>{
  const wheel=new WheelZoom()
  wheel.push(100,.165,limit,0)
  const first=wheel.sample(16)
  assert.ok(first>100&&first<102)
  const middle=wheel.sample(115),tail=wheel.sample(220)
  assert.ok(first<middle&&middle<tail&&tail<100*Math.exp(.165))
  near(wheel.sample(400),100*Math.exp(.165))
  assert.equal(wheel.active,false)
})

test('fast successive events accumulate without restarting the frame clock',()=>{
  const wheel=new WheelZoom()
  for(let i=0;i<4;i++)wheel.push(40,.04,limit,4*i)
  const first=wheel.sample(16)
  assert.ok(first>40)
  wheel.push(first,.04,limit,30)
  assert.ok(wheel.sample(32)-first>first-40)
  near(wheel.sample(500),40*Math.exp(.2))
})

test('wheel speed is frame-rate independent and reversing cancels the pending distance',()=>{
  const trace=step=>{
    const wheel=new WheelZoom()
    let scale=100
    for(let t=0;t<=160;t+=step){
      if(t)scale=wheel.sample(t)
      if(t===0||t===64)wheel.push(scale,.165,limit,t)
    }
    wheel.push(scale,-.03,limit,160)
    assert.ok(wheel.sample(176)<scale)
    near(wheel.sample(520),scale*Math.exp(-.03))
    return scale
  }
  near(trace(8),trace(16))
  near(trace(16),trace(32))
})

test('the perspective map stays anchored under the wheel through the switch to terrain',()=>{
  const wheel=new WheelZoom(),size={w:1440,h:900},p={x:305,y:285}
  const initial={...atlasHome(size),scale:transitionStart(size)*.81,yaw:.48}
  const ground=projection(initial,size).plane(p.x,p.y)
  wheel.push(initial.scale,.8,limit,0)
  for(let t=0;t<=480;t+=16){
    const v=gesture(initial,size,p,p,wheel.sample(t)/initial.scale,0)
    const screen=projection(v,size).screen(ground.x,ground.z)
    near(screen.x,p.x)
    near(screen.y,p.y)
  }
})

test('limits discard excess input and a pointer grab cancels inertia',()=>{
  const wheel=new WheelZoom()
  wheel.push(199,.3,limit,0)
  assert.equal(wheel.sample(500),200)
  wheel.push(200,.3,limit,520)
  assert.equal(wheel.active,false)
  wheel.push(200,-.165,limit,540)
  const current=wheel.sample(590)
  assert.ok(current<200)
  wheel.stop()
  assert.equal(wheel.sample(950),current)
  assert.equal(wheel.active,false)
})
