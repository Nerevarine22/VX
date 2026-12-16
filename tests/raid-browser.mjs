// Play the production UI via real pointer and keyboard events. Target positions
// come from the rendered enemy meters, never from a combat or settlement hook.
import { chromium } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const url = process.env.TEST_URL || 'http://127.0.0.1:4173/'
const browser = await chromium.launch({channel:process.env.TEST_BROWSER || (existsSync(chromium.executablePath()) ? undefined : 'chrome')})
const page = await browser.newPage({viewport:{width:1440,height:900}})
const errors = []
const origins = new Set()
const apiCalls = []
page.on('request',req => { if (new URL(req.url()).pathname.startsWith('/api/')) apiCalls.push(req.method()) })
page.on('pageerror',err => errors.push(err.message))
page.on('request',req => origins.add(new URL(req.url()).origin))
page.setDefaultTimeout(6000)
const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('timeline-tactics.game.v1')))
const click = selector => page.locator(selector).click()
const wait = ms => page.waitForTimeout(ms)
const shot = path => page.screenshot({path:path+'.png'})
const keys = new Set()
async function steer(wanted) {
  for (const key of keys) if (!wanted.includes(key)) { await page.keyboard.up(key); keys.delete(key) }
  for (const key of wanted) if (!keys.has(key)) { await page.keyboard.down(key); keys.add(key) }
}
const inspect = () => page.evaluate(() => {
  const canvas = document.querySelector('#combat')
  if (!canvas) return null
  const view = canvas.getBoundingClientRect()
  const point = el => ({x:parseFloat(el.style.left)*15.36,y:parseFloat(el.style.top)*10.24})
  return {
    room:Number(canvas.dataset.room), x:view.x,y:view.y,w:view.width,h:view.height,
    hero:point(document.querySelector('#hero-foot')), hp:document.querySelector('#hp').innerText,
    targets:[...document.querySelectorAll('.foe')].map(el => ({...point(el), kind:el.dataset.kind})),
    prompt:document.querySelector('#objective').textContent,
    dodge:document.querySelector('#availability').textContent,
  }
})
async function run() {
  const start = Date.now()
  let room = -1, checkpoint = false, bossShot = false, bossTell = 0, steps = 0, lastDash = 0
  let waypoint = 0, bossTime = 0, marks = 0
  const route = [[474,650],[557,344],[984,337],[1045,664],[763,815]]
  await page.mouse.move(523,365)
  await page.mouse.down()
  while (Date.now()-start < 270000) {
    const state = await inspect()
    if (!state) break
    const { hero, targets, prompt } = state
    if (state.room !== room) {
      room = state.room
      console.log('Entered room',room+1, state.hp,Math.floor((Date.now()-start)/1000)+'s')
      if (room===2) bossTime = Date.now()
      waypoint = 0
      if (room===0) assert.equal(await page.locator('.foe[data-bonus="Reach"]').count(),0)
      if (room===2) {
        const locked=(await save()).raid.loadout
        assert.equal(locked.slots[2].card,'Reach')
        assert.equal(await page.locator('.foe.archer[data-bonus="Reach"]').count(),locked.slots[2].tier)
        assert.equal(await page.locator('.foe.king').count(),1)
        console.log('PASS Reach moved to the boss encounter',locked.slots[2])
      }
    }
    if (room === 1 && !checkpoint) {
      await page.mouse.up()
      await steer('')
      await wait(1200)
      await shot('test-results/banner-hall')
      const locked = (await save()).raid
      assert.equal(locked.checkpoint.room,1)
      await page.reload()
      await page.locator('#resume').waitFor()
      assert.deepEqual((await save()).raid,locked)
      assert.equal((await inspect()).room,1)
      console.log('PASS refresh restored room 2 with the same ID, stakes, HP and garrison')
      await click('#resume')
      checkpoint = true
      await page.mouse.move(570,370)
      await page.mouse.down()
      continue
    }
    const nearest = t => Math.hypot(t.x-hero.x,t.y-hero.y)
    const priority = t => nearest(t)+(t.kind==='king'?2000:0)
    const target = targets.sort((a,b) => priority(a)-priority(b))[0]
    const gate = prompt.startsWith('Reach')
    let [tx,ty] = gate ? [768,224] : route[waypoint]
    if (!gate && Math.hypot(hero.x-tx,hero.y-ty)<62) {
      waypoint = (waypoint+1)%route.length
      ;[tx,ty] = route[waypoint]
    }
    if (room===2 && Date.now()-bossTime < 3530) [tx,ty] = [505,805]
    const direction = (Math.abs(tx-hero.x)>30 ? tx>hero.x?'d':'a':'')+(Math.abs(ty-hero.y)>30 ? ty>hero.y?'s':'w':'')
    await steer(direction)
    if (target) await page.mouse.move(state.x+target.x*state.w/1536,state.y+(target.y-28)*state.h/1024)
    if (room===2 && (prompt==='Crown cleave' || prompt.includes('ward')) && bossTell<10) {
      bossTell++
      if (bossTell === 4 || bossTell === 9) await shot('test-results/cleave-'+bossTell)
      if (bossTell === 6) {
        await shot('screenshots/defended-keep')
        bossShot = true
      }
    }
    if (room===2 && prompt==='Cinder marks' && ++marks === 6) await shot('test-results/cinder-marks')
    if (state.dodge==='Ready' && Date.now()-lastDash > 2100 && !gate &&
      (steps === 3 || (target && nearest(target)<130) || (room===2 && prompt.includes('marks')))) {
      await page.keyboard.press('Space')
      lastDash = Date.now()
    }
    if (steps===25) await shot('test-results/gatehouse')
    if (steps%120===0) console.log('Play',room+1,state.hp,targets.length,prompt)
    steps++
    await wait(78)
  }
  await page.mouse.up()
  await steer('')
  if (await page.locator('#combat').count()) await shot('test-results/timeout')
  await page.locator('[data-action=raid-return]').waitFor()
  const result = await save()
  assert.ok(checkpoint)
  assert.ok(bossShot)
  console.log('Settlement',result.raidLog[0])
  assert.equal(result.raidLog[0].outcome,'win')
  assert.deepEqual(result.raidLog[0].transferred,['H5','H6','H7'])
  assert.equal(result.raid,null)
  assert.equal(result.raidLog.length,1)
  await wait(290)
  await shot('test-results/victory')
  await page.reload()
  await page.locator('[data-action=raid-return]').waitFor()
  assert.deepEqual(await save(),result)
  await page.locator('[data-action=raid-return]').dblclick()
  await page.mouse.move(1,1)
  await wait(1930)
  assert.match(await page.locator('#notice').textContent(),/Victory/)
  await shot('screenshots/map-after-capture')
  assert.equal(await page.locator('.cell[data-owner="0"]').count(),21)
  assert.ok(await page.locator('[data-action=raid-start]').isDisabled())
  await page.reload()
  assert.equal((await save()).raidLog.length,1)
  assert.equal(await page.locator('.cell[data-owner="0"]').count(),21)
  await click('[data-action=raid-hour]')
  assert.ok(await page.locator('[data-action=raid-start]').isDisabled())
  await click('[data-action=raid-day]')
  assert.ok(await page.locator('[data-action=raid-start]').isEnabled())
  console.log('PASS settlement, repeated return, refresh, map and shield expiration')
}
try {
  for (const dir of ['screenshots','test-results']) mkdirSync(dir,{recursive:true})
  await page.goto(url)
  await page.evaluate(()=>document.fonts.ready)
  await click('[data-castle="J6"]')
  await page.mouse.move(0,0)
  await wait(440)
  await shot('screenshots/raid-preview')
  assert.deepEqual(await page.locator('.claim.capture b').allTextContents(),['H5','H6','H7'])
  assert.deepEqual(await page.locator('.claim.risk b').allTextContents(),['G5','G6','G7'])
  await click('.defense-strip')
  await click('[data-card="Reach"]')
  await click('[data-slot="2"]')
  await click('[data-do="lock"]')
  await click('[data-do="preview"]')
  await wait(320)
  assert.match(await page.locator('.strip-slots').textContent(),/ReachH7/)
  await click('[data-action=raid-start]')
  await page.locator('#combat').waitFor()
  assert.equal((await save()).raid.tier,'Standard')
  await run()
  assert.deepEqual(apiCalls,[])
  assert.deepEqual([...origins],[new URL(url).origin])
  assert.deepEqual(errors,[])
  console.log('PASS no external requests or script errors')
} finally {
  if (errors.length) console.log(errors)
  await browser.close()
}
