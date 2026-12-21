// npm run duel:phone, then pass the printed origin. WebKit covers real taps
// and event cancellation. Chromium additionally supplies multi-touch input.
import {chromium,webkit,devices} from 'playwright'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'

const url=new URL('/',process.argv[2]).href
for(const engine of [webkit,chromium]){
  const browser=await engine.launch(engine===chromium?{
    channel:existsSync(engine.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader'],
  }:{})
  try{
    const p=await browser.newPage({...devices['iPhone 13'],deviceScaleFactor:2})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(10000)
    await p.goto(url)
    await p.locator('[data-duel-start]').tap()
    await p.waitForSelector('[data-stick=move]')
    const touch=engine===chromium?await p.context().newCDPSession(p):null
    const center=async name=>{
      const r=await p.locator('[data-stick='+name+']').boundingBox()
      return {x:Math.floor(r.x+r.width/2),y:Math.floor(r.y+r.height/2),id:name==='move'?1:2}
    }
    await p.evaluate(()=>{
      window.padEvents={prevented:0,unhandled:0,cancels:0,peak:visualViewport.scale}
      const stats=window.padEvents
      visualViewport.addEventListener('resize',()=>{stats.peak=Math.max(stats.peak,visualViewport.scale)})
      for(const type of ['touchstart','touchend','pointercancel']){
        document.addEventListener(type,e=>{
          if(!e.target.closest('[data-stick],[data-skill]'))return
          if(type==='pointercancel')stats.cancels++
          else if(e.defaultPrevented)stats.prevented++
          else if(e.cancelable)stats.unhandled++
        },{passive:true})
      }
    })
    for(const [width,height] of [[390,844],[844,390]]){
      await p.setViewportSize({width,height})
      await p.waitForFunction(w=>innerWidth===w,width)
      const move=await center('move'),cast=await center('cast')
      const check=await p.evaluate(()=>{
        const pad=document.querySelector('[data-stick=cast]')
        const test=(el,name)=>el.dispatchEvent(new Event(name,{bubbles:true,cancelable:true}))
        return [
          getComputedStyle(pad).touchAction,
          ...['gesturestart','gesturechange','gestureend','dblclick'].map(type=>test(pad,type)),
          test(document.body,'gesturestart'),test(document.querySelector('.sb-exit'),'touchend'),
        ]
      })
      assert.deepEqual(check,['none',false,false,false,false,true,true])
      for(const point of [cast,cast,move,move,cast,cast,move,cast,cast,move]){
        await p.touchscreen.tap(point.x,point.y)
      }
      await p.waitForFunction(()=>parseFloat(document.querySelector('.sb-enemy div b').textContent)<300)
      if(touch){
        const send=(type,...touchPoints)=>touch.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints})
        for(let n=0;n<4;n++){
          const left={...move,x:move.x+18}
          await send('Start',move)
          await send('Move',left)
          await send('Start',left,cast)
          assert.equal(await p.locator('.sb-stick.engaged').count(),2)
          await send('Move',{...left,x:move.x-25},{...cast,x:cast.x+24})
          await send('End')
        }
      }
      await p.waitForTimeout(300)
      const stats=await p.evaluate(()=>({...window.padEvents,scale:visualViewport.scale,scrollY}))
      assert(stats.prevented>=20)
      assert.equal(stats.unhandled,0)
      assert.equal(stats.cancels,0)
      assert.equal(stats.peak,1)
      assert.equal(stats.scale,1)
      assert.equal(stats.scrollY,0)
      assert.equal(await p.locator('.sb-stick.engaged').count(),0)
      console.log('PASS',engine.name(),width,height,stats)
    }
    await p.locator('.sb-settings').tap()
    await p.locator('[data-retry]').tap()
    await p.locator('.sb-exit').tap()
    await p.locator('.sb-forfeit').tap()
    await p.locator('[data-duel-start]').tap()
    await p.waitForSelector('[data-stick=move]')
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}