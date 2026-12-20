// Standalone castle screen. No world process, account or remote service required.
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
const server=await createServer({
  configFile:false,envDir:false,cacheDir:'test-results/castle-vite',logLevel:'error',
  server:{host:'127.0.0.1',port:4197,hmr:false,watch:null},optimizeDeps:{include:['lucide']},
})
const errors=[]
mkdirSync('test-results/castle',{recursive:true})
async function setup(page) {
  page.setDefaultTimeout(7500)
  page.on('pageerror',e=>errors.push(String(e)))
  await page.route('**/castle-test',route=>route.fulfill({contentType:'text/html',body:`
    <!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
    <div id="ks-castle"></div>
    <script type="module">
      import '/src/style.css'
      import {mountCastle} from '/src/season/castle.ts'
      import '/src/season/season.css'
      import {manage,newPlayer,newDay} from '/src/season/economy.ts'
      import {mockDefense,defaultSlots,validateSlots} from '/src/season/metrics.ts'
      const types={D7:'forest',E6:'mountain',F7:'plain'}
      const props={player:newPlayer(Object.keys(types),Object.values(types),0),types,
        daily:newDay(),defense:mockDefense(1,20000),nextSlots:defaultSlots,epoch:20000,tab:'',
        send:async cmd=>{
          if(cmd.action==='pve') window.started=true
          else if(cmd.action==='defense') props.nextSlots=validateSlots(cmd.slots)
          else manage(props.player,props.daily,cmd,types)
          render()
        },close:()=>window.back=true}
      const render=()=>mountCastle(document.querySelector('#ks-castle'),props)
      window.props=props
      window.fund=()=>{props.player.wallet.fill(10000); render()}
      render()
    </script></html>`}))
  await page.goto(server.resolvedUrls.local[0]+'castle-test')
  await page.waitForSelector('.ct-shell')
  await page.evaluate(()=>document.fonts.ready)
}
async function check(page,name,capture=true) {
  const overflow=await page.locator('.ct-frame, .ct-wallet>button, .ct-slot, .ct-product, .ct-metric, .ct-compare, .ct-skill-main, .ct-body, .ct-row, .ct-grow, .ct-tabs button, .ct-side, .ct-heading, .ct-head')
    .evaluateAll(nodes=>nodes.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>[n.className,n.scrollWidth,n.clientWidth,n.innerText]))
  assert.deepEqual(overflow,[],name+' overflow '+JSON.stringify(overflow))
  assert.equal(await page.innerText('.ct-error'),'')
  if (capture) await page.screenshot({path:'test-results/castle/'+name+'.png'})
}
const tab=(p,id)=>p.click('.ct-tabs [data-tab="'+id+'"]')
async function exercise(width,height,phone) {
  const page=await browser.newPage({viewport:{width,height},isMobile:phone,hasTouch:phone})
  await setup(page)
  const click=selector=>phone?page.tap(selector):page.click(selector)
  await check(page,width+'-lands')
  await click('[data-resource="5"]')
  assert.match(await page.innerText('.ct-income'),/shrine/i)
  assert.match(await page.innerText('.ct-income'),/ruins/i)
  assert.match(await page.innerText('.ct-income'),/no passive income/i)
  await click('[data-resource="2"]')
  assert.match(await page.innerText('.ct-income'),/E6/)
  assert.match(await page.innerText('[data-credit]'),/1h 12m/)
  await click('[data-down="0"]')
  assert.deepEqual(await page.evaluate(()=>props.player.order),['E6','D7','F7'])
  await tab(page,'hero')
  await check(page,width+'-hero')
  assert.match(await page.innerText('[data-stat="stamina"]'),/120.*135/s)
  assert.match(await page.innerText('[data-stat="spell"]'),/Need 3 crystal/)
  await click('[data-stat="spell"] [data-resource]')
  await click('[data-use="5"]')
  await click('[data-upgrade="damage"]')
  await click('[data-upgrade="stamina"]')
  assert.equal(await page.evaluate(()=>props.player.wallet[0]),0)
  await click('[data-less="damage"]')
  assert.equal(await page.evaluate(()=>props.player.active.damage),0)
  await click('[data-more="damage"]')
  assert.equal(await page.evaluate(()=>props.player.active.damage),1)
  await check(page,width+'-equipped')
  await tab(page,'alchemy')
  await click('[data-craft="health"]')
  await click('[data-pack="health"]')
  assert.deepEqual(await page.evaluate(()=>props.player.items),['health'])
  await check(page,width+'-potions')
  await click('[data-unpack="0"]')
  assert.deepEqual(await page.evaluate(()=>props.player.items),[])
  await page.evaluate(()=>fund())
  await click('[data-bag-link]')
  await click('[data-upgrade="capacity"]')
  assert.equal(await page.evaluate(()=>props.player.active.capacity),1)
  await page.evaluate(()=>fund())
  await tab(page,'market')
  await check(page,width+'-market')
  await click('[data-product="2"]')
  assert.match(await page.innerText('.ct-exchange'),/75 gold.*10 iron/s)
  assert.match(await page.innerText('.ct-market .ct-side'),/10,000 → 9,925/)
  await click('[data-trade="buy-iron"]')
  await click('[data-direction="sell"]')
  assert.match(await page.innerText('.ct-exchange'),/10 iron.*25 gold/s)
  await click('[data-trade="sell-iron"]')
  assert.equal(await page.evaluate(()=>props.player.wallet[0]),9950)
  await click('[data-product="1"]')
  await click('[data-direction="buy"]')
  assert(await page.isDisabled('[data-trade="buy-wood"]'))
  await tab(page,'defense')
  await check(page,width+'-defense')
  await click('[data-metric="likes"]')
  await click('[data-metric="reposts"]')
  assert.equal(await page.locator('.ct-different').count(),2)
  assert.equal(await page.locator('.ct-slot').count(),3)
  await click('[data-revert]')
  assert.equal(await page.locator('.ct-different').count(),0)
  await click('[data-metric="likes"]')
  await click('[data-metric="reposts"]')
  await click('[data-save-defense]')
  assert.deepEqual(await page.evaluate(()=>props.nextSlots),['views','reposts','replies'])
  assert.deepEqual(await page.evaluate(()=>props.defense.slots),['views','likes','replies'])
  await tab(page,'pve')
  await check(page,width+'-pve')
  await click('[data-pve]')
  assert(await page.evaluate(()=>window.started))
  await tab(page,'hero')
  for (const key of ['crit','spell','move','speed','capacity','armor','armor','armor']) {
    await click('[data-upgrade="'+key+'"]')
    await check(page,width+'-skill-'+key,false)
  }
  for (const [w,h] of (phone?[[320,568],[375,812],[568,320],[844,390]]:[[768,1024],[965,680],[1100,720]])) {
    await page.setViewportSize({width:w,height:h})
    for (const id of ['lands','hero','market','alchemy','pve','defense']) {
      await tab(page,id)
      await check(page,w+'-'+id,id==='hero')
    }
  }
  if (phone) await click('.ct-head [data-close]')
  else {
    await page.focus('.ct-head [data-close]')
    await page.keyboard.press('Escape')
  }
  assert(await page.evaluate(()=>window.back))
  await page.close()
}
try {
  await server.listen()
  await exercise(390,844,true)
  await exercise(1366,850,false)
  assert.deepEqual(errors,[])
  console.log('Castle controls, phone touch and desktop layouts passed.')
} finally {
  await server.close()
  await browser.close()
}
