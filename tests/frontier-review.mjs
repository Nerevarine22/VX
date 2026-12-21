// Fixed reference views of the real read-only map. Camera access is injected
// only into this local Vite fixture. No game hooks or world credentials.
import {createServer} from 'vite'
import {chromium} from 'playwright'
import {mkdirSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const root='test-results/atlas/'+(process.argv[2]||'review')
mkdirSync(root,{recursive:true})
const server=await createServer({configFile:false,envDir:false,logLevel:'error',
  cacheDir:'test-results/frontier-review-vite',server:{hmr:false,host:'127.0.0.1',port:5316,watch:null},
  optimizeDeps:{include:['three','lucide']},plugins:[{name:'map-camera',enforce:'pre',transform(code,file){
    if(file.endsWith('/relief/board.ts'))return code.replace('const names=labels(invalidate)',
      'window.visit=set;const names=labels(invalidate)').replace('profile:quality.profile,sizes','profile:window.detail||quality.profile,sizes')
  }}]})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
try{
  await server.listen()
  const errors=[]
  for(const kind of ['desktop','phone','svg']){
    const touch=kind==='phone'
    const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:900},
      deviceScaleFactor:touch?2:1,hasTouch:touch,isMobile:touch,reducedMotion:'reduce'})
    page.setDefaultTimeout(10000)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
    await page.route('**/favicon.ico',r=>r.fulfill({status:204}))
    if(kind==='svg')await page.addInitScript(()=>{
      const get=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        return type==='webgl2'?null:get.call(this,type,...args)
      }
    })
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForSelector('#board[data-renderer='+(kind==='svg'?kind:'three')+']')
    await page.evaluate(()=>document.fonts.ready)
    const shot=async name=>{
      await page.waitForTimeout(210)
      if(kind!=='svg')await page.waitForSelector('.relief canvas[data-ready=ready]')
      await page.waitForTimeout(120)
      await page.screenshot({path:root+'/'+name+'.png'})
    }
    await shot(kind)
    if(kind==='desktop'){
      for(const [name,x,z,scale,yaw,tilt] of [
        ['keep',15,15.65,251,-.24,.96],['trees',11,14,180,.32,.87],
        ['ridge',78,16,79,.24,.75],['tarn',36,26,92,-.6,.94],
        ['span',17.52,15.95,286,.14,.91],['village',14.6,16.76,280,-.12,.99],
        ['keepRound',14,12.02,247,.1,.89],['keepSquare',21.5,11.1,247,-.1,.87],
        ['gallery',20,15.48,247,.1,.91],['shore',34.13,25.8,203,.7,.82],
        ['province',18,15,30,0,.38],['low',18,15,30,0,.38]
      ]){
        await page.evaluate(v=>{window.detail=v.detail;window.visit(v)}, {x,z,scale,yaw,tilt,detail:name==='low'?'low':'high'})
        await shot(name)
        if(name==='low'||name==='province'){
          const canvas=page.locator('.relief canvas[data-ready=ready]')
          assert.equal(await canvas.getAttribute('data-quality'),name==='low'?'low':'high')
          assert.equal(await canvas.getAttribute('data-lod'),name==='low'?'regional':'local')
        }
      }
      await page.click('[data-camera=all]')
      await shot('world')
    }
    await page.close()
  }
  assert.deepEqual(errors,[])
  console.log('PASS',root)
}finally{await browser.close();await server.close()}
