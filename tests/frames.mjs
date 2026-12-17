// Diagnostic only. Frame intervals depend on the monitor, browser and GPU.
// Use a separate context so the sample cannot change a player's save.
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser=await chromium.launch({channel:process.env.TEST_BROWSER || (existsSync(chromium.executablePath()) ? undefined : 'chrome')})
const page=await browser.newPage({viewport:{width:1440,height:900}})
const errors=[]
page.on('pageerror',error=>errors.push(error.message))

async function sample(label,play) {
  await page.evaluate(()=>new Promise(resolve=>{
    const frames=[],tasks=[]
    const observer=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(entry=>entry.duration)))
    observer.observe({type:'longtask'})
    let frame,first,last
    function record(now) {
      if (last!==undefined) frames.push(now-last)
      else { first=now; resolve() }
      last=now
      frame=requestAnimationFrame(record)
    }
    frame=requestAnimationFrame(record)
    window.endSample=()=>{
      cancelAnimationFrame(frame)
      observer.disconnect()
      frames.sort((a,b)=>a-b)
      return {
        frames:frames.length,
        fps:Math.round(frames.length*1000/(last-first)),
        p95Ms:Number(frames[Math.floor(frames.length*.95)].toFixed(1)),
        maxMs:Number(frames.at(-1).toFixed(1)),
        gapsOver50ms:frames.filter(t=>t>50).length,
        longTasks:tasks.length,
      }
    }
  }))
  await play()
  console.log(label,await page.evaluate(()=>window.endSample()))
}

try {
  await page.goto(process.env.TEST_URL || 'http://127.0.0.1:4173/')
  await page.locator('.capital.major').first().waitFor()
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(800)
  await sample('Map pan and zoom',async()=>{
    for(let i=0;i<5;i++){
      await page.mouse.move(420,330)
      await page.mouse.down()
      await page.mouse.move(585,450,{steps:24})
      await page.mouse.move(400,300,{steps:24})
      await page.mouse.up()
      await page.mouse.wheel(0,i%2?300:-290)
      await page.waitForTimeout(300)
    }
  })
  await sample('First entry from the map',async()=>{
    await page.locator('[data-action=raid-start]').click()
    await page.locator('.foe').first().waitFor()
    await page.mouse.move(680,360)
    await page.mouse.down()
    await page.waitForTimeout(500)
  })
  console.log('Raid renderer',await page.locator('#combat').getAttribute('data-renderer'))
  await sample('Gatehouse sustained fire',()=>page.waitForTimeout(10200))
  await page.mouse.up()
  assert.ok(await page.locator('#combat').isVisible())
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
