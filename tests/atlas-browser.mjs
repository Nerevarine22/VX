import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { localWorld } from '../world-server/local.mjs'
import { realms } from '../src/map.ts'

const env=await localWorld({port:8794,ui:4184})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
const errors=[]
mkdirSync('test-results',{recursive:true})
const shot=async (page,name)=>{
  await page.waitForTimeout(360)
  await page.screenshot({path:'test-results/frontier-'+name+'.png'})
}
async function open(seat) {
  const page=await browser.newPage(seat?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{viewport:{width:1440,height:900}})
  page.setDefaultTimeout(10000)
  page.on('pageerror',err=>errors.push(err.message))
  await page.addInitScript(()=>{
    const gl=WebGL2RenderingContext.prototype
    const draw=gl.drawElementsInstanced
    window.sceneDraws=0
    gl.drawElementsInstanced=function(...args){window.sceneDraws++;return draw.apply(this,args)}
  })
  await page.goto(env.origin+'/?world')
  await page.waitForSelector('#sync.online')
  await page.click('[data-seat="'+seat+'"]')
  await page.waitForSelector('[data-action=confirm]')
  if(seat) {
    assert.ok((await page.locator('#board').boundingBox()).height >= page.viewportSize().height*.8)
    await page.tap('[data-action=details]')
    await page.waitForSelector('.my-castle')
    await page.tap('[data-action=map]')
    await page.waitForSelector('[data-action=details]')
  }
  assert.equal(await page.locator('.capital').count(),48)
  assert.equal(await page.locator('#board').getAttribute('data-renderer'),'three')
  await page.waitForSelector('.relief canvas[data-ready="ready"]')
  assert.match(await page.locator('.relief canvas').getAttribute('aria-label'),/5040 hexes/)
  return page
}

async function checkStakes(page) {
  await page.waitForTimeout(360)
  const conflicts=await page.evaluate(()=>{
    const boxes=[...document.querySelectorAll('.capital .banner')].filter(el=>getComputedStyle(el).visibility==='visible').map(el=>el.getBoundingClientRect())
    const claims=[...document.querySelectorAll('.claim')].map(el=>el.getBoundingClientRect())
    const map=document.getElementById('board').getBoundingClientRect()
    return claims.filter(c=>c.top<map.top || c.bottom>map.bottom || c.left<0 || c.right>map.right ||
      boxes.some(b=>b.top<c.bottom && b.bottom>c.top && b.right>c.left && b.left<c.right)).length
  })
  assert.equal(conflicts,0)
  assert.equal(await page.locator('.claim').count(),6)
}

async function checkHover(page,id){
  const keep=page.locator('.capital[data-owner="'+id+'"]')
  const tip=page.locator('#castle-hover')
  await keep.hover()
  await tip.waitFor({state:'visible'})
  assert.equal(await tip.innerText(),realms[id].handle)
  assert.ok(await tip.locator('.avatar').isVisible())
  assert.equal(await tip.locator('.avatar').getAttribute('data-portrait'),realms[id].home)
  const board=await page.locator('#board').boundingBox(),box=await tip.boundingBox()
  assert.ok(box.x>=board.x && box.y>=board.y && box.x+box.width<=board.x+board.width && box.y+box.height<=board.y+board.height)
  await page.mouse.move(20,20)
  await tip.waitFor({state:'hidden'})
}

async function checkScenery(page,touch){
  if(touch)await page.tap('[data-camera=tools]')
  const canvas=page.locator('.relief canvas')
  const control=page.locator('[data-camera=motion]')
  const toggle=()=>touch?control.tap():control.click()
  const ready=()=>page.waitForSelector('.relief canvas[data-motion=true]')
  await ready()
  // Compare two rendered frames using the same frozen camera.
  const changed=async()=>{
    const a=await canvas.screenshot()
    await page.waitForTimeout(420)
    return !a.equals(await canvas.screenshot())
  }
  assert.ok(await changed())
  await toggle()
  await page.waitForSelector('.relief canvas[data-motion=false]')
  // A fading HTML notification above the canvas can still change pixels.
  // Count actual instanced draws to check that the GL loop has stopped.
  await page.waitForTimeout(480)
  const still=await page.evaluate(()=>window.sceneDraws)
  assert.ok(still>0)
  await page.waitForTimeout(500)
  assert.equal(await page.evaluate(()=>window.sceneDraws),still)
  await toggle()
  await ready()
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForSelector('.relief canvas[data-motion=false]')
  assert.equal(await control.isDisabled(),true)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await ready()
  for(let i=0;i<(touch?2:4);i++){
    await page.click('[data-camera=out]')
    await page.waitForTimeout(260)
  }
  await page.waitForSelector('canvas[data-ready=ready]')
  assert.equal(await canvas.getAttribute('data-keeps'),'full')
  await shot(page,touch?'medium-touch':'medium-desktop')
  if(!touch)await checkHover(page,1)
  await page.click('[data-camera=center]')
  await ready()
}

async function checkLayers(page,touch) {
  const layers=page.locator('[data-camera=grid]')
  const toggle=()=>touch?layers.tap():layers.click()
  const canvas=page.locator('.relief canvas')
  const before=await canvas.evaluate(el=>[el.width,el.height])
  await toggle()
  assert.equal(await layers.getAttribute('aria-pressed'),'false')
  assert.equal(await page.locator('.claim:visible').count(),0)
  assert.equal(await page.locator('.capital .banner:visible').count(),0)
  if(!touch)await checkHover(page,0)
  await toggle()
  assert.equal(await layers.getAttribute('aria-pressed'),'true')
  await checkStakes(page)
  assert.deepEqual(await canvas.evaluate(el=>[el.width,el.height]),before)
}

async function checkCamera(page,touch) {
  const board=await page.locator('#board').boundingBox()
  const cx=board.width*.5,cy=board.y+board.height*.52
  const rotation=()=>page.locator('#compass').evaluate(el=>parseFloat(el.style.transform.slice(7)))
  const distance=()=>page.evaluate(()=>{
    const pos=id=>document.querySelector('[data-castle="'+id+'"]').getBoundingClientRect()
    const a=pos('E6'),b=pos('J6')
    return Math.hypot(a.x-b.x,a.y-b.y)
  })
  const selected=touch?'.summary strong':'.realm-id strong'
  const label=await page.innerText(selected)
  const before=await distance()
  if(touch) {
    const cdp=await page.context().newCDPSession(page)
    function tick(type,n) {
      const r=45+n*3,dx=r*Math.cos(n*.047),dy=r*Math.sin(n*.047)
      return cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[
        {id:1,x:cx-dx,y:cy-dy},{id:2,x:cx+dx,y:cy+dy}]})
    }
    await tick('touchStart',0)
    for(let i=1;i<=15;i++)await tick('touchMove',i)
    await tick('touchEnd',15)
    await cdp.detach()
  }else{
    await page.mouse.move(cx,cy)
    await page.mouse.down({button:'right'})
    await page.mouse.move(cx+118,cy+36,{steps:9})
    await page.mouse.up({button:'right'})
    await page.mouse.move(cx,cy)
    await page.mouse.wheel(0,-200)
    await page.mouse.wheel(0,-170)
  }
  await page.waitForTimeout(250)
  assert.ok(Math.abs(await rotation())>.45,'rotation did not change')
  assert.ok(await distance()>before*1.23,'zoom did not change')
  assert.equal(await page.innerText(selected),label,'accidental selection')
  await shot(page,touch?'twist':'orbit')
  assert.equal(await page.locator('.relief canvas').evaluate(el=>el.style.scale),'','scale should return to native sharpness')
  await page.click('[data-camera=north]')
  await page.waitForTimeout(340)
  assert.ok(Math.abs(await rotation())<.001)
  await page.click('[data-camera=center]')
  await page.waitForTimeout(365)
  if(!touch){
    await page.keyboard.press('e')
    await page.waitForTimeout(300)
    assert.ok((await rotation())>.7)
    const obscured=await page.evaluate(()=>{
      const tools=document.querySelector('#map-tools').getBoundingClientRect()
      return [...document.querySelectorAll('.capital .banner')].some(el=>{
        const r=el.getBoundingClientRect()
        return r.width>0 && r.left<tools.right && r.right>tools.left && r.top<tools.bottom && r.bottom>tools.top
      })
    })
    assert.equal(obscured,false,'toolbar covers a name after rotating')
    const mark=page.locator('.claim.capture').first()
    const tile=await mark.locator('b').textContent()
    const bounds=await mark.boundingBox()
    await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2)
    await page.waitForTimeout(80)
    assert.ok((await page.innerText('#inspector')).includes(tile),'rotated ray selected the wrong cell')
    await page.click('[data-camera=center]')
    await page.waitForTimeout(380)
  }
}

try {
  const desktop=await open(0), phone=await open(1)
  for(const [page,name] of [[desktop,'desktop'],[phone,'phone']]) {
    await checkStakes(page)
    if(page===desktop)await checkHover(page,0)
    await checkScenery(page,name==='phone')
    await checkLayers(page,name==='phone')
    await checkCamera(page,name==='phone')
    await checkStakes(page)
    await shot(page,name)
    await page.click('[data-camera=all]')
    await shot(page,name+'-overview')
    assert.equal(await page.getAttribute('.relief canvas','data-motion'),'false')
    assert.equal(await page.getAttribute('.relief canvas','data-keeps'),'distant')
    if(page===desktop)await checkHover(page,7)
    await page.click('[data-castle="AI27"]')
    assert.match(await page.innerText('#arena'),/No shared border/)
    assert.equal(await page.locator('[data-action=confirm]').count(),0)
    await page.locator('[data-action=nearby]').first().click()
    await shot(page,name+'-nearby')
    const eligible=await page.locator('.neighbor-list button:not(:has(small+small))').evaluateAll(items=>items.map(el=>Number(el.dataset.id)))
    assert.ok(eligible.length>=3 && eligible.includes(7))
    for (const id of eligible) {
      await page.click('[data-action=select][data-id="'+id+'"]')
      assert.ok((await page.innerText('#arena')).includes(realms[id].handle))
      await page.waitForSelector('[data-action=confirm]')
      await checkStakes(page)
      await page.click('[data-action=nearby]')
    }
    await page.click('[data-action=select][data-id="7"]')
    await shot(page,name+'-npc')
  }
  const before=Number(await phone.locator('.capital[data-owner="7"] .land-count').textContent())
  await phone.tap('[data-action=confirm]')
  const stake=await phone.locator('.stake-line.capture .coords span').allTextContents()
  await phone.tap('[data-action=start]')
  await phone.waitForSelector('#combat')
  assert.equal(await phone.getAttribute('.relief canvas','data-motion'),'false')
  await desktop.waitForSelector('#arena[data-revision="1"]')
  assert.match(await desktop.innerText('#arena'),/is raiding/)
  assert.deepEqual(await desktop.locator('.claim.capture b').allTextContents(),stake)
  assert.ok((await phone.textContent('.enemy-info')).includes(realms[7].handle))
  await shot(phone,'phone-raid')
  await phone.reload()
  await phone.tap('[data-action=resume]')
  await phone.waitForSelector('#combat')
  await phone.tap('#pause')
  phone.once('dialog',d=>d.accept())
  await phone.tap('#pause-veil [data-action=forfeit]')
  await phone.waitForSelector('.report')
  await phone.tap('[data-action=raid-return]')
  await desktop.waitForSelector('#arena[data-revision="2"]')
  assert.equal(Number(await desktop.locator('.capital[data-owner="7"] .land-count').textContent()),before+3)
  assert.doesNotMatch(await desktop.innerText('#arena'),/Shielded/)
  await desktop.click('[data-action=log]')
  assert.ok((await desktop.innerText('#arena')).includes(realms[7].handle))
  assert.equal((await env.db.query('SELECT cell FROM world_transfers')).rows.length,3)
  await phone.tap('[data-action=confirm]')
  await phone.tap('[data-action=start]')
  await phone.waitForSelector('#combat')
  await desktop.waitForSelector('#arena[data-revision="3"]')
  assert.ok((await phone.textContent('.enemy-info')).includes(realms[7].handle))
  assert.equal((await env.db.query('SELECT cell FROM world_transfers')).rows.length,3)
  const fallback=await browser.newPage()
  await fallback.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(t,...args){return t==='webgl2'?null:get.call(this,t,...args)}
  })
  await fallback.goto(env.origin+'/?world')
  await fallback.waitForSelector('#sync.online')
  assert.equal(await fallback.locator('#board').getAttribute('data-renderer'),'svg')
  assert.equal(await fallback.locator('.cell').count(),5040)
  await phone.tap('#pause')
  phone.once('dialog',d=>d.accept())
  await phone.tap('#pause-veil [data-action=forfeit]')
  await phone.waitForSelector('.report')
  await fallback.waitForSelector('#arena[data-revision="4"]')
  await fallback.click('[data-seat="0"]')
  // A click during the async session handshake is deliberately ignored.
  await fallback.waitForSelector('.world-user')
  await fallback.waitForSelector('#arena:not([aria-busy])')
  await checkHover(fallback,2)
  await fallback.click('[data-castle="D2"]')
  assert.ok((await fallback.innerText('#arena')).includes(realms[2].handle))
  await fallback.close()
  assert.deepEqual(errors,[])
  console.log('PASS layers, sharpness restoration, orbit, pinch, twist, rotated picks, SVG fallback, 48 castles, 5040 cells, every eligible border, mobile NPC raid, resume, loss, live update and immediate rematch')
} finally {
  await browser.close()
  await env.close()
}
