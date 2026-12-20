// The browser driver observes a copy of the projected encounter in the local
// Vite test page. All commands go through the real keyboard / mouse / touch UI.
// No test hooks are shipped in the production client.
import {playFrame} from './season-battle-script.mjs'
import {buttons} from '../src/season/battle.ts'
export async function observeArena(page) {
  await page.route('**/src/season/battleInputs.ts*',async route=>{
    const response=await route.fetch()
    const code=await response.text()
    const instrument=code.replace(/function battleControls\([^)]*\)\s*\{/,m=>m+`
      window.readArena=()=>{
        if(signal.aborted)return null
        const {player,stamina,foes,ticks,attackReady,action,held}=s
        const {x,y,width,height}=scene.canvas.getBoundingClientRect()
        return {player,stamina,foes,ticks,attackReady,action,held,x,y,width,height}
      }
    `)
    if(code===instrument)throw Error('Missing battle controls')
    await route.fulfill({response,body:instrument})
  })
}
export async function drive(page,touch=false){
  const session=await page.context().newCDPSession(page)
  await page.waitForFunction(()=>window.readArena?.())
  const held=new Set()
  const key=async(code,on)=>{
    if(on&&!held.has(code)){held.add(code);await page.keyboard.down(code)}
    else if(!on&&held.delete(code))await page.keyboard.up(code)
  }
  async function center(selector,id){
    const r=await page.locator(selector).boundingBox()
    return {x:r.x+r.width/2,y:r.y+r.height/2,id}
  }
  const stick=touch?await center('[data-stick=move]',1):null
  const pad={}
  if(touch)for(const name of ['light','heavy','dodge','block']){
    pad[buttons[name]]=await center(name==='light'?'[data-stick=cast]':'[data-skill='+name+']',3)
  }
  const send=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints})
  let moving=false
  let last=0,pressed=0
  for(let i=0;i<2500;i++){
    const s=await page.evaluate(()=>window.readArena?.())
    if(!s||s.foes.every(e=>!e.hp))break
    const [,mx,my,ax,ay,b]=playFrame(s)
    const x=Math.min(page.viewportSize().width-2,Math.max(2,s.x+s.width*(768+50*(s.player.x+ax*.014))/1536))
    const y=Math.min(page.viewportSize().height-2,Math.max(2,s.y+s.height*(538+40*(s.player.y+ay*.014))/1024))
    const tap=b&&(!(b===pressed)||s.ticks-last>25)
    if(touch){
      const move={x:stick.x+mx*.35,y:stick.y+my*.35,id:1}
      if(tap){
        if(moving)await send('End',[])
        moving=false
        if(b===buttons.light){
          const p=pad[b]
          await page.touchscreen.tap(p.x+ax*.24,p.y+ay*.24)
        }else{
          await page.touchscreen.tap(x,y)
          await page.touchscreen.tap(pad[b].x,pad[b].y)
        }
      }else if(mx||my){
        if(!moving){await send('Start',[stick]);moving=true}
        await send('Move',[move])
      }else if(moving){
        await send('End',[]);moving=false
      }
    }else{
      // Turn toward the tell to guard. Attack clicks can aim across a strafe.
      const [dx,dy]=b===buttons.block?[ax,ay]:[mx,my]
      await key('a',dx<-38);await key('d',dx>38);await key('w',dy<-38);await key('s',dy>38)
      if(tap){
        if(b===buttons.light||b===buttons.heavy)await page.mouse.click(x,y,{button:b===buttons.light?'left':'right'})
        else await page.keyboard.press(b===buttons.dodge?'Space':'q')
      }
    }
    if(tap){last=s.ticks;pressed=b}
    await page.waitForTimeout(31)
  }
  if(touch&&moving)await send('End',[])
  for(const code of held)await page.keyboard.up(code)
}
