import test from 'node:test'
import assert from 'node:assert/strict'
import { challenge, newGame, startDuel, settle } from '../src/duel.ts'
import { DAY } from '../src/engagement.ts'
import { advanceRaidClock, checkpoint, migrate, previewRaid, settleRaid, startRaid } from '../src/raid/state.ts'
import { creators, count, foundingTiles, legalTrio, protectedTiles, seedMap, transfer } from '../src/map.ts'
import { defense, medianEngagement, tierFor, tiers } from '../src/raid/defense.ts'
import { createCombat, step, STEP } from '../src/raid/combat.ts'

const now = Date.UTC(2026,11,16,10)
const fresh = () => startRaid(newGame(),now)
const cp = (room,hp = 83) => ({ room,hp,seconds:40*room,kills:room*4 })
const savedCopy = game => migrate(JSON.parse(JSON.stringify(game)))

test('v1 saves retain the board, duel, XP, log and mock clock', () => {
  const game = startDuel({...newGame(),xp:4810,offset:96000},now)
  const { territory, xp, opponent, scenario, offset, match, history } = game
  const legacy = { territory,xp,opponent,scenario,offset,match,history }
  const restored = savedCopy(legacy)
  assert.deepEqual(restored.match,match)
  assert.deepEqual(restored.territory,territory)
  assert.equal(restored.xp,xp)
  assert.equal(restored.offset,offset)
  assert.equal(restored.mode,'duel')
  assert.equal(restored.raid,null)
  assert.strictEqual(startRaid(restored,now),restored)
  const done = settle(restored,now+DAY)
  assert.equal(count(done.territory,0),21)
  const loaded = savedCopy(done)
  assert.deepEqual(settle(loaded,now+DAY*2),done)
  assert.deepEqual(savedCopy({...legacy,match:null}).mode,'raid')
})

test('one immovable founding hex and capital per creator, checked at selection AND transfer', () => {
  const territory = seedMap()
  assert.equal(protectedTiles.size,12)
  creators.forEach((creator,id) => {
    for (const tile of [creator.home,foundingTiles[id]]) {
      assert.equal(territory[tile],id)
      assert.ok(protectedTiles.has(tile))
      assert.strictEqual(transfer(territory,id,id===1?0:1,[tile,'H6','H7']),territory)
    }
  })
  for (const id of [1,2]) {
    const {stakes} = challenge(territory,id)
    assert.ok(legalTrio(territory,id,0,stakes.win))
    assert.ok(legalTrio(territory,0,id,stakes.loss))
    assert.equal([...stakes.win,...stakes.loss].some(hex=>protectedTiles.has(hex)),false)
  }
  const compromised = fresh()
  compromised.raid.stakes.loss = ['E6','G6','G7']
  assert.deepEqual(settleRaid(compromised,compromised.raid.id,'loss',cp(0,0)).territory,territory)
  const duel = startDuel(newGame(),now)
  duel.match.stakes.win = ['J6','H6','H7']
  assert.deepEqual(settle(duel,now+DAY).territory,territory)
})

test('eligibility blocks unrelated creators and either missing legal trio', () => {
  for (const opponent of [0,3,4,5]) {
    const g = {...newGame(),opponent}
    assert.ok(previewRaid(g).reason)
    assert.strictEqual(startRaid(g,now),g)
  }
  for (const side of ['win','loss']) {
    const g = newGame()
    const owner = side==='win'?1:0
    for (const [k,id] of Object.entries(g.territory)) {
      if (id===owner && !protectedTiles.has(k) && !['G5','H5'].includes(k)) delete g.territory[k]
    }
    assert.ok(previewRaid(g).reason)
    assert.strictEqual(startRaid(g,now),g)
  }
})

test('median uses only ten newest originals and matches the bracket benchmark', () => {
  const posts = Array.from({length:12},(_,i) => ({id:String(i),at:i,kind:'original',likes:i,replies:1,reposts:2,quotes:3}))
  posts.push({...posts[2], at:40,kind:'reply',likes:2000},{...posts[2], at:41,kind:'repost',likes:2000})
  assert.equal(medianEngagement(posts),12.5)
  assert.deepEqual(defense(1),{score:318,benchmark:300,ratio:1.06,count:5,tier:'Standard'})
  assert.equal(defense(2).tier,'Light')
  assert.equal(defense(4).tier,'Heavy')
  assert.deepEqual([.799,.8,1.2,1.201].map(tierFor),['Light','Standard','Standard','Heavy'])
})

test('practice locks the run, rejects duplicate entry and drops the checkpoint on reload', () => {
  for (const tier of tiers) {
    let g = startRaid({...newGame(),override:tier},now)
    assert.strictEqual(startDuel(g,now),g)
    assert.strictEqual(startRaid(g,now),g)
    assert.strictEqual(advanceRaidClock(g,DAY),g)
    const locked = structuredClone(g.raid)
    g = checkpoint(g,locked.id,cp(1))
    assert.deepEqual(g.raid,{...locked,checkpoint:cp(1)})
    assert.equal(savedCopy(g).raid,null)
    assert.ok(startRaid(savedCopy(g),now).raid)
    assert.equal(createCombat(tier,cp(1)).enemies.filter(e=>e.kind==='archer').length,tiers.indexOf(tier))
    assert.strictEqual(settleRaid(g,locked.id,'win',cp(1)),g)
  }
})

for (const outcome of ['win','loss']) test(outcome+' changes just three practice tiles, with no cooldown on the actual map', () => {
  const map = newGame()
  const baseline = structuredClone(map)
  let g = startRaid(map,now)
  const {id,stakes} = g.raid
  g = checkpoint(g,id,cp(1))
  g = checkpoint(g,id,cp(2))
  const final = cp(2,outcome==='win'?52:0)
  const result = settleRaid(g,id,outcome,final)
  assert.equal(result.raid,null)
  assert.equal(result.report,true)
  assert.equal(count(result.territory,0),outcome==='win'?21:15)
  assert.deepEqual(Object.keys(g.territory).filter(k => g.territory[k]!==result.territory[k]).sort(),[...stakes[outcome]].sort())
  assert.strictEqual(settleRaid(result,id,outcome,final),result)
  assert.deepEqual(map,baseline)
  const next = startRaid(map,now)
  assert.notEqual(next.raid.id,id)
  assert.deepEqual(next.raid.stakes,stakes)
  assert.strictEqual(settleRaid(next,id,outcome,final),next)
})

test('a legacy result and shield never block replay or erase already earned territory',()=>{
  const g=fresh()
  const legacy=settleRaid(g,g.raid.id,'loss',cp(0,0))
  legacy.raidLog[0].shieldUntil=now+DAY
  const restored=savedCopy(legacy)
  assert.equal(restored.report,false)
  assert.deepEqual(restored.territory,legacy.territory)
  assert.deepEqual(restored.raidLog,legacy.raidLog)
  assert.equal(previewRaid(restored).reason,'')
  assert.ok(startRaid(restored,now).raid)
})

test('contact does not hurt, attacks warn, dodge has cooldown, idle player loses', () => {
  const s = createCombat('Standard',cp(0,100))
  const input = {move:{x:0,y:0},aim:{x:600,y:700},fire:false,dodge:false}
  s.player = {x:s.enemies[0].x,y:s.enemies[0].y}
  for(let i=0;i<2/STEP;i++) step(s,input)
  assert.equal(s.hp,100)
  assert.ok(s.enemies.some(e=>e.windup.length))
  step(s,{...input,dodge:true})
  assert.ok(s.cooldown>1)
  for (let i=0;i<60/STEP;i++) step(s,input)
  assert.equal(s.phase,'defeat')
})
