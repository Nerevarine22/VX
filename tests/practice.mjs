// Seed only this isolated browser's previous v1 save. All gameplay uses taps.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium, webkit} from 'playwright'
import {newGame} from '../src/duel.ts'
import {checkpoint, schedule, settleRaid, startRaid} from '../src/raid/state.ts'

const url=process.env.TEST_URL || 'http://127.0.0.1:4173/'
const key='timeline-tactics.game.v1'
const engine=process.env.TEST_BROWSER==='webkit' ? webkit : chromium
const browser=await engine.launch({channel:engine===webkit || existsSync(engine.executablePath()) ? undefined : 'chrome'})
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
page.setDefaultTimeout(6000)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const el=s=>page.locator(s)
const tap=s=>el(s).tap()
const save=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
const load=async state=>{
  await page.evaluate(([key,state])=>localStorage.setItem(key,JSON.stringify(state)),[key,state])
  await page.reload()
  await el('[data-action=raid-start]').waitFor()
  assert.equal(await el('#battle').isVisible(),false)
  assert.ok(await el('[data-action=raid-start]').isEnabled())
}
const start=async()=>{
  await tap('[data-action=raid-start]')
  await el('#raid-guide').waitFor()
  assert.equal(await el('#combat').getAttribute('data-room'),'0')
  assert.equal(await el('#hp').textContent(),'100 / 100')
}

try {
  await page.goto(url)
  const now=Date.now()
  const map=JSON.parse(JSON.stringify(schedule({...newGame(),xp:4900,offset:4000},1,['Momentum','Reach','Signal'],now)))
  const past=startRaid(map,now)
  past.raid.id='legacy-run'
  const cp={room:1,hp:32,kills:8,seconds:90}
  const midway=checkpoint(past,past.raid.id,cp)
  await load(midway)
  assert.deepEqual(await save(),map)
  await start()
  assert.match(await el('#phase-bonus').textContent(),/Momentum/)
  await tap('#pause')
  await tap('[data-action=raid-replay]')
  await el('#raid-guide').waitFor()
  assert.equal(await el('#combat').count(),1)
  assert.deepEqual(await save(),map)
  await page.reload()
  await el('[data-action=raid-start]').waitFor()
  assert.equal(await el('#battle').isVisible(),false)
  assert.deepEqual(await save(),map)
  const result=settleRaid(midway,past.raid.id,'loss',{...cp,hp:0})
  result.raidLog[0].shieldUntil=now+86400000
  await load(result)
  assert.deepEqual(await save(),{...result,report:false})
  await start()
  await tap('#pause')
  await tap('[data-action=raid-return]')
  await start()
  assert.deepEqual(await save(),{...result,report:false})
  console.log('PASS legacy pending raid, receipt, shield, replay, old territory, XP and defense order')
  await load(newGame())
  await tap('.open-menu')
  await tap('[data-action=settings]')
  await tap('[data-tier=Light]')
  await tap('[data-action=close]')
  assert.match(await el('.garrison').innerText(),/Light/)
  await tap('.defense-strip')
  await el('#fortress[open]').waitFor()
  await tap('[data-do=close]')
  for(const [width,height] of [[320,568],[360,800],[390,844],[412,915],[430,932],[568,320],[667,375],[844,390]]) {
    await page.setViewportSize({width,height})
    await page.waitForFunction(()=>document.querySelector('#board').clientWidth===innerWidth || innerWidth>innerHeight)
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    for(const selector of ['[data-castle=J6]','[data-castle=E6]','[data-action=raid-start]']) {
      const node=el(selector)
      assert.ok(await node.isVisible(),selector+' hidden on '+width)
      const {x,y,width:w,height:h}=await node.boundingBox()
      assert.ok(x>=-1 && x+w<=width+1 && y>=0 && y+h<=height+1,selector+' clipped on '+width)
    }
    assert.ok(await el('#arena').evaluate(el=>el.scrollHeight<=el.clientHeight+1 && el.scrollWidth===el.clientWidth))
  }
  console.log('PASS compact map, reachable castles and raid button at eight phone sizes')
  await page.setViewportSize({width:390,height:844})
  await tap('[data-action=home-defense]')
  await el('#fortress[open]').waitFor()
  await tap('[data-slot="2"]')
  assert.equal(await el('[data-card="Signal"]').isDisabled(),true)
  assert.match(await el('[data-card="Reach"] .equip').textContent(),/Swap.*Gatehouse/)
  await tap('[data-card="Reach"]')
  await tap('[data-slot="1"]')
  await tap('[data-card="Momentum"]')
  await tap('[data-do=lock]')
  assert.deepEqual((await save()).schedules[0].today,['Signal','Momentum','Reach'])
  assert.ok(await el('[data-slot="0"]').isDisabled())
  await tap('[data-do=preview]')
  assert.match(await el('[data-action=raid-start]').innerText(),/CrypoTerri/)
  await start()
  await tap('#pause')
  assert.match(await el('#pause-veil').textContent(),/G5 · Signal/)
  await tap('[data-action=raid-return]')
  await tap('.switch-mode')
  console.log('PASS phone defense swap, reserve, lock and test as the rival')
  await page.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage blocked')}})
  })
  await page.reload()
  await start()
  assert.deepEqual(errors,[])
  console.log('PASS practice starts with storage blocked')
} finally {
  await browser.close()
}
