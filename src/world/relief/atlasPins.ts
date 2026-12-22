import { projection, type Size, type View } from './camera.ts'
import { smooth } from './land.ts'
import chart from './chart/world.json' with {type:'json'}
import './atlasPins.css'

const {lords}=chart
type Box={left:number;right:number;top:number;bottom:number}
const crest=`<svg viewBox="0 0 36 42" aria-hidden="true">
  <path d="M18 2 33 10V28L18 40 3 28V10Z" stroke="#102123" stroke-width="4" fill="#132225"/>
  <path d="M18 2 33 10V28L18 40 3 28V10Z" stroke="currentColor" stroke-width="1.6" fill="none"/>
  <path d="M18 6 30 12V26L18 36 6 26V12Z" fill="var(--ink)"/>
  <path d="M18 6 30 12V26L18 36Z" fill="#0f2026" opacity=".32"/>
  <path d="M9 15h3v2h2v-6h2v2h4v-2h2v6h2v-2h3v12H9Z" fill="currentColor" stroke="#172327" stroke-width="1.1"/>
  <path d="M16 28v-4a2 2 0 1 1 4 0v4ZM17 17h2v3h-2Z" fill="#263638"/>
</svg>`

export function atlasPins(world:HTMLElement){
  const layer=document.createElement('div')
  layer.id='atlas-labels'
  const pins=lords.map((lord,i)=>{
    const button=document.createElement('button')
    button.className='atlas-pin'
    button.dataset.place=i?String(i):'heart'
    button.dataset.castle='atlas-'+i
    button.dataset.owner=String(i?-i:-1000)
    button.style.setProperty('--ink','#'+lord.color)
    button.setAttribute('aria-label','Zoom to '+lord.name)
    button.title=lord.name
    button.hidden=true
    button.innerHTML=crest
    const label=document.createElement('b')
    label.textContent=lord.name
    const area=document.createElement('small')
    area.textContent=lord.hexes.toLocaleString('en-US')+' hexes'
    button.append(label,area)
    layer.append(button)
    return {button,label,lord,x:NaN,y:NaN,opacity:1}
  })
  world.append(layer)

  // Measure UI only when its layout changes. A pan, orbit or pinch uses the
  // same projection as the terrain, without asking the browser for layout.
  let obstacles:Box[]=[]
  let last:View|undefined,lastSize:Size,lastLift:number,lastMix:number
  const board=world.parentElement!
  const resize=new ResizeObserver(()=>{
    const root=board.getBoundingClientRect()
    obstacles=[]
    for(const element of board.querySelectorAll('#compass,#map-tools,[data-camera=all],#legend,#castle-info,.atlas-progress,.atlas-action')){
      if(element.closest('#atlas-hud[inert]'))continue
      const r=element.getBoundingClientRect()
      if(r.width&&r.height)obstacles.push({left:r.left-root.left,right:r.right-root.left,top:r.top-root.top,bottom:r.bottom-root.top})
    }
    if(last)position(last,lastSize,lastLift,lastMix)
  })
  resize.observe(board)
  for(const el of board.querySelectorAll('#map-tools,[data-camera=all],#legend,#castle-info,.atlas-actions'))resize.observe(el)

  function position(view:View,size:Size,lift:number,mix:number){
    last=view;lastSize=size;lastLift=lift;lastMix=mix
    const {w,h}=size
    const {screen,visible}=projection(view,size)
    const narrow=w<680||h<500
    const tiny=view.scale<(narrow?.93:1.36)
    const grounded=mix>0
    const names=!world.classList.contains('clean')
    const crestAlpha=1-smooth(.08,.85,mix)
    const taken=obstacles.slice()
    const fits=(left:number,right:number,top:number,bottom:number)=>
      left>3&&right<w-3&&top>3&&bottom<h-3&&
      !taken.some(r=>left<r.right+3&&right>r.left-3&&top<r.bottom+3&&bottom>r.top-3)
    // The outer castles replace their crests with real battlements. Keep
    // the hit box over the roof and gate as the camera tilts and zooms.
    const keep=view.scale*1.04
    const rise=grounded?Math.max(31,keep*Math.max(.72,Math.sin(view.tilt)*1.8)):0
    const base=grounded?Math.max(3,keep*.75)*mix:0
    const width=grounded?Math.max(38,keep*1.35):0
    layer.classList.toggle('narrow',narrow)
    layer.classList.toggle('distant',tiny)
    layer.classList.toggle('grounded',grounded)
    for(let i=0;i<pins.length;i++){
      const pin=pins[i],{button,label,lord}=pin
      const heart=i===0
      if(lord.rank>=lift || (heart&&!crestAlpha) || !visible(lord.x,lord.y)){
        if(!button.hidden)button.hidden=true
        continue
      }
      const point=screen(lord.x,lord.y)
      const x=Math.round(point.x),y=Math.round(point.y)
      const model=grounded&&!heart
      // Promote the heart and its closest neighbours only when a full
      // nameplate fits. The point of the pennant is the projected site.
      const half=narrow?67:heart?87:80
      const high=narrow?43:50
      const promoted=heart?view.scale>=1.25:!narrow&&i<=4&&view.scale>=3.65
      const plate=names&&!grounded&&promoted&&fits(x-half,x+half,y-7-high,y)
      const hw=plate?half:heart?23:model?width/2:tiny?11:18
      const top=y-(plate?high+7:heart?(narrow?39:49):model?rise:tiny?14:narrow?26:32)
      const bottom=y+(plate?-7:model?base:tiny&&!heart?7:3)
      if(model ? x+hw<0||x-hw>w||top>h||bottom<0 : !plate&&!fits(x-hw,x+hw,top,bottom)){
        if(!button.hidden)button.hidden=true
        continue
      }
      button.classList.toggle('plate',plate)
      const tw=heart?(narrow?57:73):lord.name.length*(narrow?4.2:5)+9
      const end=bottom+(heart?25:21)
      const text=names&&(plate||((heart||!tiny)&&fits(x-tw,x+tw,bottom,end)))
      taken.push({left:x-hw,right:x+hw,top,bottom:plate?y:bottom})
      if(text&&!plate)taken.push({left:x-tw,right:x+tw,top:bottom,bottom:end})
      if(label.hidden===text)label.hidden=!text
      if(model){
        // Alter only the few nearby keeps, not custom properties inherited
        // by every off-screen shield on each frame of the flight.
        button.style.setProperty('--keep-alpha',String(crestAlpha))
        button.style.setProperty('--keep-width',width+'px')
        button.style.setProperty('--keep-height',rise+base+'px')
      }
      const opacity=heart?crestAlpha:smooth(0,6,lift-lord.rank)
      if(opacity!==pin.opacity){
        pin.opacity=opacity
        button.style.opacity=String(opacity)
      }
      if(pin.x!==x||pin.y!==bottom){
        pin.x=x;pin.y=bottom
        button.style.transform=`translate3d(${x}px,${bottom}px,0) translate(-50%,-100%)`
      }
      if(button.hidden)button.hidden=false
    }
  }
  return {position,dispose(){resize.disconnect();layer.remove()}}
}
