// Exercise the links across map, treasury, equipment and defense on a disposable map.
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {localWorld} from '../world-server/local.mjs'

const app=await localWorld({season:true,port:8792,ui:4192,channels:2})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader']})
const dir='test-results/raid-ux'
mkdirSync(dir,{recursive:true})
async function flow(phone){
  const p=await browser.newPage({isMobile:phone,hasTouch:phone,viewport:phone?{width:390,height:844}:{width:1366,height:820}})
  p.setDefaultTimeout(14000)
  const errors=[],actions=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(r.method()==='POST'&&r.url()===app.api+'/season')actions.push(r.postDataJSON().action)})
  const snap=async label=>{
    const overflow=await p.locator('#ks-detail:visible,#ks-bar:visible,#ks-brief:visible,.ct-body:visible,.ct-frame:visible').evaluateAll(els=>
      els.filter(e=>e.clientWidth+1<e.scrollWidth).map(e=>e.id||e.className))
    assert.deepEqual(overflow,[])
    await p.screenshot({path:dir+'/'+(phone?'phone':'desktop')+'-'+label+'.png'})
  }
  const click=async selector=>{
    const l=p.locator(selector+':visible').first()
    await (phone?l.tap():l.click())
    await p.waitForFunction(()=>!document.querySelector('#ks-shell[aria-busy]'))
  }
  const ready=async()=>p.waitForSelector('#ks-shell:not([aria-busy]) #ks-day i.live')
  await p.goto(app.origin+'/?raids&seat='+(phone?'1':'0'))
  await ready()
  await p.waitForTimeout(350)
  await snap('home')
  await click('#ks-stores [data-n="0"]')
  await p.waitForSelector('[data-credit="0"]')
  const start=await p.innerText('[data-credit]')
  await p.waitForFunction(t=>document.querySelector('[data-credit]')?.textContent!==t,start)
  await snap('gold')
  await click('[data-resource="2"]')
  await click('.ct-shortcuts [data-tab="market"]')
  assert.match(await p.innerText('.ct-market'),/Buy 10 iron for 75 gold/)
  await click('[data-direction="sell"]')
  await snap('sell')
  await click('.ct-tabs [data-tab="hero"]')
  await snap('upgrades')
  await click('.ct-tabs [data-tab="defense"]')
  if(phone){
    await click('[data-metric="likes"]')
    await click('[data-metric="reposts"]')
    assert.match(await p.innerText('.ct-changes'),/Armor 10% → 0%.*Hit damage 12 → 15/)
  }else assert.match(await p.innerText('.ct-notice'),/activity is zero/)
  await snap('defense')
  if(phone){
    await click('[data-save-defense]')
    await p.waitForSelector('[data-save-defense]:disabled')
    assert.match(await p.innerText('.ct-defense-grid .ct-side'),/Views · Likes · Replies/)
  }
  await click('.ct-head [data-close]')
  await click('.ks-nav [data-do="settings"].ks-icon')
  await snap('help')
  await click('.ks-steps [data-do="raidlist"]')
  await click('[data-do="rival"][data-n="'+(phone?'0':'1')+'"]')
  await p.waitForSelector('[data-do="start"]:enabled')
  await click('[data-do="stake"][data-n="2"]')
  await p.waitForSelector('[data-do="start"]:enabled')
  await click('[data-do="alchemy"]')
  await click('.ct-head [data-close]')
  await p.waitForSelector('[data-do="start"]:enabled')
  assert.match(await p.innerText('[data-do="start"]'),/25 gold/)
  assert.equal(await p.locator('.ks-chip.win').count(),2)
  await snap('raid')
  for(const w of phone?[320,360,412,568,844]:[768,880,1024,1280,1440]){
    const height=phone&&w>500?390:800
    await p.setViewportSize({width:w,height})
    await snap('raid-'+w)
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(actions.filter(a=>!['view','quote'].includes(a)),phone?['defense']:[])
  console.log('PASS',phone?'phone':'desktop','income clock, exchange preview, defense, help and stake preserved across gear edits')
  await p.close()
}
try{await flow(false);await flow(true)}
finally{await browser.close();await app.close()}
