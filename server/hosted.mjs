import { timingSafeEqual } from 'node:crypto'
import { embedCache } from './embed.mjs'
import { castles } from './provider.mjs'
import { readCache, refreshPostgres, withDatabase } from './postgres.mjs'

// The page is identical for every visitor. Browser-local progress never reaches the server.
export function gamePage(html,{env=process.env,connect=withDatabase}={}) {
  return async (req,res)=>{
    if (req.method!=='GET' && req.method!=='HEAD') {
      res.writeHead(405,{Allow:'GET, HEAD'})
      return res.end()
    }
    let page=html
    const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}
    if (env.DATABASE_URL) {
      try {
        const cache=await connect(env.DATABASE_URL,db=>readCache(db))
        page=embedCache(html,cache)
        if (Object.values(cache.accounts).some(a=>a.snapshot)) {
          headers['Cache-Control']='public, max-age=0, must-revalidate'
          headers['Vercel-CDN-Cache-Control']='public, s-maxage=120'
        }
      } catch {
        console.warn('Metrics database unavailable. Serving the game with demo metrics.')
      }
    }
    res.writeHead(200,headers)
    res.end(req.method==='HEAD' ? undefined : page)
  }
}

function authorized(header,secret) {
  if (typeof header!=='string' || !secret || secret.trim().length<16) return false
  const actual=Buffer.from(header)
  const expected=Buffer.from('Bearer '+secret)
  return actual.length===expected.length && timingSafeEqual(actual,expected)
}

// Vercel Cron sends an authenticated GET. Never use a parameter supplied by
// the caller to choose an account, provider endpoint or clock.
export function dailyJob({env=process.env,connect=withDatabase,send=fetch,download=fetch,clock=Date.now}={}) {
  return async (req,res)=>{
    const reply=(code,data)=>{
      res.writeHead(code,{'Cache-Control':'no-store','Content-Type':'application/json'})
      res.end(JSON.stringify(data))
    }
    if (req.method!=='GET') return reply(405,{error:'GET required.'})
    if ((env.VERCEL_ENV && env.VERCEL_ENV!=='production') ||
        !authorized(req.headers.authorization,env.CRON_SECRET)) {
      return reply(401,{error:'Unauthorized.'})
    }
    const key=()=>env.TWITTERAPI_IO_KEY?.trim()
    if (!env.DATABASE_URL || !key()) return reply(503,{error:'Metrics integration is not configured.'})
    try {
      const results=await connect(env.DATABASE_URL,async db=>{
        const results={}
        for (const home of Object.keys(castles)) {
          const {status}=await refreshPostgres(db,home,{key,send,download,clock})
          results[home]=status===200 ? 'saved' : status===429 ? 'limited' : 'failed'
        }
        return results
      })
      return reply(Object.values(results).includes('failed')?502:200,results)
    } catch {
      return reply(503,{error:'Metrics storage unavailable. No retry.'})
    }
  }
}
