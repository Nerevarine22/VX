import { setLocations, setMainland } from './land.ts'
import { buildTerrain } from './terrain.ts'
import { scenery } from './scenery.ts'

// The first message sets the terrain mode before scenery or geometry is built.
let layout:ReturnType<typeof scenery>
self.onmessage=({data:id}:MessageEvent<boolean|number|string[]>)=>{
  if(typeof id!=='number'){
    if(typeof id==='boolean')setMainland(id)
    else setLocations(id)
    layout=scenery()
    self.postMessage({sites:layout.sites})
    return
  }
  const patch=buildTerrain(id,layout.sites,layout.paths)
  self.postMessage(patch,{transfer:[patch.cover.buffer,patch.positions.buffer,patch.colors.buffer,patch.sides.buffer,
    patch.triangles.buffer]})
}
