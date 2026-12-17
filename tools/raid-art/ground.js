import { paving } from './inlay.js'
import { channel } from '../../src/raid/field.ts'

const { abs,sin,cos,min,max,hypot,floor }=Math
const limit=t=>min(1,max(0,t))
const fade=t=>t*t*(3-2*t)
function noiseTable(rand) {
  const table=Float32Array.from({length:65536},()=>rand()*2-1)
  const v=(x,y)=>table[(x&255)+(y&255)*256]
  return (x,y,s)=>{
    const i=floor(x/s),j=floor(y/s)
    const a=fade(x/s-i),b=fade(y/s-j)
    return (v(i,j)*(1-a)+v(i+1,j)*a)*(1-b)+(v(i,j+1)*(1-a)+v(i+1,j+1)*a)*b
  }
}
function path(stage,y) {
  return 768+[70*sin((y-190)/142)-27*sin(y/89),-47*sin(y/103),32*sin(y/119)][stage]
}
function edge(stage,x,y) {
  if(stage===2)return hypot(x-768,(y-538)*1.17)-484
  const w=stage===0?514:255+.36*(y-210)
  return max(abs(x-768)-w,175-y,y-(stage===0?860:943))
}
export function ground(c,stage,rand) {
  const n=noiseTable(rand)
  const layer=c.createImageData(1536,1024)
  const base=[[99,148,78],[156,137,67],[104,138,92]][stage]
  const dirt=[[187,152,105],[188,141,99],[175,157,123]][stage]
  for(let y=0,i=0;y<1024;y++) {
    const mid=path(stage,y),river=channel(stage,y)
    const w=65+11*sin(.024*y)+12*cos(.011*y)
    for(let x=0;x<1536;x++,i+=4){
      const fine=n(x,y,6),blot=n(x,y,46),small=n(x,y,18)
      const noise=blot*.54+small*.34+fine*.12
      const terrain=n(x,y,142)
      const bank=min(abs(x-river)-w, stage===1&&x>502&&x<1154 ? y-64+8*cos(x*.05):999)+noise*22
      let r,g,b
      if(bank<17){
        const deep=limit(-bank/47)
        const sparkle=n(x,y*3,20)*6+blot*4
        const surf=51*max(0,1-abs(bank+3)/4)
        const sand=limit(bank/11)
        r=59-33*deep+sparkle+surf+sand*154
        g=167-68*deep+sparkle+surf+sand*16
        b=166-46*deep+sparkle+surf-sand*33
      } else {
        const margin=edge(stage,x,y)
        const bankshade=limit((42-bank)/28)
        const track=abs(x-mid)
        const branch=stage===0 ? abs(y-487-66*sin(x/175+.3))+.264*max(0,x-757) : 999
        const fork=stage===1?abs(y-395-145*sin(x/313))+.31*max(0,x-650):999
        const clear=hypot((x-768)*.74,y-522)
        const scruff=max(.44*limit(1-clear/380),.55*limit(1-abs(margin+23)/36))
        const road=min(track-69,branch-39,fork-44,stage===2?abs(hypot(x-768,(y-538)*1.17)-307)-45:999)
        const grain=n(x*3,y,17)
        const ruts=limit(1-abs(track-41)/9)*(.54+grain*.4)
        const wear=limit(max(scruff+noise*.415,(2-road)/55+.47+noise*1.32,bankshade))
        const openness=1-limit((margin+18)/128)
        const light=(.935+.087*openness+terrain*.146+noise*.157+fine*.036+(rand()-.5)*.043-ruts*.148)
        const moss=(1-wear)*n(x-42,y+37,102)
        r=(base[0]+moss*24+(dirt[0]-base[0])*wear)*light
        g=(base[1]+moss*8+(dirt[1]-base[1])*wear)*light
        b=(base[2]-moss*13+(dirt[2]-base[2])*wear)*light
      }
      layer.data[i]=r
      layer.data[i+1]=g
      layer.data[i+2]=b
      layer.data[i+3]=255
    }
  }
  c.putImageData(layer,0,0)
  let wearSeed=9091+stage
  paving(c,stage,()=>((wearSeed=Math.imul(wearSeed,16807)>>>0)/4294967296))
  // Scuff the stone so the insignia catches the same dust as the track.
  const patch=c.getImageData(572,376,392,312)
  for(let j=0;j<312;j++)for(let i=0;i<392;i++) {
    const x=i+572,y=j+376,dx=Math.abs(x-768),dy=Math.abs(y-532)*1.25
    const dist=Math.max(dy,.866*dx+.5*dy)/(stage===2?1.35:1)
    if(dist>118)continue
    const p=(j*392+i)*4
    const worn=.085+.41*limit((dist-87)/27)*limit(n(x,y,18)+.67)
    const light=1+.059*n(x,y,23)+.068*n(x,y,5)+.065*n(x,y,1.77)
    for(let k=0;k<3;k++)patch.data[p+k]=light*(patch.data[p+k]*(1-worn)+layer.data[(y*1536+x)*4+k]*worn)
  }
  c.putImageData(patch,572,376)
  // Patches of short grass, flowers and loose chips at the verges.
  function tri(x,y,w,h,k,color) {
    c.fillStyle=color
    c.beginPath()
    c.moveTo(x-w*.5,y)
    c.lineTo(x+k,y-h)
    c.lineTo(x+w*.5,y)
    c.fill()
  }
  for(let j=0;j<3500;j++) {
    const x=rand()*1536,y=rand()*1024
    const bank=abs(x-channel(stage,y))-65-11*sin(.024*y)-12*cos(.011*y)
    if(bank<3){
      c.fillStyle='rgba(196,255,244,'+rand()*.57+')'
      c.fillRect(x,y,rand()*26+2,rand()*1.7+.4)
      continue
    }
    const track=abs(x-path(stage,y))<86
    const gravel=rand()<.25||track
    const fringe=edge(stage,x,y)>-58
    const bloom=!gravel && rand()<(fringe?.2:.053)
    const accent=rand()>.39?'#fff0c6':'#efae47'
    const scale=(fringe?1.5:.85)*(.59+rand()*.88)
    if(!fringe&&rand()<.45)continue
    for(let k=0;k<3+rand()*6;k++) {
      const a=x+rand()*42-21,b=y+rand()*23-11
      const h=(2+rand()*6)*scale
      if(!fringe && hypot(a-768,(b-532)*1.25)<113)continue
      if(gravel) {
        tri(a,b,h*1.6,h*.41,-h*.3,'#644c333d')
        tri(a,b-1,h,h*.46,0,'#ffe6a551')
      } else {
        tri(a+2,b,h*.69,-h*.26,h,'#433d2b49')
        tri(a,b,h*.46,h,h*.39,'#384a2654')
        tri(a,b,h*.33,h*.76,-h*.41,'#e5e883b0')
        if(bloom){
          c.fillStyle=accent
          c.fillRect(a-1,b-h,2.8*scale,2.6*scale)
        }
      }
    }
  }
}
