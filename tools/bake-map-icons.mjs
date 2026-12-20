// Run from the project root with node tools/bake-map-icons.mjs.
// Bake the local Lucide paths into a single high-DPI alpha mask. The map
// keeps the same glyphs and can tint them with CSS without re-tessellation.
import { Trees, Mountain, Wheat, Sprout, Pickaxe, Gem, Landmark, Waves, LockKeyhole } from 'lucide'
import { chromium } from 'playwright'
import { existsSync, writeFileSync } from 'node:fs'

const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome'})
try{
  const page=await browser.newPage()
  const png=await page.evaluate(async icons=>{
    const n=48,canvas=document.createElement('canvas')
    canvas.width=n*icons.length
    canvas.height=n
    const ctx=canvas.getContext('2d')
    for(const [i,icon] of icons.entries()){
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
      for(const [name,value] of Object.entries({width:n,height:n,viewBox:'0 0 24 24',fill:'none',stroke:'white',
        'stroke-width':2,'stroke-linejoin':'round','stroke-linecap':'round'}))svg.setAttribute(name,value)
      for(const [tag,attrs] of icon){
        const path=document.createElementNS(svg.namespaceURI,tag)
        for(const [name,value] of Object.entries(attrs))path.setAttribute(name,value)
        svg.append(path)
      }
      const image=new Image()
      image.src='data:image/svg+xml,'+encodeURIComponent(new XMLSerializer().serializeToString(svg))
      await image.decode()
      ctx.drawImage(image,i*n,0)
    }
    return canvas.toDataURL().split(',')[1]
  },[Trees,Mountain,Wheat,Sprout,Pickaxe,Gem,Landmark,Waves,LockKeyhole])
  writeFileSync('src/season/plot-symbols.png',Buffer.from(png,'base64'))
}finally{await browser.close()}
