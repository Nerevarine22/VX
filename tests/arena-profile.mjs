// Instrument only the isolated Vite fixture. No shipping hooks or world connections.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {trainingSetup} from '../src/season/battle.ts'
import {scriptedBattle} from './season-battle-script.mjs'
import assert from 'node:assert/strict'

const label=process.argv[2]||'after',dir='test-results/arena/'+label
mkdirSync(dir,{recursive:true})
const guardCount=Number(process.env.DUEL_GUARDS||1)
assert.ok([1,3,6].includes(guardCount))
const frames=scriptedBattle(trainingSetup('duel',guardCount)).flatMap(([n,...f])=>Array(n).fill([1,...f]))
const server=await createServer({configFile:false,envDir:false,cacheDir:'test-results/profile-vite',logLevel:'error',
  server:{hmr:false,host:'127.0.0.1',port:5294,watch:null},optimizeDeps:{include:['three','lucide']},
  plugins:[{name:'arena-metrics',enforce:'pre',transform(code,file){
    if(file.endsWith('/live/scene.ts'))return code.replace('renderer.autoClear=false',`
      renderer.info.autoReset=false
      const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
      const pending=[]
      window.device=debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
      window.stats=()=>({...renderer.info.memory,programs:renderer.info.programs.length})
      renderer.autoClear=false`).replace('light.update(s,reduced)',`
      renderer.info.reset()
      const startTime=performance.now()
      if(timer&&gl.getParameter(timer.GPU_DISJOINT_EXT))while(pending.length)gl.deleteQuery(pending.shift()[0])
      while(pending.length&&gl.getQueryParameter(pending[0][0],gl.QUERY_RESULT_AVAILABLE)){
        const [q,row]=pending.shift()
        row.gpu=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6
        gl.deleteQuery(q)
      }
      const query=timer&&gl.createQuery()
      if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query)
      light.update(s,reduced)`).replace('previous?.dispose()',`
      previous?.dispose()
      const info=renderer.info.render
      const row={cpu:performance.now()-startTime,calls:info.calls,triangles:info.triangles,width}
      if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);pending.push([query,row])}
      window.sample=row`).replace('renderer.dispose()', 'while(pending.length)gl.deleteQuery(pending.shift()[0]); renderer.dispose()')
    if(file.endsWith('/season/battleView.ts'))return code.replace('advance(controls.frame())','advance(window.trace[s.ticks]??controls.frame())')
      .replace('const alpha=sync()',`
        const t0=performance.now()
        const alpha=sync()
        if(targets && s.ticks>=window.nextBurst){
          window.nextBurst=s.ticks+16
          for(const e of s.foes)s.effect?.({kind:e.id===0?'critical':'hit',stage:3,target:e.id,x:e.x,y:e.y,amount:12,heavy:true})
        }
      `).replace('display.paint(aim)','display.paint(aim);if(window.sample){window.sample.loop=performance.now()-t0;window.sample.tick=s.ticks}')
  }}]})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader','--enable-webgl-developer-extensions']})
const results=[]
async function run(touch,preset){
  const name=(touch?'phone':'desktop')+'-'+preset
  const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:900},reducedMotion:process.env.ARENA_REDUCED==='1'?'reduce':'no-preference',deviceScaleFactor:touch?2:1,isMobile:touch,hasTouch:touch})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('Using sprite'))console.log(m.text().slice(0,250))})
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><div id="root"></div><script type="module">
    import '/src/style.css'
    import {playBattle,prepareBattle} from '/src/season/battleView.ts'
    import {trainingSetup} from '/src/season/battle.ts'
    window.start=async(stress,frames)=>{
      window.stopBattle?.()
      window.t=window.nextBurst=0
      window.trace=stress?[]:frames
      const t0=performance.now()
      await prepareBattle()
      window.stopBattle=playBattle(document.querySelector('#root'),{setup:trainingSetup(stress?'targets':'duel',${guardCount}),initial:[],practice:true,retrying:true,retry(){},defender:'Stag King',elapsed:()=>window.t,checkpoint(){},finish(){},forfeit(){}})
      return performance.now()-t0
    }
    </script>`
  await page.addInitScript(p=>{if(p!=='base')localStorage.setItem('vx.arena.quality',JSON.stringify({preset:p}))},preset)
  await page.route('**/favicon.ico',r=>r.fulfill({status:204}))
  await page.goto(server.resolvedUrls.local[0]+'src/season/stag.json')
  await page.setContent(html)
  await page.waitForFunction(()=>window.start)
  for(const stress of [false,true]){
    const load=await page.evaluate(args=>window.start(...args),[stress,frames])
    await page.waitForSelector('canvas[data-renderer=three]',{timeout:7000})
    await page.evaluate(()=>document.fonts.ready)
    const at=async ms=>page.evaluate(async ms=>{
      window.t=ms/1000
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    },ms)
    await at(0)
    if(process.env.ARENA_CLIP==='1'){
      const path=dir+'/'+name
      mkdirSync(path,{recursive:true})
      for(let i=0;i<Number(process.env.ARENA_FRAMES||192);i++){
        await at(Math.round(i*1000/30))
        await page.screenshot({path:path+'/'+String(i).padStart(3,'0')+'.jpg',type:'jpeg',quality:96,scale:'css'})
      }
      assert.deepEqual(errors,[])
      await page.evaluate(()=>window.stopBattle())
      await page.close()
      return
    }
    const shot=key=>page.screenshot({path:dir+'/'+name+'-'+key+'.png',scale:'css'})
    if(!stress)await shot('idle')
    const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]))
    const before=await metrics()
    const data=await page.evaluate(async stress=>{
      const rows=[],n=stress?150:300
      let last=0
      for(let i=0;i<n+10;i++){
        window.t=(i+1)/60
        const stamp=await new Promise(requestAnimationFrame)
        if(i>=20&&i<n){window.sample.dt=stamp-last;rows.push(window.sample)}
        last=stamp
      }
      return {rows,renderer:window.device,resources:window.stats()}
    },stress)
    const after=await metrics()
    const pct=(key,q=.5)=>{
      const a=data.rows.map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b)
      return a.length?+a[Math.floor(a.length*q)].toFixed(3):null
    }
    const ms=data.rows.reduce((t,r)=>t+r.dt,0)/data.rows.length
    const row={name,stress,load:Math.round(load),fps:+(1000/ms).toFixed(1),median:pct('dt'),p95:pct('dt',.95),loop:pct('loop'),submit:pct('cpu'),gpu:pct('gpu'),gpuSamples:data.rows.filter(r=>r.gpu!=null).length,calls:pct('calls'),triangles:pct('triangles'),width:pct('width'),heapMB:Math.round(after.JSHeapUsedSize/1048576),mainMs:+((after.TaskDuration-before.TaskDuration)*1000/(data.rows.length+30)).toFixed(2),...data.resources,renderer:data.renderer}
    console.log(JSON.stringify(row))
    results.push(row)
    writeFileSync(dir+'/'+name+(stress?'-stress':'')+'.json',JSON.stringify(data))
    if(stress)await shot('stress')
    else{
      await page.evaluate(args=>window.start(...args),[false,frames])
      await page.waitForSelector('canvas[data-renderer=three]')
      const captures=[
        [560,'charge'],[620,'heavy'],[1100,'lock'],[1480,'dash'],[1520,'first'],[1850,'wall'],
        [1940,'second'],[2290,'glide'],[2300,'contact'],[2580,'trample'],[3100,'crash'],
        [3590,'counter'],[4240,'blade'],[5060,'finisher'],[5460,'parry'],[5600,'riposte'],[8080,'slam'],[8170,'debris']
      ]
      let previous=0
      for(const [ms,key] of captures){
        // Keep a short consecutive history for the hilt and edge trails.
        for(let t=ms-132;t<ms;t+=22)if(t>previous)await at(t)
        await at(ms);await shot(key)
        previous=ms
      }
    }
    await page.evaluate(()=>window.stopBattle())
    assert.equal(await page.locator('canvas').count(),0)
    assert.deepEqual(errors,[])
  }
  await page.close()
  writeFileSync(dir+'/summary.json',JSON.stringify(results,null,2))
}
try{
  await server.listen()
  for(const p of process.argv.slice(3).length?process.argv.slice(3):['low','medium','high']){
    for(const touch of process.env.ARENA_CLIP==='1'?[false]:[false,true])await run(touch,p)
  }
}finally{await browser.close();await server.close()}
