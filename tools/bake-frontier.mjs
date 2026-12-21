// Render the fallback from the seed terrain. No world feed, castles, labels
// or political fills are baked in. Keep the exact SVG extent in map units.
import {createServer} from 'vite'
import {chromium} from 'playwright'
import {writeFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {worldWidth,worldHeight,PITCH} from '../src/map.ts'

const server=await createServer({configFile:false,envDir:false,cacheDir:'test-results/bake-frontier-vite',
  logLevel:'error',server:{hmr:false,watch:null,host:'127.0.0.1',port:5317},optimizeDeps:{include:['three']},
  plugins:[{name:'atlas-bake',enforce:'pre',transform(code,file){
    if(file.endsWith('/relief/scene.ts'))return code.replace(/const dpr=.*/, 'const dpr=1')
    if(file.includes('/relief/land.worker.ts'))return code.replace('self.postMessage({sites})',
      "sites=sites.filter(s=>!['round','square','stag','gull','fish'].includes(s.kind));self.postMessage({sites})")
  }}]})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
try{
  await server.listen()
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,360))})
  await page.route('**/favicon.ico',r=>r.fulfill({status:204}))
  await page.goto(server.resolvedUrls.local[0]+'src/season/stag.json')
  const data=await page.evaluate(async({width,height,pitch})=>{
    const {createScene}=await import('/src/world/relief/scene.ts')
    const tile=document.createElement('canvas'),sheet=document.createElement('canvas')
    sheet.width=Math.round(width/2);sheet.height=Math.round(height/2)
    const ctx=sheet.getContext('2d')
    const gl=tile.getContext('webgl2',{preserveDrawingBuffer:true,alpha:false,antialias:true})
    if(!gl)throw Error('Accelerated WebGL required')
    const scale=pitch/2,size={w:1280,h:960}
    const map=createScene(tile,gl,()=>{})
    map.floor.grid.value=0
    const sleep=ms=>new Promise(r=>setTimeout(r,ms))
    const pose={animate:false,seconds:0,profile:'high',sizes:[]}
    const deadline=performance.now()+60000
    for(let y=0;y<sheet.height;y+=size.h)for(let x=0;x<sheet.width;x+=size.w){
      const view={x:(x+size.w/2)/scale,z:(y+size.h/2)/scale,scale,yaw:0,tilt:.00001}
      do{
        if(performance.now()>deadline)throw Error('Terrain did not settle')
        await sleep(140)
        map.render(view,size,5,1,pose)
      }while(tile.dataset.ready!=='ready')
      ctx.drawImage(tile,x,y)
    }
    map.dispose()
    return sheet.toDataURL('image/webp',.83)
  },{width:worldWidth,height:worldHeight,pitch:PITCH})
  assert.deepEqual(errors,[])
  assert(data.startsWith('data:image/webp;base64,'))
  const bytes=Buffer.from(data.split(',')[1],'base64')
  writeFileSync('src/world/relief/art/valleys.webp',bytes)
  console.log('valleys.webp',bytes.length)
}finally{await browser.close();await server.close()}
