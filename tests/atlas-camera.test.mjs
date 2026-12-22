import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import sharp from 'sharp'
import {fileURLToPath} from 'node:url'
import {PITCH, worldCells} from '../src/map.ts'
import {
  atlasHome, atlasWorld, atlasProjection, transitionStart,
  projection, gesture, blend, bound,
} from '../src/world/relief/camera.ts'
import { rowStep, plinth, height, setMainland } from '../src/world/relief/land.ts'
import { outer } from '../src/world/relief/outer.ts'
import { detailField } from '../src/world/relief/mist.ts'
import chart from '../src/world/relief/chart/world.json' with {type:'json'}

const screens=[{w:390,h:774},{w:844,h:337},{w:768,h:940},{w:1440,h:824},{w:2560,h:1364},{w:3440,h:1080}]
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`)

test('close mist protects all playable hexes, opens outposts by stage and covers empty ground',()=>{
  const field=detailField()
  const {data,width,height}=field.image
  const {W,H,step,ox,oz}=chart
  assert.deepEqual([width,height],[W,H])
  const sample=(x,y,channel)=>{
    const a=x-.5,b=y/step-.5,i=Math.floor(a),j=Math.floor(b)
    const row=r=>data[2*(W*r+i)+channel]*(1-(a-i))+data[2*(W*r+i+1)+channel]*(a-i)
    return row(j)*(1-(b-j))+row(j+1)*(b-j)
  }
  for(const cell of worldCells){
    for(const [x,z] of [[cell.x,cell.y],...cell.corners]){
      assert.ok(sample(ox+x/PITCH,oz+z/PITCH,0)*6/255<.91,cell.id)
      assert.equal(sample(ox+x/PITCH,oz+z/PITCH,1),0)
    }
  }
  for(const site of chart.lords.slice(1)){
    const unlock=sample(site.x,site.y,1)*3
    near(sample(site.x,site.y,0),0)
    for(const lift of chart.opening){
      assert.equal(lift>=unlock,site.rank<lift,site.name)
    }
  }
  near(sample(352,262,0),255)
  field.dispose()
})

test('the baked chart preserves every home hex and assigns each outer keep to its own land',async()=>{
  const {W,H,step,lords,counts}=chart
  const file=fileURLToPath(new URL('../src/world/relief/chart/regions.png',import.meta.url))
  const {data,info}=await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject:true})
  assert.deepEqual([info.width,info.height,info.channels],[W,H,4])
  const areas=new Array(lords.length+1).fill(0)
  for(let i=0;i<data.length;i+=4)areas[data[i]]++
  assert.deepEqual(areas.slice(1),lords.map(l=>l.hexes))
  assert.equal(W*H-areas[0],322560)
  assert.equal(counts.at(-1),322560)
  assert.ok(counts.every((value,i)=>i===0||value>counts[i-1]))
  assert.equal(areas[1],worldCells.length)
  for(const {c,r} of worldCells)assert.equal(data[((r+282)*W+c+363)*4],1)
  for(const [i,keep] of lords.entries()){
    const row=Math.floor(keep.y/step)
    const col=Math.round(keep.x-.5-(row&1)/2)
    assert.equal(data[4*(row*W+col)],i+1,keep.name)
  }
})

test('the full continent fits the viewport and planar sight lines stay straight',()=>{
  for(const size of screens){
    const world=atlasWorld(size),{w,h}=size
    assert.deepEqual(bound({...world,x:-80,z:700,scale:0},size),world)
    const map=projection(world,size)
    for(const x of [0,408,816])for(const z of [0,640*rowStep]){
      const p=map.screen(x,z)
      assert.ok(p.x>0&&p.x<w&&p.y>0&&p.y<h)
    }
    const close={...atlasHome(size),scale:transitionStart(size)}
    for(let i=0;i<=60;i++){
      const v={...blend(world,close,i/60),tilt:.98,yaw:i/25}
      const {plane,screen}=projection(v,size)
      const a=plane(w*.09,h*.78),b=plane(w*.88,h*.19)
      const m=screen((a.x+b.x)/2,(a.z+b.z)/2)
      near((m.x/w-.09)*.59,(.78-m.y/h)*.79)
    }
  }
})

test('Crownhold meets other land along its entire perimeter in the chart and the 3D mesh',async()=>{
  const file=fileURLToPath(new URL('../src/world/relief/chart/regions.png',import.meta.url))
  const data=await sharp(file).ensureAlpha().raw().toBuffer()
  const {W,ox,oz,step}=chart
  const seams=new Set()
  setMainland(true)
  try{
    for(const {c,r} of worldCells){
      const i=(r+282)*W+363+c
      const b=W+(r&1)
      for(const delta of [1,b,b-1,-1,b-2*W-1,b-2*W]){
        const j=i+delta,owner=data[4*j]
        if(owner===1||seams.has(j))continue
        seams.add(j)
        assert.ok(owner>1,'Open sea next to '+c+','+r)
        const row=Math.floor(j/W)
        near(height(j%W+.5+(row&1)*.5-ox,(row+.5)*step-oz),plinth)
      }
    }
    assert.ok(seams.size>300)
    // Keep a real lake inside the province.
    assert.ok(height(36.1,26.7)<0)
  }finally{setMainland(false)}
})

test('cursor rays and castle labels agree across rotation and the transition into 3D',()=>{
  for(const size of screens){
    const home=atlasHome(size),end=transitionStart(size)
    for(const scale of [home.scale,end*.63,end*.998,end*.99999999,end,end*2]){
      for(const yaw of [-2.6,0,.8])for(const tilt of [.18,.75,.98]){
        const map=projection({...home,scale,yaw,tilt},size)
        for(const x of [0,size.w*.36,size.w])for(const y of [0,size.h*.7,size.h]){
          const p=map.plane(x,y)
          const actual=map.screen(p.x,p.z)
          near(actual.x,x);near(actual.y,y)
          assert.ok(map.visible(p.x,p.z))
        }
      }
    }
  }
})

test('drag, wheel and two-finger gestures preserve the touched ground through the 3D transition',()=>{
  for(const size of screens){
    const home=atlasHome(size),end=transitionStart(size)
    const from={x:.43*size.w,y:.42*size.h},to={x:.5*size.w,y:.57*size.h}
    for(const scale of [home.scale,end*.85,end*1.1])for(const yaw of [-1.9,.3]){
      const v={...home,scale,yaw}
      const p=projection(v,size).plane(from.x,from.y)
      for(const [target,ratio,angle] of [[to,1,0],[from,1.65,0],[from,.8,0],[to,1.42,.6]]){
        const next=gesture(v,size,from,target,ratio,angle)
        const actual=projection(next,size).screen(p.x,p.z)
        near(actual.x,target.x);near(actual.y,target.y)
      }
    }
  }
})

test('atlas and local Three.js coordinates coincide before any crossfade',()=>{
  for(const size of screens)for(const yaw of [-2.6,.7])for(const tilt of [.2,.93]){
    const {ox:dx,oz:dz}=chart
    const v={x:415,z:279,scale:transitionStart(size),yaw,tilt,atlas:true}
    assert.deepEqual(atlasProjection(v,size),{perspective:0,centerY:.5,tilt})
    const atlas=projection(v,size)
    const local=projection({...v,x:v.x-dx,z:v.z-dz,atlas:false},size)
    for(const [x,z,height] of [[1,5,0],[51,32,.18],[89,55,1.4]]){
      const a=atlas.screen(x+dx,z+dz,height),b=local.screen(x,z,height)
      near(a.x,b.x);near(a.y,b.y)
    }
  }
})

test('a long zoom changes scale exponentially and approaches a selected castle monotonically',()=>{
  for(const size of screens){
    const start=atlasWorld(size),end={...start,x:375,z:250,scale:92}
    near(blend(start,end,.5).scale,Math.sqrt(start.scale*end.scale))
    let last=Infinity
    for(let i=0;i<=60;i++){
      const v=blend(start,end,i/60)
      const distance=Math.hypot(v.x-end.x,v.z-end.z)*v.scale
      assert.ok(distance<last)
      last=distance
    }
    near(last,0)
  }
})

test('one snapped outer mesh covers a rotated viewport and is culled at home',()=>{
  const scene=new Scene()
  const rim=outer(scene,{},{})
  const [mesh]=scene.children
  const {origin,spacing}=mesh.material.uniforms
  const {geometry}=mesh,columns=geometry.parameters.widthSegments
  for(const size of screens)for(const yaw of [-1.3,0,2.1])for(const tilt of [.07,.75,.98]){
    for(const scale of [transitionStart(size),43,111]){
      const v={x:-106,z:-73,scale,yaw,tilt}
      rim.update(v,size)
      assert.equal(scene.children.length,1)
      assert.ok(mesh.visible)
      assert.ok(geometry.drawRange.count<=geometry.index.count)
      const plane=projection(v,size)
      const start=origin.value,step=spacing.value
      near((start.x-.25)%step,0)
      near((start.y-.25)%step,0)
      const rows=geometry.drawRange.count/(6*columns)
      for(const x of [0,size.w])for(const y of [0,size.h])for(const h of [0,3.75]){
        const p=plane.plane(x,y+(h-plinth)*Math.sin(tilt)*scale)
        const u=p.x+chart.ox-start.x,z=p.z+chart.oz-start.y
        assert.ok(u>=0&&u<=step*columns)
        assert.ok(z>=0&&z<=step*rows)
      }
    }
  }
  rim.update({x:52,z:33,scale:80,yaw:0,tilt:.62},screens[0])
  assert.equal(mesh.visible,false)
  // The western indentation lies inside the old rectangular board bounds.
  rim.update({x:14,z:34,scale:140,yaw:0,tilt:.62},screens[0])
  assert.equal(mesh.visible,true)
  rim.dispose()
  assert.equal(scene.children.length,0)
})
