import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { workerOrigin } from '../world-server/hosts.mjs'

// Vercel serves the game. The same Worker as the original private links owns
// the map, WebSockets, raid verification and the only scheduled X collector.
const output=resolve('.vercel/output')
if (existsSync(output)) {
  if (realpathSync(output)!==join(realpathSync('.'),'.vercel','output')) throw new Error('Unsafe output directory.')
  rmSync(output,{recursive:true})
}
mkdirSync(output,{recursive:true})
process.env.VITE_WORLD_URL=workerOrigin
process.env.VITE_WORLD_REGION='frontier'
process.env.VITE_OPEN_TEST_CASTLES='true'
delete process.env.VITE_LOCAL_SEATS
await build({build:{outDir:join(output,'static')}})
writeFileSync(join(output,'config.json'),JSON.stringify({
  version:3,
  routes:[
    {src:'^/(?:index\\.html)?$',headers:{'Cache-Control':'no-cache, must-revalidate'},continue:true},
    {handle:'filesystem'},
  ],
},null,2)+'\n')
