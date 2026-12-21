// Run against a fresh spectator session on each build, using the same Chrome
// channel and hardware. Each action is paced by the browser, so log steps too.
import {chromium} from 'playwright'
import {createInterface} from 'node:readline'
import {spawn} from 'node:child_process'
import {cpus} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'

const url=process.env.FRONTIER_TEST_URL || 'http://127.0.0.1:4175/?world'
const round=n=>Math.round(n*100)/100

function counters(){
  if(process.platform!=='win32')return
  const power=spawn('pwsh.exe',['-NoLogo','-NoProfile','-NonInteractive','-File','tests/map-system-sample.ps1'],
    {windowsHide:true,stdio:['pipe','pipe','inherit']})
  const lines=createInterface({input:power.stdout})[Symbol.asyncIterator]()
  power.on('error',()=>console.warn('PowerShell 7 unavailable. Skipping GPU and RAM counters.'))
  return {
    async read(procs){
      if(!power.pid || !power.stdin.writable)return {}
      power.stdin.write(procs.map(p=>p.id).join(',')+'\n')
      const {value}=await lines.next()
      return value?JSON.parse(value):{}
    },
    close(){power.stdin.end()},
  }
}

async function bench(width,height){
  const touch=width<700
  const browser=await chromium.launch({channel:'chrome'})
  const system=counters()
  try{
    const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:touch?3:1})
    page.on('pageerror',e=>console.error(e.message))
    const session=await browser.newBrowserCDPSession()
    const stats=await page.context().newCDPSession(page)
    await stats.send('Performance.enable')
    const sys=await session.send('SystemInfo.getInfo')
    console.log(width,height,browser.version(),sys.gpu.auxAttributes.glRenderer)
    async function sample(){
      const {processInfo:procs}=await session.send('SystemInfo.getProcessInfo')
      const time=performance.now()
      const perf=Object.fromEntries((await stats.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]))
      return {...await system?.read(procs),procs,time,perf}
    }
    await page.goto('about:blank')
    await wait(1100)
    await sample()
    await page.goto(url)
    await page.waitForSelector('#board[data-renderer]')
    await page.waitForSelector('.capital',{state:'attached'})
    await page.evaluate(()=>document.fonts.ready)
    await wait(1650)
    const board=await page.locator('#board').boundingBox()
    const cx=board.width*.55,cy=board.y+board.height*.52
    const renderer=await page.locator('#board').getAttribute('data-renderer')
    console.log(renderer||'legacy',await page.locator('.capital').count(),'castles')
    if(renderer==='three')await page.waitForSelector('canvas[data-ready=ready]')

    async function phase(name,action,interval=5000){
      let active=true
      if(action)await page.evaluate(()=>{
        const frames=[],tasks=[]
        let last,raf
        const observer=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(row=>row.duration)))
        observer.observe({type:'longtask'})
        const draw=now=>{
          if(last!=null)frames.push(now-last)
          last=now
          raf=requestAnimationFrame(draw)
        }
        raf=requestAnimationFrame(draw)
        window.stopSampling=()=>{
          cancelAnimationFrame(raf)
          observer.disconnect()
          frames.sort((a,b)=>a-b)
          return {
            fps:Math.round(1000*frames.length/frames.reduce((a,b)=>a+b,0)),
            p95:Math.round(frames[Math.floor(frames.length*.95)]),
            max:Math.round(frames.at(-1)),over50:frames.filter(t=>t>50.1).length,tasks:tasks.length,
          }
        }
      })
      const run=(async()=>{
        let n=0
        if(action)while(active)await action(n++)
        return n
      })()
      const before=await sample()
      await wait(interval)
      const after=await sample()
      active=false
      const steps=await run
      const frame=action ? await page.evaluate(()=>window.stopSampling()) : {}
      const time=(after.time-before.time)/1000
      let cpu=0
      for(const p of after.procs){
        const old=before.procs.find(q=>q.id===p.id)
        if(old)cpu+=p.cpuTime-old.cpuTime
      }
      const gpu=after.at>before.at ? round((after.gpu-before.gpu)*100/(after.at-before.at)) : undefined
      console.log(name,JSON.stringify({
        s:round(time),cpu:round(100*cpu/time/cpus().length),gpu,ram:after.ram,vram:after.dedicated,
        main:round(100*(after.perf.TaskDuration-before.perf.TaskDuration)/time),steps,...frame,
      }))
    }

    await phase('idle',null,2100)
    if (touch) {
      const point=(x,y,id)=>({x,y,id,radiusX:5,radiusY:5,force:1})
      const send=(type,...touchPoints)=>stats.send('Input.dispatchTouchEvent',{type,touchPoints})
      const pinch=r=>[point(cx-r,cy,1),point(cx+r,cy,2)]
      await send('touchStart',point(cx,cy,1))
      await phase('pan',n=>send('touchMove',point(cx-65+65*Math.cos(n*.12),cy-34+34*Math.cos(n*.12),1)))
      await send('touchEnd')
      await wait(400)
      await send('touchStart',...pinch(65))
      await phase('pinch',n=>send('touchMove',...pinch(98-33*Math.cos(n*.16))))
      await send('touchEnd')
    } else {
      await page.mouse.move(cx,cy)
      await page.mouse.wheel(0,-195)
      await wait(420)
      await page.mouse.down()
      await phase('pan',n=>page.mouse.move(cx-200+200*Math.cos(n*.074),cy-95+95*Math.cos(n*.074)))
      await page.mouse.up()
      await page.mouse.move(cx,cy)
      await wait(300)
      await phase('wheel every 0.8s',async n=>{await page.mouse.wheel(0,n%2?120:-120);await wait(800)},4400)
      await wait(500)
      await phase('zoom',n=>page.mouse.wheel(0,n%32<16?-24:24))
    }
    await page.locator('[data-camera="center"]').click()
    await wait(600)
    await page.locator('[data-camera="all"]').click()
    await wait(700)
    await phase('overview',null,2300)
  }finally{
    system?.close()
    await browser.close()
  }
}
await bench(2560,1440)
await bench(390,844)
