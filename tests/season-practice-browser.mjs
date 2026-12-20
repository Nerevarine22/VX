import {chromium} from 'playwright'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const url=process.env.SEASON_ORIGIN||'http://127.0.0.1:4188'
const dir='test-results/stag/'
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',
  args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']})
const perf=[]
async function run(touch){
  const name=touch?'phone':'desktop',width=touch?390:1440,height=touch?844:900
  const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
  const c=await p.context().newCDPSession(p)
  const errors=[],commands=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{
    if(r.method()==='POST'&&r.url().endsWith('/season'))commands.push(r.postDataJSON().action)
  })
  p.setDefaultTimeout(16000)
  const shot=n=>p.screenshot({path:dir+name+'-'+n+'.png'})
  const click=sel=>p.locator(sel).first()[touch?'tap':'click']()
  const wait=async()=>{
    await p.waitForSelector('#ks-fight canvas[data-renderer=three]')
    await p.waitForTimeout(200)
  }
  const count=async()=>{
    await c.send('HeapProfiler.collectGarbage')
    const {jsEventListeners}=await c.send('Memory.getDOMCounters')
    const dom=await p.evaluate(()=>({
      canvas:document.querySelectorAll('#ks-fight canvas').length,
      controls:document.querySelectorAll('#ks-fight [data-skill]').length,
      children:document.querySelectorAll('#ks-fight *').length
    }))
    return {...dom,jsEventListeners}
  }
  try{
    await p.goto(url+'/?season&drill=full')
    await wait()
    await shot('start')
    const sample=await p.evaluate(async()=>{
      const gl=document.querySelector('.sb-live').getContext('webgl2')
      const ext=gl.getExtension('WEBGL_debug_renderer_info')
      const renderer=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
      const stamps=[],start=performance.now()
      while(performance.now()-start<6200)stamps.push(await new Promise(requestAnimationFrame))
      const frames=stamps.filter(t=>t>start+1000),dt=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b)
      return {renderer,dpr:devicePixelRatio,width:innerWidth,height:innerHeight,pixels:gl.drawingBufferWidth,
        frames:dt.length,fps:+(1000*dt.length/(frames.at(-1)-frames[0])).toFixed(1),
        mean:+((frames.at(-1)-frames[0])/dt.length).toFixed(2),p95:+dt[Math.floor(dt.length*.95)].toFixed(2)}
    })
    perf.push(sample);console.log(name,sample)
    await shot('combat')
    const before=await count()
    const n=touch?2:10
    for(let i=0;i<n;i++){
      if(touch){await click('.sb-settings');await click('[data-retry]')}
      else await p.keyboard.press('r')
      await wait()
      assert.match(await p.locator('#sb-hp').textContent(),/100 \/ 100/)
      assert.equal(await p.locator('.sb-live').count(),1)
    }
    const after=await count()
    console.log('T18',name,n,'retries',before,after)
    assert.equal(before.controls,after.controls)
    assert.equal(before.canvas,after.canvas)
    assert(after.jsEventListeners<=before.jsEventListeners+5)
    await click('.sb-exit');await click('.sb-forfeit')
    await p.waitForSelector('#ks-shell:visible')
    const exit=await count()
    assert.equal(exit.canvas,0);assert.equal(exit.controls,0)
    if(touch)await click('#ks-brief [data-do=toggle]')
    await shot('map')
    await click('[data-do=parry]');await wait()
    await shot('parry')
    if(!touch){
      await p.keyboard.press('q')
      await p.waitForTimeout(330)
      await p.keyboard.press('k')
    }
    await click('.sb-exit');await click('.sb-forfeit')
    if(touch)await click('#ks-brief [data-do=toggle]')
    await click('[data-do=charge]');await wait()
    await shot('charge')
    await click('.sb-exit');await click('.sb-forfeit')
    assert(commands.every(a=>a==='view'||a==='join'),JSON.stringify(commands))
    assert.deepEqual(errors,[])
    console.log('PASS',name,'real URL, drills, settings, exit cleanup',exit,'campaign commands',commands)
  }catch(e){
    console.error(errors,(await p.locator('body').innerText()).slice(0,440))
    await shot('error');throw e
  }finally{await p.close()}
}
try{
  await run(false)
  await run(true)
  writeFileSync(dir+'profile.json',JSON.stringify(perf,null,2))
}finally{await browser.close()}
