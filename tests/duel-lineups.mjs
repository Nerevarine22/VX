// Run after npm run build. No Worker or game hooks are required.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {existsSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'

const dir='test-results/lineups'
mkdirSync(dir,{recursive:true})
const server=await preview({configFile:false,envDir:false,preview:{host:'127.0.0.1',port:5193}})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
try{
  for(const [name,width,height] of [['desktop',1440,900],['phone',390,844],['landscape',844,390],['fallback',320,568]]){
    const touch=width<900, errors=[]
    const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:touch?2:1})
    page.setDefaultTimeout(12000)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error'||m.text().includes('Using sprite'))errors.push(m.text().slice(0,200))})
    if(name==='fallback')await page.addInitScript(()=>{
      const get=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(k,...args){return k==='webgl2'?null:get.call(this,k,...args)}
    })
    const press=selector=>touch?page.tap(selector):page.click(selector)
    const waitCount=n=>page.waitForFunction(n=>document.querySelector('.sb-enemy small b')?.textContent===n+(n===1?' guard':' guards'),n)
    const shot=label=>page.screenshot({path:dir+'/'+name+'-'+label+'.png',scale:'css'})
    const ready='canvas[data-renderer='+(name==='fallback'?'canvas':'three')+']'
    await page.goto(server.resolvedUrls.local[0]+'?raids&drill=duel')
    await page.waitForSelector(ready)
    await waitCount(1)
    const original=await page.locator(ready).elementHandle()
    for(const n of [6,1,3,6]){
      await press('[data-guards="'+n+'"]')
      await waitCount(n)
      assert.ok(await original.evaluate(el=>el.isConnected))
      assert.equal(await page.getAttribute('[data-guards="'+n+'"]','aria-pressed'),'true')
      assert.equal(await page.textContent('.sb-clock strong'),'02:00')
      assert.equal(await page.textContent('#sb-sp'),'120 / 120')
    }
    await shot('ready')
    assert.equal(new URL(page.url()).searchParams.get('guards'),'6')
    await press('[data-duel-start]')
    await page.waitForTimeout(1250)
    await shot('charge')
    await press('.sb-settings')
    await press('[data-retry]')
    await page.waitForSelector(ready)
    await waitCount(6)
    assert.ok(await page.isHidden('[data-duel-start]'))
    await press('.sb-settings')
    await press('[data-change-lineup]')
    await page.waitForSelector(ready)
    await waitCount(6)
    await press('[data-guards="3"]')
    await page.reload()
    await waitCount(3)
    await page.waitForSelector(ready)
    await shot('hard')
    assert.deepEqual(errors,[])
    console.log('PASS',name)
    await page.close()
  }
}finally{await browser.close();await server.close()}
