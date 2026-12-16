// Reproduce a moved border by winning a duel through the UI in isolated storage.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { creators } from '../src/map.ts'

const engine=process.env.TEST_BROWSER==='webkit'?webkit:chromium
const browser=await engine.launch({channel:existsSync(engine.executablePath())?undefined:'chrome'})
const url=process.env.TEST_URL || 'http://127.0.0.1:4173/'
const shots='test-results/frontier-'+engine.name()
mkdirSync(shots,{recursive:true})
const errors=[]

async function check(mobile) {
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},
    hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'})
  page.setDefaultTimeout(4000)
  page.on('pageerror',e=>errors.push(e.message))
  const el=s=>page.locator(s)
  const press=s=>mobile?el(s).tap():el(s).click()
  const tile=id=>'[data-cell="'+id+'"]'
  const inspect=id=>mobile?press(tile(id)):el(tile(id)).hover()
  const wait=()=>page.waitForTimeout(100)
  async function shot(name) {
    await wait()
    await page.screenshot({path:shots+'/'+(mobile?'phone-':'desktop-')+name+'.png'})
  }
  async function verify(attacker,defender) {
    await wait()
    assert.equal(await el('.raid-tile').count(),6)
    const blocked = await el('[data-stake]').evaluateAll(tiles=>tiles.filter(cell=>{
      const {x,y,width,height}=cell.getBoundingClientRect()
      return document.elementFromPoint(x+width/2,y+height/2)!==cell
    }).map(cell=>cell.dataset.cell))
    assert.deepEqual(blocked,[],'A castle or label blocks a marked tile')
    for(const [mark,id] of [['capture',defender],['risk',attacker]]) {
      const cells=el('[data-stake="'+mark+'"]')
      const owner=creators[id]
      assert.deepEqual(await cells.evaluateAll(list=>list.map(e=>Number(e.dataset.owner))),[id,id,id])
      const ids=await cells.evaluateAll(list=>list.map(e=>e.dataset.cell).sort())
      assert.deepEqual((await el('.claim.'+mark+' b').allTextContents()).sort(),ids)
      const line=el('.stake-line.'+mark)
      assert.deepEqual((await line.locator('.coords span').allTextContents()).sort(),ids)
      assert.equal(await line.evaluate(e=>getComputedStyle(e).getPropertyValue('--tone').trim()),owner.color)
      assert.ok((await line.getAttribute('aria-label')).includes(owner.handle))
    }
    assert.ok(await el('.raid-tile path').evaluateAll(paths=>paths.every(p=>getComputedStyle(p).fill==='none')))
    assert.ok(await el('.stake-rim').evaluateAll(paths=>paths.every(p=>getComputedStyle(p).strokeDasharray!=='none')))
  }
  await page.goto(url)
  await page.evaluate(()=>document.fonts.ready)
  await el('[data-action=raid-start]').waitFor()
  await verify(0,1)
  await shot('initial')
  await press('.open-menu')
  await press('[data-action=duel-mode]')
  await press('[data-scenario=win]')
  await press('[data-action=start]')
  await press('[data-action=resolve]')
  await press('.open-menu')
  await press('[data-action=raid-mode]')
  await verify(0,1)
  await shot('moved')
  if(!mobile) {
    await inspect('G5')
    assert.match(await el('#inspector').innerText(),/G5.*@fabriziodegeno/)
    await shot('g5')
  }
  for (const [id,expected] of [['H5',/H5.*@fabriziodegeno.*Lose on defeat/s],['I5',/I5.*@CrypoTerri.*Capture on win/s]]) {
    await inspect(id)
    assert.match(await el('#inspector').innerText(),expected)
    if (mobile) assert.equal(await el('.cell.inspected').getAttribute('data-cell'),id)
    const readout=await el('#inspector').boundingBox()
    const board=await el('#board').boundingBox()
    assert.ok(readout.y+readout.height<=board.y)
    assert.ok(await el('[data-action=raid-start]').isEnabled())
    await shot(id)
  }
  await press('[data-action=home-defense]')
  await press('[data-do=lock]')
  await press('[data-do=preview]')
  await verify(1,0)
  await shot('home')
  await press('.switch-mode')
  await press('.opponent')
  await press('[data-pick="2"]')
  await verify(0,2)
  await shot('north')
  await press('.open-menu')
  await press('[data-action=duel-mode]')
  await press('[data-action=reset]')
  await press('[data-scenario=loss]')
  await press('[data-action=start]')
  await press('[data-action=resolve]')
  await press('.open-menu')
  await press('[data-action=raid-mode]')
  await verify(0,1)
  await inspect('F5')
  assert.match(await el('#inspector').innerText(),/F5.*@fabriziodegeno.*Lose on defeat/s)
  await shot('loss')
  await page.close()
  console.log('PASS',engine.name(),mobile?'touch':'mouse','ownership, stakes, moved front, header, reversed roles and second rival')
}
try {
  await check(false)
  await check(true)
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
