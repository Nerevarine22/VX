import {drive,observeArena} from './season-driver.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync,existsSync } from 'node:fs'
import { localWorld } from '../world-server/local.mjs'

const dir='test-results/season-flow'
mkdirSync(dir,{recursive:true})
const app=await localWorld({season:true,port:8796,ui:4194,channels:2})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader']})
const errors=[]
const video=!!process.env.SEASON_VIDEO
const pause=ms=>video?new Promise(r=>setTimeout(r,ms)):Promise.resolve()
async function page(width,height,touch=false){
  const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch, recordVideo:video&&!touch?{dir,size:{width,height}}:undefined})
  p.setDefaultTimeout(10000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(!r.url().startsWith(app.origin)&&!r.url().startsWith(app.api)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))errors.push('unexpected request')})
  p.on('response',async r=>{
    if(r.status()>=400&&r.url().startsWith(app.api))errors.push(r.status()+' '+(await r.json().catch(()=>({}))).error)
  })
  await observeArena(p)
  await p.goto(app.origin+'/?season')
  await p.waitForSelector('#ks-day i.live')
  await p.waitForSelector('#ks-shell:not([aria-busy=true])')
  return p
}
const snap=(p,id)=>p.screenshot({path:dir+'/'+id+'.png'})
async function click(p,selector) {
  await p.locator(selector).first().click()
  await p.waitForFunction(()=>document.querySelector('#ks-shell').getAttribute('aria-busy')!=='true')
}
const act=(p,action)=>click(p,'[data-do="'+action+'"]:visible')
const query=(p,action)=>p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/season')&&r.request().postDataJSON().action===action,{timeout:135000}).then(r=>r.json())
let a,b
try{
  a=await page(1440,900)
  await a.waitForTimeout(700)
  await snap(a,'map')
  b=await page(390,844,true)
  await b.waitForTimeout(400)
  await snap(b,'mobile')
  await b.tap('[data-castle=B7]')
  await b.waitForSelector('[data-do=start]:enabled')
  await b.waitForTimeout(500)
  await snap(b,'mobile-preview')
  await act(b,'back')
  await act(b,'settings')
  await click(b,'[data-do=seat][data-n="1"]')
  assert.match(await b.locator('#ks-brief').innerText(),/CrypoTerri/)
  await a.bringToFront()
  await click(a,'[data-plot=F6]')
  await a.waitForSelector('[data-do=buy]')
  await snap(a,'cost')
  await pause(1200)
  const after=query(a,'view')
  await act(a,'buy')
  assert.equal((await after).session.owners.F6,0)
  await act(a,'hero')
  await click(a,'[data-upgrade=damage]')
  await snap(a,'hero')
  await pause(1200)
  await click(a,'[data-close]')
  await click(a,'[data-castle=B7]')
  await a.waitForSelector('[data-do=start]:enabled')
  await snap(a,'preview')
  await pause(1400)
  const start=query(a,'start')
  await act(a,'start')
  const {run}=await start
  assert(run)
  await a.waitForSelector('.sb-stage')
  const checkpoint=query(a,'checkpoint')
  await a.keyboard.down('d')
  await a.waitForTimeout(220)
  await a.keyboard.up('d')
  await a.keyboard.press('Space')
  assert((await checkpoint).ack>0)
  await snap(a,'battle')
  const resume=query(a,'view')
  await a.reload()
  const restored=(await resume).session.run
  assert.equal(restored.id,run.id)
  assert(restored.trace.length>0)
  await a.waitForSelector('.sb-exit')
  await click(a,'.sb-exit')
  const forfeited=query(a,'forfeit')
  await click(a,'.sb-forfeit')
  const loss=(await forfeited).report
  assert.equal(loss.outcome,'loss')
  assert.equal(loss.to,1)
  await a.waitForSelector('[data-do=continue]')
  await snap(a,'loss')
  await pause(1200)
  await act(a,'continue')
  console.log('Purchase, upgrade, attack, checkpoint, reload, forfeit passed')
  // The next raid and free practice are both available after a loss.
  const commands=[]
  const record=r=>{
    if(r.method()==='POST'&&r.url().endsWith('/season'))commands.push(r.postDataJSON().action)
  }
  a.on('request',record)
  await click(a,'[data-castle=B7]')
  await a.waitForSelector('[data-do=practice]:visible')
  await a.waitForSelector('[data-do=start]:enabled')
  await act(a,'practice')
  for(let i=0;i<2;i++){
    await a.waitForSelector('.sb-stage')
    assert.match(await a.locator('.sb-enemy em').innerText(),/Practice/)
    await click(a,'.sb-exit')
    await click(a,'.sb-forfeit')
    await a.waitForSelector('#ks-shell:visible')
    if(!i){await click(a,'[data-castle=B7]');await act(a,'practice')}
  }
  // Full training, repeat from the result and let the second run end unassisted.
  await act(a,'full')
  await drive(a)
  await a.waitForSelector('[data-do=practice-exit]')
  const full=await a.locator('#ks-screen').innerText()
  console.log('Stag King',full)
  assert.match(full,/Victory/)
  await snap(a,'stag-win')
  await a.keyboard.press('r')
  await a.waitForSelector('.sb-stage')
  await a.waitForSelector('[data-do=practice-exit]',{timeout:70000})
  assert.match(await a.locator('#ks-screen').innerText(),/Defeat/)
  await snap(a,'stag-loss')
  await act(a,'practice-exit')
  a.off('request',record)
  assert.ok(commands.every(action=>action==='view'||action==='quote'))
  console.log('Repeated practice after a lost raid without campaign writes passed')
  await b.bringToFront()
  await b.waitForFunction(()=>document.querySelector('#ks-detail').textContent.includes('4 lands'))
  await act(b,'settings')
  await click(b,'[data-do=seat][data-n="0"]')
  await b.close()
  b=null
  await a.bringToFront()
  await act(a,'settings')
  await click(a,'[data-do=seat][data-n="1"]')
  for(let i=0;i<4;i++){
    await act(a,'settings')
    await act(a,'day')
  }
  await act(a,'hero')
  for (const skill of ['damage','damage','hp','armor']){
    await click(a,'[data-upgrade='+skill+']')
  }
  await click(a,'[data-close]')
  await click(a,'[data-castle=E7]')
  await a.waitForSelector('[data-do=start]:enabled')
  const counter=query(a,'start')
  await act(a,'start')
  const fight=(await counter).run
  assert.equal(fight.setup.hero.damage,15)
  await a.waitForSelector('.sb-stage')
  const finished=query(a,'finish')
  await drive(a)
  const receipt=(await finished).report
  assert.equal(receipt?.outcome,'win')
  assert.ok(receipt.stats.counters>0)
  await a.waitForSelector('[data-do=continue]')
  assert.equal(await a.locator('.ks-combat-stats b').last().innerText(),String(receipt.stats.counters))
  await snap(a,'victory')
  await pause(1200)
  await act(a,'continue')
  await a.waitForTimeout(600)
  await snap(a,'capture')
  await pause(1500)
  assert.equal(receipt.glory,10)
  assert.equal(receipt.cells.length,1)
  assert.deepEqual(errors,[])
  console.log('2nd session, daily reset, defense benefit, winning counterattack, map return passed')
}catch(error){
  console.error(errors)
  for(const p of [a,b])if(p&&!p.isClosed()){
    await snap(p,'error-'+(p===a?'a':'b'))
    console.log((await p.locator('body').innerText()).slice(-500))
  }
  throw error
}finally{
  if(video&&a){await a.close();await a.video().saveAs(dir+'/round.webm')}
  await browser.close()
  await app.close()
}
