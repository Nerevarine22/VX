// Run against an isolated world. No live profiles or paid API calls.
import {chromium} from 'playwright'
import {existsSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {localWorld} from '../world-server/local.mjs'

const app=await localWorld({hosted:true,openCastles:true,port:8796,ui:4197,channels:2})
const soft=process.argv.includes('--software')
const canvas=process.argv.includes('--canvas')
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',
  args:canvas?['--disable-gpu','--disable-webgl']:soft?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:['--enable-gpu']})
const dir='test-results/raid-perf'
mkdirSync(dir,{recursive:true})
try{
  for(const phone of [false,true]){
    const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:2560,height:1440},
      isMobile:phone,hasTouch:phone,deviceScaleFactor:phone?3:1})
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(app.origin+'/?raids&raid=auto&seat=0')
    await page.waitForSelector('#ks-shell:not([aria-busy]) i.live')
    await page.waitForSelector('#board canvas[data-ready=ready]')
    await page.waitForSelector('[data-do=start]:enabled')
    await page.evaluate(()=>{
      window.stats=[]
      let start=0,prev=0,draws=0,field=0
      const ctx=WebGL2RenderingContext.prototype
      const clear=CanvasRenderingContext2D.prototype.clearRect
      CanvasRenderingContext2D.prototype.clearRect=function(...args){
        if(this.canvas.dataset.renderer==='canvas')draws++
        return clear.apply(this,args)
      }
      for(const op of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
        const orig=ctx[op]
        ctx[op]=function(...args){
          if(this.canvas.matches('.sb-live'))draws++
          if(this.canvas.closest('#board'))field++
          return orig.apply(this,args)
        }
      }
      function frame(){
        const canvas=document.querySelector('.sb-live,.sb-stage canvas[data-renderer=canvas]')
        const now=performance.now()
        if(canvas){
          if(!start)start=now
          if(prev)window.stats.push({time:now-start,ms:now-prev,w:canvas.width,draws,field})
          prev=now
        }
        draws=field=0
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    await page.click('[data-do=start]')
    await page.waitForSelector('.sb-live,.sb-stage canvas[data-renderer=canvas]')
    const gpu=await page.evaluate(()=>{
      if(!document.querySelector('.sb-live'))return 'Canvas'
      const gl=document.querySelector('.sb-live').getContext('webgl2')
      const ext=gl.getExtension('WEBGL_debug_renderer_info')
      return ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    })
    await page.waitForTimeout(6500)
    const rows=await page.evaluate(()=>window.stats.filter(s=>s.draws))
    if(process.argv.includes('--timings'))console.log(rows.slice(0,18).map(r=>[Math.round(r.time),Math.round(r.ms),r.w]))
    const summary=a=>{
      const ms=a.map(f=>f.ms).sort((a,b)=>a-b)
      return {frames:a.length,fps:+(1000*a.length/ms.reduce((a,b)=>a+b,0)).toFixed(1),
        p95:Math.round(ms[Math.floor(ms.length*.95)]),max:Math.round(ms.at(-1)),
        widths:[...new Set(a.map(f=>f.w))],mapDraws:a.reduce((n,s)=>n+s.field,0)}
    }
    if(!canvas&&!soft)assert.notEqual(gpu,'Canvas')
    console.log(phone?'Phone':'Desktop',gpu,JSON.stringify({full:summary(rows),steady:summary(rows.filter(r=>r.time>2000))}))
    assert(rows.length>0)
    assert.deepEqual(errors,[])
    await page.screenshot({path:dir+'/'+(phone?'phone':'desktop')+(soft?'-software':canvas?'-canvas':'')+'.png',scale:'css'})
    await page.click('.sb-exit')
    await page.click('.sb-forfeit')
    await page.waitForSelector('[data-do=rematch]')
    await page.close()
  }
}finally{
  await browser.close()
  await app.close()
}
