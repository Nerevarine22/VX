// Private, fully offline launcher for the two existing test seats.
// The fragment is consumed before rendering. Do not place this file in public/ or share it.
import { readFileSync, writeFileSync } from 'node:fs'
import QRCode from 'qrcode'
import { creators } from '../src/map.ts'
import { appOrigin, workerOrigin } from './hosts.mjs'

const raids=process.argv.includes('--raids')
const origin=process.argv.slice(2).find(arg=>arg!=='--raids')??appOrigin
if (![appOrigin,workerOrigin].includes(origin)) throw Error('Only the configured game origins accept invitations.')
const map=raids?(await import('../src/season/land.ts')).castles:creators
const file=raids?'data/Play-Raids.html':'data/Play-World.html'
const tokens=JSON.parse(readFileSync('data/world-invites.json','utf8'))
if(tokens.length!==2 || tokens.some(t=>!/^[\w-]{43}$/.test(t))) throw Error('Check invitations')
let cards=''
for(const seat of [0,1]){
  const c=creators[seat]
  const link=origin+(raids?'/?raids&raid=auto':'/')+'#invite='+tokens[seat]
  const qr=await QRCode.toDataURL(link,{width:264,margin:4,errorCorrectionLevel:'M'})
  cards+=`<section style="--tone:${c.color}"><h2>${c.handle}</h2>
    <img width="222" height="222" src="${qr}" alt="Private invite QR for castle ${map[seat].home}">
    <a href="${link}" target="_blank" rel="noopener noreferrer">Play as ${map[seat].home} ↗</a>
    <button>Copy private link</button></section>`
}
writeFileSync(file,`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>Timeline Tactics · Castle invites</title>
<style>
body{background:#101617;color:#f3ecde;text-align:center;font:16px/1.5 system-ui;margin:5vh auto;max-width:780px;padding:12px}
h1{font:36px Georgia,serif;margin:0} h2{font-size:19px;margin:0 0 18px;color:var(--tone)}
p{color:#c1cecb} main{display:flex;justify-content:center;gap:18px;flex-wrap:wrap}
section{padding:23px;border:1px solid #3c494a;border-radius:10px;background:#161e20}
img{display:block;border-radius:5px}
a,button{display:block;box-sizing:border-box;border:0;border-radius:5px;text-decoration:none;font:inherit;cursor:pointer;width:100%}
a{background:var(--tone);color:#101617;padding:12px;margin:18px 0 6px;font-weight:650}
button{padding:9px;background:transparent;color:#eff3f0}
</style>
<h1>Timeline Tactics${raids?' · Raid playtest':''}</h1>
<p>Click a castle to play on this computer or scan its QR code on your phone.</p>
<main>${cards}</main>
<p>Keep this file private. Anyone with a link can play that castle.<br>For two players, share only the second castle’s link with someone you trust.</p>
<script>
for(const btn of document.querySelectorAll('button')) btn.onclick=async()=>{
  const url=btn.previousElementSibling.href
  try { await navigator.clipboard.writeText(url);btn.textContent='Copied' }
  catch {prompt('Copy this private invite',url)}
}
</script></html>`,{mode:0o600})
console.log('Private launcher ready in '+file+'. Keep it off public hosts.')
