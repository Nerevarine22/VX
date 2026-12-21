// Offline UV projection and material packing for the fixed orthographic camera.
// Input is the original 1536 x 1024 court painting. No game code depends on this tool.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {chromium} from 'playwright'
const source=readFileSync(process.argv[2])
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
try{
  const page=await browser.newPage()
  const maps=await page.evaluate(async bytes=>{
    const img=new Image()
    img.src='data:image/png;base64,'+bytes
    await img.decode()
    const w=1536,h=1024
    if(img.width!==w||img.height!==h)throw Error('Expected 1536 x 1024')
    const canvas=document.createElement('canvas')
    canvas.width=w;canvas.height=h
    const c=canvas.getContext('2d',{willReadFrequently:true})
    c.drawImage(img,0,0)
    const pixels=c.getImageData(0,0,w,h).data
    const albedo=c.createImageData(w,h)
    const height=new Float32Array(w*h)
    const clamp=x=>Math.min(1,Math.max(0,x))
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      // Project the brass inlay onto the actual 9 m perimeter (450 x 360).
      const q=(x-768)/450,r=(y-538)/360
      const u=Math.max(0,Math.min(w-1.01,768+492*q-Math.sign(q)*(768*492/450-768)*clamp((Math.abs(q)-1)*450/318)))
      const bow=26*Math.min(1,q*q)
      const v=Math.max(0,Math.min(h-1.01,r<-1?(237-bow)*y/178:r>1?869-bow+(155+bow)*(y-898)/126:553-bow+316*r))
      const i=4*((u|0)+(v|0)*w),j=x+y*w,dx=u%1,dy=v%1
      for(let k=0;k<3;k++){
        const a=i+k,b=a+4*w
        albedo.data[4*j+k]=(pixels[a]*(1-dx)+pixels[a+4]*dx)*(1-dy)+(pixels[b]*(1-dx)+pixels[b+4]*dx)*dy
      }
      albedo.data[4*j+3]=255
      height[j]=albedo.data[4*j+1]*.7+albedo.data[4*j]*.3
    }
    c.putImageData(albedo,0,0)
    const color=canvas.toDataURL('image/webp',.96)
    // Half-resolution tangent normal XY. Blue separates dry stone roughness
    // from the river and reflected light. Bridges mask the water explicitly.
    canvas.width=w/2;canvas.height=h/2
    const relief=c.createImageData(w/2,h/2)
    for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
      const i=y*w+x,d=x/2+y*w/4
      const edge=Math.min(x,w-x),near=x<768
      const water=clamp((165-edge)/38)*clamp((y-112)/115)*clamp(((near?643:730)-y)/35)
        *clamp(Math.max(373-y,y-534)/25)
      const wet=water*clamp((albedo.data[i*4+2]-albedo.data[i*4]+5)/35+clamp((height[i]-120)/35))
      const dx=height[i-2]-height[i+2],dy=height[i+2*w]-height[i-2*w]
      relief.data[4*d]=128+(dx||0)*1.65
      relief.data[4*d+1]=128+(dy||0)*1.65
      relief.data[4*d+2]=wet>.01?130+125*wet:105-clamp((height[i]-52)/100)*76
      relief.data[4*d+3]=255
    }
    c.putImageData(relief,0,0)
    return [color,canvas.toDataURL('image/webp',.88)]
  },source.toString('base64'))
  for(const [i,name] of ['court','court-material'].entries()){
    const bytes=Buffer.from(maps[i].split(',')[1],'base64')
    writeFileSync('src/raid/art/'+name+'.webp',bytes)
    console.log(name,bytes.length)
  }
}finally{await browser.close()}
