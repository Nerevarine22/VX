// Exercise the hosted entry points without real invites or shared territory.
import {chromium} from 'playwright'
import {existsSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {localWorld} from '../world-server/local.mjs'

const openCastles=process.argv.includes('--open')
const app=await localWorld({hosted:true,openCastles,port:8794,ui:4193,channels:2})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader']})
const out=openCastles?'test-results/public-castles':'test-results/raid-ux'
mkdirSync(out,{recursive:true})
try{
  const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}})
  p.setDefaultTimeout(18000)
  const errors=[],commands=[]
  p.on('pageerror',e=>errors.push(e.name))
  p.on('request',r=>{
    if(r.method()==='POST'&&r.url()===app.api+'/season')commands.push(r.postDataJSON().action)
  })
  const tap=sel=>p.locator(sel+':visible').first().tap()
  const snap=name=>p.screenshot({path:out+'/entry-'+name+'.png'})
  const visible=async sel=>{
    await p.waitForSelector(sel)
    // A Playwright tap alone would silently scroll an off-screen control into view.
    assert(await p.locator(sel).first().evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.y>=0&&r.x>=0&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1&&
        el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }),sel+' must be in view before scrolling')
  }
  const ready=async()=>p.waitForSelector('#ks-shell:not([aria-busy]) #ks-day i.live')
  const open=async()=>{
    await p.waitForSelector('#sync.online')
    await visible('.to-raids')
    await tap('.to-raids')
  }
  const request=(path,auth)=>fetch(app.api+'/'+path,{method:'POST',headers:{
    Origin:app.origin,Authorization:auth,'Content-Type':'application/json','X-Test-Seat':'1'},
    body:JSON.stringify({action:'view',demoSeat:1,seat:1})})
  for(const path of ['session','season']){
    for(const auth of ['Demo 2','Demo 48','Demo 00','Bearer invalid',''])
      assert.equal((await request(path,auth)).status,401)
    if(!openCastles)assert.equal((await request(path,'Demo 0')).status,401)
  }
  assert.equal((await request('found','Demo 0')).status,401)
  if(openCastles){
    const reply=await (await request('session','Demo 0')).json()
    assert.equal(reply.seat,0,'Public profile must override untrusted body and internal header values')
    for(const invite of app.invites)assert(!JSON.stringify(reply).includes(invite))
  }
  await p.goto(app.origin)
  if(openCastles){
    await p.waitForSelector('#sync.online')
    await p.waitForSelector('.relief canvas[data-ready=ready]')
    for(const [width,height] of [[320,568],[568,320],[390,844]]){
      await p.setViewportSize({width,height})
      for(const id of [0,1])await visible('[data-seat="'+id+'"]')
      await snap('choice-'+width)
    }
    await tap('[data-seat="1"]')
    await visible('button.to-raids')
    await tap('.world-user')
    await visible('[data-seat="0"]')
  }
  await open()
  await visible('[data-do=guest-raid]')
  await snap('guest')
  await p.setViewportSize({width:568,height:320})
  await visible('[data-do=guest-raid]')
  await snap('guest-wide')
  await p.setViewportSize({width:390,height:844})
  await tap('[data-do=guest-raid]')
  await p.waitForSelector('#ks-fight.sb-raid #sb-hp')
  await tap('.sb-exit')
  await tap('.sb-forfeit')
  if(openCastles){
    assert.equal(await p.locator('#ks-invite').count(),0)
    assert.deepEqual(commands,[])
    await tap('#ks-join [data-n="1"]')
  }else{
    await visible('#ks-invite')
    await p.fill('#ks-invite','invalid')
    await tap('#ks-join button')
    await p.waitForSelector('#ks-reason:not(:empty)')
    assert.deepEqual(commands,[])
    await p.fill('#ks-invite','https://example.invalid/?raids&raid=auto#invite='+app.invites[1])
    await tap('#ks-join button')
  }
  await ready()
  await visible('[data-do=start]:enabled')
  assert.match(await p.innerText('.ks-preview-heading'),/fabriziodegeno/)
  assert.equal(new URL(p.url()).hash,'')
  assert(commands.every(a=>a==='view'||a==='quote'))
  // Switch to the other classic castle in the same tab. Raid must use that seat.
  if(openCastles){
    await p.reload()
    await ready()
    assert.match(await p.innerText('#ks-brief'),/CrypoTerri/)
    await tap('#ks-day')
    await tap('[data-do=seat][data-n="0"]')
    await p.waitForFunction(()=>document.querySelector('#ks-brief')?.textContent.includes('fabriziodegeno'))
    await p.goto(app.origin+'/?world')
    await tap('[data-seat="0"]')
  }else await p.goto(app.origin+'/?world#invite='+app.invites[0])
  await p.waitForSelector('button.to-raids')
  await p.waitForSelector('.relief canvas[data-ready=ready]')
  await snap('classic')
  await open()
  await ready()
  await visible('[data-do=start]:enabled')
  assert.match(await p.innerText('.ks-preview-heading'),/CrypoTerri/)
  assert(!p.url().includes(app.invites[0]))
  for(const [width,height] of [[320,568],[375,667],[568,320],[844,390],[1366,768]]){
    await p.setViewportSize({width,height})
    await visible('[data-do=start]:enabled')
    await snap('preview-'+width)
  }
  await p.setViewportSize({width:390,height:844})
  await tap('[data-do=back]')
  await visible('#ks-brief [data-do=quick-raid]')
  await tap('#ks-brief [data-do=quick-raid]')
  await visible('[data-do=start]:enabled')
  await p.setViewportSize({width:844,height:390})
  await tap('[data-do=back]')
  await visible('.ks-find-raid')
  await tap('.ks-find-raid')
  await visible('[data-do=start]:enabled')
  await tap('.ks-change-rival')
  await visible('[data-do=rival][data-n="1"]')
  await tap('[data-do=rival][data-n="1"]')
  await visible('[data-do=start]:enabled')
  assert.equal(commands.filter(c=>c==='start').length,0)
  await tap('[data-do=start]')
  await p.waitForSelector('#ks-fight.sb-raid #sb-hp')
  await p.waitForFunction(()=>document.querySelector('.sb-clock strong')?.textContent.startsWith('01:'))
  await snap('battle')
  await tap('.sb-exit')
  await tap('.sb-forfeit')
  await p.waitForSelector('[data-do=rematch]')
  assert.equal(commands.filter(c=>c==='start').length,1)
  assert.deepEqual(errors,[])
  console.log('PASS',openCastles?'public test profiles':'private invites','guest fight, classic session, visible raid controls, server start and result')
}finally{
  await browser.close()
  await app.close()
}
