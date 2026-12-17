import { setLocations } from './land.ts'
import { buildTerrain } from './terrain.ts'
import { scenery } from './scenery.ts'

let {sites,paths}=scenery()
self.postMessage({sites})

self.onmessage=({data:id}:MessageEvent<number|string[]>)=>{
  if(Array.isArray(id)){
    setLocations(id)
    const updated=scenery()
    sites=updated.sites
    paths=updated.paths
    self.postMessage({sites})
    return
  }
  const patch=buildTerrain(id,sites,paths)
  self.postMessage(patch,{transfer:[patch.cover.buffer,patch.positions.buffer,patch.colors.buffer,patch.sides.buffer,
    patch.triangles.buffer]})
}
