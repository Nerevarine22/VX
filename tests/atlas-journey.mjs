// node tests/atlas-journey.mjs — isolated, seeded client. No Worker or campaign writes.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import sharp from 'sharp'
import chart from '../src/world/relief/chart/world.json' with {type:'json'}

const dir='test-results/atlas-journey'
mkdirSync(dir,{recursive:true})
const server=await createServer({
  configFile:false,envDir:false,cacheDir:dir+'/vite',
  define:{'import.meta.env.VITE_WORLD_URL':'""'},
  server:{host:'127.0.0.1',port:5197,cors:false,watch:null,hmr:false,
    fs:{deny:['.env','.env.*','**/.git/**','**/data/**','**/.dev.vars*','**/.wrangler/**','**/world-server/**','**/server/**']}}
})
const profiles=[['pc',2560,1440],['phone',390,844],['landscape',844,390]]
const settled=(page,layer)=>page.waitForSelector('#board:not([data-flying=true]) .relief canvas[data-layer='+layer+'][data-ready=ready]')
const capture=(page,label)=>page.screenshot({path:dir+'/'+label+'.jpg',scale:'css',quality:91})
const amount=page=>page.locator('#atlas-amount').evaluate(el=>el.innerText.split('/').map(t=>Number(t.replace(/\D/g,''))))

// Sample the sky above the keep in portrait (below it sits the info panel)
// and to its left in landscape. The cached frame must retain moving clouds.
async function checkClouds(page,name){
  const {x,y,width:w,height:h}=await page.locator('#board').boundingBox()
  const clip={
    x:Math.round(x+w*(w<h?.38:.06)),y:Math.round(y+h*(w<h?.16:.4)),
    width:Math.round(w*(w<h?.24:.1)),height:Math.round(h*(w<h?.08:.16))
  }
  const sample=async()=>sharp(await page.screenshot({clip,scale:'css'})).greyscale().raw().toBuffer()
  const a=await sample()
  await page.waitForTimeout(400)
  const b=await sample()
  const moving=b.reduce((n,v,i)=>n+Number(Math.abs(a[i]-v)>2),0)
  assert.ok(moving>b.length*.15,'Cloud cover stopped moving in '+name)
  assert.ok(b.reduce((n,v)=>n+v,0)/b.length>140,'Exposed outer terrain in '+name)
}

// Keep readbacks out of the frame timing sample. These intervals are display
// cadence while the real mouse or pair of touch contacts is moving.
async function profile(page,name,gesture){
  await page.evaluate(()=>{
    const frames=[],layers=new Set(),tasks=[]
    const observer=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(row=>Math.round(row.duration))))
    observer.observe({type:'longtask'})
    const canvas=document.querySelector('#board canvas')
    let frame
    const sample=t=>{
      frames.push(t)
      layers.add(canvas.dataset.layer)
      frame=requestAnimationFrame(sample)
    }
    frame=requestAnimationFrame(sample)
    window.finish=()=>{
      cancelAnimationFrame(frame)
      observer.disconnect()
      const dt=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b)
      return {fps:Math.round(1000*dt.length/(frames.at(-1)-frames[0])),samples:dt.length,
        p95:Math.round(dt[Math.floor(dt.length*.95)]),max:Math.round(dt.at(-1)),layers:[...layers],tasks}
    }
  })
  await gesture()
  const stats=await page.evaluate(()=>window.finish())
  console.log(name,stats)
  return stats
}

async function zoom(page,touch){
  const b=await page.locator('#board').boundingBox()
  const x=b.x+b.width*.5,y=b.y+b.height*.5
  const session=await page.context().newCDPSession(page)
  const event=(type,touchPoints=[])=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  const pair=r=>[{x:x-r,y,id:1},{x:x+r,y,id:2}]
  return {
    local:async()=>{
      if(touch){
        await event('touchStart',pair(64))
        for(let i=0;i<96;i++)await event('touchMove',pair(64+16*(1-Math.cos(i*Math.PI/24))))
        await event('touchEnd')
      }else{
        await page.mouse.move(x,y)
        for(let i=0;i<96;i++)await page.mouse.wheel(0,i%32<16?-16:16)
      }
    },
    journey:async()=>{
      if(touch){
        for(let j=0;j<3;j++){
          await event('touchStart',pair(41))
          for(let i=1;i<=26;i++)await event('touchMove',pair(41+i*3))
          await event('touchEnd')
        }
      }else{
        await page.mouse.move(x,y)
        for(let i=0;i<60;i++)await page.mouse.wheel(0,-26)
      }
    },
    close:()=>session.detach()
  }
}

// Sample the actual WebGL viewport at the end of each draw callback, before
// Chrome discards the drawing buffer. Do this only on a separate Home flight.
async function probe(page){
  await page.locator('#board canvas').evaluate(canvas=>{
    const gl=canvas.getContext('webgl2')
    const samples=[],rgba=new Uint8Array(4),restore=[]
    let queued=false
    for(const key of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
      const draw=gl[key]
      gl[key]=function(...args){
        draw.apply(this,args)
        if(queued)return
        queued=true
        queueMicrotask(()=>{
          queued=false
          const [x,y,w,h]=gl.getParameter(gl.VIEWPORT)
          gl.readPixels(x+(w>>1),y+(h>>1),1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba)
          samples.push({layer:canvas.dataset.layer,lit:Math.max(rgba[0],rgba[1],rgba[2])})
        })
      }
      restore.push(()=>{gl[key]=draw})
    }
    window.stopProbe=()=>{
      restore.forEach(reset=>reset())
      return samples
    }
  })
}

async function geometry(page){
  const bad=await page.evaluate(()=>{
    const bad=[]
    const selectors='#atlas-hud button,#map-tools button,[data-camera=all],.duel-link'
    for(const button of document.querySelectorAll(selectors)){
      const r=button.getBoundingClientRect()
      if(!r.width||!r.height||!button.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
      if(r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5||!button.contains(hit))
        bad.push([button.outerHTML.slice(0,90),hit?.outerHTML.slice(0,90)])
    }
    return bad
  })
  assert.deepEqual(bad,[],'Atlas controls are clipped or obstructed')
}

async function check(page,name,touch){
  const act=selector=>touch?page.tap(selector):page.click(selector)
  await settled(page,'globe')
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForSelector('#atlas-hud[data-stage="1"]')
  const first=await amount(page)
  assert.deepEqual(first,[chart.counts[1],322560])
  assert.ok(first[0]>0&&first[0]<first[1])
  const gpu=await page.locator('.relief canvas').evaluate(el=>{
    const gl=el.getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'WebGL 2'
  })
  console.log(name,gpu,first)
  await geometry(page)
  await capture(page,name+'-globe')
  assert.equal(await page.locator('.atlas-switch').count(),0)
  if(!touch){
    const pin=page.locator('[data-place="1"]')
    const before=await pin.boundingBox()
    await act('[data-camera=tilt]')
    await settled(page,'globe')
    const after=await pin.boundingBox()
    assert.ok(before&&after&&Math.abs(after.y-before.y)>10,'Tilt must change the viewing angle')
  }
  await act('[data-atlas=reveal]')
  await page.waitForSelector('#atlas-hud[data-stage="2"]')
  assert.equal((await amount(page))[0],chart.counts[2])
  await settled(page,'globe')
  if(name==='pc'){
    for(let i=3;i<chart.counts.length;i++){
      await act('[data-atlas=reveal]')
      await page.waitForSelector('#atlas-hud[data-stage="'+i+'"]')
      assert.equal((await amount(page))[0],chart.counts[i])
    }
    assert.equal((await amount(page))[0],first[1])
    await settled(page,'globe')
    await capture(page,name+'-revealed')
  }
  await act('[data-atlas=reset]')
  assert.deepEqual(await amount(page),first)
  await settled(page,'globe')
  const input=await zoom(page,touch)
  const stats=await profile(page,name+' world zoom',input.journey)
  await settled(page,'terrain')
  assert.ok(stats.layers.includes('blend'),'Zoom must pass through the mixed projection')
  assert.equal(await page.evaluate(()=>visualViewport.scale),1)
  assert.ok(await page.isHidden('#castle-info'),'Pinching selected a castle')
  await act('[data-camera=center]')
  await settled(page,'terrain')
  await page.waitForTimeout(1000)
  await capture(page,name+'-local')
  await profile(page,name+' local',input.local)
  await input.close()
  // On touch the browser may suppress the first click after a pinch.
  // One clean tap must still select exactly the keep under the finger.
  await act('.capital[data-castle=E6]')
  await page.waitForSelector('#castle-info')
  assert.ok((await page.innerText('#castle-info')).includes('E6'))
  await act('#castle-info [data-close]')
  await act('[data-camera=all]')
  await settled(page,'globe')
  await probe(page)
  await act('.atlas-pin[data-place=heart]')
  await settled(page,'terrain')
  const frames=await page.evaluate(()=>window.stopProbe())
  assert.ok(frames.some(f=>f.layer==='blend'),'No transition frames seen')
  assert.ok(frames.every(f=>f.lit>8),'Black frame during globe flight')
  await act('[data-camera=all]')
  await settled(page,'globe')
  const marker='#atlas-labels .atlas-pin:not([data-place=heart]):visible'
  const castle=page.locator(marker).first()
  const title=await castle.getAttribute('title')
  if(touch)await castle.tap()
  else await castle.click()
  await page.waitForSelector('#castle-info')
  await settled(page,'terrain')
  const selected=await page.innerText('#castle-info')
  assert.ok(title&&selected.toLowerCase().includes(title.toLowerCase()))
  await page.waitForSelector('#board canvas[data-motion=true]')
  await page.waitForTimeout(250)
  await capture(page,name+'-inspect')
  await checkClouds(page,name)
  await act('#castle-info [data-do=duel]')
  await page.waitForSelector('[data-duel-start]')
  await act('[data-duel-start]')
  await act('.sb-exit')
  await act('.sb-forfeit')
  await page.waitForSelector('#battle',{state:'hidden'})
  await settled(page,'terrain')
  assert.equal(await page.innerText('#castle-info'),selected)
  await act('#castle-info [data-close]')
  await page.emulateMedia({reducedMotion:'reduce'})
  await act('[data-camera=all]')
  await settled(page,'globe')
  assert.equal(await page.locator('#board canvas').getAttribute('data-motion'),'false')
  await geometry(page)
  console.log('PASS',name,'globe, stages, zoom,',frames.length,'lit frames, castle, duel and return')
}

let browser
try{
  await server.listen()
  const url=server.resolvedUrls.local[0]
  browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-gpu']})
  for(const [name,width,height] of profiles){
    const touch=name!=='pc'
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:touch?3:1,hasTouch:touch,isMobile:touch})
    page.setDefaultTimeout(15000)
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
    await page.route('**/*',r=>{
      if(r.request().url().startsWith(url)&&r.request().method()==='GET')return r.continue()
      errors.push('Unexpected network request')
      return r.abort()
    })
    try{
      await page.goto(url)
      await check(page,name,touch)
      assert.deepEqual(errors,[])
    }catch(err){
      console.error(errors)
      await capture(page,name+'-error')
      throw err
    }finally{await page.close()}
  }
}finally{
  await browser?.close()
  await server.close()
}
