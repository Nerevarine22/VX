// Controlled-clock Chromium checks with real PointerEvents. No season session.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {buttons,createBattle,duelSteer,replay,trainingSetup} from '../src/season/battle.ts'
import {observeArena} from './season-driver.mjs'

const server=await createServer({
  configFile:false,envDir:false,cacheDir:'test-results/duel-input-vite',logLevel:'error',
  server:{hmr:false,host:'127.0.0.1',port:5289,watch:null},optimizeDeps:{include:['three','lucide']},
})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader']})
const duel=trainingSetup('duel')
const comboDir='test-results/stag/combo'
mkdirSync(comboDir,{recursive:true})

async function run(touch){
  const page=await browser.newPage({
    hasTouch:touch,isMobile:touch,deviceScaleFactor:1,
    viewport:touch?{width:390,height:844}:{width:1440,height:900},
  })
  const errors=[]
  page.on('pageerror',error=>errors.push(error))
  await observeArena(page)
  await page.route('**/duel-input',route=>route.fulfill({contentType:'text/html',body:`
    <!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <div id="root"></div>
    <script type="module">
      import '/src/style.css'
      import {playBattle,prepareBattle} from '/src/season/battleView.ts'
      let stop=()=>{}
      window.enter=async setup=>{
        stop()
        await prepareBattle()
        window.clock=0
        window.trace=[]
        stop=playBattle(document.querySelector('#root'),{
          setup,initial:[],practice:true,defender:'Training',elapsed:()=>window.clock,
          checkpoint(f){window.trace=structuredClone(f)},finish(){},forfeit(){},
        })
      }
    </script>`}))
  await page.goto(server.resolvedUrls.local[0]+'duel-input')
  await page.waitForFunction(()=>!!window.enter)
  const to=ms=>page.evaluate(async ms=>{
    window.clock=ms/1000
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    return window.readArena()
  },ms)
  const boot=async(setup=duel)=>{
    await page.evaluate(setup=>window.enter(setup),setup)
    await page.waitForSelector('canvas[data-renderer=three]')
    const start=page.locator('[data-duel-start]')
    if(await start.isVisible())await start[touch?'tap':'click']()
    await to(0)
  }
  // Real taps and an aimed held press against an unmoving king. Sample
  // windup, contact and follow-through on both sides of each transition.
  const capture=async(name,ms)=>{
    const state=await to(ms+10)
    const r=page.viewportSize()
    const clip=touch?undefined:{x:r.width/2-300,y:195,width:600,height:530}
    await page.screenshot({path:comboDir+'/'+(touch?'touch-':'mouse-')+name+'.png',clip})
    return state
  }
  const aim=async()=>{
    const s=await page.evaluate(()=>window.readArena())
    return [s.x+s.width*(768+50*s.foes[0].x)/1536,s.y+s.height*(538+40*s.foes[0].y-46)/1024]
  }
  // Let the opening charge pass, then weave a shield jab through a queued
  // second cut. No injected foe or input state, just the normal duel clock.
  await boot()
  const first=await to(4500)
  const shield=page.locator('[data-skill=block]')
  assert.equal(first.foes[0].windup.kind,'sweep')
  const cut=async()=>touch?page.locator('[data-stick=cast]').tap():page.mouse.click(...await aim())
  await cut()
  await to(4660)
  await cut()
  await to(4700)
  assert.equal(await shield.locator('span').innerText(),'Bash')
  const shot=name=>page.screenshot({path:comboDir+'/'+(touch?'touch-':'mouse-')+name+'.png'})
  await shot('bash-ready')
  if(touch)await shield.tap()
  else await page.keyboard.press('q')
  const jab=await to(4760)
  assert.equal(jab.foes[0].windup.impact,first.foes[0].windup.impact+600)
  assert.match(await page.locator('.sb-feedback').innerText(),/Bash.*0\.6s/)
  await shot('bash')
  assert.equal((await to(5070)).action?.stage,2)
  await cut()
  const finish=await to(5510)
  assert.equal(finish.action?.stage,3)
  assert(finish.foes[0].hp<first.foes[0].hp-19)
  await to(5630)
  assert.equal((await page.locator('.sb-warning').innerText()).includes('Delayed'),true)
  await to(6090)
  assert.equal(await shield.locator('span').innerText(),'Parry')
  await shot('bash-parry')
  if(touch)await shield.tap()
  else await page.keyboard.press('q')
  assert((await to(6250)).foes[0].openUntil>6250)
  console.log('PASS',touch?'touch':'mouse + Q','queued combo, +600 ms bash, flash parry on cooldown')
  if(process.argv.includes('--bash')){assert.deepEqual(errors,[]);await page.close();return}
  if(!touch&&process.argv.includes('--frames')){
    await boot(trainingSetup('targets',true))
    await page.locator('.sb-settings').click()
    await page.locator('[data-option=zones]').click()
    await page.locator('.sb-settings').click()
    await page.keyboard.down('w')
    await page.keyboard.down('a')
    await to(620)
    await page.keyboard.up('w')
    await page.keyboard.up('a')
    await page.keyboard.down('d')
    await to(630)
    await page.keyboard.up('d')
    await to(1000)
    const [cx,cy]=await aim()
    const clip={x:Math.round(cx-280),y:Math.round(cy-185),width:448,height:308}
    for(let frame=0;frame<=106;frame++){
      if(frame===10)await page.keyboard.down('j')
      if(frame===76)await page.keyboard.up('j')
      await to(1010+frame*20)
      await page.screenshot({path:comboDir+'/frame-'+frame+'.png',clip})
    }
    assert(Math.abs((await to(3200)).foes[0].hp-280.2)<.01)
  }
  await boot(trainingSetup('targets',true))
  if(!touch){await page.mouse.move(...await aim());await page.mouse.down()}
  const pad=page.locator('[data-stick=cast]')
  const tap=()=>pad.tap()
  if(touch)await tap()
  for(const [step,ready,impact,hp] of [[1,40,100,295.05],[2,450,520,289.2],[3,910,980,280.2]]){
    const pre=await capture('wind-'+step,ready)
    assert.equal(pre.action?.stage,step)
    assert.equal(pre.action?.impact,impact)
    await to(impact)
    const before=await page.evaluate(()=>window.readArena())
    const hit=await capture('hit-'+step,impact)
    assert(before.foes[0].hp>hit.foes[0].hp)
    assert(Math.abs(hit.foes[0].hp-hp)<.01)
    if(touch&&step<3)await tap()
    await capture('follow-'+step,impact+120)
  }
  if(!touch)await page.mouse.up()
  assert.equal((await to(1430)).action,null)
  // In the duel, first crack the shield and then chain through a trample.
  await boot()
  await to(380)
  if(touch)await page.locator('[data-skill=heavy]').tap()
  else await page.mouse.click(...await aim(),{button:'right'})
  assert((await to(740)).foes[1].brokenUntil>2000)
  await to(1700)
  const cdp=await page.context().newCDPSession(page)
  if(touch){
    const r=await pad.boundingBox()
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+r.width/2,y:r.y+r.height/2,id:1}]})
  }else{
    await page.mouse.move(...await aim())
    await page.mouse.down()
  }
  for(const [step,impact] of [[1,1800],[2,2220],[3,2680]]){
    const state=await capture('duel-'+step,impact+20)
    assert.equal(state.action?.stage,step)
    assert.equal(state.action?.impact,impact)
  }
  if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  else await page.mouse.up()
  await cdp.detach()
  assert((await to(2780)).foes[0].hp<300)
  console.log('PASS',touch?'touch':'mouse','three confirmed cuts at exact contact times in Targets and King’s Duel')
  if(process.argv.includes('--combo')){assert.deepEqual(errors,[]);await page.close();return}
  if(touch){
    const session=await page.context().newCDPSession(page)
    const send=async(type,...touchPoints)=>{
      await session.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints})
      // Chromium can coalesce pointer moves until the next paint. Let them
      // arrive before stepping the controlled simulation clock.
      if(type==='Move')await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())))
    }
    const center=async(selector,id=1)=>{
      const r=await page.locator(selector).boundingBox()
      return {id,x:r.x+r.width/2,y:r.y+r.height/2}
    }
    const stick=(name,id)=>center('[data-stick='+name+']',id)
    for(const delay of [0,10,50,70,80,100]){
      await boot()
      const finger=await stick('cast')
      await send('Start',finger)
      const started=await to(delay)
      if(delay)assert.equal(started.action?.start,0,'a centered tap starts without a drag delay')
      await send('Move',{...finger,x:finger.x+30})
      if(delay===50)await send('End') // release before the next tick
      if(delay===10){
        await to(30)
        await send('Move',{...finger,x:finger.x-30})
      }
      const {action}=await to(140)
      if(delay!==50)await send('End')
      assert.equal(action.kind,'light')
      if(delay<=70)assert(action.direction.x>.99,'steer right at '+delay+' ms')
      else assert(action.direction.y<-.99,'late motion must not redirect the swing')
      const done=await to(2020)
      const trace=await page.evaluate(()=>window.trace)
      assert.equal(trace.reduce((n,f)=>n+((f[5]&duelSteer)?f[0]:0),0),delay>0&&delay<=70?1:0)
      const state=replay(createBattle(duel),trace)
      assert.deepEqual(state.player,done.player)
      assert.deepEqual(state.foes.map(e=>e.hp),done.foes.map(e=>e.hp))
    }
    await boot()
    const aim=await stick('cast'),move=await stick('move',2)
    await send('Start',aim)
    await send('End')
    await to(200)
    await send('Start',move)
    await send('Start',move,aim)
    await to(250)
    await send('Move',{...move,y:move.y-25},{...aim,x:aim.x+30})
    const moving=await to(280)
    assert(moving.player.y<duelStartY)
    await send('End')
    const next=await to(520)
    assert(next.action.direction.x>.99,'queued light keeps first drag when released')
    assert.equal(next.action.start,400)
    assert.equal(next.held,0)

    await boot()
    await send('Start',await stick('cast'))
    await send('Cancel')
    assert.equal((await to(30)).action,null,'cancelled tap must not start a swing')
    const sprint=page.locator('[data-skill=sprint]')
    const armed=()=>sprint.getAttribute('aria-pressed')
    assert.equal(await armed(),'false')
    await sprint.tap()
    assert.equal(await armed(),'true')
    const ready=await to(140)
    assert(!(ready.held&buttons.sprint),'arming sprint while idle costs no stamina')
    const start=await stick('move',2),forward={...start,y:start.y-36}
    await send('Start',start)
    await send('Move',forward)
    const running=await to(280)
    assert(running.held&buttons.sprint)
    assert(running.stamina<ready.stamina)
    await send('Move',start)
    assert(!((await to(310)).held&buttons.sprint),'returning to neutral ends sprint')
    assert.equal(await armed(),'false')
    await send('Move',forward)
    assert(!((await to(360)).held&buttons.sprint),'the next movement walks')
    await send('Start',forward,await center('[data-skill=sprint]'))
    assert((await to(410)).held&buttons.sprint,'tapping during movement starts sprint')
    await send('End')
    assert(!((await to(450)).held&buttons.sprint),'releasing the stick ends sprint')
    await sprint.tap()
    await sprint.tap()
    assert.equal(await armed(),'false','a second tap cancels sprint')
    await sprint.tap()
    await page.locator('.sb-settings').tap()
    assert.equal(await armed(),'false','pause disarms sprint')
    await page.locator('.sb-settings').tap()
    // The movement thumb can stay on the pad while the other thumb handles
    // all three actions. Exercise actual hit-testing and pointer capture.
    for(const [width,height] of [[320,568],[390,844],[844,390]]){
      await page.setViewportSize({width,height})
      await boot()
      const left=await stick('move',2)
      const up={...left,y:left.y-25}
      const press=async skill=>{
        await send('Start',left)
        await send('Move',up)
        await send('Start',up,await center('[data-skill='+skill+']'))
      }
      const boxes=await page.locator('[data-stick],[data-skill]').evaluateAll(nodes=>nodes
        .map(el=>el.getBoundingClientRect().toJSON()).filter(r=>r.width>0))
      for(const [i,b] of boxes.entries()){
        assert(b.left>=0&&b.right<=width&&b.top>=0&&b.bottom<=height)
        for(const c of boxes.slice(i+1))assert(
          b.left>=c.right||b.right<=c.left||b.top>=c.bottom||b.bottom<=c.top,
          'overlapping action buttons on '+width+'x'+height)
      }
      await press('block')
      assert((await to(80)).held&buttons.block)
      await send('End')
      await to(340)
      await press('heavy')
      assert.equal((await to(390)).action?.kind,'heavy')
      await send('End')
      await to(400)
      await press('dodge')
      const roll=await to(430)
      assert.equal(roll.action?.kind,'dodge')
      assert(roll.action.direction.y<-.99)
      await send('End')
      const landed=await to(800)
      assert(Math.abs(roll.action.origin.y-landed.player.y-3.4)<.001,'full touch dodge after lifting the stick')
    }
    await boot(trainingSetup('full',true))
    assert.equal(await armed(),null,'Quick keeps hold to sprint')
    const oldAim=await stick('cast')
    await send('Start',oldAim)
    const old=(await to(50)).action.direction
    await send('Move',{...oldAim,x:oldAim.x+30})
    assert.deepEqual((await to(130)).action.direction,old,'Quick retains its original behavior')
    await send('End')
    console.log('PASS touch first swing, 70 ms boundary, release, multi-touch queue, sprint toggle, pause, cancel, replay and Quick')
  }else{
    await boot()
    await page.keyboard.down('d')
    const walking=await to(60)
    const y=walking.y+(538+40*walking.player.y)*walking.height/1024
    await page.mouse.move(140,y)
    await page.keyboard.press('j')
    assert((await to(210)).action.direction.x>.99,'WASD turns, hover never turns')
    await page.mouse.click(140,y,{button:'right'})
    await page.mouse.move(1200,y)
    const heavy=await to(570)
    assert.equal(heavy.action.kind,'heavy')
    assert(heavy.action.direction.x<-.99,'queued heavy remembers the click against movement')
    await page.keyboard.up('d')
    await boot()
    await page.keyboard.down('s')
    await page.keyboard.down('q')
    const guarding=await to(120)
    assert(guarding.player.y>duelStartY)
    await page.keyboard.up('s')
    await page.keyboard.up('q')
    await to(2020)
    const trace=await page.evaluate(()=>window.trace)
    const guard=replay(createBattle(duel),[trace[0]])
    assert(guard.blocking&&guard.face.y<-.99,'backpedalling on guard press keeps the previous facing')
    await boot()
    await page.keyboard.down('a')
    await page.keyboard.down('Shift')
    const dash=await to(100)
    assert(dash.held&buttons.sprint)
    assert(Math.abs(dash.player.x+.8)<.001)
    await page.keyboard.up('Shift')
    const walk=await to(200)
    assert(!(walk.held&buttons.sprint),'keyboard sprint still needs Shift held')
    assert(Math.abs(walk.player.x-dash.player.x+.62)<.001)
    await page.keyboard.press('Space')
    const landed=await to(600)
    assert(Math.abs(walk.player.x-landed.player.x-3.4)<.001)
    await page.keyboard.up('a')
    console.log('PASS keyboard facing, queued mouse click, Shift and frontal guard while stepping back')
  }
  assert.deepEqual(errors,[])
  await page.close()
}

const duelStartY=createBattle(duel).player.y
try{
  await server.listen()
  await run(true)
  await run(false)
}finally{await browser.close();await server.close()}
