import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'

const url = process.env.TEST_URL || 'http://127.0.0.1:4173/'
const channel = process.env.TEST_BROWSER || (existsSync(chromium.executablePath()) ? undefined : 'chrome')
const browser = await chromium.launch({ channel })
const network = new Set()
const errors = []
const saveKey = 'timeline-tactics.game.v1'
const save = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), saveKey)
const waitForMap = async page => {
  await page.locator('#banners .capital[data-owner="0"]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(320)
}
const tap = (page, selector) => page.locator(selector).tap()
async function click(page,selector) {
  if (['[data-action="duel-mode"]','[data-action="history"]'].includes(selector)) await page.locator('.open-menu').click()
  await page.locator(selector).click()
}
const shot = async (page, name) => {
  await page.mouse.move(0,0)
  await page.waitForTimeout(350)
  await page.screenshot({ path: name + '.png' })
}
const owned = (page, owner = 0) => page.locator(`.cell[data-owner="${owner}"]`).count()
const claims = page => page.locator('.claim b').allTextContents()

async function open(width, height, phone = false) {
  const page = await browser.newPage({
    viewport: {width,height}, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1,
    reducedMotion: phone ? 'reduce' : 'no-preference',
  })
  page.setDefaultTimeout(5000)
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('request', req => network.add(new URL(req.url()).origin))
  await page.goto(url)
  await waitForMap(page)
  return page
}

async function testDesktop() {
  const page = await open(1440,900)
  assert.equal(await owned(page),18)
  assert.equal(await page.locator('.capital').count(),6)
  await click(page,'[data-action="duel-mode"]')
  assert.deepEqual(await claims(page),['H5','H6','H7'])
  await shot(page, 'screenshots/desktop')
  await click(page,'.stake-row.loss')
  assert.deepEqual(await claims(page),['G5','G6','G7'])
  await shot(page,'test-results/loss-preview')
  await click(page,'[data-camera="in"]')
  await page.waitForTimeout(310)
  const zoomed = await page.locator('#world').boundingBox()
  assert.ok(zoomed.width > 1200)
  await page.mouse.move(540,470)
  await page.mouse.down()
  await page.mouse.move(640,510,{steps:6})
  await page.mouse.up()
  assert.ok((await page.locator('#world').boundingBox()).x > zoomed.x)
  await click(page,'[data-camera="center"]')
  await page.waitForTimeout(300)
  await click(page,'.capital[data-owner="3"]')
  assert.match(await page.locator('.blocked').innerText(), /No shared border/)
  assert.equal(await page.locator('[data-action="start"]').count(),0)
  await click(page,'.capital[data-owner="4"]')
  assert.match(await page.locator('.blocked').innerText(), /Different follower bracket/)
  assert.equal(await page.locator('[data-action="start"]').count(),0)
  await click(page,'.opponent')
  for (const id of [3,4,5]) assert.ok(await page.locator(`[data-pick="${id}"]`).isDisabled())
  await shot(page,'test-results/creators')
  await click(page,'[data-pick="2"]')
  await click(page,'[data-action="duel-mode"]')
  assert.deepEqual(await claims(page),['D4','D3','E3'])
  await shot(page,'test-results/second-rival')
  console.log('PASS map previews, drag, zoom, both rejection reasons, alternate eligible neighbor')

  for (const [scenario, territory, points, result] of [
    ['win',21,['1,784','1,548'],'Victory'],
    ['loss',15,['1,784','2,002'],'Defeat'],
    ['tie',18,['1,784','1,784'],'Draw'],
  ]) {
    await click(page,'[data-action="reset"]')
    await click(page,`[data-scenario="${scenario}"]`)
    await click(page,'[data-action="start"]')
    assert.match(await page.locator('#countdown').innerText(), /^(24:00:00|23:59:5\d)$/)
    assert.equal(await page.locator('.post').count(),2)
    const startScore = await page.locator('.points').allTextContents()
    await click(page,'[data-action="hour"]')
    assert.equal(await page.locator('.post').count(),4)
    const nextScore = await page.locator('.points').allTextContents()
    assert.notDeepEqual(startScore,nextScore)
    const playing = await save(page)
    assert.equal(playing.offset,3600000)
    await page.reload()
    await waitForMap(page)
    assert.deepEqual(await save(page),playing)
    assert.match(await page.locator('#countdown').innerText(), /^(23:00:00|22:59:5\d)$/)
    assert.deepEqual(await page.locator('.points').allTextContents(),nextScore)
    if (scenario === 'win') await shot(page,'test-results/live')
    await click(page,'[data-action="resolve"]')
    assert.equal(await page.locator('.outcome h2').innerText(),result)
    assert.deepEqual(await page.locator('.points').allTextContents(),points)
    assert.equal(await owned(page),territory)
    assert.equal(await owned(page,1),34-territory)
    assert.equal(await page.locator('.transfer').count(),scenario === 'tie' ? 0 : 3)
    const done = await save(page)
    assert.equal(done.history.length,1)
    assert.deepEqual(done.history[0].transferred, scenario === 'tie' ? [] : playing.match.stakes[scenario])
    for (const id of done.history[0].transferred)
      assert.equal(done.territory[id], scenario === 'win' ? 0 : 1)
    if (scenario === 'win') await shot(page,'test-results/transfer')
    await page.reload()
    await waitForMap(page)
    assert.ok(await page.locator('[data-action="resolve"]').isDisabled())
    // Re-open the same saved result past its deadline, then try the control again.
    await page.locator('[data-action="resolve"]').evaluate(el => el.click())
    await page.reload()
    await waitForMap(page)
    assert.deepEqual(await save(page),done)
    assert.equal(await owned(page),territory)
    if (scenario === 'win') await shot(page,'test-results/settled')
    await click(page,'[data-action="history"]')
    assert.equal(await page.locator('.history-row').count(),1)
    await page.keyboard.press('Escape')
    await click(page,'[data-action="next"]')
    assert.equal(await owned(page),territory)
    console.log(`PASS ${scenario} · ${startScore} → ${nextScore} → ${points} · ${territory} hexes, one receipt after reload and repeated resolve`)
  }
  await page.close()
}

async function testDeadline() {
  const page = await open(1280,720)
  await page.clock.install()
  await click(page,'[data-action="duel-mode"]')
  await page.reload()
  await waitForMap(page)
  await click(page,'[data-action="start"]')
  await page.clock.fastForward('23:59:57')
  assert.equal(await owned(page),18)
  await page.clock.fastForward(4000)
  assert.equal(await owned(page),21)
  const deadline = await save(page)
  await page.clock.fastForward('24:00:00')
  await page.reload()
  await waitForMap(page)
  assert.deepEqual(await save(page),deadline)
  assert.equal(deadline.history.length,1)
  await page.close()
  console.log('PASS natural deadline, late engagement excluded, no second award the next day')
}

async function testLegacyAndMixedPlay() {
  const page = await open(1440,900)
  const action = name => click(page,'[data-action="'+name+'"]')
  await action('duel-mode')
  await click(page,'[data-scenario="tie"]')
  await action('start')
  await action('hour')
  const old = await save(page)
  // Restore only the fields present before Castle Raid.
  await page.evaluate(key => {
    const { territory, xp, opponent, scenario, offset, match, history } = JSON.parse(localStorage.getItem(key))
    localStorage.setItem(key,JSON.stringify({ territory, xp, opponent, scenario, offset, match, history }))
  },saveKey)
  await page.reload()
  await waitForMap(page)
  assert.deepEqual((await save(page)).match,old.match)
  await action('resolve')
  await click(page,'[data-castle="J6"]')
  assert.equal((await save(page)).mode,'raid')
  await action('raid-start')
  await page.keyboard.press('Escape')
  await action('raid-return')
  assert.equal((await save(page)).raidLog.length,0)
  await action('duel-mode')
  await click(page,'[data-scenario="win"]')
  await action('start')
  await action('resolve')
  await page.reload()
  await waitForMap(page)
  const result = await save(page)
  assert.deepEqual(result.history.map(r => r.outcome),['win','tie'])
  assert.deepEqual(result.raidLog,[])
  assert.equal(await owned(page),21)
  await page.close()
  console.log('PASS legacy duel, tie, leave practice and duel victory in the same save')
}

async function testPhone() {
  const page = await open(390,844,true)
  assert.ok(await page.locator('[data-action="raid-start"]').isEnabled())
  assert.equal(await page.locator('#arena #demo').count(),0)
  assert.ok((await page.locator('#board').boundingBox()).height > 520)
  await shot(page,'test-results/raid-phone')
  await tap(page,'[data-action="menu"]')
  await tap(page,'[data-action="duel-mode"]')
  await shot(page,'screenshots/phone')
  await tap(page,'#grip')
  const full = await page.locator('#board').boundingBox()
  assert.ok(full.height > 620)
  await tap(page,'#grip')
  await tap(page,'.opponent')
  await tap(page,'[data-pick="2"]')
  await shot(page,'test-results/phone-second')
  await tap(page,'[data-action="reset"]')
  await tap(page,'.stake-row.loss')
  await shot(page,'test-results/phone-loss')
  await tap(page,'[data-scenario="loss"]')
  await tap(page,'[data-action="start"]')
  await tap(page,'[data-action="hour"]')
  await shot(page,'test-results/phone-live')
  await tap(page,'[data-action="resolve"]')
  assert.equal(await owned(page),15)
  await shot(page,'test-results/phone-settled')
  await tap(page,'[data-action="reset"]')
  assert.equal(await owned(page),18)
  await page.close()
  console.log('PASS phone touch, sheet, opponent switch, loss preview, duel, reset, reduced motion')
}

try {
  for (const dir of ['screenshots','test-results']) await mkdir(dir,{recursive:true})
  await testDesktop()
  await testDeadline()
  await testLegacyAndMixedPlay()
  await testPhone()
  assert.deepEqual([...network], [new URL(url).origin])
  assert.deepEqual(errors, [])
  console.log('PASS no browser errors or external requests')
} finally {
  await browser.close()
}
