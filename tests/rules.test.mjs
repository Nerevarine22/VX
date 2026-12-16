import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advance, challenge, newGame, settle, startDuel } from '../src/duel.ts'
import { DAY, HOUR, MockEngagementProvider, scoreDuel } from '../src/engagement.ts'
import { byId, cells, count, creators } from '../src/map.ts'

const start = Date.UTC(2026, 11, 16, 12)

test('two eligible neighbors and one distinct example of each rejection', () => {
  const game = newGame()
  assert.equal(creators.length, 6)
  assert.equal(count(game.territory, 0), 18)
  assert.ok(cells.some(c => game.territory[c.id] === undefined))
  for (const id of [1,2]) {
    const result = challenge(game.territory, id)
    assert.equal(result.reason, '')
    for (const side of ['win', 'loss']) {
      const ids = result.stakes[side]
      const [owner, enemy] = side === 'win' ? [id,0] : [0,id]
      assert.equal(new Set(ids).size, 3)
      ids.forEach((key, i) => {
        assert.equal(game.territory[key], owner)
        assert.ok(byId[key].neighbors.some(n => game.territory[n] === enemy))
        if (i > 0) assert.ok(byId[key].neighbors.includes(ids[i-1]))
      })
    }
  }
  for (const opponent of [0,3,4,5]) {
    const invalid = {...game, opponent}
    assert.strictEqual(startDuel(invalid, start), invalid)
  }
  assert.match(challenge(game.territory,3).reason,/No shared border/)
  assert.match(challenge(game.territory,4).reason,/Different follower bracket/)
  assert.match(challenge(game.territory,5).reason,/bracket.*border/)
})

test('score only published posts and in-window deltas by canonical ID', () => {
  const post = (id, author, publishedAt) => ({id,author,publishedAt,text:id})
  const increment = (postId, at) => ({postId,at,likes:6,replies:2,reposts:3,quotes:1})
  const end = start + DAY
  const provider = {
    posts: () => [
      post('old',0,start-1), post('live',0,start), post('other',3,start),
      post('rival',1,end-1), post('late',0,end), post('live',0,start),
    ],
    events: () => [
      increment('old',start), increment('other',start), increment('missing',start),
      increment('live',start), increment('live',end), increment('live',end+1),
      increment('rival',start), increment('rival',end), increment('late',end),
    ],
  }
  const early = scoreDuel(provider,1,start,start+1)
  assert.equal(early.yours,12)
  assert.equal(early.theirs,0)
  assert.equal(early.feed.length,1)
  const late = scoreDuel(provider,1,start,end+DAY)
  assert.equal(late.yours,24)
  assert.equal(late.theirs,12)
  assert.equal(late.feed.length,2)
})

for (const [scenario, expected, opponentScore] of [['win',21,1548],['loss',15,2002],['tie',18,1784]]) {
  test(`${scenario} is deterministic and settles only once after serialization`, () => {
    const game = startDuel({...newGame(),scenario},start)
    const plusHour = advance(game,start,'hour')
    assert.equal(plusHour.offset,HOUR)
    assert.equal(plusHour.history.length,0)
    assert.strictEqual(settle(plusHour,start+DAY-HOUR-1),plusHour)
    const final = advance(plusHour,start,'resolve')
    assert.deepEqual(final,settle({...plusHour, offset:DAY},start))
    const saved = JSON.parse(JSON.stringify(final))
    const [result] = saved.history
    assert.equal(result.yours,1784)
    assert.equal(result.theirs,opponentScore)
    assert.equal(result.outcome,scenario)
    assert.equal(count(saved.territory,0),expected)
    assert.equal(count(saved.territory,1),34-expected)
    assert.deepEqual(result.transferred,scenario === 'tie' ? [] : game.match.stakes[scenario])
    assert.strictEqual(settle(saved,start+DAY*2),saved)
    assert.strictEqual(advance(saved,start,'resolve'),saved)
    const fixture = new MockEngagementProvider(start,1,scenario)
    assert.deepEqual(scoreDuel(fixture,1,start,start+DAY),scoreDuel(fixture,1,start,start+DAY+1))
  })
}
