// Serve only the compiled duel and its imported resources on one local subnet.
// No Vite dev server, file serving, proxy, local seats or API routes.
import { networkInterfaces } from 'node:os'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { build } from 'vite'

const networks=Object.values(networkInterfaces()).flat().filter(n=>n.family==='IPv4'&&!n.internal&&
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address))
const network=process.argv[2]?networks.find(n=>n.address===process.argv[2]):networks[0]
if(!network)throw Error('Connect to a private LAN and run npm run duel:phone again.')
const {address,netmask}=network
const ipv4=str=>str.split('.').reduce((n,x)=>(n<<8)|Number(x),0)
const mask=ipv4(netmask)|0xffffff00
const port=4189,host=address+':'+port
const {output}=await build({
  configFile:false,envFile:false,publicDir:false,logLevel:'error',
  build:{write:false,rollupOptions:{input:'src/season/duelLocal.ts'}},
})
const mime={'.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.webp':'image/webp',
  '.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'}
const files=new Map()
let head=''
for(const chunk of output){
  const type=mime[extname(chunk.fileName)]
  if(!type)continue
  const src='/'+chunk.fileName
  files.set(src,{type,body:chunk.type==='chunk'?chunk.code:chunk.source})
  if(type==='text/css')head+=' <link rel="stylesheet" href="'+src+'">'
  if(chunk.isEntry)head+=' <script type="module" src="'+src+'"></script>'
}
files.set('/',{type:'text/html; charset=utf-8',body:`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>King’s Duel · Timeline Tactics</title>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#101617"><link rel="icon" href="data:,">${head}</head>
<body><div id="ks-fight" hidden></div>
<div id="ks-screen"><div class="ks-paper">Preparing the arena…</div></div></body></html>`})
const server=createServer((req,res)=>{
  const file=files.get(req.url)
  if(req.headers.host!==host||!['GET','HEAD'].includes(req.method)||!file||
    (ipv4(req.socket.remoteAddress)&mask)!==(ipv4(address)&mask)){
    res.writeHead(404).end()
    return
  }
  res.writeHead(200,{'Content-Type':file.type,'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    'Cache-Control':req.url==='/'?'no-store':'private,max-age=86400,immutable'})
  res.end(file.body)
})
server.listen(port,address,()=>console.log('King’s Duel · LAN only · http://'+host+'/'))
