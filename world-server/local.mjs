import { PGlite } from '@electric-sql/pglite'
import { convertV4MiniflareOptions, Miniflare } from 'miniflare'
import { build } from 'esbuild'
import { createServer } from 'vite'
import { executeSeason, seedSeason } from './season.ts'
import { seasonSchema } from './season-init.mjs'
import { execute, seed } from './store.ts'
import { keys, region, schema, token } from './init.mjs'

export async function localWorld({persistent=false,port=8787,ui=4175,channels=4,season=false,hosted=false,openCastles=false}={}) {
  const origin='http://127.0.0.1:'+ui
  const invites=persistent?keys(season?'season-invites':'local-invites'):[token(),token()]
  const db=new PGlite(persistent?(season?'data/season-pg':'data/world-pg'):undefined)
  await db.exec(schema)
  await db.transaction(tx=>seed(tx,region,invites,Date.now()))
  // The clock is local to the isolated playtest. It cannot be advanced
  // through the hosted Worker, and persists with this database only.
  let offset=0
  if(season){
    await db.exec('CREATE TABLE IF NOT EXISTS demo_time(id int PRIMARY KEY,shift bigint NOT NULL)')
    await db.query('INSERT INTO demo_time VALUES(1,$1) ON CONFLICT DO NOTHING',[-(Date.now()%86400000)])
    offset=Number((await db.query('SELECT shift FROM demo_time WHERE id=1')).rows[0].shift)
  }
  await db.exec(seasonSchema)
  await db.transaction(tx=>seedSeason(tx,region,Date.now()+offset))
  const script=await build({entryPoints:['world-server/worker.ts'],format:'esm',target:'es2022',bundle:true,
    external:['cloudflare:workers','node:*'],write:false,platform:'browser'})
  let commands=0
  const mf=new Miniflare(convertV4MiniflareOptions({
    modules:true,script:script.outputFiles[0].text,host:'127.0.0.1',port,compatibilityDate:'2026-03-01',
    compatibilityFlags:['nodejs_compat'],
    bindings:{REGION:region,CHANNELS:String(channels),APP_ORIGIN:origin,OPEN_TEST_CASTLES:String(openCastles)},
    durableObjects:{ROOMS:{className:'MapRoom',useSQLite:true},COORDINATORS:{className:'Coordinator',useSQLite:true}},
    ratelimits:{SEASON_WRITES:{namespace_id:'81529409',simple:{limit:180,period:60}},WRITES:{namespace_id:'81529301',simple:{limit:30,period:60}}},
    serviceBindings:{LOCAL_STORE:async req=>{
      commands++
      try {
        if(new URL(req.url).pathname==='/season'){
          const cmd=await req.json()
          if(season && cmd.body?.action==='advance'){
            const auth=await executeSeason(db,{...cmd,body:{...cmd.body,action:'view'}},Date.now()+offset)
            if(!auth.session)return Response.json(auth)
            if((await db.query('SELECT 1 FROM s_run WHERE ended IS NULL LIMIT 1')).rows.length)
              return Response.json({error:'Finish all active battles before advancing the test clock.',status:409})
            const next=Date.now()+offset
            offset+=cmd.body.hours===1?3600000:86400000-next%86400000+100
            await db.query('INSERT INTO demo_time VALUES(1,$1) ON CONFLICT(id) DO UPDATE SET shift=excluded.shift',[offset])
            cmd.body.action='view'
          }
          const reply=await executeSeason(db,cmd,Date.now()+offset)
          if(reply.wake)reply.wake-=offset
          return Response.json(reply)
        }
        return Response.json(await execute(db,await req.json()))
      }
      catch (err) {console.error('Storage error',err.code??err.name);return new Response(null,{status:503})}
    }},
  }))
  const api=(await mf.ready).origin
  process.env.VITE_WORLD_URL=api
  // This local-only picker always uses disposable invites, never Neon credentials.
  const app=await createServer({server:{host:'127.0.0.1',port:ui,strictPort:true,hmr:persistent},
    define:{'import.meta.env.VITE_LOCAL_SEATS':JSON.stringify(!hosted),'import.meta.env.VITE_TEST_SEASON':JSON.stringify(season&&!hosted),
      'import.meta.env.VITE_OPEN_TEST_CASTLES':JSON.stringify(String(openCastles))},
    plugins:hosted?[]:[{name:'local-seats',configureServer(server){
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
  const season=process.argv.includes('--season')
  const local=await localWorld(season?{persistent:!process.argv.includes('--fresh'),season:true,ui:4188,port:8798}:{persistent:true})
  console.log('Timeline Tactics · World',local.origin+(season?'/?season':'/?world'))
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{await local.close();process.exit(0)})
}
