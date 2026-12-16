import { readFileSync } from 'node:fs'
import { collector } from './collector.mjs'

// Only the summary of locally stored counters enters the HTML. No browser polling.
export function embed(html, store, dev) {
  const payload=JSON.stringify({...store.read(),dev}).replaceAll('<','\\u003c')
  return html.replace('</head>','<script id="castle-cache" type="application/json">'+payload+'</script></head>')
}

export function middleware(store, dev) {
  return async (req,res,next)=>{
    const {url,method,headers}=req
    const host=headers.host ?? ''
    const reply=(status,body)=>{
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify(body))
    }
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return reply(403,{error:'Local only.'})
    if (/^\/(?:\.env|server\/|data\/)/i.test(url)) return reply(404,{error:'Unavailable.'})
    if (!url.startsWith('/api/')) return next()
    const match=/^\/api\/defense\/refresh\/([A-Z][0-9]{1,2})$/.exec(url)
    if (!dev || !match) return reply(404,{error:'Unavailable.'})
    if (method!=='POST' || headers.origin!=='http://'+host || headers['x-castle-action']!=='refresh') {
      return reply(403,{error:'Use the local defense panel.'})
    }
    try {
      const {status,error}=await store.refresh(match[1])
      return reply(status,{error,...store.read(status===200 ? match[1] : undefined),dev})
    } catch {
      return reply(500,{error:'Unable to save a snapshot. Check local storage.'})
    }
  }
}

export function localDefense() {
  let store
  function serve(server,dev) {
    store=collector()
    server.httpServer?.once('close',()=>store.close())
    server.middlewares.use(middleware(store,dev))
    if (!dev) server.middlewares.use((req,res,next)=>{
      if (req.method!=='GET' || !['/','/index.html'].includes(req.url.split('?')[0])) return next()
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
      res.end(embed(readFileSync('dist/index.html','utf8'),store,false))
    })
  }
  return {
    name:'local-castle-defense',
    configureServer(server) { serve(server,true) },
    configurePreviewServer(server) { serve(server,false) },
    transformIndexHtml(html) { return store ? embed(html,store,true) : html },
  }
}
