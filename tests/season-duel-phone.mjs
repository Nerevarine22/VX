// With npm run duel:phone running, pass its printed origin as the argument.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
const origin=new URL(process.argv[2]).origin
const dir='test-results/stag/duel'
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2})
  const shot=name=>p.screenshot({path:dir+'/lan-'+name+'.png'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  p.on('request',r=>{
    if(r.method()!=='GET'||new URL(r.url()).origin!==origin)errors.push(r.url())
  })
  try{
    await p.goto(origin)
    await p.waitForSelector('canvas[data-renderer=three]',{timeout:12000})
    await p.waitForTimeout(300)
    await shot('ready')
    await p.locator('[data-duel-start]').tap()
    await p.waitForFunction(()=>document.querySelector('.sb-warning')?.textContent.includes('Charge'))
    await shot('charge')
    await p.locator('[data-do=practice-exit]').waitFor({timeout:130000})
    const stats=await p.locator('#ks-screen').innerText()
    console.log(stats)
    assert.match(stats,/Defeat/)
    await shot('defeat')
    await p.locator('[data-do=practice]').tap()
    await p.waitForSelector('canvas[data-renderer=three]')
    await p.locator('[data-stick=cast]').tap()
    await p.locator('.sb-exit').tap()
    await p.locator('.sb-forfeit').tap()
    await p.waitForSelector('[data-duel-start]')
    await p.goto(origin+'/#targets')
    await p.waitForSelector('.sb-clock strong:text-is("∞")')
    await p.locator('[data-stick=cast]').tap()
    await p.waitForFunction(()=>document.querySelector('.sb-enemy div b').textContent.startsWith('295.1'))
    await p.locator('.sb-exit').tap()
    await p.locator('.sb-forfeit').tap()
    await p.waitForSelector('[data-duel-start]')
    assert.equal(new URL(p.url()).hash,'')
    assert.deepEqual(errors,[])
    console.log('PASS standalone phone duel, no external resources, defeat, restart, attack, targets, return')
  }catch(err){await shot('error');console.log(errors);throw err}
}finally{await browser.close()}
