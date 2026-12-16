import { PGlite } from '@electric-sql/pglite'
import { convertV4MiniflareOptions, Miniflare } from 'miniflare'
import { build } from 'esbuild'
import { createServer } from 'vite'
import { execute, seed } from './store.ts'
import { keys, region, schema, token } from './init.mjs'

export async function localWorld({persistent=false,port=8787,ui=4175,channels=4}={}) {
  const origin='http://127.0.0.1:'+ui
  const invites=persistent?keys('local-invites'):[token(),token()]
  const db=new PGlite(persistent?'data/world-pg':undefined)
  await db.exec(schema)
  await db.transaction(tx=>seed(tx,region,invites,Date.now()))
  const script=await build({entryPoints:['world-server/worker.ts'],format:'esm',target:'es2022',bundle:true,
    external:['cloudflare:workers','node:*'],write:false,platform:'browser'})
  let commands=0
  const mf=new Miniflare(convertV4MiniflareOptions({
    modules:true,script:script.outputFiles[0].text,host:'127.0.0.1',port,compatibilityDate:'2026-03-01',
    compatibilityFlags:['nodejs_compat'],
    bindings:{REGION:region,CHANNELS:String(channels),APP_ORIGIN:origin},
    durableObjects:{ROOMS:{className:'MapRoom',useSQLite:true},COORDINATORS:{className:'Coordinator',useSQLite:true}},
    ratelimits:{WRITES:{namespace_id:'81529301',simple:{limit:30,period:60}}},
    serviceBindings:{LOCAL_STORE:async req=>{
      commands++
      try {return Response.json(await execute(db,await req.json()))}
      catch (err) {console.error('Storage error',err.code??err.name);return new Response(null,{status:503})}
    }},
  }))
  const api=(await mf.ready).origin
  process.env.VITE_WORLD_URL=api
  // This local-only picker always uses disposable invites, never Neon credentials.
  const app=await createServer({server:{host:'127.0.0.1',port:ui,strictPort:true,hmr:persistent},
    define:{'import.meta.env.VITE_LOCAL_SEATS':'true'},
    plugins:[{name:'local-seats',configureServer(server){
      server.middlewares.use('/local-seat',(req,res)=>{
        const seat=req.url==='/?seat=0'?0:req.url==='/?seat=1'?1:null
        if (seat===null || req.method!=='POST' || req.headers.origin!==origin || req.headers.host!==new URL(origin).host) {
          res.writeHead(403).end()
          return
        }
        res.writeHead(200,{'Cache-Control':'no-store','Content-Type':'text/plain'}).end(invites[seat])
      })
    }}]})
  await app.listen()
  const interval=setInterval(()=>mf.getWorker().then(w=>w.scheduled()).catch(()=>console.warn('Maintenance delayed')),600_000)
  return {app,mf,db,invites,api,origin,commands:()=>commands,async close(){
    clearInterval(interval)
    await app.close()
    await mf.dispose()
    await db.close()
  }}
}
if (import.meta.main) {
  const local=await localWorld({persistent:true})
  console.log('Timeline Tactics · World',local.origin+'/?world')
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{await local.close();process.exit(0)})
}
