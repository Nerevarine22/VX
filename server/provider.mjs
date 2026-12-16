import { day, hour, fields } from '../src/defense/metrics.ts'
import { downloadAvatar } from './avatar.mjs'

// This is the only allowlist. HTTP requests identify a castle, never a URL or username.
export const castles = Object.freeze({ E6:'fabriziodegeno', J6:'CrypoTerri' })
export const limits = Object.freeze({ perDay:2, cooldown:22*hour })

function count(v) {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v
  return Number.isSafeInteger(n) && n >= 0 ? n : null
}

export function originals(body, handle, at) {
  const rows = body?.data?.tweets
  if (body?.status !== 'success' || !Array.isArray(rows)) throw new Error('Invalid page')
  const posts = new Map()
  for (const row of rows) {
    if (!row || row.isReply || row.inReplyToId || row.isRetweet || row.isRepost ||
      row.retweeted_tweet?.id || row.retweetedTweet?.id || /^RT @/.test(row.text ?? '')) continue
    if (row.author?.userName && row.author.userName.toLowerCase() !== handle.toLowerCase()) continue
    if (typeof row.id !== 'string' || !/^\d+$/.test(row.id)) continue
    const createdAt=Date.parse(row.createdAt)
    if (!Number.isFinite(createdAt) || createdAt>at) continue
    const post = {id:row.id, createdAt}
    for (const key of fields) post[key] = count(row[key])
    posts.set(row.id,post)
  }
  const result = [...posts.values()].sort((a,b)=>b.createdAt-a.createdAt).slice(0,20)
  if (!result.length || !result.some(p=>fields.some(k=>p[k]!==null))) throw new Error('Empty page')
  return result
}

export const midnight = ms => Math.floor(ms/day)*day
export function availableAt(now,remaining,last,capture) {
  const latest=Math.max(last??0,capture??0)
  return Math.max(!remaining || latest>=midnight(now) ? midnight(now)+day : 0,
    latest ? latest+limits.cooldown : 0)
}

// Both storage implementations commit the reservation before contacting the provider.
// All failures consume it, even when the function is interrupted before saving.
export async function refreshCastle(home,store,{key,clock=Date.now,send=fetch,download=fetch}) {
  if (!Object.hasOwn(castles,home)) return { status:404, error:'Unknown castle.' }
  const handle=castles[home]
  const secret=key()
  if (!secret) return { status:503, error:'No key configured. Using saved data.' }
  const id=await store.reserve(handle,clock())
  if (id===null) return { status:429, error:'Daily limit or cooldown active.' }
  try {
    const url=new URL('https://api.twitterapi.io/twitter/user/last_tweets')
    url.searchParams.set('userName',handle)
    url.searchParams.set('includeReplies','false')
    const response=await send(url,{method:'GET',redirect:'error',headers:{'X-API-Key':secret},signal:AbortSignal.timeout(15000)})
    if (!response.ok) throw new Error('Provider unavailable')
    const body=await response.json()
    const at=clock()
    const posts=originals(body,handle,at)
    await store.save(id,handle,at,posts)
    if (!store.avatarUrl) return { status:200 }
    // Pictures are optional. A failed or unchanged image leaves the old one intact.
    try {
      const avatar=await downloadAvatar(handle,body.data.tweets,await store.avatarUrl(handle),download)
      if (avatar) await store.saveAvatar(handle,avatar)
    } catch { /* keep cached portrait */ }
    return { status:200 }
  } catch {
    await store.fail(id)
    return { status:502, error:'Refresh failed. Previous data kept. No retry.' }
  }
}
