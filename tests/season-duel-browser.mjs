// Run against npm run season:local. Only the normal local practice path is used.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {drive,observeArena} from './season-driver.mjs'

const url=process.env.SEASON_ORIGIN||'http://127.0.0.1:4188'
const dir='test-results/stag/duel'
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader']})
async function run(touch){
  const name=touch?'phone':'desktop'
  const p=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:900},hasTouch:touch,isMobile:touch})
  const shot=label=>p.screenshot({path:dir+'/'+name+'-'+label+'.png'})
  const act=selector=>p.locator(selector+':visible').first()[touch?'tap':'click']()
  const errors=[],actions=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/season'))actions.push(r.postDataJSON().action)})
  p.setDefaultTimeout(15000)
  await observeArena(p)
  async function layout(){
    const overlaps=await p.evaluate(()=>{
      const all=[...document.querySelectorAll('.sb-console button,.sb-stick,.sb-hud>*,.sb-warning,[data-duel-start]')]
        .map(el=>[el.dataset.skill||el.className||el.innerText,el.getBoundingClientRect()]).filter(([,r])=>r.width)
      const list=[]
      for(const [i,[name,r]] of all.entries()){
        if(r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1)list.push(name+' clipped')
        for(const [other,s] of all.slice(i+1))if(Math.min(r.bottom,s.bottom)>Math.max(r.top,s.top)&&Math.min(r.right,s.right)>Math.max(r.left,s.left))list.push(name+' with '+other)
      }
      return list
    })
    assert.deepEqual(overlaps,[],name+' '+JSON.stringify(p.viewportSize()))
  }
  try{
    await p.goto(url+'/?season&drill=duel')
    await p.waitForSelector('canvas[data-renderer=three]')
    await p.waitForSelector('[data-duel-start]')
    await p.waitForTimeout(330)
    const s=await p.evaluate(()=>window.readArena())
    assert.equal(s.ticks,0)
    assert.deepEqual(s.foes.map(e=>e.role),['king','shield'])
    await shot('start')
    await layout()
    await act('[data-duel-start]')
    await p.waitForFunction(()=>window.readArena()?.foes[0].windup?.kind==='charge')
    await layout()
    await shot('charge')
    await act('.sb-settings')
    const paused=await p.evaluate(()=>window.readArena().ticks)
    await p.waitForTimeout(280)
    assert.equal(await p.evaluate(()=>window.readArena().ticks),paused)
    await act('[data-retry]')
    await p.waitForFunction(()=>window.readArena?.()?.ticks<45)
    if(process.argv.includes('--win')){
      await drive(p,touch)
      await p.waitForSelector('[data-do=practice-exit]')
      const text=await p.locator('#ks-screen').innerText()
      console.log(name,text)
      await shot('result')
      assert.match(text,/Victory/)
      await act('[data-do=practice]')
      await p.waitForFunction(()=>window.readArena?.()?.ticks<45)
    }
    if(touch){
      for(const [width,height] of [[320,568],[375,667],[568,320],[844,390],[912,412],[390,844]]){
        await p.setViewportSize({width,height})
        await p.waitForTimeout(160)
        await shot('arena-'+width)
        await layout()
      }
    }
    await act('.sb-exit')
    await act('.sb-forfeit')
    await p.waitForSelector('#ks-shell:visible')
    if(touch)await act('#ks-brief [data-do=toggle]')
    await shot('map')
    await act('[data-do=duel]')
    await p.waitForSelector('[data-duel-start]')
    assert(actions.every(v=>v==='join'||v==='view'))
    assert.deepEqual(errors,[])
    console.log('PASS',name,'start gate, charging, pause, retry, layout, map re-entry, no campaign writes')
  }catch(e){
    await shot('failure')
    console.log(errors,actions,(await p.locator('body').innerText()).slice(-330))
    throw e
  }finally{await p.close()}
}
try{
  if(!process.argv.includes('--mobile'))await run(false)
  if(!process.argv.includes('--desktop'))await run(true)
}finally{await browser.close()}
