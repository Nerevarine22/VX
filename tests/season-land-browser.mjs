// Isolate the Three.js map from matchmaking and the season clock.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const vite=await createServer({server:{host:'127.0.0.1',port:4195,hmr:false},logLevel:'warn'})
await vite.listen()
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
const errors=[]
mkdirSync('test-results',{recursive:true})
const fixture=`<!doctype html><html><head>
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>#fixture{position:absolute;inset:0}#shell[hidden]{display:none}</style></head>
  <body><main id="shell"><div id="fixture"></div></main>
  <script type=module>
    import '/src/style.css'
    import { mountField } from '/src/season/field.ts'
    import { initialOwners, stakes } from '/src/season/land.ts'
    window.game={owners:{...initialOwners},locks:{}}
    window.field=mountField(document.querySelector('#fixture'),id=>window.picked=id)
    window.preview=(k)=>field.draw(game,0,1,stakes(game,0,1,k),null)
    field.draw(game,0,null,null,null)
  </script></body></html>`
const shot=async (page,name)=>page.screenshot({path:'test-results/season-field-'+name+'.png'})
// A screenshot after the camera stops can't detect pins easing into place.
async function checkTracking(page,touch,mode) {
  await page.evaluate(()=>{
    const layer=document.querySelector('#claims')
    const start=new Map()
    const stats=window.tracking={drift:0,travel:0,frames:0}
    function sample(){
      const bounds=layer.getBoundingClientRect()
      for(const pin of layer.querySelectorAll('.plot-pin:not([hidden])')){
        const rect=pin.getBoundingClientRect()
        if(!rect.width)continue
        const [,x,y]=pin.style.transform.match(/translate3d\(([-.\d]+)px,\s*([-.\d]+)px/)
        const dx=rect.left+rect.width/2-bounds.left-x,dy=rect.top+rect.height/2-bounds.top-y
        stats.drift=Math.max(stats.drift,Math.hypot(dx,dy))
        if(!start.has(pin))start.set(pin,[x,y])
        const [a,b]=start.get(pin)
        stats.travel=Math.max(stats.travel,Math.hypot(x-a,y-b))
      }
      stats.frames++
      window.trackingFrame=requestAnimationFrame(sample)
    }
    sample()
  })
  if(touch){
    const cdp=await page.context().newCDPSession(page)
    const gesture=(type,...xs)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:xs.map((x,id)=>({id,x,y:220}))})
    await gesture('touchStart',140)
    for(let i=1;i<=6;i++)await gesture('touchMove',140+i*13)
    await gesture('touchEnd')
    await gesture('touchStart',130,260)
    for(let i=1;i<=5;i++)await gesture('touchMove',130-i*6,260+i*6)
    await gesture('touchEnd')
    await cdp.detach()
  }else{
    await page.mouse.move(400,340)
    await page.mouse.down()
    await page.mouse.move(550,400,{steps:8})
    await page.mouse.up()
    await page.mouse.wheel(0,-180)
  }
  await page.waitForTimeout(320)
  const stats=await page.evaluate(()=>{cancelAnimationFrame(window.trackingFrame);return window.tracking})
  console.log(mode,stats)
  assert.ok(stats.travel>30 && stats.frames>2)
  assert.ok(stats.drift<1,'Resource pins must move in the same frame as the map')
}
try {
  for(const mode of ['desktop','phone','fallback','fallback-phone']){
    const touch=mode.endsWith('phone'), fallback=mode.startsWith('fallback')
    const page=await browser.newPage(touch?{viewport:{width:390,height:456},isMobile:true,hasTouch:true}:
      {viewport:{width:1010,height:720}})
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    page.setDefaultTimeout(12000)
    if(fallback)await page.addInitScript(()=>{
      const getContext=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(kind,...args){
        return kind==='webgl2'?null:getContext.call(this,kind,...args)
      }
    })
    await page.route('**/map-fixture',route=>route.fulfill({contentType:'text/html',body:fixture}))
    await page.goto(vite.resolvedUrls.local[0]+'map-fixture')
    await page.waitForSelector('#board canvas[data-ready=ready]')
    await page.waitForTimeout(300)
    assert.equal(await page.locator('#board').getAttribute('data-renderer'),fallback?'canvas':'three')
    assert.equal(await page.locator('.capital').count(),48)
    const pick=async (selector,id)=>{
      await page.evaluate(()=>{window.picked=null})
      const el=page.locator(selector)
      if(touch)await el.tap()
      else await el.click()
      assert.equal(await page.evaluate(()=>window.picked),id)
    }
    await shot(page,mode)
    if(!touch){
      await page.locator('[data-castle=B7]').hover()
      await page.waitForSelector('#castle-hover [data-portrait=J6]')
    }
    for(const id of ['B7','E7','D4']){
      await pick('[data-castle='+id+'] .castle-target',id)
      await pick('[data-castle='+id+']',id)
    }
    for(const id of ['D6','D7','C7','F6','G7'])await pick('[data-plot='+id+']',id)
    const before=await page.locator('[data-plot=F6]').boundingBox()
    await page.evaluate(()=>{document.querySelector('#shell').hidden=true})
    await page.waitForTimeout(90)
    await page.keyboard.press('KeyQ')
    await page.evaluate(()=>{document.querySelector('#shell').hidden=false})
    await page.waitForTimeout(330)
    assert.deepEqual(await page.locator('[data-plot=F6]').boundingBox(),before)
    // Pick the terrain itself with the badge layer hidden. This catches
    // ray-projection and touch mismatches masked by DOM button tests.
    await page.evaluate(()=>{document.querySelector('[data-camera=grid]').click()})
    const x=before.x+before.width/2,y=before.y+before.height/2
    await page.evaluate(()=>{window.picked=null})
    if(touch)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
    assert.equal(await page.evaluate(()=>window.picked),'F6')
    await page.evaluate(()=>{document.querySelector('[data-camera=grid]').click()})
    await page.evaluate(()=>{ game.owners.F6=0;game.owners.C8=1;window.preview(3) })
    await page.waitForSelector('.claim.capture')
    assert.equal(await page.locator('.claim:visible').count(),6)
    await shot(page,mode+'-stakes')
    for(const id of ['D7','C7','E6','C6','F6','C8'])await pick('[data-plot='+id+']',id)
    await page.evaluate(()=>{game.locks.D7='battle';field.draw(game,0,null,null,'C6')})
    await page.waitForSelector('[data-plot=D7].locked')
    await page.evaluate(()=>{delete game.locks.D7;game.owners.D7=1;field.draw(game,0,null,null,null,['D7'])})
    await page.waitForSelector('[data-plot=D7]:not(.locked)')
    assert.match(await page.locator('[data-plot=D7]').getAttribute('aria-label'),/CrypoTerri/)
    await page.locator('[data-camera=all]').click()
    await page.waitForSelector('[data-camera=all][aria-pressed=true]')
    await page.evaluate(()=>field.focus('E7'))
    await page.waitForSelector('[data-plot=D7]')
    await page.waitForTimeout(350)
    await page.waitForSelector('#board canvas[data-ready=ready]')
    await page.evaluate(()=>field.draw({...game,used:[0]},1,null,null,null))
    await pick('[data-plot=A7]','A7')
    // A used rival still offers practice, with a gamepad instead of swords.
    assert.match(await page.locator('[data-castle=E7]').getAttribute('aria-label'),/Practice raid/)
    await pick('[data-castle=E7] .castle-target','E7')
    await shot(page,mode+'-seat1')
    await checkTracking(page,touch,mode)
    await page.evaluate(()=>field.destroy())
    await page.close()
    console.log(mode,'passed')
  }
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  await vite.close()
}
