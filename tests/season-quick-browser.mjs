// Practice only. Uses the running local season and never opens a campaign raid.
import {chromium} from 'playwright'
import {existsSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {observeArena,drive} from './season-driver.mjs'
const dir='test-results/stag/quick/'
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader']})
const url=process.env.SEASON_ORIGIN||'http://127.0.0.1:4188'
async function run(touch,play){
  const p=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:900},hasTouch:touch,isMobile:touch})
  const cdp=await p.context().newCDPSession(p)
  const name=touch?'mobile':'desktop'
  const shot=stage=>p.screenshot({path:dir+name+'-'+stage+'.png'})
  const tap=selector=>p.locator(selector).first()[touch?'tap':'click']()
  const errors=[],actions=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/season'))actions.push(r.postDataJSON().action)})
  await observeArena(p)
  await p.goto(url+'/?season&drill=quick')
  p.setDefaultTimeout(12000)
  const wait=async quick=>{
    await p.waitForFunction(quick=>document.querySelector('#sb-sp')?.textContent.endsWith(quick?' / 120':' / 100'),quick)
    await p.waitForSelector('canvas[data-renderer=three]')
  }
  try{
    await wait(true)
    if(play){
      await drive(p,touch)
      await p.waitForSelector('[data-do=practice-exit]')
      const text=await p.locator('#ks-screen').innerText()
      console.log(name,text)
      await shot('result')
      assert.match(text,/Victory/)
      await tap('[data-do=practice]')
      await wait(true)
    }
    if(touch){
      for(const [width,height] of [[320,568],[844,390],[390,844]]){
        await p.setViewportSize({width,height})
        await p.waitForTimeout(120)
        const visible=await p.locator('.sb-enemy').evaluate(box=>{
          const r=box.getBoundingClientRect()
          return Array.from(box.querySelectorAll('span, strong, b')).every(el=>{
            const b=el.getBoundingClientRect()
            return b.right<=r.right&&b.left>=r.left
          })
        })
        assert(visible,'Boss bar clipped at '+width)
        await shot('hud-'+width)
      }
      await tap('.sb-settings')
      await tap('[data-retry]')
      await p.waitForFunction(()=>window.readArena?.()?.ticks<45)
      await wait(true)
    }
    await shot('start')
    const point=async(selector,id)=>{
      const r=await p.locator(selector).boundingBox()
      return {x:r.x+r.width/2,y:r.y+r.height/2,id}
    }
    const light=touch?await point('[data-stick=cast]',1):undefined
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[light]})
    else await p.keyboard.down('j')
    await p.waitForFunction(()=>window.readArena()?.action?.stage===2,{},{timeout:5000})
    await p.waitForTimeout(115)
    await shot('swing')
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    else await p.keyboard.up('j')
    assert.equal(await p.locator('#sb-sp').textContent(),'120 / 120')
    if(touch)await tap('[data-skill=dodge]')
    else await p.keyboard.press('Space')
    await p.waitForFunction(()=>window.readArena()?.action?.kind==='dodge')
    await shot('dodge')
    await tap('.sb-settings')
    await shot('settings')
    await tap('[data-compare]')
    await wait(false)
    assert.match(p.url(),/drill=full/)
    await tap('.sb-settings')
    await tap('[data-compare]')
    await wait(true)
    assert.match(p.url(),/drill=quick/)
    if(!touch){
      const r=await p.locator('canvas[data-renderer=three]').boundingBox()
      await p.mouse.move(r.x+r.width*.50,r.y+r.height*.345)
      await p.mouse.down()
      await p.waitForFunction(()=>window.readArena()?.action?.kind==='light')
      await p.waitForFunction(()=>window.readArena()?.ticks>70)
      await p.mouse.up()
      await p.waitForFunction(()=>window.readArena()?.held===0)
    }
    await tap('.sb-exit')
    await tap('.sb-forfeit')
    await p.waitForSelector('#ks-shell:visible')
    assert.equal(await p.locator('#ks-fight canvas').count(),0)
    if(touch)await tap('#ks-brief [data-do=toggle]')
    await shot('map')
    await tap('[data-do=quick]')
    await wait(true)
    assert(actions.every(a=>a==='view'||a==='join'))
    assert.deepEqual(errors,[])
    console.log('PASS',name,'held combo, dodge, comparison, map re-entry, no campaign writes')
  }catch(e){
    console.log(name,errors,(await p.locator('body').innerText()).slice(-350))
    await shot('error');throw e
  }finally{await p.close()}
}
try{
  await run(false,process.argv.includes('--win'))
  await run(true,process.argv.includes('--win'))
}finally{await browser.close()}
