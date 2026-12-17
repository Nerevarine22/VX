import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, existsSync } from 'node:fs'
import { localWorld } from '../world-server/local.mjs'

const env=await localWorld({port:8792,ui:4182,channels:8})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
mkdirSync('test-results',{recursive:true})
const errors=[]
async function open(mobile=false) {
  const p=await browser.newPage(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{viewport:{width:1440,height:900}})
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if (!r.url().startsWith(env.origin) && !r.url().startsWith(env.api)) errors.push('unexpected request')})
  await p.goto(env.origin+'/?world')
  await p.waitForSelector('#sync.online')
  return p
}
const shot=(p,file)=>p.screenshot({path:'test-results/world-'+file+'.png'})
const owner=async(p,n)=>Number(await p.locator('.capital[data-owner="'+n+'"] .land-count').textContent())
const rev=(p,n)=>p.waitForSelector('#arena[data-revision="'+n+'"]')
const measure=page=>page.locator('.capital').evaluateAll(buttons=>buttons.slice(0,2).map(b=>Number(b.style.getPropertyValue('--extent'))))
async function fight(p) {
  const keys=new Set()
  const route=[[474,650],[557,344],[984,337],[1045,664],[763,815]]
  let room=-1,waypoint=0,lastDash=0
  const began=Date.now()
  await p.mouse.move(530,410)
  await p.mouse.down()
  while(Date.now()-began<210000) {
    const view=await p.evaluate(()=>{
      const canvas=document.querySelector('#combat')
      if (!canvas || document.querySelector('.checking')) return null
      const rect=canvas.getBoundingClientRect()
      const pos=el=>({x:parseFloat(el.style.left)*15.36,y:parseFloat(el.style.top)*10.24})
      return {room:Number(canvas.dataset.room),left:rect.left,top:rect.top,w:rect.width,h:rect.height,
        hero:pos(document.querySelector('#hero-foot')),
        enemies:[...document.querySelectorAll('.foe')].map(el=>({...pos(el),kind:el.dataset.kind})),
        prompt:document.querySelector('#objective').textContent,ready:document.querySelector('#availability').textContent==='Ready'}
    })
    if (!view) break
    const {hero,enemies,prompt}=view
    if (room!==view.room) {
      room=view.room
      waypoint=0
      console.log('Entered phase',room+1)
      if (room===2) {
        assert.equal(await p.locator('.foe.archer[data-bonus=Reach]').count(),3)
        await shot(p,'keep')
      }
    }
    const dist=t=>Math.hypot(t.x-hero.x,t.y-hero.y)
    const priority=t=>dist(t)+(t.kind==='king'?2000:0)
    const target=enemies.sort((a,b)=>priority(a)-priority(b))[0]
    const gate=prompt.startsWith('Reach')
    if (!gate && Math.hypot(hero.x-route[waypoint][0],hero.y-route[waypoint][1])<62) waypoint=(waypoint+1)%route.length
    const [tx,ty]=gate?[768,224]:route[waypoint]
    const wanted=(Math.abs(tx-hero.x)>30 ? tx>hero.x?'d':'a':'')+(Math.abs(ty-hero.y)>30 ? ty>hero.y?'s':'w':'')
    for (const key of keys) if (!wanted.includes(key)) {await p.keyboard.up(key);keys.delete(key)}
    for (const key of wanted) if (!keys.has(key)) {await p.keyboard.down(key);keys.add(key)}
    if (target) await p.mouse.move(view.left+target.x*view.w/1536,view.top+(target.y-28)*view.h/1024)
    if (view.ready && Date.now()-lastDash>2100 && !gate && ((target && dist(target)<130) || prompt.includes('marks'))) {
      await p.keyboard.press('Space')
      lastDash=Date.now()
    }
    await p.waitForTimeout(65)
  }
  await p.mouse.up()
  for (const key of keys) await p.keyboard.up(key)
  await p.waitForSelector('.report')
  assert.match(await p.innerText('.report h2'),/Victory/)
}
try {
  const cold=await browser.newPage()
  let stale=0
  await cold.routeWebSocket('**/watch',ws=>{
    if (stale++===0) ws.send(JSON.stringify({board:{region:'old-deployment',revision:99}}))
    else ws.connectToServer()
  })
  await cold.goto(env.origin+'/?world')
  await rev(cold,0)
  assert.ok(stale>=2)
  await cold.waitForSelector('.relief canvas[data-ready=ready]')
  await cold.click('[data-castle="D2"]')
  await cold.click('[data-seat="0"][data-review="2"]')
  await cold.waitForSelector('[data-action="start"]:enabled')
  assert.match(await cold.innerText('.rival-hero'),/@kaelverse/)
  assert.equal(await cold.locator('.claim').count(),6)
  assert.equal(await cold.locator('#combat').count(),0)
  assert.equal(await cold.getAttribute('#arena','data-revision'),'0')
  console.log('PASS spectator can review the selected neighbor without starting a raid')
  await cold.close()
  console.log('PASS stale region rejected and reconnected to current map')
  const phone=await open(true), page=await open()
  await phone.click('[data-seat="1"]')
  await phone.click('[data-action=defense]')
  await phone.selectOption('[data-slot="2"]','Reach')
  await shot(phone,'phone-defense')
  await phone.click('[data-action=lock]')
  await rev(page,1)
  await page.click('[data-seat="0"]')
  await page.waitForSelector('.world-slots .Reach:nth-child(3)')
  await shot(page,'raid')
  await page.click('[data-action=confirm]')
  await page.click('[data-action=start]')
  await page.waitForSelector('#combat')
  await rev(phone,2)
  assert.equal(await phone.locator('.claim').count(),6)
  assert.match(await phone.innerText('#arena'),/under attack/)
  await shot(phone,'phone')
  await page.waitForTimeout(1500)
  await page.reload()
  await page.click('[data-action=resume]')
  await page.waitForSelector('#combat')
  await phone.context().setOffline(true)
  await phone.context().setOffline(false)
  await phone.reload()
  await rev(phone,2)
  const sizes=await measure(phone)
  await fight(page)
  await rev(phone,3)
  await phone.waitForTimeout(480)
  await shot(phone,'phone-capture')
  assert.equal(await owner(phone,0),21)
  assert.equal(await owner(phone,1),13)
  await page.click('[data-action=raid-return]')
  await page.waitForTimeout(480)
  await shot(page,'capture')
  assert.doesNotMatch(await page.innerText('#arena'),/Shielded/)
  // The transfer animation displays captured flags first, then the next stakes.
  assert.equal(await page.locator('.claim.veteran').count(),3)
  await page.waitForSelector('.claim.risk b')
  assert.deepEqual((await page.locator('.claim.risk b').allTextContents()).sort(),['H5','H6','H7'])
  await phone.waitForTimeout(1450)
  const end=await measure(phone)
  assert.ok(end[0]>sizes[0] && end[1]<sizes[1],JSON.stringify({sizes,end}))
  await page.reload()
  // The same defender remains available with a freshly computed border.
  await page.waitForSelector('[data-action=confirm]')
  assert.match(await page.innerText('.rival-hero'),/@CrypoTerri/)
  await page.waitForSelector('.relief canvas[data-ready=ready]')
  assert.deepEqual(await measure(page),end)
  assert.doesNotMatch(await page.innerText('#arena'),/Shielded/)
  assert.equal(await owner(page,0),21)
  await page.click('[data-action=confirm]')
  await page.click('[data-action=start]')
  await page.waitForSelector('#combat')
  await rev(phone,4)
  assert.match(await phone.innerText('#arena'),/under attack/)
  assert.equal((await env.db.query('SELECT cell FROM world_transfers')).rows.length,3)
  await page.waitForTimeout(350)
  assert.equal((await env.db.query('SELECT * FROM world_outbox')).rows.length,0)
  assert.deepEqual(errors,[])
  console.log('PASS two players, mobile defense, reconnect, verified raid, live transfer, immediate rematch, durable result')
} catch(e) {
  for (const ctx of browser.contexts()) for(const p of ctx.pages()) await shot(p,'error-'+p.viewportSize().width)
  console.log(errors)
  throw e
} finally {
  await browser.close()
  await env.close()
}
