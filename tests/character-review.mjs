// Inspect the production skins and shader, without changing the game camera.
import {createServer} from 'vite'
import {chromium} from 'playwright'
import {mkdirSync, existsSync} from 'node:fs'
import assert from 'node:assert/strict'

const dir='test-results/characters/'+(process.argv[2]||'review')
mkdirSync(dir,{recursive:true})
const server=await createServer({configFile:false,envDir:false,cacheDir:'test-results/character-vite',logLevel:'error',
  server:{hmr:false,host:'127.0.0.1',watch:null,port:5314},optimizeDeps:{include:['three','lucide']}})
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
try{
  await server.listen()
  const p=await browser.newPage({viewport:{width:1344,height:540}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-200))})
  await p.route('**/favicon.ico',r=>r.fulfill({status:204}))
  await p.goto(server.resolvedUrls.local[0]+'src/season/stag.json')
  const stats=await p.evaluate(async()=>{
    document.body.innerHTML='<canvas></canvas>'
    document.body.style.cssText='margin:0;background:#202933'
    const {createCombat}=await import('/src/raid/combat.ts')
    const {open}=await import('/src/raid/live/scene.ts')
    const s=createCombat('Standard',{room:2,hp:100,seconds:0,kills:0})
    const pose=gear=>({gear,duel:true,wind:0,block:false,tip:{x:0,y:0},crown:{x:0,y:0}})
    const canvas=document.querySelector('canvas')
    const controller=new AbortController()
    s.player={x:559,y:606}
    s.blade=pose()
    s.enemies=['king','shield'].map((gear,id)=>({
      id,kind:gear==='king'?'king':'guard',x:id?976:768,y:606,pose:pose(gear),windup:[],hp:1,max:1,
      direction:Math.PI/2,stride:0,delay:0,recoil:0,spawned:0,turns:0,flash:0
    }))
    s.face=Math.PI/2
    const field=await open(canvas,false,controller.signal,s,false)
    if(!field)throw Error('GPU unavailable')
    canvas.style.cssText='position:absolute;left:-864px;top:-792px'
    window.render=angle=>{
      // Freeze a turn with reduced motion for an exact comparison of surfaces.
      for(const e of s.enemies)e.direction=angle
      s.face=angle
      field.render(s,3072,true)
    }
    window.leave=()=>controller.abort()
    return s.enemies.length
  })
  assert.equal(stats,2)
  for(const [name,angle] of [['front',Math.PI/2],['angle',Math.PI*.31],['back',-Math.PI/2],['side',0]]){
    await p.evaluate(a=>window.render(a),angle)
    await p.screenshot({path:dir+'/'+name+'.png'})
  }
  await p.evaluate(()=>window.leave())
  assert.deepEqual(errors,[])
  console.log('PASS live rig review',dir)
}finally{await browser.close();await server.close()}
