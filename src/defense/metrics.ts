import { roll } from '../world/atlas.ts'

// Domain types shared by the local collector and the offline fixture.
export const fields = ['viewCount','replyCount','quoteCount','retweetCount'] as const
export type Field = typeof fields[number]
export type Values = Record<Field, number | null>
export interface Post extends Values { id:string; createdAt:number }
export interface Snapshot { id:string; at:number; posts:Post[] }
export const hour = 3600000
export const day = 24*hour
export const tolerance = 2*hour
export const pendingLabel = 'Totals on posts published in the last 24h · baseline pending'
export type Source = 'Live' | 'Cached' | 'Mock'

export function summarize(latest: Snapshot, previous: Snapshot[], source: Source) {
  const distance = (s: Snapshot) => Math.abs(latest.at-s.at-day)
  const baseline = previous.filter(s => distance(s)<=tolerance).sort((a,b) => distance(a)-distance(b))[0]
  const oldById = new Map(baseline?.posts.map(p=>[p.id,p]))
  const current = new Set(latest.posts.map(p=>p.id))
  const dropped = baseline?.posts.filter(p => !current.has(p.id)).length ?? 0
  const counts = { viewCount:0, replyCount:0, quoteCount:0, retweetCount:0 }
  const values: Values = { viewCount:null, replyCount:null, quoteCount:null, retweetCount:null }
  let matched=0, fresh=0, unpaired=0
  for (const p of latest.posts) {
    const old = oldById.get(p.id)
    if (p.createdAt > latest.at) continue
    if (old) matched++
    else if (p.createdAt > (baseline?.at ?? latest.at-day)) fresh++
    else { if (baseline) unpaired++; continue }
    for (const k of fields) {
      const before = old ? old[k] : 0
      const after = p[k]
      if (before === null || after === null) continue
      // A count can fall. Preserve the signed difference, even for a removal.
      values[k] = (values[k] ?? 0) + after - before
      counts[k]++
    }
  }
  return {
    source, id:latest.id, at:latest.at, baselineId:baseline?.id ?? null, baselineAt:baseline?.at ?? null,
    posts:latest.posts.length, matched, fresh, dropped, unpaired,
    coverage: matched + fresh + unpaired + dropped, counts, values,
  }
}
export type Summary = ReturnType<typeof summarize>

// Two complete, reproducible pages. These are never inserted in the paid history.
export function fixture(id:number, now:number): Summary {
  const at = Math.floor(now/hour)*hour
  const amounts = [[64320,83,15,54],[32180,76,14,32],[18550,32,4,17],[87520,151,18,58],[149260,211,35,114],[7820,24,6,17]][id] ??
    [21000,72,18,25].map((limit,i)=>Math.floor(roll(id,8+i)*limit))
  const old:Post[] = [], recent:Post[] = []
  const split = (total:number,i:number) => Math.floor(total/10) + Number(i<total%10)
  for (let i=0;i<10;i++) {
    const p = {id:'fixture-'+id+'-'+i,createdAt:at-(i*4+3)*hour,
      viewCount:5000,replyCount:22,quoteCount:3,retweetCount:8}
    if (p.createdAt<=at-day) old.push(p)
    const next = {...p}
    fields.forEach((k,j)=> {next[k] = (p.createdAt<=at-day ? p[k] : 0) + split(amounts[j],i)})
    recent.push(next)
  }
  return summarize({id:'mock-'+id+'-'+at,at,posts:recent},[{id:'mock-'+id+'-'+(at-day),at:at-day,posts:old}],'Mock')
}
