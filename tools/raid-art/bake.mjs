// Offline only. No dev server, app credentials or external resources.
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { existsSync, writeFileSync, readFileSync } from 'node:fs'

const targets = { actors:'fighters', fields:'landscape', soil:'soil', stag:'stag' }
const browser = await chromium.launch({
  channel:process.env.TEST_BROWSER || (existsSync(chromium.executablePath()) ? undefined : 'chrome'),
  args:['--enable-unsafe-swiftshader'],
})
try {
  for (const [target, entry] of Object.entries(targets)) {
    if (process.argv[2] && target !== process.argv[2]) continue
    const page = await browser.newPage()
    await page.route('**/*', route=>route.abort())
    page.on('console', m => { if (m.type() !== 'warning') console.log(m.text()) })
    await page.exposeFunction('writeRects', rects=>{
      writeFileSync('src/raid/art/'+(target==='stag'?'stag-rects':'rects')+'.json',JSON.stringify(rects)+'\n')
    })
    await page.exposeFunction('writeArt', (name,data)=>{
      const bytes = Buffer.from(data.split(',')[1],'base64')
      if (!bytes.length) throw Error('Failed to encode '+name)
      writeFileSync('src/raid/art/'+name+'.webp',bytes)
      console.log(name,bytes.length)
    })
    const result = await build({entryPoints:['tools/raid-art/'+entry+'.js'],bundle:true,format:'iife',
      globalName:'art',write:false,platform:'browser'})
    await page.addScriptTag({content:result.outputFiles[0].text})
    const atlas=target==='stag'?'data:image/webp;base64,'+readFileSync('src/raid/art/heraldry.webp').toString('base64'):undefined
    await page.evaluate(src=>art.bake(src),atlas)
    await page.close()
  }
} finally {
  await browser.close()
}
