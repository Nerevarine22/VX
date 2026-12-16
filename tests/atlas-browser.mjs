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
  await page.goto(env.origin+'/?world')
  await page.waitForSelector('#sync.online')
  await page.click('[data-seat="'+seat+'"]')
  await page.waitForSelector('[data-action=confirm]')
  assert.equal(await page.locator('.capital').count(),48)
  assert.equal(await page.locator('.cell').count(),1260)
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

try {
  const desktop=await open(0), phone=await open(1)
  for(const [page,name] of [[desktop,'desktop'],[phone,'phone']]) {
    await checkStakes(page)
    await shot(page,name)
    await page.click('[data-camera=all]')
    await shot(page,name+'-overview')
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
  const before=await phone.locator('.cell[data-owner="7"]').count()
  await phone.tap('[data-action=confirm]')
  const stake=await phone.locator('.stake-line.capture .coords span').allTextContents()
  await phone.tap('[data-action=start]')
  await phone.waitForSelector('#combat')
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
  assert.equal(await desktop.locator('.cell[data-owner="7"]').count(),before+3)
  assert.match(await desktop.innerText('#arena'),/Shielded/)
  await desktop.click('[data-action=log]')
  assert.ok((await desktop.innerText('#arena')).includes(realms[7].handle))
  assert.equal((await env.db.query('SELECT cell FROM world_transfers')).rows.length,3)
  assert.deepEqual(errors,[])
  console.log('PASS 48 castles, 1260 cells, every eligible border, mobile NPC raid, resume, loss, live update and shield')
} finally {
  await browser.close()
  await env.close()
}
