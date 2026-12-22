// Check the production app without a Worker or injected game hooks.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'
import {preview} from 'vite'

const server=await preview({configFile:false,envDir:false,preview:{host:'127.0.0.1',port:5191}})
let browser
try{
  browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--enable-unsafe-swiftshader']})
  const page=await browser.newPage()
  const errors=[],writes=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('request',request=>{if(request.method()!=='GET')writes.push(request.url())})
  const home=server.resolvedUrls.local[0]
  // Keep the static route check isolated if dist was built with a world URL.
  await page.routeWebSocket('**/*',socket=>socket.close())
  for(const query of ['','?world','?raids','?practice','?season']){
    await page.goto(home+query)
    // Local banners now stay hidden until the camera enters the 3D frontier.
    await page.waitForSelector('#board.atlas-mode .atlas-pin:visible, #board[data-renderer=svg] .capital:visible')
    assert.equal(page.url(),home)
    assert.equal(await page.locator('[data-do=duel]').count(),1)
    assert.equal(await page.locator('#battle').isVisible(),false)
  }
  for(const query of ['?raids=&drill=duel','?raids&drill=full','?season&drill=quick','?drill=targets']){
    await page.goto(home+query)
    await page.waitForSelector('[data-duel-start]')
    assert.equal(page.url(),home+'?raids&drill=duel')
    assert.equal(await page.locator('#sb-sp').textContent(),'120 / 120')
    for(const [skill,cost] of Object.entries({light:'Free',heavy:'20',dodge:'16',block:'10',sprint:'8/s'})){
      assert.equal(await page.locator('[data-skill='+skill+'] small').textContent(),cost)
    }
    assert.equal(await page.locator('[data-skill=dodge] span').textContent(),'Dash')
    assert.equal(await page.locator('[data-compare],[data-slot]').count(),0)
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(writes,[])
  console.log('PASS static map, old routes, one duel and matching stamina costs')
}finally{
  await browser?.close()
  await server.close()
}
