// Exercise the real render loop with a controlled server clock. Replay every
// client result in Node without sending commands to any shared world.
import { chromium } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { hero } from '../src/season/economy.ts'
import { mockDefense } from '../src/season/metrics.ts'
import {scriptedBattle} from "./season-battle-script.mjs"
import { createBattle,raidSetup,tick,trainingSetup,verifyBattle } from '../src/season/battle.ts'

const dir='test-results/season-battle/'
mkdirSync(dir,{recursive:true})
const setup=raidSetup('raid',{
  hero:hero({capacity:3,spell:1}), enemy:mockDefense(2,7).enemy,
  items:['health','energy','poison','phoenix'], pve:false, seed:1234,
})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader']})
const app=await createServer({
  configFile:false,envDir:false,cacheDir:dir+'vite',logLevel:'error',
  server:{hmr:false,host:'127.0.0.1',port:5279,watch:null},optimizeDeps:{include:['three','lucide']},
})
const errors=[]
async function run(touch){
  const page=await browser.newPage({
    viewport:touch?{width:390,height:844}:{width:1440,height:900},
    hasTouch:touch,isMobile:touch,deviceScaleFactor:1,
  })
  page.on('pageerror',e=>errors.push(e))
  await page.route('**/battle-test',route=>route.fulfill({contentType:'text/html',body:`
    <!doctype html>
    <meta charset="utf-8"><link rel="icon" href="data:,">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <div id="root"></div>
    <script type="module">
      import '/src/style.css'
      import {playBattle,prepareBattle} from '/src/season/battleView.ts'
      import {verifyBattle} from '/src/season/battle.ts'
      let cleanup=()=>{}
      window.begin=async(initial=[],offset=0,setup=${JSON.stringify(setup)},practice=false)=>{
        cleanup()
        await prepareBattle()
        window.trace=[]
        window.historyLog=[]
        window.end=null
        window.t=offset
        function record(f) {
          window.trace=structuredClone(f)
          window.historyLog.push(window.trace)
        }
        cleanup=playBattle(document.getElementById('root'),{setup,initial,practice,retry:()=>window.begin([],0,setup,true),defender:'Training',elapsed:()=>window.t,checkpoint:record,
          finish(f){record(f);window.end=verifyBattle(setup,f)},forfeit(){window.end='quit'}})
      }
      await window.begin()
    </script>`}))
  await page.goto(app.resolvedUrls.local[0]+'battle-test')
  await page.locator('canvas[data-renderer=three]').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const shot=async name=>{
    await page.waitForTimeout(250)
    const overlaps=await page.evaluate(()=>{
      const controls=Array.from(document.querySelectorAll('.sb-console button,.sb-stick,.sb-exit,.sb-settings,.sb-bars,.sb-enemy,.sb-clock'))
        .map(el=>[el.dataset.skill||el.dataset.item||el.className,el.getBoundingClientRect()]).filter(([,r])=>r.width)
      return controls.flatMap(([k,r],i)=>controls.slice(i+1).flatMap(([h,p])=>
        Math.min(r.right,p.right)-Math.max(r.left,p.left)>0 && Math.min(r.bottom,p.bottom)-Math.max(r.top,p.top)>0?[[k,h]]:[]))
    })
    assert.deepEqual(overlaps,[],name+' controls must not overlap')
    await page.screenshot({path:dir+name+'.png'})
  }
  const frame=async t=>page.evaluate(async t=>{
    window.t=t
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
  },t)

  const start=async(mode,frames=[],time=0,practice=true)=>{
    await page.evaluate(([setup,f,t,p])=>window.begin(f,t,setup,p),[trainingSetup(mode),frames,time,practice])
    await page.waitForSelector('canvas[data-renderer=three]')
    await frame(time)
  }
  const prefix=touch?'mobile':'desktop'
  await shot(touch?'phone-bag':'desktop-bag')
  if(touch){
    for(const [width,height] of [[320,568],[375,667],[568,320],[844,390],[912,412],[390,844]]){
      await page.setViewportSize({width,height})
      await shot('phone-'+width)
    }
  }
  assert.equal(await page.locator('[data-duel-start]').count(),0)
  await frame(4.5)
  const shield=page.locator('[data-skill=block]')
  assert.equal(await shield.locator('span').innerText(),'Bash')
  const press=async(key,selector)=>touch?page.tap(selector):page.keyboard.press(key)
  await press('j','[data-stick=cast]')
  await frame(4.66)
  await press('j','[data-stick=cast]')
  await frame(4.70)
  await press('q','[data-skill=block]')
  await frame(4.76)
  await shot(prefix+'-raid-bash')
  assert.match(await page.locator('.sb-feedback').innerText(),/Bash.*0\.6s/)
  await press('1','[data-slot="1"]')
  await frame(5.07)
  await press('j','[data-stick=cast]')
  await frame(5.52)
  await press('e','[data-skill=spell]')
  await frame(6.37)
  await shot(prefix+'-casting')
  await frame(6.59)
  await shot(prefix+'-spell')
  await frame(8.1)
  const raidLog=await page.evaluate(()=>window.trace)
  const state=createBattle(setup),hits=[]
  state.effect=e=>{if(e.kind==='strike'||e.kind==='spell')hits.push(e.stage??e.kind)}
  for(const f of raidLog)for(let i=0;i<f[0];i++)tick(state,f)
  assert.deepEqual(hits,[1,2,3,'spell'])
  assert.equal(state.stats.bashes,1)
  assert.deepEqual(state.stats.used,['health'])
  assert.equal(state.bag[0],null)
  if(!touch){
    const fixture=trainingSetup('parry')
    await page.evaluate(g=>window.begin([],0,g,true),fixture)
    await frame(0)
    await page.mouse.move(1140,440)
    await page.keyboard.down('w')
    await frame(.14)
    await page.keyboard.down('d')
    await frame(.19)
    await page.keyboard.up('w')
    await frame(.22)
    await page.mouse.click(720,280)
    await page.mouse.move(1120,440)
    await frame(.27)
    await page.keyboard.up('d')
    await frame(.43)
    await page.mouse.move(310,440)
    // Queue a heavy to the right while moving left, then move the cursor
    // away before recovery ends. The queued strike must keep its bearing.
    const ready=.22+.4
    await frame(ready-.15)
    await page.keyboard.down('a')
    await frame(ready-.09)
    await page.mouse.click(1140,470,{button:'right'})
    await page.mouse.move(220,480)
    await frame(ready+.04)
    await page.keyboard.up('a')
    await frame(2.1)
    const s=createBattle(fixture),samples=[]
    for(const f of await page.evaluate(()=>window.trace))for(let i=0;i<f[0];i++){
      tick(s,f)
      samples.push({face:s.face,dir:s.action?.direction,kind:s.action?.kind,hp:s.foes[0].hp})
    }
    assert(samples[10].face.y<-.99,'W faces north despite cursor on right')
    assert(samples[17].face.x>.69&&samples[17].face.y<-.69,'W+D faces northeast')
    assert(samples[20].face.x>.99,'D faces east')
    assert(samples[23].dir.y<-.96,'left click strikes north while strafing east')
    assert(samples[42].hp<300,'strike actually connects with the king')
    assert(samples[46].face.x>.99,'idle keeps last walking direction despite hover')
    const heavy=samples[Math.round(ready*100)+1]
    assert.equal(heavy.kind,'heavy')
    assert(heavy.dir.x>.96,'right click keeps east bearing through the input buffer')
    assert(heavy.face.x<-.99,'WASD regains facing without redirecting the strike')
  }
  await start('targets')
  await frame(120.5)
  assert.equal(await page.evaluate(()=>window.end),null)
  assert.equal(await page.locator('.sb-clock strong').textContent(),'∞')
  await shot(prefix+'-targets')
  if(touch)await page.tap('[data-stick=cast]')
  else{
    // Cross the king and click the upper body below us. Interpreting this
    // click as ground coordinates would point away from the king.
    await page.keyboard.down('w')
    await frame(120.96)
    await page.keyboard.press('Space')
    await frame(121.36)
    await page.keyboard.up('w')
    await frame(121.52)
    const r=await page.locator('canvas[data-renderer=three]').boundingBox()
    await page.mouse.click(r.x+r.width/2,r.y+r.height*(538-82)/1024)
  }
  await frame(121.75)
  assert.equal(await page.locator('.sb-enemy div b').textContent(),'295.1 / 300')
  assert.deepEqual(await page.evaluate(()=>window.historyLog),[])
  await start('parry')
  await frame(1.01)
  await shot(prefix+'-parry-1')
  if(touch)await page.tap('[data-skill=block]')
  else await page.keyboard.press('q')
  await frame(1.2)
  await shot(prefix+'-parry-2')
  assert.equal(await page.locator('[data-skill=heavy].sb-riposte').count(),1)
  assert.match(await page.locator('.sb-feedback').innerText(),/Counter earned/)
  if(touch)await page.tap('[data-skill=heavy]')
  else await page.mouse.click(720,310,{button:'right'})
  await frame(1.42)
  assert.equal(await page.locator('.sb-riposte').count(),0)
  await shot(prefix+'-parry-3')
  await frame(2.1)
  const trace=await page.evaluate(()=>window.trace)
  const parry=verifyBattle(trainingSetup('parry'),trace)
  assert.equal(parry.stats.parries,1);assert.equal(parry.stats.counters,1)
  await start('charge')
  const warning=page.locator('.sb-warning')
  await frame(1.11)
  assert.equal(await warning.getAttribute('data-state'),'track')
  assert.equal(await warning.locator('b').textContent(),'0.01s')
  await frame(1.15)
  assert.equal(await warning.getAttribute('data-state'),'escape')
  assert.equal(await page.locator('[data-skill=dodge].sb-evade').count(),1)
  assert.equal(await warning.locator('b').textContent(),'')
  await shot(prefix+'-charge-1')
  await page.locator('.sb-settings').click()
  await page.locator('[data-option=hints]').click()
  await frame(1.15)
  assert(await warning.isHidden())
  assert.equal(await page.locator('.sb-evade').count(),0)
  await page.locator('[data-option=hints]').click()
  await page.locator('.sb-settings').click()
  const session=await page.context().newCDPSession(page)
  if(touch){
    const r=await page.locator('[data-stick=move]').boundingBox()
    const d=await page.locator('[data-skill=dodge]').boundingBox()
    const stick={id:1,x:r.x+r.width/2,y:r.y+r.height/2}
    const dispatch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints})
    await dispatch('Start',stick)
    stick.x+=44
    await dispatch('Move',stick)
    await dispatch('Start',stick,{id:2,x:d.x+d.width/2,y:d.y+d.height/2})
    await frame(1.17)
    await dispatch('End')
  }else{
    await page.keyboard.down('d');await page.keyboard.press('Space')
    await frame(1.17)
    await page.keyboard.up('d')
  }
  await frame(1.67)
  assert.equal(await warning.getAttribute('data-state'),'clear')
  assert.equal(await page.locator('.sb-evade').count(),0)
  await shot(prefix+'-charge-2')
  await frame(2)
  assert.equal(await warning.getAttribute('data-state'),'counter')
  await shot(prefix+'-charge-3')
  await frame(2.1)
  const charge=verifyBattle(trainingSetup('charge'),await page.evaluate(()=>window.trace))
  assert.equal(charge.stats.trampled,1)
  assert.equal(charge.hp,100)
  await start('parry',trace,6,false)
  await frame(6.1)
  assert.equal(await page.locator('[data-option=tempo]').count(),0)
  assert.equal(await page.locator('.sb-clock strong').textContent(),'01:54')
  await start('duel')
  await page.locator('[data-duel-start]').click()
  await shot(prefix+'-duel')
  await page.locator('.sb-settings').click()
  for(const option of ['sound','reduced','hints','numbers','zones','tempo'])await page.locator('[data-option='+option+']').click()
  await shot(prefix+'-settings')
  await page.locator('.sb-settings').click()
  await frame(4)
  const slowed=await page.evaluate(()=>window.trace.reduce((t,f)=>t+f[0],0))
  assert.equal(slowed,260)
  await frame(190)
  assert.equal((await page.evaluate(()=>window.end)).outcome,'loss')
  const full=trainingSetup('duel'),win=scriptedBattle(full)
  const verified=verifyBattle(full,win)
  const startAt=win.slice(0,-1).reduce((t,f)=>t+f[0],0)/100
  await start('duel',win.slice(0,-1),startAt,false)
  await frame(120)
  assert.deepEqual(await page.evaluate(()=>window.end),verified)
  await start('charge')
  await page.locator('.sb-live').evaluate(el=>el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  await page.locator('canvas[data-renderer=canvas]').waitFor()
  // The earlier settings test enabled reduced effects, hid hints and slowed practice.
  await page.locator('.sb-settings').click()
  for(const option of ['hints','tempo'])await page.locator('[data-option='+option+']').click()
  await page.locator('.sb-settings').click()
  await frame(1.15)
  assert.equal(await warning.getAttribute('data-state'),'escape')
  await shot(prefix+'-fallback')
  await page.locator('.sb-exit').click()
  await page.locator('.sb-forfeit').click()
  assert.equal(await page.evaluate(()=>window.end),'quit')
  await page.close()
  console.log('PASS',prefix,'controls, parry, counter, dodge, trample, loss, victory from checkpoint, fallback and forfeit')
}
try{
  await app.listen()
  await run(false)
  await run(true)
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
  await app.close()
}
