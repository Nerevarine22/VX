import { creators, realms, seedWorld } from '../src/map.ts'
import { fixture, summarize, day } from '../src/defense/metrics.ts'
import type { Snapshot } from '../src/defense/metrics.ts'
import { cards } from '../src/defense/lineup.ts'
import { schedule, settleRaid, startRaid } from '../src/raid/state.ts'
import type { Receipt } from '../src/raid/state.ts'
import { asGame, castleSummary, raidWindow, rulesVersion } from '../src/world/protocol.ts'
import type { Board, Result, Seat } from '../src/world/protocol.ts'
import { verifyRun } from '../src/world/replay.ts'

export type Query = {query:(sql:string, args?:unknown[])=>Promise<{rows:any[]}>}
export type Database = Query & {transaction:<T>(fn:(tx:Query)=>Promise<T>)=>Promise<T>}
type Action = 'session'|'start'|'defend'|'finish'|'forfeit'|'snapshot'|'maintenance'|'ack'
export type Command = {action:Action; region:string; tokenHash?:string; body?:Record<string,unknown>}
type ResponseData = Partial<Result> & {publish?:boolean; error?:string; status?:number}
const error=(message:string,status=409)=>({error:message,status})
const uuid=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/

export async function digest(token:string) {
  const data=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))
  return Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('')
}

async function summaries(db:Query, now:number):Promise<Board['summaries']> {
  const handles=creators.slice(0,2).map(c=>c.handle.slice(1))
  const {rows}=await db.query(`SELECT h.handle,s.at,s.posts FROM unnest($1::text[]) h(handle)
    CROSS JOIN LATERAL (SELECT at,posts FROM tactics_snapshots
      WHERE handle=h.handle AND at<=$2 ORDER BY at DESC LIMIT 4) s
    ORDER BY s.at DESC`,[handles,now])
  const one=(seat:Seat)=>{
    const history:Snapshot[]=rows.filter(s=>s.handle===handles[seat]).map(s=>({
      id:s.handle+'-'+s.at,at:Number(s.at),posts:s.posts,
    }))
    return history.length ? summarize(history[0],history.slice(1),'Cached') : fixture(seat,Math.floor(now/day)*day)
  }
  return [one(0),one(1)]
}

// Initialization is explicit. Re-running it never rewinds a region or replaces a key.
export async function seed(tx:Query,region:string,tokens:string[],now:number) {
  const board:Board={region,revision:0,atlasVersion:1,territory:seedWorld(),schedules:{},shields:realms.map(()=>0),
    active:null,recent:[],summaries:await summaries(tx,now)}
  await tx.query('INSERT INTO world_regions(region,board) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING',
    [region,JSON.stringify(board)])
  await tx.query(`INSERT INTO world_castles(region,id)
    SELECT $1,id FROM generate_series(0,$2::int) AS id ON CONFLICT DO NOTHING`,[region,realms.length-1])
  const existing=await read(tx,region,true)
  if (!existing.atlasVersion) {
    existing.territory={...board.territory,...existing.territory}
    existing.shields=realms.map((_,i)=>existing.shields[i] ?? 0)
    existing.atlasVersion=board.atlasVersion
    await persist(tx,existing)
  }
  for (const seat of [0,1]) {
    const key=await digest(tokens[seat])
    await tx.query(`INSERT INTO world_players(region,seat,token_hash) VALUES($1,$2,$3)
      ON CONFLICT(region,seat) DO NOTHING`,[region,seat,key])
    const {rows}=await tx.query('SELECT seat FROM world_players WHERE region=$1 AND token_hash=$2',[region,key])
    if (rows[0]?.seat!==seat) throw Error('Invitation mismatch. Existing keys preserved.')
  }
}

async function read(db:Query,region:string,lock=false):Promise<Board> {
  const {rows}=await db.query('SELECT board FROM world_regions WHERE region=$1'+(lock?' FOR UPDATE':''),[region])
  if (!rows.length) throw Error('Unknown region')
  return rows[0].board
}
async function persist(tx:Query,board:Board) {
  board.revision++
  const params=[board.region,board.revision]
  await tx.query('UPDATE world_regions SET revision=$2,board=$3::jsonb WHERE region=$1',
    [...params,JSON.stringify(board)])
  await tx.query('INSERT INTO world_outbox(region,revision) VALUES($1,$2)',params)
}

async function settle(tx:Query,board:Board,now:number,verified:ReturnType<typeof verifyRun>,expired:boolean) {
  const {run,expires}=board.active!
  const {outcome,final}=verified ?? {outcome:'loss',final:{...run.checkpoint,hp:0}}
  const attacker=run.loadout!.attacker as Seat
  const defender=run.loadout!.defender
  const result=settleRaid({...asGame(board,attacker,defender),raid:{...run,checkpoint:final}},run.id,outcome,final)
  const receipt=result.raidLog[0]
  if (receipt?.transferred.length!==3) throw Error('Invalid transfer')
  const at=expired?expires:now
  const winner=outcome==='win'?attacker:defender, loser=outcome==='win'?defender:attacker
  const {rows}=await tx.query(`UPDATE world_raids SET ended=$3,receipt=$4::jsonb
    WHERE region=$1 AND id=$2 AND ended IS NULL RETURNING id`,[board.region,run.id,at,JSON.stringify(receipt)])
  if (!rows.length) throw Error('Missing reservation')
  await tx.query(`INSERT INTO world_transfers(region,raid_id,cell,at,previous_owner,new_owner)
    SELECT $1,$2,cell,$4,$5,$6 FROM unnest($3::text[]) AS cell`,[board.region,run.id,receipt.transferred,at,loser,winner])
  board.active=null
  board.territory=result.territory
  board.shields[defender]=at+day
  board.recent.unshift({id:run.id,at,winner,loser,cells:receipt.transferred,expired})
  board.recent=board.recent.slice(0,6)
  return receipt
}

export async function execute(db:Database,cmd:Command,now=Date.now()):Promise<ResponseData> {
  const {action,region,body={}}=cmd
  if (action==='snapshot') return {board:await read(db,region),now}
  if (action==='ack') {
    await db.query('DELETE FROM world_outbox WHERE region=$1 AND revision<=$2',[region,body.revision])
    return {}
  }
  if (action==='maintenance') return db.transaction(async tx=>{
    const board=await read(tx,region,true)
    let changed=false
    if (board.active && board.active.expires<=now) {
      await settle(tx,board,now,null,true)
      changed=true
    }
    const next=await summaries(tx,now)
    if (next.some((s,i)=>board.summaries[i].id!==s.id)) { board.summaries=next; changed=true }
    if (changed) await persist(tx,board)
    const pending=changed || !!(await tx.query('SELECT 1 FROM world_outbox WHERE region=$1 LIMIT 1',[region])).rows.length
    return {board,now,publish:pending}
  })
  const {rows}=await db.query('SELECT seat FROM world_players WHERE region=$1 AND token_hash=$2',[region,cmd.tokenHash])
  if (!rows.length) return error('Invalid castle invite.',401)
  const seat=rows[0].seat as Seat
  if (action==='session') return {seat,board:await read(db,region),now}
  if (body.rules!==rulesVersion) return error('The rules have changed. Reload this page.')
  const id=body.id
  if (action!=='defend' && (typeof id!=='string' || !uuid.test(id))) return error('Invalid raid ID.',400)

  // Replay before taking the region lock. Recheck the reservation inside the transaction.
  let verified:ReturnType<typeof verifyRun>=null
  if (action==='finish') {
    const {active}=await read(db,region)
    if (active && active.run.id===id && active.run.loadout!.attacker===seat && active.expires>now) {
      verified=verifyRun(active.run,body.trace,now)
      if (!verified) return error('The combat replay did not verify.',422)
    }
  }
  return db.transaction(async tx=>{
    const board=await read(tx,region,true)
    const response=(receipt?:Receipt,publish=false)=>({board,now,seat,receipt,publish})
    if (board.active && now>=board.active.expires) {
      await settle(tx,board,now,null,true)
      await persist(tx,board)
    }
    if (action==='finish' || action==='forfeit' || action==='start') {
      const previous=await tx.query('SELECT receipt FROM world_raids WHERE region=$1 AND id=$2 AND attacker=$3',[region,id,seat])
      if (previous.rows[0]?.receipt) return response(previous.rows[0].receipt,true)
      if (action==='start' && previous.rows.length) return response(undefined,true)
    }
    if (action==='finish' || action==='forfeit') {
      if (!board.active || board.active.run.id!==id || board.active.run.loadout!.attacker!==seat) return error('Raid not found.',404)
      if (action==='finish' && !verified) return error('Invalid replay.',422)
      const receipt=await settle(tx,board,now,verified,false)
      await persist(tx,board)
      return response(receipt,true)
    }
    if (body.revision!==board.revision) return error('The map changed. Review the latest border and try again.')
    if (action==='defend') {
      const order=body.cards
      if (!Array.isArray(order) || order.length!==3 || new Set(order).size!==3 ||
        !order.every(c=>cards.includes(c))) return error('Choose three different cards.',400)
      board.schedules=schedule(asGame(board,seat),seat,order,now).schedules!
    } else if (action==='start') {
      const other=body.defender
      if (typeof other!=='number' || !Number.isInteger(other) || other<0 || other>=realms.length || other===seat)
        return error('Select another castle.',400)
      if (other>=2 && !board.atlasVersion) return error('The frontier is being expanded. Try again shortly.')
      if (board.active) return error('A raid is already in progress.')
      if (board.shields[other]>now) return error('This castle is shielded.')
      const run=startRaid(asGame(board,seat,other),now,castleSummary(board,other,now)).raid
      if (!run) return error('No legal border tiles are available.')
      run.id=id as string
      await tx.query(`INSERT INTO world_raids(region,id,attacker,defender,started,run)
        VALUES($1,$2,$3,$4,$5,$6::jsonb)`,[region,id,seat,other,now,JSON.stringify(run)])
      board.active={run,expires:now+raidWindow}
    } else return error('Unknown action.',400)
    await persist(tx,board)
    return response(undefined,true)
  })
}
