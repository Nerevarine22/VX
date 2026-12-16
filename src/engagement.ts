import type { CreatorId } from './map.ts'

export type Scenario = 'win' | 'loss' | 'tie'
export const scenarios: Scenario[] = ['win', 'loss', 'tie']
export const HOUR = 3_600_000
export const DAY = 24 * HOUR
const MINUTE = 60_000

// Absolute UTC timestamps in milliseconds. Deltas are increments, never snapshots.
export interface Post {
  id: string
  author: CreatorId
  publishedAt: number
  text: string
}

export const metrics = ['likes', 'replies', 'reposts', 'quotes'] as const
export type Metrics = Record<typeof metrics[number], number>
export interface EngagementEvent extends Metrics {
  postId: string
  at: number
}

export interface EngagementProvider {
  posts(authors: readonly CreatorId[], from: number, until: number): readonly Post[]
  events(postIds: readonly string[], through: number): readonly EngagementEvent[]
}

export type PostScore = Post & Metrics & { score: number }

export function scoreDuel(provider: EngagementProvider, opponent: CreatorId, start: number, now: number) {
  const deadline = start + DAY
  const through = Math.min(now, deadline)
  const posts = new Map<string, PostScore>()
  for (const post of provider.posts([0, opponent], start, through)) {
    if (post.author !== 0 && post.author !== opponent) continue
    if (post.publishedAt < start || post.publishedAt >= deadline || post.publishedAt > through) continue
    posts.set(post.id, { ...post, likes: 0, replies: 0, reposts: 0, quotes: 0, score: 0 })
  }
  for (const event of provider.events([...posts.keys()], through)) {
    const post = posts.get(event.postId)
    if (!post || event.at < post.publishedAt || event.at > through) continue
    for (const metric of metrics) {
      post[metric] += event[metric]
      post.score += event[metric]
    }
  }
  const feed = [...posts.values()].sort((a, b) => b.publishedAt - a.publishedAt)
  const total = (author: CreatorId) => feed.reduce((sum, p) => sum + (p.author === author ? p.score : 0), 0)
  return { yours: total(0), theirs: total(opponent), feed }
}

type Fixture = [number, string, number, number, number, number]
const yourPosts: Fixture[] = [
  [0, 'First light over the river. Who’s building today?', 245, 41, 22, 6],
  [38, 'A sketch a day for 100 days. Here’s the first week.', 334, 34, 59, 13],
  [261, 'My entire studio fits in a backpack now.', 152, 20, 17, 6],
  [678, 'Five lessons from shipping my first game.', 471, 46, 83, 24],
  [1202, 'One last look at the valley before sunset.', 169, 23, 14, 5],
]
const theirPosts: Fixture[] = [
  [0, 'What’s the most useful thing you made this week?', 168, 72, 18, 12],
  [54, 'A tiny guide to finding your creative rhythm.', 287, 36, 68, 14],
  [198, 'The best part of working outside the city.', 213, 24, 11, 4],
  [550, 'Here’s how I plan a whole month in one afternoon.', 178, 52, 75, 23],
]
// The last increment arrives exactly at the 24-hour deadline.
const closingPost: Record<Scenario, Fixture> = {
  win:  [1260, 'Some ideas need a walk through the woods.', 231, 36, 19, 7],
  loss: [1260, 'Some ideas need a walk through the woods.', 607, 66, 54, 20],
  tie:  [1260, 'Some ideas need a walk through the woods.', 411, 62, 41, 15],
}

// Each fixture has a fixed publication time and engagement curve. The final
// post decides the scenario. All earlier events are identical across branches.
export class MockEngagementProvider implements EngagementProvider {
  private readonly timeline: Post[] = []
  private readonly increments: EngagementEvent[] = []

  constructor(start: number, opponent: CreatorId, scenario: Scenario) {
    const add = (author: CreatorId, fixtures: Fixture[]) => {
      fixtures.forEach(([minutes, text, likes, replies, reposts, quotes], index) => {
        const publishedAt = start + minutes * MINUTE
        const id = `mock-${start}-${author}-${index}`
        this.timeline.push({ id, author, publishedAt, text })
        const counts = [likes, replies, reposts, quotes]
        let prior = [0, 0, 0, 0]
        for (const [delay, share] of [[0, .09], [12, .23], [45, .51], [105, .74], [180, 1]]) {
          const next = counts.map(total => Math.floor(total * share))
          const [l, r, s, q] = next.map((n, i) => n - prior[i])
          this.increments.push({ postId: id, at: publishedAt + delay * MINUTE, likes: l, replies: r, reposts: s, quotes: q })
          prior = next
        }
      })
    }
    add(0, yourPosts)
    add(opponent, [...theirPosts, closingPost[scenario]])
    const postId = this.timeline.at(-1)!.id
    // A late arrival deliberately sits beyond the scoring cutoff.
    this.increments.push({ postId, at: start + DAY + 1, likes: 500, replies: 0, reposts: 0, quotes: 0 })
  }

  posts(authors: readonly CreatorId[], from: number, until: number) {
    return this.timeline.filter(p => authors.includes(p.author) && p.publishedAt >= from && p.publishedAt <= until)
  }

  events(postIds: readonly string[], through: number) {
    return this.increments.filter(e => postIds.includes(e.postId) && e.at <= through)
  }
}
