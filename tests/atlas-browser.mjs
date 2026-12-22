import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { localWorld } from '../world-server/local.mjs'
import { realms, byId, PITCH } from '../src/map.ts'
import { home } from '../src/world/relief/camera.ts'

const env=await localWorld({port:8794,ui:4184})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
const errors=[]
const settled=(page,layer='terrain')=>page.waitForSelector(
  '#board:not([data-flying=true]) .relief canvas[data-layer='+layer+'][data-ready=ready]')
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
  await page.waitForSelector('#board[data-revision]')
  assert.ok((await page.locator('#board').boundingBox()).height>=page.viewportSize().height*.8)
  assert.equal(await page.locator('[data-action=defense], [data-action=raid-test], [data-action=confirm]').count(),0)
  assert.equal(await page.locator('.capital').count(),48)
  assert.equal(await page.locator('#board').getAttribute('data-renderer'),'three')
  await settled(page,'globe')
  await page.click('[data-camera=center]')
  await settled(page)
  assert.match(await page.locator('.relief canvas').getAttribute('aria-label'),/5040 hexes/)
  return page
}

// The world now opens a globe, which cannot show every local keep at once.
// Pan to the same distant castle on the actual terrain using the real drag input.
async function distantCastle(page,touch) {
  await page.click('[data-camera=center]')
  await settled(page)
  for(let i=0;i<(touch?2:4);i++){
    await page.click('[data-camera=out]')
    await page.waitForTimeout(260)
  }
  await settled(page)
  if(!touch)await checkHover(page,7)
  const {x,y,width:w,height:h}=await page.locator('#board').boundingBox()
  const a=await page.locator('[data-castle=E6]').boundingBox()
  const b=await page.locator('[data-castle=J6]').boundingBox()
  const scale=(b.x+b.width/2-a.x-a.width/2)/5
  const origin=home({w,h},touch)
  const target=byId.AI27
  const dx=(target.x/PITCH-origin.x)*scale
  const dy=(target.y/PITCH-origin.z)*scale*Math.cos(origin.tilt)
  const steps=Math.ceil(Math.max(Math.abs(dx)/w,Math.abs(dy)/h)*1.75)
  for(let i=0;i<steps;i++){
    await page.mouse.move(x+w/2+dx/(2*steps),y+h/2+dy/(2*steps))
    await page.mouse.down()
    await page.mouse.move(x+w/2-dx/(2*steps),y+h/2-dy/(2*steps),{steps:5})
    await page.mouse.up()
  }
  await settled(page)
  await page.click('[data-castle="AI27"]')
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
  // Motion can already be live before the 260 ms camera return starts.
  await page.waitForTimeout(340)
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
  assert.equal(await page.locator('.claim.capture,.claim.risk').count(),0)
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
  assert(await page.locator('#castle-info').isHidden())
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
  assert(await page.locator('#castle-info').isHidden(),'accidental selection')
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
    await page.click('[data-camera=center]')
    await page.waitForTimeout(380)
  }
}

try {
  const desktop=await open(0), phone=await open(1)
  for(const [page,name] of [[desktop,'desktop'],[phone,'phone']]) {
    assert.equal(await page.locator('.claim.capture,.claim.risk').count(),0)
    if(page===desktop)await checkHover(page,0)
    await checkScenery(page,name==='phone')
    await checkLayers(page,name==='phone')
    await checkCamera(page,name==='phone')
    assert.equal(await page.locator('.claim.capture,.claim.risk').count(),0)
    await shot(page,name)
    await page.click('[data-camera=all]')
    await settled(page,'globe')
    await shot(page,name+'-overview')
    assert.ok(await page.isVisible('#atlas-hud'))
    await distantCastle(page,name==='phone')
    await page.waitForSelector('#castle-info')
    assert.ok((await page.innerText('#castle-info')).includes(realms.find(c=>c.home==='AI27').handle))
    await shot(page,name+'-castle')
    await page.click('#castle-info [data-do=duel]')
    await page.waitForSelector('[data-duel-start]')
    assert.equal(await page.innerText('#sb-sp'),'120 / 120')
    assert.equal(await page.getAttribute('.relief canvas','data-motion'),'false')
    await page.click('.sb-exit')
    await page.click('.sb-forfeit')
    await page.waitForSelector('#battle',{state:'hidden'})
    assert.ok((await page.innerText('#castle-info')).includes('AI27'))
    await page.click('#castle-info [data-close]')
    assert(await page.locator('#castle-info').isHidden())
  }
  assert.equal((await env.db.query('SELECT cell FROM world_transfers')).rows.length,0)
  const fallback=await browser.newPage()
  await fallback.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(t,...args){return t==='webgl2'?null:get.call(this,t,...args)}
  })
  await fallback.goto(env.origin+'/?world')
  await fallback.waitForSelector('#board[data-revision]')
  assert.equal(await fallback.locator('#board').getAttribute('data-renderer'),'svg')
  assert.equal(await fallback.locator('.cell').count(),5040)
  await checkHover(fallback,2)
  await fallback.click('[data-castle="D2"]')
  assert.ok((await fallback.innerText('#castle-info')).includes(realms[2].handle))
  await fallback.close()
  assert.deepEqual(errors,[])
  console.log('PASS frontier camera, motion, layers, 48 castles, SVG fallback, duel entry and return without writes')
} finally {
  await browser.close()
  await env.close()
}
