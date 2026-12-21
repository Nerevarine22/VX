import test from 'node:test'
import assert from 'node:assert/strict'
import { fit, home, overview, projection, gesture, shortest, blend } from '../src/world/relief/camera.ts'
import { scenery } from '../src/world/relief/scenery.ts'
import { Scene } from 'three'
import { props } from '../src/world/relief/props.ts'
import { holdings,castleSize,sizeCap } from '../src/world/castleSize.ts'
import { adaptiveDetail, detailLimits, profiles } from '../src/world/relief/detail.ts'
import { designs } from '../src/world/relief/models.ts'
import { mast, towerHeights } from '../src/world/relief/castles.ts'
import { buildTerrain } from '../src/world/relief/terrain.ts'
import { cover, coverSize } from '../src/world/relief/cover.ts'
import { keepLight } from '../src/world/relief/keepLight.ts'
import { coastalShelf } from '../src/world/relief/surface.ts'
import { ford, eastFork, depth, width, plinth, height, patches, locations, patchRows, patchWidth } from '../src/world/relief/land.ts'
import { columns,rows } from '../src/world/atlas.ts'
import { PITCH, worldCells, realms, byId, gridIndex } from '../src/map.ts'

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

test('the ocean shelf reaches every exposed coast and fades out before the texture clamps',()=>{
  const map=coastalShelf()
  try{
    const {data,width,height}=map.image
    const sample=(x,z)=>data[Math.floor((z+12)*4)*width+Math.floor((x+12)*4)]
    for(const cell of worldCells){
      if(cell.neighbors.some(id=>!byId[id]))assert.ok(sample(cell.x/PITCH,cell.y/PITCH)<7,cell.id)
    }
    for(let x=0;x<width;x++){
      assert.equal(data[x],255)
      assert.equal(data[(height-1)*width+x],255)
    }
    for(let z=0;z<height;z++){
      assert.equal(data[z*width],255)
      assert.equal(data[(z+1)*width-1],255)
    }
  }finally{map.dispose()}
})

test('the overview uses lighter silhouettes and every instance has a valid mesh',()=>{
  const design=designs()
  const kinds=new Set(['rotor','flag','spire','gallery','cedar','birch',...scenery().sites.map(p=>p.kind)])
  for(const kind of kinds){
    const close=design(kind,false),far=design(kind,true)
    if(['square','round','spire','gallery','pine','oak'].includes(kind))assert.ok(far.indices.length<close.indices.length*.2)
    if(['cedar','birch','stone'].includes(kind))assert.ok(far.indices.length<close.indices.length*.28)
    for(const mesh of new Set([close,far])){
      assert.equal(mesh.positions.length/3,mesh.colors.length/4)
      assert.ok(mesh.positions.every(Number.isFinite))
      assert.ok(mesh.colors.every(Number.isFinite))
      if(mesh.foliage){
        assert.equal(mesh.foliage.length,mesh.positions.length/3*2)
        // Every triangle belongs to one material. Trunks must never
        // interpolate their unpainted sentinel into the crown texture.
        const tile=i=>{
          const x=mesh.foliage[i*2],y=mesh.foliage[i*2+1]
          if(x===-1&&y===-1)return -1
          assert(x>0&&x<1&&y>0&&y<1)
          return Math.floor(2*x)+2*Math.floor(2*y)
        }
        for(let i=0;i<mesh.indices.length;i+=3){
          const t=tile(mesh.indices[i])
          assert.equal(tile(mesh.indices[i+1]),t)
          assert.equal(tile(mesh.indices[i+2]),t)
        }
      }
      if(mesh.joint)assert.equal(mesh.joint.length,mesh.positions.length/3)
      assert.equal(mesh.indices.length%3,0)
      assert.ok(mesh.indices.length && mesh.indices.every(i=>i>=0 && i<mesh.positions.length/3))
    }
  }
})

test('four hall designs and independent towers give every keep its own skyline',()=>{
  const design=designs()
  const keys=['spire','gallery','round','square']
  const variants=realms.map((_,i)=>[keys[i%4],...towerHeights(i)].join('/'))
  assert.equal(new Set(variants).size,48)
  for(const key of keys)for(const far of [false,true]){
    const {positions,corners,indices}=design(key,far)
    assert.equal(corners.length,positions.length/3)
    assert.deepEqual(new Set(corners),new Set([0,1,2,3,4]))
    for(let i=0;i<indices.length;i+=3){
      assert.equal(corners[indices[i]],corners[indices[i+1]])
      assert.equal(corners[indices[i]],corners[indices[i+2]])
    }
  }
})

test('gate roofs cover all four corners of the cornice at both detail levels',()=>{
  const design=designs()
  for(const kind of ['square','round','spire','gallery'])for(const far of [false,true]){
    const {positions}=design(kind,far)
    const {yaw}=mast(kind==='square'||kind==='gallery'),c=Math.cos(yaw),s=Math.sin(yaw)
    const corners=new Set()
    for(let i=0;i<positions.length;i+=3){
      if(Math.abs(positions[i+1]-(far?.659:.6965))>1e-6)continue
      // Undo the keep's orientation, then measure from the arch centre.
      const x=c*positions[i]-s*positions[i+2]
      const z=s*positions[i]+c*positions[i+2]-.412
      if(Math.abs(Math.abs(x)-.245)<1e-6&&Math.abs(Math.abs(z)-.1235)<1e-6)
        corners.add(Math.sign(x)+','+Math.sign(z))
    }
    assert.equal(corners.size,4,kind+(far?' overview':' close'))
  }
})

test('keep shadows store the highest roof on a ray in either drawing order',()=>{
  // These two triangles overlap exactly when projected along the sunlight.
  const roof=h=>[[-.4,-.4],[.4,-.4],[0,.4]].flatMap(([x,z])=>[x-.84*h,h,z+.39*h])
  const positions=[...roof(.2),...roof(1.2)]
  for(const indices of [[0,1,2,3,4,5],[5,4,3,2,1,0]]){
    const map=keepLight({positions,indices,colors:[]})
    const {data,width,height}=map.image
    assert.equal(data[0],0)
    assert.equal(data[Math.floor(height/2)*width+Math.floor(.32*width)],153)
    map.dispose()
  }
})

test('castles and layered trees keep their detail at intermediate zoom',()=>{
  for(const size of screenSizes){
    const d=detailLimits(size)
    const before=Math.max(36, Math.sqrt(size.w*size.h)*.041)
    assert.ok(d.castles<=before*.5)
    assert.ok(d.castles>overview(size).scale)
    assert.ok(d.trees<before*.6)
    const thresholds=profiles.map(p=>detailLimits(size,p))
    for(const t of thresholds)assert.ok(t.terrain>t.castles)
    assert.equal(thresholds[1].castles,thresholds[2].castles)
    assert.ok(thresholds[2].trees<thresholds[3].trees)
  }
})
test('a steep camera tilt still finds trees in the far visible row of bins',()=>{
  const size={w:864,h:620},scene=new Scene()
  const view={x:14,z:17.8,scale:35,tilt:.93,yaw:0}
  const site={kind:'pine',x:view.x,y:plinth,z:30.25,size:1,tint:0xffffff}
  const group=props(scene,[site],{value:0})
  try{
    const tree=scene.children[0].children[0]
    for(const tilt of [.93,.2,.93]){
      const camera={...view,tilt}
      const point=projection(camera,size).screen(site.x,site.z)
      group.render(camera,size,detailLimits(size),[])
      assert.equal(tree.visible,point.y<size.h)
    }
  }finally{group.dispose(true)}
})
test('frame timing ignores idle gaps and isolated spikes, backs off first, then restores detail gradually',()=>{
  const detail=adaptiveDetail()
  const run=(n,ms)=>{for(let i=0;i<n;i++)detail.frame(ms)}
  run(140,1600)
  run(1,75)
  run(17,16.67)
  assert.equal(detail.profile,'balanced')
  run(18,35)
  assert.equal(detail.profile,'economy')
  run(24,34)
  assert.equal(detail.profile,'economy')
  run(18,41)
  assert.equal(detail.profile,'low')
  run(24+54,16)
  assert.equal(detail.profile,'low')
  run(18,16)
  assert.equal(detail.profile,'economy')
  run(2*(36+72),16.67)
  assert.equal(detail.profile,'high')
})
test('schools stay in water and stags stand in clearings',()=>{
  const {sites}=scenery()
  for(const kind of ['gull','fish','stag','wheel'])assert.ok(sites.some(p=>p.kind===kind))
  for(const p of sites){
    if(p.kind==='fish'){
      for(let i=0;i<64;i++){
        const t=i*Math.PI/32
        assert.ok(height(p.x+.65*Math.cos(t),p.z+.43*Math.sin(t))<-.01)
      }
    }
    if(p.kind==='stag'){
      assert.ok(p.y>.16 && p.y<.47)
      assert.ok(locations.every(c=>Math.hypot(c.x-p.x,c.z-p.z)>1.5))
    }
  }
})

test('forts follow total area and stop growing at 45, with room for adjacent foundations',()=>{
  assert.equal(sizeCap,45)
  for(let area=2;area<=sizeCap;area++)assert.ok(castleSize(area)>castleSize(area-1))
  near(castleSize(18),.98)
  near(castleSize(45),1.25)
  assert.equal(castleSize(45),castleSize(5040))
  const holdingsOf=(a,b)=>Object.fromEntries(worldCells.slice(0,a+b).map(({id},i)=>[id,Number(i>=a)]))
  const before=holdings(['E6','J6'],holdingsOf(18,16))
  const after=holdings(['E6','J6'],holdingsOf(21,13))
  assert.deepEqual(before.totals,[18,16])
  assert.ok(after.sizes[0]>before.sizes[0]&&after.sizes[1]<before.sizes[1])
  for(const [b,d] of [['F6',1],['G6',2]]){
    const sizes=holdings(['E6',b],holdingsOf(50,50)).sizes
    assert.ok(.81*(sizes[0]+sizes[1])<d)
  }
})

test('a transfer resizes the existing instanced model and moves the flag with its mast',()=>{
  const scene=new Scene()
  const site=scenery().sites.find(p=>p.kind==='round')
  const p=props(scene,[site],{value:0})
  const size={w:890,h:650}
  const view=home(size,false)
  const model=scene.children[0].children[0].geometry
  const flag=p.moving.children[0].geometry
  try{
    for(const count of [10,18,21,45,60,13]){
      const scale=castleSize(count)
      p.render(view,size,detailLimits(size),[scale])
      assert.equal(model.instanceCount,1)
      assert.equal(flag.instanceCount,1)
      assert.ok(Math.abs(model.attributes.offset.getW(0)-scale)<1e-6)
      assert.ok(Math.abs(flag.attributes.offset.getW(0)-scale)<1e-6)
      assert.ok(Math.abs(flag.attributes.offset.getY(0)-site.y-(1.572+.223)*scale)<1e-6)
    }
  }finally{p.dispose(true)}
})

test('lanterns share a single static batch, follow the gate and fade out on the world map',()=>{
  const scene=new Scene(),size={w:1200,h:720}
  const sites=scenery().sites
  const [keep,bridge,houses]=['square','bridge','houses'].map(kind=>sites.find(site=>site.kind===kind))
  const map=props(scene,[keep,bridge,houses],{value:0})
  const lights=scene.children[0].children.find(m=>m.geometry.attributes.socket)
  const view={...home(size,false),scale:124}
  try{
    const sockets=lights.geometry.attributes.socket
    assert.equal(sockets.count,4+4+2)
    for(const k of [.6,1.25]){
      map.render(view,size,detailLimits(size),[k])
      assert.ok(lights.visible)
      const atHeight=y=>Array.from({length:sockets.count},(_,i)=>sockets.getY(i)).filter(h=>Math.abs(h-y)<.00001).length
      assert.equal(atHeight(keep.y+.296*k),2)
      assert.equal(atHeight(keep.y+.396*k),2)
      assert.equal(atHeight(bridge.y+.242),4)
      assert.ok(sockets.array.every(Number.isFinite))
    }
    const version=sockets.version
    map.render({...view,yaw:.5},size,detailLimits(size),[1.25])
    assert.equal(sockets.version,version)
    map.render(overview(size),size,detailLimits(size),[1.25])
    assert.equal(lights.visible,false)
  }finally{map.dispose(true)}
})

test('smoke and river highlights share placement, stop offscreen and drop out at regional scale',()=>{
  const scene=new Scene(),size={w:1200,h:720}
  const sites=scenery().sites
  const items=['bridge','houses'].map(k=>sites.find(s=>s.kind===k))
  const time={value:3}
  const map=props(scene,items,time,undefined,{value:null})
  try{
    const view={...home(size,false),x:15,z:14,scale:104}
    const detail=detailLimits(size)
    assert.equal(map.render(view,size,detail,[]),true)
    assert.equal(map.moving.children.length,2)
    for(const [i,fx] of map.moving.children.entries()){
      const body=scene.children[0].children[i]
      assert.equal(fx.visible,true)
      assert.equal(fx.geometry.instanceCount,1)
      assert.equal(fx.geometry.attributes.offset.data,body.geometry.attributes.offset.data)
      assert.equal(fx.material.uniforms.clock,time)
      assert.equal(fx.material.depthWrite,false)
    }
    assert.ok(map.moving.children[1].material.uniforms.chimney.value.every(Number.isFinite))
    for(const v of [{...view,x:52},overview(size)]){
      assert.equal(map.render(v,size,detail,[]),false)
      assert.ok(map.moving.children.every(m=>!m.visible))
    }
  }finally{map.dispose(true)}
})

test('the two terrain meshes retain per-face IDs, border edges and continuous elevations',()=>{
  const home=byId[realms[0].home]
  const patch=patches.find(p=>home.c-1>=p.col&&home.c-1<p.col+patchWidth&&home.r>=p.row&&home.r<p.row+patchRows)
  for(const [id,n] of [[patch.id,5],[-1-patch.row/patchRows,2]]){
    const {positions,colors,sides,triangles}=buildTerrain(id,[],[])
    assert.ok(positions.length>0 && positions.length/3<65536)
    assert.equal(colors.length,positions.length)
    const perCell=6*(n+1)*(n+2)/2
    assert.equal(triangles.length,positions.length/3/perCell*18*n*n)
    for(let i=0;i<triangles.length;i+=3){
      const a=triangles[i],b=triangles[i+1],c=triangles[i+2]
      assert.ok(Math.max(a,b,c)<positions.length/3)
      for(const edge of [0,1]){
        assert.equal(sides[a*4+edge],sides[b*4+edge])
        assert.equal(sides[a*4+edge],sides[c*4+edge])
      }
    }
    const start=sides.findIndex((v,i)=>i%4===0&&v===worldCells.indexOf(home))/4
    assert.ok(start>=0)
    for(let j=0;j<perCell;j++){
      const k=start+j
      assert.equal(sides[4*k+1],Math.floor(j*6/perCell))
      const h=height(positions[3*k],positions[3*k+2])
      assert.ok(Math.abs(sides[4*k+3]-h)<.0001)
      assert.equal(positions[3*k+1],Math.max(0,sides[4*k+3]))
    }
  }
})

test('fields share the same texels across adjoining patches and empty land only uses RG',()=>{
  const [a,b]=patches,n=coverSize
  const site={kind:'wheel',x:a.x+patchWidth/2,z:a.z,size:1}
  assert.equal(cover(a.id,[],[]).length,n*n*2)
  const left=cover(a.id,[site],[]),right=cover(b.id,[site],[])
  assert.equal(left.length,n*n*4)
  assert.ok(left.some((value,k)=>k%4===2&&value>0))
  const offset=patchWidth*n/8
  for(let row=0;row<n;row++){
    const start=row*n*4
    assert.deepEqual(left.subarray(start+offset*4,start+n*4),right.subarray(start,start+(n-offset)*4))
  }
})

test('shared mountain samples agree across patch seams and both terrain resolutions',()=>{
  const west=patches.find(p=>p.col===72&&p.row===15)
  const seen=new Map()
  for(const id of [west.id,west.id+1,-1-west.row/patchRows]){
    const {positions,colors,sides}=buildTerrain(id,[],[])
    let matches=0
    for(let i=0;i<positions.length;i+=3){
      const key=Math.round(positions[i]*100)+','+Math.round(positions[i+2]*100)
      const previous=seen.get(key)
      if(previous?.id===id)continue
      const sample=[sides[4*i/3+3],colors[i],colors[i+1],colors[i+2]]
      if(sample[0]>1.7)assert.ok(sample.slice(1).every(channel=>channel>20),'mountain pigment overflow at '+key)
      if(previous){
        matches++
        assert.deepEqual(sample,previous.sample,key)
      }
      seen.set(key,{id,sample})
    }
    if(id!==west.id)assert.ok(matches>10)
  }
})
