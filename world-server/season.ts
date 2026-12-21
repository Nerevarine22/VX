import {playerSeat,type Access,type Database,type Query} from './store.ts'
import {cfg,accrue,newDay,newPlayer,add,sub,scale,hero,rate100,manage,reserve,refund,settlementCost,canPay,epoch,epochStart,zero} from '../src/season/economy.ts'
import type {Player,Daily} from '../src/season/economy.ts'
import {types,castles,initialOwners,validRaidPlan,canBuy} from '../src/season/land.ts'
import type {Lands,Parcel} from '../src/season/land.ts'
import {defaultSlots,mockDefense,validateSlots,defenders} from '../src/season/metrics.ts'
import type {Defense} from '../src/season/metrics.ts'
import {countTicks,hz,raidSetup,usesDuelControls,verifyBattle} from '../src/season/battle.ts'
import type {Frame} from '../src/season/battle.ts'
import {campaignVersion,seasonVersion,type Reply,type Expedition,type Command,type Change,type Outcome,type Report,type Update} from '../src/season/protocol.ts'

export type SeasonCommand=Access & {body?:Command;system?:'sweep'|'sent'|'void'}
type Lord={player:Player;day:number;daily:Daily;defense:Defense;next:string[];resetAt?:number}
type Row={seat:number;state:Lord;version:number}
type Clock={s:string;ms:number;sec:number;day:number;ends:number|null;starts:number}
type RunRow={config:Expedition;trace:Frame[];result:Report|null;ticks:number}
const {economy:E,raid:R}=cfg
// Test-world switch. Leave the packaged balance and existing histories intact.
const limitOncePerRivalPerDay=false
const campaign=(region:string)=>region+'-'+campaignVersion
const previousRules=[campaignVersion,campaignVersion+'-crown-2',campaignVersion+'-stag-1.0',campaignVersion+'-stag-1.1']
const sec=(ms:number)=>Math.floor(ms/1000)
const uid=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i
class Rejected extends Error {}
function requireRule(ok:unknown,msg:string):asserts ok { if(!ok)throw new Rejected(msg) }
function validate<T>(fn:()=>T):T {
  try{return fn()}catch(e){throw new Rejected(e instanceof Error ? e.message:'Invalid command.')}
}
const profile=(seat:number,day:number,slots:string[])=>mockDefense(seat,day,slots)
const income=(order:string[])=>rate100(order.map(id=>types[id]))
const shift=(a:number[],b:number[])=>scale(sub(a,b),.01)
const joined=(prev:string[],cells:string[])=>prev.concat([...cells].sort())
const without=(prev:string[],cells:string[])=>prev.filter(id=>!cells.includes(id))
function starter(seat:number,order:string[],day:number,at:number):Lord {
  return {player:newPlayer(order,order.map(id=>types[id]),at),day,daily:newDay(),
    defense:profile(seat,day,defaultSlots),next:[...defaultSlots]}
}

// Season data is independent of world_regions.board. The two existing identities
// can enter this closed playtest. Other seats have offline defense only.
export async function seedSeason(tx:Query,region:string,now:number,mode:'open'|'timed'='open') {
  const day=epoch(sec(now)), starts=epochStart(day),s=campaign(region)
  // Older local databases required an end time. Never overwrite an existing map.
  const created=await tx.query(`INSERT INTO s_campaign(id,starts,ends,version)
    SELECT $1,$2,$3,$4 WHERE NOT EXISTS(SELECT 1 FROM s_campaign WHERE id=$1)
    ON CONFLICT DO NOTHING RETURNING id`,
    [s,starts,mode==='timed'?epochStart(day+cfg.seasonDays):null,cfg.version])
  if(!created.rows.length)return
  const data=castles.map((_,seat)=>{
    const order=Object.keys(initialOwners).filter(id=>initialOwners[id]===seat && types[id]!=='castle').sort()
    return {seat,state:starter(seat,order,day,sec(now))}
  })
  await tx.query(`INSERT INTO s_player(season,seat,state)
    SELECT $1,seat,state FROM jsonb_to_recordset($2::jsonb) AS x(seat integer,state jsonb)`,[s,JSON.stringify(data)])
  await tx.query(`INSERT INTO s_tile(season,cell,owner,acquired)
    SELECT $1,id,($3::jsonb->>id)::int,CASE WHEN $3::jsonb ? id THEN $4::bigint END FROM unnest($2::text[]) AS id`,
    [s,Object.keys(types),JSON.stringify(initialOwners),sec(now)])
}
async function players(tx:Query,c:Clock,ids:number[],lock=false) {
  // Request deduplication already holds a foreign-key KEY SHARE on the
  // initiator. Do not upgrade that key lock while reserving both players.
  const {rows}=await tx.query('SELECT seat,state,version FROM s_player WHERE season=$1 AND seat=ANY($2::int[]) ORDER BY seat'+(lock?' FOR NO KEY UPDATE':''),[c.s,ids])
  const map=new Map<number,Row>()
  for(const row of rows as Row[]){
    const x=row.state
    if(x.day<c.day) {
      x.daily=newDay()
      x.defense=profile(row.seat,c.day,x.next)
      x.day=c.day
    }
    map.set(row.seat,row)
  }
  return (id:number)=>{
    const r=map.get(id)
    requireRule(r,'Unknown castle.')
    return r
  }
}
async function save(tx:Query,c:Clock,row:Row,before:number[],reason:string,event:string,cells:string[]=[]) {
  const p=row.state.player
  if(!p.wallet.every(v=>Number.isSafeInteger(v)&&v>=0))throw Error('Wallet invariant')
  await tx.query('UPDATE s_player SET state=$3::jsonb,version=version+1 WHERE season=$1 AND seat=$2',[c.s,row.seat,JSON.stringify(row.state)])
  await tx.query('INSERT INTO s_ledger(season,seat,event,at,reason,delta,cells) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::text[])',
    [c.s,row.seat,event,c.sec,reason,JSON.stringify(sub(p.wallet,before)),cells])
}
async function land(tx:Query,s:string):Promise<Lands> {
  const {rows}=await tx.query('SELECT cell,owner,raid FROM s_tile WHERE season=$1 AND owner IS NOT NULL',[s])
  const l:Lands={owners:{},locks:{}}
  for(const r of rows){l.owners[r.cell]=r.owner;if(r.raid)l.locks[r.cell]=r.raid}
  return l
}
async function lockCells(tx:Query,s:string,ids:string[]){
  const {rows}=await tx.query('SELECT * FROM s_tile WHERE season=$1 AND cell=ANY($2::text[]) ORDER BY cell FOR UPDATE',[s,ids])
  requireRule(rows.length===ids.length,'Select distinct playable tiles.')
  return rows as {cell:string;owner:number|null;raid:string|null;looted:boolean;version:number}[]
}
// A short sequence increment at the end of a public write orders packets.
// Private commands and combat checkpoints do not contend on this counter.
async function publish(tx:Query,c:Clock,patch:Omit<Update,'revision'|'season'>) {
  const {rows}=await tx.query('UPDATE s_campaign SET revision=revision+1 WHERE id=$1 RETURNING revision',[c.s])
  const packet:Update={...patch,revision:rows[0].revision,season:c.s}
  await tx.query('INSERT INTO s_event(season,revision,packet) VALUES($1,$2,$3::jsonb)',[c.s,packet.revision,JSON.stringify(packet)])
  return packet
}
function publicReport(r:Report):Change {
  const {id,at,attacker,defender,outcome,cells,to}=r
  return {id,at,attacker,defender,outcome,cells,to}
}
async function used(tx:Query,c:Clock,seat:number) {
  // Ignore old daily reservations during the playtest, including today's.
  if(!limitOncePerRivalPerDay)return []
  return (await tx.query('SELECT defender FROM s_pair WHERE season=$1 AND epoch=$2 AND attacker=$3',[c.s,c.day,seat])).rows.map(r=>r.defender as number)
}
async function view(tx:Query,c:Clock,seat:number):Promise<Reply>{
  // Read one consistent revision, including the immutable current raid and
  // the attacker's private inventory. Never send these via a public socket.
  const {rows:[{revision}]}=await tx.query('SELECT revision FROM s_campaign WHERE id=$1 FOR SHARE',[c.s])
  const me=(await players(tx,c,[seat]))(seat)
  const {player,defense,daily,next}=me.state
  accrue(player,Math.max(c.sec,player.lastSec))
  const {rows:[active]}=await tx.query('SELECT config,trace FROM s_run WHERE season=$1 AND attacker=$2 AND ended IS NULL',[c.s,seat])
  const {rows:[last]}=await tx.query('SELECT result FROM s_run WHERE season=$1 AND attacker=$2 AND ended>$3 ORDER BY ended DESC LIMIT 1',[c.s,seat,me.state.resetAt??0])
  const {rows:history}=await tx.query('SELECT result FROM s_run WHERE season=$1 AND ended IS NOT NULL AND defender>=0 ORDER BY ended DESC LIMIT 30',[c.s])
  const {rows:ranks}=await tx.query(`SELECT seat,(state->'player'->>'glory')::int AS glory FROM s_player WHERE season=$1 ORDER BY glory DESC,seat`,[c.s])
  const captured=(await tx.query(`SELECT DISTINCT jsonb_array_elements_text(result->'cells') AS cell FROM s_run WHERE season=$1 AND ended IS NOT NULL`,[c.s])).rows.map(r=>r.cell)
  return {session:{...await land(tx,c.s),revision,season:c.s,now:c.ms,seat,starts:c.starts,ends:c.ends,epoch:c.day,
    defense,player,daily,nextSlots:next,version:me.version,run:active?{...active.config,trace:active.trace}:null,last:last?.result??null,
    ranks,limitOncePerRivalPerDay,used:await used(tx,c,seat),recent:history.map(r=>publicReport(r.result)),captured}}
}
function ids(input:unknown):string[]{
  requireRule(Array.isArray(input)&&input.length<=R.maxStake&&input.every(x=>typeof x==='string'&&Object.hasOwn(types,x)),'Invalid tile selection.')
  return input
}
function rival(b:Command,seat:number):number {
  const d=b.defender
  requireRule(typeof d==='number'&&Number.isInteger(d)&&d>=0&&d<castles.length&&seat!==d,'Select a rival castle.')
  return d
}
const stale='Conditions changed. Review your selection again.'
function checkCost(p:Player,cost:number[]){
  if(canPay(p.wallet,cost))return
  const i=cost.findIndex((n,j)=>n>p.wallet[j])
  throw new Rejected('Need '+(cost[i]-p.wallet[i])+' more '+E.units[i]+'.')
}
async function commit(tx:Query,c:Clock,seat:number,b:Command,id:string):Promise<Reply>{
  const a=b.action, pve=a==='pve',raid=a==='start'||a==='quote',preview=a==='quote'||a==='inspect'
  const defender=raid?rival(b,seat):-1
  const get=await players(tx,c,raid?[seat,defender]:[seat],!preview)
  const me=get(seat),x=me.state,p=x.player,d=x.daily
  requireRule(!p.reserved||a==='priority','Finish your active raid first.')
  const before=p.wallet.slice()
  requireRule(c.sec>=p.lastSec,stale)
  accrue(p,c.sec)
  if(!preview) requireRule(c.day===b.epoch&&me.version===b.version,stale)
  const base=[c.s,c.day,seat,me.version]
  if(a==='resetStats'){
    requireRule(c.ends===null&&b.confirmSeat===seat,'Confirm the active test castle.')
    // Both raid start and reset take the player lock before checking for
    // active battles. Never reset one side of a frozen encounter.
    const active=await tx.query('SELECT 1 FROM s_run WHERE season=$1 AND ended IS NULL AND (attacker=$2 OR defender=$2) LIMIT 1',[c.s,seat])
    requireRule(!active.rows.length,'Wait for the current battle at this castle to finish.')
    me.state={...starter(seat,p.order,c.day,c.sec),resetAt:c.ms}
    await save(tx,c,me,before,'resetStats',id)
    return {done:true,update:await publish(tx,c,{cells:[],resetSeat:seat})}
  }
  if(a==='inspect'||a==='buy'){
    const cell=ids([b.cell])[0],rescue=b.rescue===true
    const [tile]=await lockCells(tx,c.s,[cell])
    requireRule(tile.owner===null&&!tile.raid,'This land is no longer available.')
    requireRule(!rescue||(!p.order.length&&!d.rescueUsed),'Return is available once a day without lands.')
    requireRule(canBuy(await land(tx,c.s),seat,cell,rescue),rescue?'Choose the nearest available plain.':'Choose free land beside your castle or unlocked land.')
    const cost=validate(()=>settlementCost(types[cell],d.settlementsUsed,rescue))
    const loot=types[cell]==='ruin'&&!tile.looted?E.ruinFirstClaim:zero()
    const rate=income([...p.order,cell]),tag=JSON.stringify([...base,cell,tile.version,rescue,cost])
    if(preview)return {purchase:{cell,rescue,cost,loot,gain:shift(rate,p.rate100),tag}}
    requireRule(b.tag===tag,stale)
    checkCost(p,cost)
    p.wallet=add(sub(p.wallet,cost),loot)
    p.order.push(cell)
    p.rate100=rate
    if(rescue)d.rescueUsed=true
    else d.settlementsUsed++
    await tx.query('UPDATE s_tile SET owner=$3,acquired=$4,looted=looted OR $5,version=version+1 WHERE season=$1 AND cell=$2',[c.s,cell,seat,c.sec,types[cell]==='ruin'])
    await save(tx,c,me,before,rescue?'return':'buy',id,[cell])
    return {update:await publish(tx,c,{cells:[cell],owner:seat})}
  }
  if(raid||pve){
    const group:Parcel=raid?{own:ids(b.own),target:ids(b.target)}:{own:[],target:[]}
    const cells=[...group.own,...group.target]
    const fee=raid&&group.own.length?R.feesGold[group.own.length-1]:0
    const defense=raid?get(defender).state.defense:x.defense
    if(raid){
      const tiles=await lockCells(tx,c.s,cells)
      requireRule(!tiles.some(t=>t.raid),'One of these tiles is already in battle.')
      requireRule(validRaidPlan(await land(tx,c.s),seat,defender,group),'The raid targets changed. Choose a neighboring castle again.')
      requireRule(!(await used(tx,c,seat)).includes(defender),'Already challenged today. Try after the daily reset.')
      const tag=JSON.stringify([...base,defender,group,tiles.map(t=>t.version),defense.slots])
      if(preview)return {offer:{...group,fee,tag,defender,defense,
        gain:shift(income(joined(p.order,group.target)),p.rate100),risk:shift(income(without(p.order,group.own)),p.rate100)}}
      requireRule(tag===b.tag,stale)
    }
    const deadline=c.ms+R.seconds*1000,settleBy=deadline+R.settlementGraceSeconds*1000
    requireRule(c.ends===null||settleBy<c.ends*1000,'Too close to season end to begin another battle.')
    checkCost(p,[fee,...zero().slice(1)])
    p.wallet[0]-=fee
    const items=validate(()=>reserve(p))
    const setup=raidSetup('raid',{hero:hero(p.active,p.learned),enemy:pve?defenders({},defaultSlots):defense.enemy,items,pve,seed:crypto.getRandomValues(new Uint32Array(1))[0]})
    const run:Expedition={...group,attacker:seat,defender,started:c.ms,deadline,settleBy,epoch:c.day,version:seasonVersion,setup,fee,id,defense,trace:[]}
    await tx.query('INSERT INTO s_run(season,id,attacker,defender,epoch,config,expires) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)',[c.s,id,seat,defender,c.day,JSON.stringify(run),settleBy])
    if(raid){
      if(limitOncePerRivalPerDay){
        await tx.query('INSERT INTO s_pair(season,epoch,attacker,defender,raid) VALUES($1,$2,$3,$4,$5)',[c.s,c.day,seat,defender,id])
      }
      await tx.query('UPDATE s_tile SET raid=$3,version=version+1 WHERE season=$1 AND cell=ANY($2::text[])',[c.s,cells,id])
    }
    await save(tx,c,me,before,pve?'training':'raid',id,cells)
    return {run,wake:settleBy,update:raid?await publish(tx,c,{cells,lock:id}):undefined}
  }
  if(a==='defense')x.next=validate(()=>validateSlots(b.slots))
  else validate(()=>manage(p,d,b,types))
  await save(tx,c,me,before,String(a),id)
  return {done:true}
}

// An accepted control cannot be changed on reconnect. Runs of identical
// input may be lengthened or split by the transport.
function includesPrefix(trace:Frame[],prefix:Frame[]) {
  let i=0,left=0
  for(const f of prefix) {
    let n=f[0]
    while(n>0){
      if(i>=trace.length)return false
      const g=trace[i]
      if(!left)left=g[0]
      for(let j=1;j<7;j++)if(f[j]!==g[j])return false
      const step=Math.min(n,left)
      n-=step;left-=step
      if(!left)i++
    }
  }
  return true
}
async function resolve(db:Database,c:Clock,seat:number,b:Command,system?:SeasonCommand['system']):Promise<Reply>{
  const id=b.raid
  requireRule(typeof id==='string'&&uid.test(id),'Invalid raid.')
  const select='SELECT config,trace,ticks,result FROM s_run WHERE season=$1 AND id=$2'
  const args=[c.s,id]
  const row:RunRow=(await db.query(select,args)).rows[0]
  requireRule(row&&(system||row.config.attacker===seat),'Raid not found.')
  if(row.result)return {report:row.result}
  const r=row.config
  const expired=c.ms>=r.settleBy
  // An unresolved pre-upgrade trace can't be judged by different rules.
  const cancelled=system==='void'||previousRules.includes(r.version)
  const quit=b.action==='forfeit'
  requireRule(!system||cancelled||expired,'Not due for settlement.')
  requireRule(r.version===seasonVersion||cancelled,'Unsupported battle version.')
  let trace=row.trace,ticks=row.ticks
  if(!expired&&!cancelled&&b.trace!==undefined){
    const proposed=b.trace as Frame[]
    const count=validate(()=>countTicks(proposed,usesDuelControls(r.setup)))
    requireRule(count<=Math.floor((c.ms-r.started)*hz/1000)+Math.ceil(hz/10),'The battle clock is ahead of the server.')
    requireRule(includesPrefix(proposed,row.trace),'A newer battle checkpoint is already saved.')
    if(c.ms<=r.deadline){
      trace=proposed
      ticks=count
    }
  }
  // Only server-accepted input can be used after deadline. The grace window
  // allows pending writes to complete, not a second chance to play.
  const verified=verifyBattle(r.setup,cancelled?[]:trace)
  let outcome:Outcome|null=cancelled?'void':expired?'timeout':quit?'loss':verified.outcome
  if(!cancelled&&!quit&&verified.stats.timedOut)outcome='timeout'
  if(outcome==='timeout')verified.stats.cause='Time expired · Clear the arena within 120 seconds.'
  else if(quit)verified.stats.cause='You left the battlefield.'
  if(!verified.stats.duration)verified.stats.duration=Math.min(R.seconds*1000,c.ms-r.started)
  if(!outcome && b.action==='finish' && c.ms<r.deadline)throw new Rejected('Battle is still in progress.')
  return db.transaction(async tx=>{
    const fresh:RunRow=(await tx.query(select+' FOR UPDATE',args)).rows[0]
    if(fresh.result)return {report:fresh.result}
    requireRule(row.ticks===fresh.ticks,'A newer checkpoint arrived. Retry.')
    if(!outcome){
      if(ticks>row.ticks)await tx.query('UPDATE s_run SET ticks=$3,trace=$4::jsonb WHERE season=$1 AND id=$2',[...args,ticks,JSON.stringify(trace)])
      return {ack:ticks,wake:r.settleBy}
    }
    const {attacker:a,defender:d,setup}=r,pve=setup.pve
    const all=r.own.concat(r.target)
    const get=await players(tx,c,pve?[a]:[a,d],true)
    const me=get(a),own=me.state,hero=own.player
    const before=hero.wallet.slice(),oldRate=hero.rate100
    accrue(hero,Math.max(hero.lastSec,c.sec))
    const unused=cancelled?setup.items:verified.unused
    const spent=[...setup.items]
    for(const item of unused)spent.splice(spent.indexOf(item),1)
    refund(hero,unused)
    let to:number|null=null,cells:string[]=[],glory=0,reward=zero()
    if(cancelled){
      hero.wallet[0]+=r.fee
      await tx.query('DELETE FROM s_pair WHERE season=$1 AND raid=$2',[c.s,r.id])
    }else if(pve){
      if(outcome==='win'){
        // PvE wins count against the day of entry, including over midnight.
        const previous=await tx.query(`SELECT count(*)::int AS n FROM s_run WHERE season=$1 AND epoch=$2 AND attacker=$3 AND ended>$4 AND defender=-1 AND result->>'outcome'='win'`,[c.s,r.epoch,a,own.resetAt??0])
        if(previous.rows[0].n<E.pveDailyWins){
          if(own.day===r.epoch)own.daily.pveWins++
          reward=E.pveReward
          hero.wallet=add(hero.wallet,reward)
          glory=E.pveGlory
        }
      }
    }else if(!all.length){
      if(outcome==='win')glory=R.gloryPerWin
    }else{
      const other=get(d),opp=other.state.player,start=opp.wallet.slice()
      accrue(opp,Math.max(opp.lastSec,c.sec))
      const win=outcome==='win'
      to=win?a:d
      cells=win?r.target:r.own
      const winner=win?hero:opp,loser=win?opp:hero
      winner.order=joined(winner.order,cells)
      loser.order=without(loser.order,cells)
      winner.rate100=income(winner.order)
      loser.rate100=income(loser.order)
      if(win)glory=R.gloryPerWin
      else opp.glory+=R.gloryPerDefense
      await save(tx,c,other,start,win?'defense-loss':'defense-win','end:'+id,cells)
    }
    if(!pve){
      const locked=await lockCells(tx,c.s,all)
      for(const tile of locked) {
        if(cancelled)continue
        requireRule(tile.raid===id&&tile.owner===(r.own.includes(tile.cell)?a:d)&&types[tile.cell]!=='castle','Battle reservation mismatch.')
      }
      if(cells.length)await tx.query('UPDATE s_tile SET owner=$3,acquired=$4 WHERE season=$1 AND cell=ANY($2::text[])',[c.s,cells,to,c.sec])
      await tx.query('UPDATE s_tile SET raid=null,version=version+1 WHERE season=$1 AND raid=$2',[c.s,id])
    }
    hero.glory+=glory
    await save(tx,c,me,before,outcome,'end:'+id,cells)
    const report:Report={id,attacker:a,defender:d,outcome,cells,to,glory,reward,spent,at:c.ms,rateDelta:shift(hero.rate100,oldRate),hp:verified.hp,stats:verified.stats}
    await tx.query('UPDATE s_run SET result=$3::jsonb,ended=$4,trace=$5::jsonb,ticks=$6 WHERE season=$1 AND id=$2 AND ended IS NULL',
      [...args,JSON.stringify(report),c.ms,JSON.stringify(trace),ticks])
    return {report,update:pve?undefined:await publish(tx,c,{cells:all,change:publicReport(report),captured:cells})}
  })
}
async function maintenance(db:Database,c:Clock) {
  const due=await db.query('SELECT id FROM s_run WHERE season=$1 AND ended IS NULL AND expires<=$2 ORDER BY expires LIMIT 8',[c.s,c.ms])
  for(const row of due.rows)await resolve(db,c,-1,{raid:row.id},'sweep')
  const {rows:[next]}=await db.query('SELECT min(expires) AS wake FROM s_run WHERE season=$1 AND ended IS NULL',[c.s])
  const {rows:[queued]}=await db.query('SELECT packet FROM s_event WHERE season=$1 AND NOT sent ORDER BY revision LIMIT 1',[c.s])
  return {wake:next.wake?Number(next.wake):undefined,update:queued?.packet as Update|undefined}
}
async function act(db:Database,c:Clock,seat:number,b:Command):Promise<Reply>{
  if(b.action==='view')return db.transaction(tx=>view(tx,c,seat))
  if(['checkpoint','finish','forfeit'].includes(String(b.action)))return resolve(db,c,seat,b)
  if(b.action==='quote'||b.action==='inspect'){
    requireRule(c.ends===null||c.sec<c.ends,'Season complete.')
    return db.transaction(tx=>commit(tx,c,seat,b,''))
  }
  const id=b.id
  requireRule(typeof id==='string'&&uid.test(id),'Invalid command ID.')
  const fingerprint=JSON.stringify(Object.entries(b).sort(([a],[d])=>a<d?-1:1))
  return db.transaction(async tx=>{
    const key=[c.s,seat,id]
    const inserted=await tx.query('INSERT INTO s_request(season,seat,id,fingerprint) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',[...key,fingerprint])
    if(!inserted.rows.length){
      const prior=(await tx.query('SELECT fingerprint,response FROM s_request WHERE season=$1 AND seat=$2 AND id=$3',key)).rows[0]
      requireRule(prior.fingerprint===fingerprint,'Command ID reused with different parameters.')
      return prior.response as Reply
    }
    requireRule(c.ends===null||c.sec<c.ends,'Season complete.')
    const result=await commit(tx,c,seat,b,id)
    await tx.query('UPDATE s_request SET response=$4::jsonb WHERE season=$1 AND seat=$2 AND id=$3',[...key,JSON.stringify(result)])
    return result
  })
}

export async function executeSeason(db:Database,op:SeasonCommand,now=Date.now()):Promise<Reply>{
  try{
    const s=campaign(op.region), b=op.body??{}
    const {rows:[season]}=await db.query('SELECT starts,ends,version FROM s_campaign WHERE id=$1',[s])
    if(!season)return {error:'The test map is not ready yet.',status:404}
    const starts=Number(season.starts),ends=season.ends===null?null:Number(season.ends),at=sec(now)
    requireRule(season.version===cfg.version&&at>=starts,'Test map unavailable.')
    const c:Clock={s,ms:now,sec:ends===null?at:Math.min(at,ends),day:epoch(ends===null?at:Math.min(at,ends-1)),starts,ends}
    if(op.system==='sweep')return maintenance(db,c)
    if(op.system==='void')return await resolve(db,c,-1,b,'void')
    if(op.system==='sent'){
      await db.query('UPDATE s_event SET sent=true WHERE season=$1 AND revision=$2',[s,b.revision])
      return {done:true}
    }
    const seat=await playerSeat(db,op)
    if(seat!==0&&seat!==1)return {status:401,error:'Choose one of the two test castles.'}
    requireRule(b.rules===seasonVersion,'Reload for the latest raid rules.')
    if(b.action==='view'){
      const due=await db.query("SELECT id FROM s_run WHERE season=$1 AND ended IS NULL AND (expires<=$2 OR config->>'version'=ANY($4::text[])) AND (attacker=$3 OR defender=$3) LIMIT 8",[c.s,c.ms,seat,previousRules])
      for(const row of due.rows)await resolve(db,c,seat,{raid:row.id},'sweep')
    }
    return {...await act(db,c,seat,b),now}
  }catch(err){
    if(err instanceof Rejected)return {status:409,error:err.message}
    throw err
  }
}
