import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { Pool } from 'pg'
import { executeSeason, seedSeason } from '../world-server/season.ts'
import { seasonSchema } from '../world-server/season-init.mjs'
import { campaignVersion,seasonVersion as rules } from '../src/season/protocol.ts'
import { stakes, raidPlan, types } from '../src/season/land.ts'
import { newPlayer, newDay } from '../src/season/economy.ts'
import { scriptedBattle } from './season-battle-script.mjs'
import { buttons, countTicks, duelSteer, idle, verifyBattle } from '../src/season/battle.ts'

let db,close
const port=Number(process.env.SEASON_LOCAL_PG_PORT)
before(async()=>{
  if(port){
    // Optional true concurrent connections to a disposable local test cluster.
    const schema='test_'+crypto.randomUUID().replaceAll('-','')
    const pool=new Pool({port,host:'127.0.0.1',database:'postgres',user:'test_operator',options:'-c search_path='+schema})
    await pool.query('CREATE SCHEMA '+schema)
    db={query:pool.query.bind(pool),async transaction(work){
      const tx=await pool.connect()
      try{await tx.query('BEGIN');const reply=await work(tx);await tx.query('COMMIT');return reply}
      catch(e){await tx.query('ROLLBACK');throw e}
      finally{tx.release()}
    }}
    close=async()=>{await pool.query('DROP SCHEMA '+schema+' CASCADE');await pool.end()}
  }else{
    db=new PGlite()
    close=()=>db.close()
  }
  const sql='CREATE TABLE world_players (region text,seat int,token_hash text);'+seasonSchema
  if(port)await db.query(sql);else await db.exec(sql)
})
after(async()=>{await close?.()})
const now=Date.UTC(2026,11,17,0,0,1)
const req=()=>crypto.randomUUID()
async function game(mode){
  const region=req()
  await db.query("INSERT INTO world_players VALUES ($1,0,'a'),($1,1,'b')",[region])
  await db.transaction(tx=>seedSeason(tx,region,now,mode))
  const g={time:now,region}
  g.cmd=(seat,body)=>executeSeason(db,{region,tokenHash:['a','b'][seat],body:{...body,rules}},g.time)
  g.sys=(system,body)=>executeSeason(db,{region,system,body},g.time)
  g.read=async seat=>(await g.cmd(seat,{action:'view'})).session
  g.act=async(seat,action,data={})=>{
    const {epoch,version}=await g.read(seat)
    return g.cmd(seat,{id:req(),action,epoch,version,...data})
  }
  g.raid=async(seat,defender,k=1)=>{
    const v=await g.read(seat),p=raidPlan(v,seat,defender,k)
    assert(p)
    const q=await g.cmd(seat,{action:'quote',defender,...p})
    assert(q.offer,q.error)
    return {id:req(),action:'start',epoch:v.epoch,version:v.version,defender,...p,tag:q.offer.tag}
  }
  g.claim=async(seat,cell)=>{
    const {version,epoch}=await g.read(seat),q=await g.cmd(seat,{action:'inspect',cell})
    assert(q.purchase,q.error)
    return {id:req(),action:'buy',cell,version,epoch,tag:q.purchase.tag}
  }
  return g
}
async function win(g,seat,run){
  const trace=scriptedBattle(run.setup)
  g.time+=countTicks(trace)*10
  const end={action:'finish',raid:run.id,trace}
  const {report}=await g.cmd(seat,end)
  assert.equal(report.outcome,'win')
  assert.deepEqual((await g.cmd(seat,end)).report,report)
  return report
}
test('repeat raids survive both broken fronts, a castle-only neighbor and an empty stake',async()=>{
  const g=await game()
  for(const rival of [1,2]){
    const {run}=await g.cmd(0,await g.raid(0,rival,2))
    await win(g,0,run)
  }
  const v=await g.read(0)
  for(const rival of [1,2]){
    assert.equal(stakes(v,0,rival,1),null)
    const p=await g.raid(0,rival)
    assert.equal(p.own.length,1)
    assert.equal(p.target.length,1)
    assert([...p.own,...p.target].every(id=>types[id]!=='castle'))
  }
  const blank={action:'quote',own:[],target:[]}
  assert.equal((await g.cmd(0,{...blank,defender:1})).status,409)
  assert.equal((await g.cmd(0,{...blank,defender:3})).status,409)
  assert.equal((await g.cmd(0,{...blank,defender:1,own:['E7'],target:['B7']})).status,409)
  const first=await g.raid(0,1),reverse=await g.raid(1,0)
  assert.deepEqual(reverse.target,first.own)
  const {run}=await g.cmd(0,first)
  for(const seat of [0,1])assert.equal((await g.act(seat,'resetStats',{confirmSeat:seat})).status,409)
  await win(g,0,run)
  const landless=await g.read(1)
  assert.deepEqual(landless.player.order,[])
  const {run:free}=await g.cmd(1,await g.raid(1,0))
  assert.equal(free.fee,0)
  assert.deepEqual([...free.own,...free.target],[])
  assert.equal((await win(g,1,free)).glory,10)
  const {run:repeat}=await g.cmd(1,await g.raid(1,0))
  assert.equal((await g.cmd(1,{action:'forfeit',raid:repeat.id})).report.to,null)
  const after=await g.read(1)
  assert.deepEqual(after.owners,landless.owners)
  assert.deepEqual(after.locks,{})
  assert.equal(after.player.glory,10)
})
test('reset requires the selected test castle, keeps land and history, and applies only once',async()=>{
  const g=await game()
  const original=await g.read(0)
  const {run}=await g.cmd(0,await g.raid(0,1))
  await win(g,0,run)
  assert((await g.act(0,'upgrade',{skill:'stamina'})).done)
  assert((await g.act(0,'craft',{potion:'energy'})).done)
  assert((await g.act(0,'defense',{slots:['replies','reposts','quotes']})).done)
  for(let i=0;i<2;i++)await win(g,0,(await g.act(0,'pve')).run)
  const before=await g.read(0),other=await g.read(1)
  assert.equal(before.player.glory,14)
  assert.equal(before.daily.pveWins,2)
  assert.equal(before.player.order.length,4)
  const cmd={action:'resetStats',id:req(),epoch:before.epoch,version:before.version,confirmSeat:0}
  assert.equal((await g.cmd(0,{...cmd,id:req(),confirmSeat:1})).status,409)
  assert.equal((await g.cmd(1,cmd)).status,409)
  assert.equal((await g.cmd(0,{...cmd,id:req(),version:original.version})).status,409)
  const reset=await g.cmd(0,cmd)
  assert.equal(reset.update.resetSeat,0)
  assert.deepEqual((await g.cmd(0,cmd)).update,reset.update)
  const after=await g.read(0),order=before.player.order
  assert.equal(after.revision,before.revision+1)
  assert.equal(after.last,null)
  assert.deepEqual(after.player,newPlayer(order,order.map(id=>types[id]),Math.floor(g.time/1000)))
  assert.deepEqual(after.daily,newDay())
  assert.deepEqual(after.nextSlots,original.nextSlots)
  assert.deepEqual(after.owners,before.owners)
  assert.deepEqual(after.recent,before.recent)
  assert.deepEqual((await g.read(1)).player,other.player)
  assert.equal((await win(g,0,(await g.act(0,'pve')).run)).glory,2)
  await g.cmd(0,cmd)
  assert.equal((await g.read(0)).player.glory,2)
  const timed=await game('timed')
  assert.equal((await timed.act(0,'resetStats',{confirmSeat:0})).status,409)
})
test('one mine, two competing buyers, a single charge and replay across midnight',async()=>{
  const g=await game()
  const claims=await Promise.all([g.claim(0,'D6'),g.claim(1,'D6')])
  const r=await Promise.all(claims.map((c,i)=>g.cmd(i,c)))
  const w=r.findIndex(x=>x.update)
  assert.equal(r.filter(x=>x.status===409).length,1)
  const a=await g.read(w),b=await g.read(1-w)
  assert.equal(a.owners.D6,w)
  assert.equal(a.player.wallet[0],0)
  assert.equal(b.player.wallet[0],100)
  assert.equal(a.daily.settlementsUsed,1)
  assert.equal(b.daily.settlementsUsed,0)
  g.time+=86400000
  assert.deepEqual((await g.cmd(w,claims[w])).update,r[w].update)
  assert.equal((await g.cmd(w,{...claims[w],cell:'E7'})).status,409)
  const next=await g.read(w)
  assert.equal(next.player.wallet[0],150)
  assert.equal(next.daily.settlementsUsed,0)
})
test('intersecting raids race, then timeout unlocks land, independent direction stays free',async()=>{
  const g=await game(),a=await g.raid(0,1,2),b=await g.raid(1,0,2)
  const r=await Promise.all([g.cmd(0,a),g.cmd(1,b)])
  assert.equal(r.filter(x=>x.run).length,1)
  const win=r.findIndex(x=>x.run),run=r[win].run
  assert.equal(Object.keys((await g.read(win)).locks).length,4)
  g.time=run.settleBy+10
  await Promise.all([g.sys('sweep'),g.cmd(win,{action:'forfeit',raid:run.id})])
  const v=await g.read(win),other=await g.read(1-win)
  assert.equal(v.last.outcome,'timeout')
  assert.equal(v.player.order.length,1)
  assert.equal(other.player.order.length,5)
  assert.equal(v.player.wallet[0],75)
  assert.deepEqual(v.used,[])
  assert.deepEqual(other.used,[])
  assert.deepEqual(v.locks,{})
})
for(const previous of [campaignVersion,campaignVersion+'-stag-1.0',campaignVersion+'-stag-1.1'])
test('a rules change refunds an unresolved raid once and rejects stale clients from '+previous,async()=>{
  const g=await game()
  const start=await g.raid(0,1,2)
  const {run}=await g.cmd(0,start)
  assert.equal(run.version,rules)
  const stale=await executeSeason(db,{region:g.region,tokenHash:'a',body:{action:'view',rules:previous}},g.time)
  assert.equal(stale.status,409)
  await db.query("UPDATE s_run SET config=jsonb_set(config,'{version}',to_jsonb($1::text)) WHERE id=$2",[previous,run.id])
  const v=await g.read(0)
  assert.equal(v.last.outcome,'void')
  assert.equal(v.run,null)
  assert.equal(v.player.wallet[0],100)
  assert.deepEqual(v.used,[])
  assert.deepEqual(v.locks,{})
  assert.equal((await g.read(0)).player.wallet[0],100)
})
test('disjoint attacks can target one defender in parallel, void refunds once',async()=>{
  const g=await game()
  const plans=await Promise.all([g.raid(0,2),g.raid(1,2)])
  const r=await Promise.all(plans.map((plan,i)=>g.cmd(i,plan)))
  assert(r.every(x=>x.run))
  assert.equal(Object.keys((await g.read(0)).locks).length,4)
  await Promise.all(r.map(({run})=>g.sys('void',{raid:run.id})))
  const v=await g.read(0)
  assert.deepEqual(v.used,[])
  assert.deepEqual(v.locks,{})
  assert.equal(v.player.order.length,3)
})
test('symmetric three-tile risk, checkpoint recovery, immutable defense, escrow and duplicate finish',async()=>{
  const g=await game()
  for(const [i,c] of ['F6','C8'].entries())assert((await g.cmd(i,await g.claim(i,c))).update)
  await g.act(0,'craft',{potion:'health'})
  await g.act(0,'loadout',{items:['health']})
  const first=await g.raid(0,1,3)
  const r=await g.cmd(0,first)
  assert.deepEqual((await g.cmd(0,first)).run,r.run)
  assert.equal((await g.read(0)).player.wallet[0],10)
  await g.sys('void',{raid:r.run.id})
  await g.sys('void',{raid:r.run.id})
  const v=await g.read(0)
  assert.equal(v.player.wallet[0],70)
  assert.equal(v.player.inventory.health,1)
  assert.deepEqual(v.used,[])
  const next=await g.raid(0,1,3)
  g.time=now+86395000
  const {run}=await g.cmd(0,next)
  assert.equal(run.setup.mode,'raid')
  assert.equal(run.setup.hero.regen,15)
  assert.equal(run.setup.hero.stamina,120)
  assert.deepEqual(run.setup.enemy,run.defense.enemy)
  assert.equal((await g.act(0,'loadout',{items:[]})).status,409)
  await g.act(1,'defense',{slots:['replies','reposts','quotes']})
  const trace=scriptedBattle(run.setup)
  const end=run.started+Math.ceil(countTicks(trace)*10)
  assert.equal((await g.cmd(0,{action:'finish',raid:run.id,trace})).status,409)
  g.time+=6000
  assert((await g.cmd(0,{action:'checkpoint',raid:run.id,trace:trace.slice(0,1)})).ack)
  const resumed=(await g.read(0)).run
  assert.deepEqual(resumed.trace,trace.slice(0,1))
  assert.deepEqual(resumed.setup,run.setup)
  assert.notDeepEqual((await g.read(1)).defense.slots,run.defense.slots)
  g.time=end
  const done={action:'finish',raid:run.id,trace}
  const [res,dup]=await Promise.all([g.cmd(0,done),g.cmd(0,done)])
  assert.equal(res.report.outcome,'win')
  assert.deepEqual(res.report,dup.report)
  const a=await g.read(0),b=await g.read(1)
  assert.equal(a.player.glory,10)
  assert.equal(a.player.inventory.health,1)
  assert.equal(a.player.order.length,7)
  assert.equal(b.player.order.length,1)
  assert.equal(a.recent.filter(x=>x.id===run.id).length,1)
  assert.deepEqual(a.used,[])
  assert.equal(a.owners.E7,0)
  assert.equal(a.owners.B7,1)
})
test('raid · checkpoints accept a mobile steering correction, replay Q and settle the locked stake once',async()=>{
  const g=await game()
  const {run}=await g.cmd(0,await g.raid(0,1))
  const checkpoint=trace=>g.cmd(0,{action:'checkpoint',raid:run.id,trace})
  g.time+=6100
  for(const bad of [buttons.reset|duelSteer,256,-1]){
    assert.equal((await checkpoint([[1,0,0,0,0,bad,0]])).status,409)
  }
  const trace=[idle(450),[1,0,0,0,0,buttons.light,0],[1,0,0,-32,95,duelSteer,0],
    idle(18),[1,0,0,0,0,buttons.block,0],idle(100)]
  assert.equal((await checkpoint(trace)).ack,571)
  const saved=(await g.read(0)).run
  assert.deepEqual(saved.trace,trace)
  assert.equal(verifyBattle(saved.setup,saved.trace).stats.bashes,1)
  g.time+=55000
  const finish={action:'finish',raid:run.id,trace:[...trace,idle(5300)],won:true}
  const {report}=await g.cmd(0,finish)
  assert.equal(report.outcome,'loss')
  assert.equal(report.stats.bashes,1)
  assert.deepEqual(report.cells,run.own)
  assert.deepEqual((await g.cmd(0,finish)).report,report)
  const after=await g.read(0)
  assert.equal(after.player.order.length,2)
  assert.equal(after.owners[run.own[0]],1)
  assert.equal(after.recent.filter(e=>e.id===run.id).length,1)
})
test('training rewards only first two wins and never consumes territory or PvP attempts',async()=>{
  const g=await game()
  for(let n=0;n<3;n++){
    const {run}=await g.act(0,'pve')
    const trace=scriptedBattle(run.setup)
    g.time+=40000
    const {report}=await g.cmd(0,{action:'finish',raid:run.id,trace})
    assert.equal(report.glory,n<2?2:0)
  }
  const s=await g.read(0)
  assert.equal(s.player.glory,4)
  assert.equal(s.player.wallet[5],2)
  assert.deepEqual(s.used,[])
  assert.deepEqual(s.locks,{})
  assert.equal(s.daily.pveWins,2)
})

test('raid log append only, no client-reported win, consumable escrow on defeat, immediate counterattack',async()=>{
  const g=await game()
  await g.act(0,'craft',{potion:'energy'})
  await g.act(0,'loadout',{items:['energy']})
  const {run}=await g.cmd(0,await g.raid(0,1))
  const raid=run.id
  g.time+=3000
  const trace=[[50,0,0,0,0,4,0],[1,0,0,0,0,0,1]]
  assert.equal((await g.cmd(0,{action:'checkpoint',raid,trace})).ack,51)
  assert.equal((await g.cmd(0,{action:'finish',raid,trace,won:true})).status,409)
  assert.equal((await g.cmd(1,{action:'forfeit',raid})).status,409)
  assert.equal((await g.cmd(0,{action:'checkpoint',raid,trace:[[52,0,0,0,0,0,0]]})).status,409)
  g.time+=40000
  const {report}=await g.cmd(0,{action:'finish',raid,trace:[...trace,[4200,0,0,0,0,0,0]],won:true})
  assert.equal(report.outcome,'loss')
  assert.deepEqual(report.spent,['energy'])
  const v=await g.read(0)
  assert.equal(v.player.inventory.energy,0)
  assert.equal(v.player.order.length,2)
  assert.deepEqual(v.used,[])
  const reverse=await g.raid(1,0)
  assert((await g.cmd(1,reverse)).run)
})
test('same-day rematches ignore previous daily reservations and still settle each new stake only once',async()=>{
  const g=await game(),initial=await g.read(0)
  const ids=new Set()
  for(let round=0;round<4;round++){
    const start=await g.raid(0,1)
    assert.equal(start.epoch,initial.epoch)
    const {run}=await g.cmd(0,start)
    assert(run)
    ids.add(run.id)
    assert.equal((await g.cmd(0,start)).run.id,run.id)
    assert.equal((await g.cmd(0,{...start,id:req()})).status,409)
    if(!round){
      // Simulate a raid started before the no-cooldown deployment.
      await db.query('INSERT INTO s_pair(season,epoch,attacker,defender,raid) VALUES($1,$2,0,1,$3)',[initial.season,initial.epoch,run.id])
    }
    const win=round%2===1
    const trace=win?scriptedBattle(run.setup):undefined
    if(trace)g.time+=countTicks(trace)*10
    const end={action:win?'finish':'forfeit',raid:run.id,trace}
    const {report}=await g.cmd(0,end)
    assert.equal(report.outcome,win?'win':'loss')
    assert.deepEqual(report.cells,win?run.target:run.own)
    assert.deepEqual((await g.cmd(0,end)).report,report)
    const v=await g.read(0)
    assert.deepEqual(v.used,[])
    assert.deepEqual(v.locks,{})
    assert.equal(v.recent.length,round+1)
    assert.equal(v.owners.E7,0)
    assert.equal(v.owners.B7,1)
    assert.equal(v.owners.D7,win?0:1)
  }
  assert.equal(ids.size,4)
  assert.equal((await g.read(0)).player.glory,20)
  assert.equal((await db.query('SELECT raid FROM s_pair WHERE season=$1',[initial.season])).rows.length,1)
})
test('ruins grant loot once, paid expansion rounds each component and enforces daily limit',async()=>{
  const g=await game()
  g.time+=86400000
  const claim=await g.claim(1,'A7')
  await Promise.all([g.cmd(1,claim),g.cmd(1,claim)])
  const v=await g.read(1)
  assert.equal(v.player.wallet[5],3)
  assert.equal(v.daily.settlementsUsed,1)
  const q=await g.cmd(1,{action:'inspect',cell:'C8'})
  assert.deepEqual(q.purchase.cost.slice(0,2),[45,8])
  assert((await g.cmd(1,await g.claim(1,'C8'))).update)
  assert.equal((await g.cmd(1,{action:'inspect',cell:'D6'})).status,409)
  const next=await g.read(1)
  assert.equal(next.daily.settlementsUsed,2)
  assert.equal(next.player.wallet[0],85)
})
test('open playtest keeps holdings, income and playable raids past day 28',async()=>{
  const g=await game()
  assert.equal((await g.read(0)).ends,null)
  await g.cmd(0,await g.claim(0,'D6'))
  g.time+=28*86400000
  const gold=(await g.read(0)).player.wallet[0]
  g.time+=86400000
  const v=await g.read(0)
  assert.equal(v.owners.D6,0)
  assert(v.player.wallet[0]>gold)
  const started=await g.cmd(0,await g.raid(0,1))
  assert(started.run,started.error)
})
test('pending settlements survive service restart, exact 135 second boundary and income cutoff',async()=>{
  const g=await game('timed')
  const {run}=await g.cmd(0,await g.raid(0,1))
  await db.transaction(tx=>seedSeason(tx,g.region,g.time+10000))
  const v=await g.read(0)
  assert.equal(v.run.id,run.id)
  assert.equal(v.locks[run.target[0]],run.id)
  g.time=run.deadline+500
  const late=scriptedBattle(run.setup)
  assert.equal((await g.cmd(0,{action:'finish',raid:run.id,trace:late})).report,undefined)
  g.time=run.settleBy
  await g.sys('sweep')
  assert.equal((await g.read(0)).last.outcome,'timeout')
  g.time=v.ends*1000-135000
  assert.equal((await g.act(1,'pve')).status,409)
  g.time=v.ends*1000
  const end=await g.read(1)
  g.time+=86400000
  assert.deepEqual((await g.read(1)).player.wallet,end.player.wallet)
  assert.equal((await g.act(1,'trade',{unit:'wood',buy:false})).status,409)
})
test('all 28 days retain exact passive income and defense rollover, no daily free grants',async()=>{
  const g=await game()
  for(let day=0;day<28;day++){
    const view=await g.read(0)
    assert.equal(view.player.wallet[0],100+100*day)
    assert.equal(view.player.wallet[1],30+40*day)
    assert.equal(view.player.wallet[2],10+20*day)
    assert.equal(view.player.wallet[4],10+5*day)
    assert.equal(view.defense.epoch,view.epoch)
    assert.equal(view.daily.pveWins,0)
    g.time+=86400000
  }
})
