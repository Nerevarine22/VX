// Exercise real WebGL and the loss path against a running preview.
// The browser's standard loss extension simulates a GPU reset.
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'

const url=process.env.TEST_URL||'http://127.0.0.1:4173/'
const browser=await chromium.launch({channel:process.env.TEST_BROWSER||(existsSync(chromium.executablePath())?undefined:'chrome')})
const page=await browser.newPage({viewport:{width:1440,height:900}})
page.setDefaultTimeout(10000)
const errors=[],assets=[]
page.on('console',msg=>{
  if(msg.type()==='error'||/INVALID_|WebGL unavailable|renderer unavailable/.test(msg.text()))errors.push(msg.text())
})
page.on('pageerror',e=>errors.push(e.message))
page.on('request',r=>{
  const u=new URL(r.url())
  if(u.protocol==='data:')return
  if(u.origin!==new URL(url).origin||u.pathname.startsWith('/api/'))errors.push(u.pathname)
  assets.push(u.pathname)
})

const playerX=()=>page.locator('#hero-foot').evaluate(el=>parseFloat(el.style.left))
try{
  await page.goto(url)
  await page.locator('[data-action=raid-start]').click()
  await page.locator('#combat[data-renderer=three]').waitFor()
  assert.equal(await page.locator('.live-field').count(),1)
  assert.ok(assets.some(v=>v.includes('soil-0')))
  assert.ok(!assets.some(v=>/\/(guard|king|shade|hero|archer)(-|\.)/.test(v)))
  await page.keyboard.down('d')
  await page.waitForFunction(()=>parseFloat(document.querySelector('#hero-foot').style.left)>53)
  await page.keyboard.up('d')
  await page.keyboard.press('Escape')
  await page.locator('#resume').waitFor()
  const x=await playerX()
  const health=await page.locator('#hp').innerText()
  await page.locator('.live-field').evaluate(canvas=>{
    canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
  })
  await page.locator('#combat[data-renderer=canvas]').waitFor()
  assert.equal(await page.locator('.live-field').count(),0)
  assert.equal(await playerX(),x)
  assert.equal(await page.locator('#hp').innerText(),health)
  await page.locator('#resume').click()
  await page.keyboard.down('a')
  await page.waitForFunction(x=>parseFloat(document.querySelector('#hero-foot').style.left)<x-2,x)
  await page.keyboard.up('a')
  console.log('PASS live renderer, lazy sprites, context loss, position, health and continued movement')
  await page.keyboard.press('Escape')
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.locator('[data-action=raid-replay]').click()
  await page.locator('#combat[data-renderer=three]').waitFor()
  await page.mouse.move(700,385)
  await page.mouse.down()
  await page.waitForTimeout(430)
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await page.locator('[data-action=raid-return]').click()
  await page.locator('[data-action=raid-start]').waitFor()
  assert.equal(await page.locator('.live-field').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS reduced motion, fresh WebGL scene on replay, map return, local resources only')
}finally{await browser.close()}
