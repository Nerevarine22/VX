// Build Output API v3. Bundle the actual hashed Vite HTML into a read-only
// page handler. All fonts, artwork, CSS and game code stay on the static CDN.
import { cpSync, existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

const output=resolve('.vercel/output')
if (existsSync(output)) {
  if (realpathSync(output)!==join(realpathSync('.'),'.vercel','output')) throw new Error('Unsafe output directory.')
  rmSync(output,{recursive:true})
}
cpSync('dist',join(output,'static'),{recursive:true,filter:file=>resolve(file)!==resolve('dist/index.html')})
const json=(filename,data)=>writeFileSync(filename,JSON.stringify(data,null,2)+'\n')

async function bundle(name,entry,maxDuration) {
  const dir=join(output,'functions','api',name+'.func')
  mkdirSync(dir,{recursive:true})
  await build({
    stdin:{contents:entry,resolveDir:process.cwd()},outfile:join(dir,'index.cjs'),
    bundle:true,platform:'node',target:'node24',format:'cjs',loader:{'.html':'text'},
    external:['pg-native'], // optional native bindings, unused by the JS driver
    footer:{js:'module.exports = module.exports.default;'},
  })
  json(join(dir,'.vc-config.json'),{runtime:'nodejs24.x',launcherType:'Nodejs',handler:'index.cjs',maxDuration})
}

await bundle('game',`import { gamePage } from './server/hosted.mjs'
  import html from './dist/index.html'
  export default gamePage(html)`,20)
await bundle('refresh',`import { dailyJob } from './server/hosted.mjs'
  export default dailyJob()`,60)

json(join(output,'config.json'),{
  version:3,
  routes:[{src:'^/(?:index\\.html)?$',dest:'/api/game'},{handle:'filesystem'}],
  crons:[{path:'/api/refresh',schedule:'0 17 * * *'}],
})
