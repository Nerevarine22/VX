// Exercise only the rendered game and actual browser touch input. The player
// follows a route using the onscreen meters, without injecting game state.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const url=process.env.TEST_URL || 'http://127.0.0.1:4173/'
const browser=await chromium.launch({channel:process.env.TEST_BROWSER || (existsSync(chromium.executablePath()) ? undefined : 'chrome')})
const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true})
page.setDefaultTimeout(6500)
const session=await page.context().newCDPSession(page)
const errors=[],unexpected=[]
const portrait=process.env.TOUCH_PORTRAIT==='1'
const folder='test-results/touch'+(portrait?'-portrait':'')
page.on('pageerror',e=>errors.push(e.message))
page.on('request',r=>{
  const u=new URL(r.url())
  if (u.protocol!=='data:' && (u.origin!==new URL(url).origin || u.pathname.startsWith('/api/'))) unexpected.push(u.pathname)
})
const el=s=>page.locator(s)
const tap=s=>el(s).tap()
const wait=ms=>page.waitForTimeout(ms)
const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('timeline-tactics.game.v1')))
const shot=name=>page.screenshot({path:folder+'/'+name+'.png'})
const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints})
const controls=()=>page.evaluate(()=>['#move-stick','#cast-stick','#dodge'].map((sel,i)=>{
  const r=document.querySelector(sel).getBoundingClientRect()
  return {x:r.left+r.width/2,y:r.top+r.height/2,id:i+1}
}))
const inspect=()=>page.evaluate(()=>{
  const canvas=document.querySelector('#combat')
  if (!canvas) return null
  const pos=e=>({x:parseFloat(e.style.left)*15.36,y:parseFloat(e.style.top)*10.24})
  return {room:Number(canvas.dataset.room),player:pos(document.querySelector('#hero-foot')),
    hp:document.querySelector('#hp').textContent,objective:document.querySelector('#objective').textContent,
    ready:!document.querySelector('#dodge').classList.contains('cooling'),
    enemies:[...document.querySelectorAll('.foe')].map(e=>({...pos(e),king:e.dataset.kind==='king'}))}
})
function drag(center,from,to) {
  const angle=Math.atan2(to.y-from.y,to.x-from.x)
  return {...center,x:center.x+39*Math.cos(angle),y:center.y+39*Math.sin(angle)}
}

async function checkControls() {
  await el('#raid-guide').waitFor()
  await wait(380)
  await shot('portrait')
  const width=async()=>(await el('#combat').boundingBox()).width
  const close=await width()
  assert.ok(close>390*1.7)
  await tap('#zoom-room')
  assert.ok((await width())<close*.8)
  await tap('#zoom-room')
  assert.equal(await width(),close)
  const [left,right]=await controls()
  const initial=await inspect()
  await touch('Start',left,right)
  await touch('Move',{...left,x:left.x-80},right)
  await wait(320)
  assert.ok((await inspect()).player.x<initial.player.x-15)
  await touch('End',left)
  await wait(460)
  assert.ok(await el('#cast-stick.engaged').count())
  assert.equal(await el('#move-stick.engaged').count(),0)
  const still=(await inspect()).player
  await wait(230)
  assert.deepEqual((await inspect()).player,still)
  await touch('Cancel')
  assert.equal(await el('.stick.engaged').count(),0)
  await page.setViewportSize({width:844,height:390})
  await el('#raid-guide').waitFor()
  await wait(350)
  assert.deepEqual((await inspect()).player,still)
  await tap('#pause')
  await el('#resume').waitFor()
  await tap('#resume')
  const [move,cast,dodge]=await controls()
  const across={...move,x:move.x+48}
  await touch('Start',across,cast)
  await touch('Start',across,cast,dodge)
  await touch('End',dodge)
  await wait(270)
  assert.equal(await el('.stick.engaged').count(),2)
  assert.ok(!(await inspect()).ready)
  assert.ok((await inspect()).player.x>still.x+90)
  await shot('dash')
  await touch('End')
  assert.equal(await el('.stick.engaged').count(),0)
  if (portrait) {
    await page.setViewportSize({width:390,height:844})
    await el('#raid-guide').waitFor()
    await wait(350)
  }
  console.log('PASS zoom, portrait, independent release, pointer cancellation, rotation, pause and three-finger dodge')
}

async function clearCastle(before) {
  let [move,,dodge]=await controls()
  let room=-1,waypoint=0,checkpoint=false,gotBoss=false,steps=0,lastDash=Date.now()
  const route=[[474,650],[557,344],[984,337],[1045,664],[763,815]]
  const start=Date.now()
  await touch('Start',move)
  while (Date.now()-start<260000) {
    const state=await inspect()
    if (!state) break
    const {player,enemies,objective}=state
    if (room!==state.room) {
      room=state.room
      waypoint=0
      console.log('Touch rendering',await el('#combat').getAttribute('data-renderer'))
      console.log('Touch room',room+1,state.hp,Math.floor((Date.now()-start)/1000)+'s')
    }
    if (room===1 && !checkpoint) {
      await touch('End')
      await tap('#pause')
      await el('#resume').waitFor()
      assert.deepEqual(await save(),before)
      assert.equal((await inspect()).room,1)
      await tap('#resume')
      await el('#raid-guide').waitFor()
      await wait(350)
      ;[move,,dodge]=await controls()
      await touch('Start',move)
      checkpoint=true
      console.log('PASS second room pauses and resumes without saving a checkpoint')
      continue
    }
    const dist=t=>Math.hypot(t.x-player.x,t.y-player.y)
    const priority=t=>dist(t)+(t.king?2000:0)
    const nearest=enemies.sort((a,b)=>priority(a)-priority(b))[0]
    const gate=objective.startsWith('Reach')
    if (!gate && dist({x:route[waypoint][0],y:route[waypoint][1]})<62) waypoint=(waypoint+1)%route.length
    const [x,y]=gate ? [768,224] : route[waypoint]
    const steering=drag(move,player,{x,y})
    // Complete every encounter with auto-fire and the movement stick.
    await touch('Move',steering)
    if (state.ready && Date.now()-lastDash>2200 && !gate &&
        ((nearest && dist(nearest)<125) || objective.includes('marks') || objective==='Signal burst')) {
      await touch('Start',steering,dodge)
      await touch('End',dodge)
      lastDash=Date.now()
    }
    if (steps===8) {
      for (const sel of ['#pause','#hp','#zoom-room','#move-stick','#dodge']) {
        const rect=await el(sel).boundingBox()
        const {width,height}=page.viewportSize()
        assert.ok(rect.y>=0 && rect.x>=0 && rect.y+rect.height<=height && rect.x+rect.width<=width,sel+' cropped')
      }
      await shot('gatehouse')
    }
    if (room===2 && !gotBoss && objective==='Crown cleave') {
      await wait(300)
      await shot('keep')
      gotBoss=true
    }
    if (++steps%160===0) console.log('Touch combat',room+1,state.hp,enemies.length)
    await wait(70)
  }
  await touch('End')
  await el('[data-action=raid-return]').waitFor()
  await wait(320)
  await shot('outcome')
  assert.ok(checkpoint && gotBoss)
  assert.equal(await el('.raid-card h2').textContent(),'Victory')
  assert.match(await el('.receipt strong').textContent(),/H5 · H6 · H7/)
  assert.deepEqual(await save(),before)
  await tap('[data-action=raid-return]')
  await wait(920)
  assert.equal(await el('.cell[data-owner="0"]').count(),21)
  await shot('map-win')
  await el('.claim.capture').first().waitFor()
  assert.equal(await el('.cell[data-owner="0"]').count(),18)
  assert.deepEqual(await save(),before)
  await tap('[data-action=raid-start]')
  await el('#raid-guide').waitFor()
  assert.equal((await inspect()).room,0)
  assert.equal((await inspect()).hp,'100 / 100')
  console.log('PASS mobile victory, one temporary capture, instant replay with original holdings')
}

try {
  mkdirSync(folder,{recursive:true})
  await page.goto(url)
  await page.evaluate(()=>document.fonts.ready)
  await tap('[data-castle=J6]')
  const before=await save()
  await tap('[data-action=raid-start]')
  assert.equal(before.raid,null)
  await checkControls()
  await clearCastle(before)
  assert.deepEqual(errors,[])
  assert.deepEqual(unexpected,[])
  console.log('PASS no browser errors, API or external requests')
} finally {
  if (errors.length) console.log(errors)
  await browser.close()
}
