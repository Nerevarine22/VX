import { roll } from '../world/atlas.ts'
import type { CreatorId } from '../map.ts'
import { realms as creators } from '../map.ts'
import { bracket, followerBand } from '../duel.ts'
import { metrics } from '../engagement.ts'
import type { Metrics } from '../engagement.ts'

export const tiers = ['Light', 'Standard', 'Heavy'] as const
export type Tier = typeof tiers[number]
export interface FixturePost extends Metrics {
  id: string
  at: number
  kind: 'original' | 'reply' | 'repost'
}

function median(numbers: number[]) {
  const a = [...numbers].sort((x,y) => x-y)
  return (a[Math.floor((a.length-1)/2)] + a[Math.floor(a.length/2)]) / 2
}

export function medianEngagement(posts: FixturePost[]) {
  const originals = posts.filter(post => post.kind === 'original').sort((a,b) => b.at-a.at).slice(0,10)
  return median(originals.map(p => metrics.reduce((total,k) => total + p[k], 0)))
}

// Fixed, fictional snapshots. The old post, reply and repost are intentionally
// present so that filtering by post type and recency matters.
function posts(handle: string, center: number): FixturePost[] {
  return [830, -24, 71, -51, 20, -9, 9, 94, -18, -70, 32, 410, 630].map((delta,i) => {
    const total = center + delta
    const replies = Math.floor(total*.14), reposts = Math.floor(total*.09), quotes = Math.floor(total*.03)
    return {
      id: handle + '-' + i, at: Date.UTC(2026, 11, 1+i),
      kind: i === 11 ? 'reply' : i === 12 ? 'repost' : 'original',
      likes: total-replies-reposts-quotes, replies, reposts, quotes,
    }
  })
}

const profiles = creators.map((c,i) => posts(c.handle, [328,318,207,418,651,94][i] ??
  Math.round((c.followers>=50000 ? 520 : 300)*(.58+roll(i,7)*.86))))
const peers = [
  [3100,90],[6000,141],[8050,123],
  [12350,234],[22800,277],[31400,300],[38700,321],[46200,385],
  [56000,424],[68700,518],[89400,597],
].map(([followers, center], i) => ({
  handle: '@peer' + i, followers, posts: posts('@peer'+i,center),
}))

export function tierFor(ratio: number): Tier {
  return ratio < .8 ? 'Light' : ratio > 1.2 ? 'Heavy' : 'Standard'
}

export function defense(id: CreatorId) {
  const pool = peers.filter(p => followerBand(p.followers) === bracket(id))
  const benchmark = median(pool.map(p => medianEngagement(p.posts)))
  const score = profiles[id] ? medianEngagement(profiles[id]) : Math.round(300*(.58+roll(id,7)*.86))
  const ratio = score/benchmark
  return { score, benchmark, ratio, count: pool.length, tier: tierFor(ratio) }
}
