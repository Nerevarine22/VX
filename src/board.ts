import { holdings } from './world/castleSize.ts'
import { WheelZoom } from './world/relief/wheel.ts'
import { castleHover } from './castleHover.ts'
import { roster } from './world/roster.ts'
import type { SitePlan } from './world/settlement.ts'
import { byId as sharedById, cells as practiceCells, creators as practiceCreators, HEIGHT as practiceHeight,
  PITCH, protectedTiles, type Realm, WIDTH as practiceWidth, worldCells, worldHeight, worldWidth } from './map.ts'
import type { CellId, CreatorId, Cell, Territory } from './map.ts'
import { challenge, lastResult } from './duel.ts'
import type { Game, Result, Side } from './duel.ts'
import { avatar, icon, onPhone, raidMarks, region, sprite, type RaidMark } from './ui.ts'
import { previewRaid } from './raid/state.ts'
import type { Receipt } from './raid/state.ts'
type Award = Pick<Result, 'outcome' | 'opponent' | 'transferred'> & Pick<Receipt,'loadout'> & { winner?:CreatorId }
const victor = (a:Award)=>a.winner ?? (a.outcome==='win' ? a.loadout?.attacker ?? 0 : a.loadout?.defender ?? a.opponent)

let expanded=false
let creators:readonly Realm[]=practiceCreators
let outline=''
let byId:Record<string,Cell>=Object.fromEntries(practiceCells.map(c=>[c.id,c]))
let cells=practiceCells, WIDTH=practiceWidth, HEIGHT=practiceHeight
const board = region('#board')
const world = region('#world')
const tiles = region('#tiles')
const banners = region('#banners')
let refreshHover:()=>void
const claims = region('#claims')
let inspectTimer = 0
let inspected: SVGPathElement | null = null
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const position = (x: number, y: number) => `left:${100 * x / WIDTH}%;top:${100 * y / HEIGHT}%`
const xy = (point: readonly number[]) => point.map(n => n.toFixed(2)).join(' ')
const hex = (cell: Cell) => `M${cell.corners.map(xy).join('L')}Z`
const coastline = 'M45 0L84 63 142 135 83 180 205 275 94 357 167 480 118 565 233 721 172 855 288 1024H1536V0Z'

// Only exterior edges receive the heavy region stroke. The terrain remains a
// separate image underneath the grid, so neither labels nor ownership are baked in.
function province(territory: Territory, owner: CreatorId, selected: boolean, animate: boolean) {
  const { color, fill } = creators[owner]
  const owned = cells.filter(c => territory[c.id] === owner)
  const shape = owned.map(hex).join('')
  let outline = ''
  for (const cell of owned) {
    cell.neighbors.forEach((neighbor, i) => {
      if (territory[neighbor] !== owner) {
        outline += `M${xy(cell.corners[i])}L${xy(cell.corners[(i+1)%6])}`
      }
    })
  }
  return `<g class="province ${selected ? 'major' : 'minor'} ${animate ? 'conquered' : ''}" style="--tone:${color}">
    <clipPath id="inside-${owner}"><path d="${shape}"/></clipPath>
    <path fill="${fill}" class="wash" d="${shape}"/>
    <g clip-path="url(#inside-${owner})" fill="none" stroke-linecap="round">
      <path stroke="${fill}" stroke-opacity=".35" stroke-width="21" d="${outline}"/>
      <path stroke="${color}" stroke-opacity=".15" stroke-width="11" d="${outline}"/>
    </g>
    <path class="edge-shadow" d="${outline}"/>
    <path class="edge" d="${outline}"/>
  </g>`
}

function mesh(territory: Territory) {
  let grid = ''
  for (const c of cells) {
    for (let i = 0; i < 3; i++) {
      if (territory[c.id] === territory[c.neighbors[i]]) {
        grid += `M${xy(c.corners[i])}L${xy(c.corners[i+1])}`
      }
    }
  }
  return grid
}
const defs = () => `<defs>
  <clipPath id="land"><path d="${expanded ? outline : coastline}"/></clipPath>
  <pattern id="hatch" patternUnits="userSpaceOnUse" width="11" height="11" patternTransform="rotate(35)">
    <path d="M0 0V11" stroke="#ffd17b" stroke-width="3" opacity=".34"/>
  </pattern>
</defs>`

function highlights(ids: CellId[], award: Award | undefined, marks: Map<CellId, RaidMark>) {
  return ids.map((id, i) => {
    const cell = byId[id]
    const path = hex(cell)
    if (award) {
      const color = creators[victor(award)].color
      return `<g class="transfer" style="--delay:${i*.16}s;--winner:${color}">
        <path class="transfer-core" d="${path}"/><path class="transfer-ring" d="${path}"/></g>`
    }
    if (marks.has(id)) return `<g class="raid-tile ${marks.get(id)}" data-tile="${id}"
        transform="translate(${cell.x*.14} ${cell.y*.14}) scale(.86)">
      <path class="stake-shadow" d="${path}"/><path class="stake-rim" d="${path}"/>
    </g>`
    return `<g class="disputed">
      <path d="${path}" class="underlay"/>
      <path d="${path}" fill="url(#hatch)"/>
      <path d="${path}" class="rim"/>
      <path d="${path}" class="inset" transform="translate(${cell.x*.095} ${cell.y*.095}) scale(.905)"/>
    </g>`
  }).join('')
}

let locks=protectedTiles
let captured=new Set<string>()
let capitals = [[488, 520], [1036, 520], [400, 204], [1184, 230], [428, 794], [1152, 799]]
let focus = {x: WIDTH/2, y: HEIGHT/2}
let noticeTimer = 0
export function notify(message: string) {
  const notice = region('#notice')
  clearTimeout(noticeTimer)
  notice.textContent = message
  notice.classList.add('show')
  noticeTimer = window.setTimeout(() => notice.classList.remove('show'), 2300)
}

type MapState = Game | {mode:'frontier',territory:Territory,protectedCells:ReadonlySet<string>}
export function paintMap(game: MapState, side: Side, award?: Award, shared?:{seat:number|null; site?:SitePlan|null; captured?:string[]; showStakes:boolean; active?:boolean; defending?:boolean; available?:Set<number>; selected?:number}) {
  if (!award) region('#notice').classList.remove('show')
  const { territory } = game
  const frontier=game.mode==='frontier'
  const opponent=frontier ? -1 : game.opponent
  locks=game.protectedCells??protectedTiles
  captured=new Set(shared?.captured)
  const site=shared?.site
  world.classList.toggle('placing',site!==undefined)
  if (expanded) {
    capitals=creators.map(({home})=>[byId[home].x,byId[home].y])
    region('[data-camera=all] b').textContent=String(creators.length)
  }
  const raid = game.mode === 'raid' && !game.match
  const preview = frontier ? null : raid ? previewRaid(game) : challenge(territory, opponent)
  const done = frontier ? undefined : lastResult(game) ?? award
  const ids = frontier || !preview ? [] : done ? done.transferred : game.match ? game.match.stakes[side] : preview.reason || shared?.showStakes===false ? [] :
    shared?.defending ? preview.stakes.loss : raid ? [...preview.stakes.win,...preview.stakes.loss] : preview.stakes[side]
  const marks = new Map<CellId, RaidMark>()
  if (raid && !done && preview && !preview.reason && shared?.showStakes!==false && shared?.seat!==null) {
    if (!shared?.defending) for (const id of preview.stakes.win) marks.set(id,'capture')
    for (const id of preview.stakes.loss) marks.set(id,'risk')
  }
  clearInspector()
  world.classList.toggle('raiding',raid)
  const attacker=frontier ? -1 : game.worldSeat ?? 0
  const major = (id: number) => id === attacker || id === opponent
  const winner = award && award.outcome !== 'tie' ? victor(award) : -1
  const grid = mesh(territory)
  // Selected provinces render above their quieter neighbors.
  const order = (shared ? creators : practiceCreators).map((_,id)=>id).filter(id=>!major(id)).concat(frontier ? [] : [opponent,attacker])
  const {totals,sizes}=holdings(creators.map(c=>c.home),territory)
  tiles.innerHTML = `${defs()}
    ${expanded?`<image href="${new URL('./world/relief/art/valleys.webp',import.meta.url).href}" width="${WIDTH}" height="${HEIGHT}" preserveAspectRatio="none" clip-path="url(#land)" pointer-events="none"/>`: ''}
    ${order.map(id => province(territory, id, major(id), id === winner)).join('')}
    <g clip-path="url(#land)" class="mesh" fill="none">
      <path class="mesh-shadow" d="${grid}"/>
      <path class="mesh-line" d="${grid}"/>
    </g>
    ${done && !award ? '' : highlights(ids, award, marks)}
    <g ${expanded?'':'clip-path="url(#land)"'}>${cells.map(cell => {
      const owner = territory[cell.id]
      const mark = marks.get(cell.id)
      const plot=site?.castle.home===cell.id?" plot-home":site?.cells.includes(cell.id)?" plot-land":site?.previous.includes(cell.id)?" plot-old":""
      return `<path class="cell${plot}" ${mark ? `data-stake="${mark}"` : ''} data-cell="${cell.id}" ${owner === undefined ? '' : `data-owner="${owner}"`} d="${hex(cell)}"/>`
    }).join('')}</g>`

  banners.innerHTML = order.map(id => {
    const c = creators[id]
    const [x, y] = capitals[id]
    const n = totals[id]
    const home=shared ? id===shared.seat : id===0
    const canRaid = shared ? !home && !shared.active && shared.available?.has(id) : id && !challenge(territory,id).reason
    const badge = home ? 'Crown' : canRaid ? (shared ? 'Swords':'Castle') : 'LockKeyhole'
    const description = `${c.handle}, ${n} hexes · ${c.home} · ${home ? 'Your capital' : shared ? 'View castle' : 'Preview castle raid'}`
    const near = shared ? ids.some(key=>byId[key].y>y && byId[key].y-y<135 && Math.abs(byId[key].x-x)<145)
      : ids.some(key => Math.abs(byId[key].x - x) < 158 && Math.abs(byId[key].y - y - 52) < 82)
    // A nameplate normally sits under its keep. If that row is contested,
    // flip it above the keep or shift it away from the edge of the front.
    const close=shared && ids.some(key=>Math.hypot(byId[key].x-x,byId[key].y-y)<PITCH*1.1)
    const conflict=shared && ids.map(key=>byId[key]).find(cell=>
      Math.abs(cell.y-y+(near?1:-1)*PITCH)<PITCH*.6 && Math.abs(cell.x-x)<PITCH*2.3)
    const clearance=onPhone.matches ? 2.14 : 2.3
    const shift=conflict ? Math.sign(x-conflict.x)*Math.max(0,clearance-Math.abs(x-conflict.x)/PITCH) : 0
    return `<button class="capital ${close?'front-line':''} ${shared?.selected===id?'selected':''} ${major(id) ? 'major' : 'minor'} ${near ? 'near' : ''}"
      data-owner="${id}" data-castle="${c.home}" aria-label="${description}" style="--tone:${c.color};--extent:${shared?sizes[id]:1};--offset:${shift};${position(x, y)}">
      <span class="keep" style="background-position:${sprite(id)}"><i class="castle-pin ${canRaid ? 'eligible' : ''}">${icon(badge,16)}</i></span>
      <span class="banner">${avatar(id)}<span class="handle">${c.handle}</span>
        <span class="land-count">${icon('Hexagon', 14)}${n}</span>
      </span></button>`
  }).join('')
  claims.innerHTML = done ? '' : ids.map(key => {
    const cell = byId[key]
    const mark = marks.get(key)
    return `<span class="claim ${mark ?? ''}" style="${position(cell.x, cell.y)}">${icon(mark ? raidMarks[mark].icon : 'Swords', 26)}<b>${key}</b></span>`
  }).join('')
  if(shared?.site===undefined)for(const key of captured){
    const owner=territory[key]
    if(owner===undefined||marks.has(key)||!byId[key])continue
    const {x,y}=byId[key]
    claims.insertAdjacentHTML('beforeend',`<span class="claim veteran" style="${position(x,y)};--owner:${creators[owner].color}">${icon('Flag',14)}</span>`)
  }
  if(site) {
    const cell=byId[site.castle.home]
    claims.innerHTML=`<span class="claim site-flag" style="${position(cell.x,cell.y)}">${icon('Castle',20)}<b>${cell.id}</b></span>`
  }
  const legend = frontier ? [] : shared?.active && shared.seat!==attacker ? [
    ['Attacker',creators[attacker].color],['Defender',creators[opponent].color],['At stake','#ffcf70']
  ] : shared?.seat===null ? [
    [creators[0].handle,creators[0].color],[creators[1].handle,creators[1].color],
  ] : raid ? [
    ['Your land', creators[game.siegeHome ? opponent : attacker].color],
    ['Enemy land', creators[game.siegeHome ? 0 : opponent].color],
    ...(marks.size ? [['At stake', '#ffcf70']] : [])
  ] : [
    ['You', creators[0].color], ['Opponent', creators[opponent].color], ['Contested', '#ffbd54'], ['Neutral', '#bbbdb5']
  ]
  region('#legend').innerHTML = legend.map(([label, color]) =>
    `<span style="--tone:${color}" class="${label === 'At stake' ? 'at-stake' : ''}">${icon('Hexagon', 15)}${label}</span>`
  ).join('')
  world.classList.toggle('north-front', opponent === 2 && ids.includes('D3'))
  world.classList.toggle('west-front', ids.includes('G6'))
  world.classList.toggle('near-home', !shared && raid && ids.includes('F6'))
  world.classList.toggle('near-rival', !shared && raid && ids.includes('I5'))
  const own=shared?.seat==null?undefined:creators[shared.seat]
  focus = expanded ? own?byId[own.home]:sharedHome : opponent === 2 ? { x: 484, y: 399 } : {x: WIDTH/2, y: HEIGHT/2}
  if (award) {
    const result = !award.transferred.length ? 'Borders unchanged' : award.loadout?.attacker ?
      creators[victor(award)].handle+' · +3 hexes' : award.outcome === 'win' ? 'Victory · +3 hexes' : 'Defeat · −3 hexes'
    if (shared && award.transferred.length) notify(creators[victor(award)].handle+' captured '+award.transferred.join(' · '))
    else notify((award.loadout ? 'Practice · ' : '') + result)
  }
  if (award && expanded && ids.length) focusOn(byId[ids[Math.floor(ids.length/2)]],false)
  else if (award || !cameraReady) centerMap(false)
  else updateCamera()
}

interface Camera { x: number; y: number; zoom: number }
let camera: Camera = {x: 0, y: 0, zoom: 1}
let cameraReady = false
let frame = 0
const wheel = new WheelZoom()
let w = 0, h = 0, baseW = 0, baseH = 0
let paintedW = 0, paintedH = 0

function updateCamera() {
  const W = baseW*camera.zoom, H = baseH*camera.zoom
  camera.x = W<w ? (w-W)/2 : Math.max(w-W, Math.min(0, camera.x))
  camera.y = H<h ? (h-H)/2 : Math.max(h-H, Math.min(0, camera.y))
  if (paintedW !== W || paintedH !== H) {
    world.style.width = W + 'px'
    world.style.height = H + 'px'
    world.style.setProperty('--tile', Math.min(W/WIDTH,H/HEIGHT) * PITCH + 'px')
    paintedW = W
    paintedH = H
  }
  world.style.transform = `translate3d(${Math.round(camera.x)}px,${Math.round(camera.y)}px,0)`
  const tile=W/WIDTH*PITCH
  world.classList.toggle('far', expanded ? tile<54 : W < 905 || w < 780)
  world.classList.toggle('tiny', expanded ? tile<34 : W < 554)
  if (expanded) {
    world.classList.toggle('atlas-overview',tile<27)
    world.classList.toggle('atlas-compact',tile<44)
    region('[data-camera="all"]').setAttribute('aria-pressed',String(camera.zoom<1.01))
  }
  for (const node of banners.children) {
    const el = node as HTMLElement
    const id = Number(el.dataset.owner)
    const [x, y] = capitals[id]
    const anchorX = x*W/WIDTH + camera.x + (expanded ? Number(el.style.getPropertyValue('--offset'))*tile : 0)
    const anchorY = y*H/HEIGHT + camera.y
    const margin = expanded ? (tile<34 ? 14 : tile<54 ? 58 : 83) : W < 554 ? 24 : el.classList.contains('minor') ? 80 : id === 0 ? 66 : 52
    const inset = expanded && tile<34 ? tile*.75 : 35
    const occluded = expanded && tile>=34 && ((anchorX<412 && anchorY>h-103 && !onPhone.matches)
      || (anchorX>w-128 && anchorY>h-124))
    el.classList.toggle('offscreen', occluded || anchorX < margin || anchorX > w-margin || anchorY < inset || anchorY > h-(expanded && tile<34 ? inset : 55))
  }
  region('[data-camera="in"]').toggleAttribute('disabled', camera.zoom >= maxZoom()-.001)
  region('[data-camera="out"]').toggleAttribute('disabled', camera.zoom <= 1.001)
  refreshHover()
}

function moveTo(target: Camera, smooth = true) {
  cancelAnimationFrame(frame)
  wheel.stop()
  if (!smooth || reduced.matches) {
    camera = target
    return updateCamera()
  }
  const start = performance.now()
  const from = {...camera}
  const run = (now: number) => {
    const f = 1 - (1 - Math.min(1, (now-start) / 235)) ** 3
    camera = {
      x: from.x + (target.x - from.x)*f,
      y: from.y + (target.y - from.y)*f,
      zoom: from.zoom + (target.zoom - from.zoom)*f,
    }
    updateCamera()
    if (f < 1) frame = requestAnimationFrame(run)
  }
  frame = requestAnimationFrame(run)
}

export function centerMap(smooth = true) {
  w = board.clientWidth
  h = board.clientHeight
  if (expanded) {
    const scale=Math.min(w/WIDTH,h/HEIGHT)
    baseW=WIDTH*scale
    baseH=HEIGHT*scale
    focusOn(focus,smooth)
    cameraReady=true
    return
  }
  // Tall phones need both castle markers and their banners inside the
  // viewport even when the compact sheet gives the board extra height.
  baseW = onPhone.matches ? Math.max(w, Math.min(h*1.32, w*1.75)) : Math.max(w, h*1.23)
  baseH = Math.max(h, Math.min(w*.575,h*3))
  const zoom = onPhone.matches && w < 660 ? Math.max(1.02, w * 1.73 / baseW) : 1.042
  const target = onPhone.matches || w < 760 ? focus : {x: WIDTH/2, y: HEIGHT/2}
  const labelSpace = w < 520 && target.x === WIDTH/2 ? 8 : 0
  const lift = h < 245 && w < 520 ? 13 : 0
  moveTo({x: w/2 - baseW*zoom*target.x/WIDTH + labelSpace, y: h/2 - baseH*zoom*target.y/HEIGHT - lift, zoom}, smooth)
  cameraReady = true
}

const sharedHome={x:(sharedById.E6.x+sharedById.J6.x)/2,y:sharedById.E6.y}
function focusOn(center:{x:number;y:number},smooth=true) {
  const tile=onPhone.matches ? Math.min(w/9.5,Math.max(34,h/8.2),56) : Math.max(44,Math.min(65,w/18,h/13))
  const zoom=limit(tile*WIDTH/PITCH/baseW)
  moveTo({zoom,x:w/2-baseW*zoom*center.x/WIDTH,y:h/2-baseH*zoom*center.y/HEIGHT},smooth)
}

export function focusSite(id:string) {focusOn(byId[id])}
export function focusCastle(id:number,seat:number|null) {
  const [x,y]=capitals[id]
  if (seat!==null) {
    const [sx,sy]=capitals[seat]
    if (Math.hypot(x-sx,y-sy)<PITCH*6) return focusOn({x:(x+sx)/2,y:(y+sy)/2})
  }
  focusOn({x,y})
}

const maxZoom=()=>expanded ? Math.max(2,WIDTH/baseW*1.2) : 3.5
const limit = (zoom: number) => Math.min(maxZoom(), Math.max(1, zoom))
function anchored(zoom: number, x: number, y: number) {
  const ratio = zoom / camera.zoom
  return { x: x - (x-camera.x) * ratio, y: y - (y-camera.y) * ratio, zoom }
}
function zoomAt(factor: number, x: number, y: number, smooth = true) {
  moveTo(anchored(limit(camera.zoom * factor), x, y), smooth)
}

export function compassRose() {
  return `<svg viewBox="-46 -60 92 108" fill="none" stroke="currentColor" stroke-width=".9">
    <text y="-44" text-anchor="middle" fill="currentColor" stroke="none" font-size="14">N</text>
    <circle r="29"/><circle r="25" stroke-width=".6"/>
    ${Array.from({length:32}, (_,i) => `<path transform="rotate(${11.25*i})" d="M0 -26v${i%2 ? -2 : -5}"/>`).join('')}
    ${[45,135,225,315,0,90,180,270].map((angle, i) => `<g transform="rotate(${angle}) scale(${i<4?.64:1})"><path fill="#142024" d="M-7 0L0 -40 7 0Z"/><path fill="currentColor" d="M-7 0L0 -40V0Z"/></g>`).join('')}
    <circle fill="#182024" r="5"/><circle fill="currentColor" r="2"/>
  </svg>`
}

// Keep inspection inside the header, outside the pannable playfield.
function clearInspector() {
  if (!inspected) return
  clearTimeout(inspectTimer)
  inspected.classList.remove('inspected')
  inspected = null
  region('#inspector').hidden = true
}

function inspectTile(path: SVGPathElement, temporary = false) {
  if (!temporary && inspected === path) return
  clearInspector()
  inspected = path
  if (temporary) path.classList.add('inspected')
  const inspector = region('#inspector')
  const { cell, owner, stake } = path.dataset
  const creator = owner === undefined ? null : creators[Number(owner) as CreatorId]
  const mark = stake ? raidMarks[stake as RaidMark] : null
  const status = mark ? mark.label : locks.has(cell!) ? 'Protected' : captured.has(cell!) ? 'Captured' : ''
  inspector.style.setProperty('--tone', creator?.color ?? '#bbbdb5')
  inspector.innerHTML = `<strong>${icon('Hexagon',15)} ${cell} · ${creator?.handle ?? 'Neutral'}</strong>
    ${status ? `<span>${icon(mark?.icon ?? (status==='Captured'?'Flag':'LockKeyhole'),14)} ${status}</span>` : ''}`
  inspector.hidden = false
  if (temporary) inspectTimer = window.setTimeout(clearInspector, 2800)
}

export function initMap(select: (id: CreatorId, castle: boolean) => void, atlas=false, pick?:(cell:string)=>void) {
  refreshHover=castleHover(board,banners)
  if (!atlas) region('.terrain').setAttribute('src','/terrain.webp')
  if (atlas) {
    expanded=true
    creators=roster
    outline=worldCells.map(hex).join('')
    byId=sharedById
    cells=worldCells
    WIDTH=worldWidth
    HEIGHT=worldHeight
    capitals=creators.map(({home})=>[byId[home].x,byId[home].y])
    tiles.setAttribute('viewBox',`0 0 ${WIDTH} ${HEIGHT}`)
    region('.terrain').remove()
    focus=sharedHome
    const all=document.createElement('button')
    all.dataset.camera='all'
    all.setAttribute('aria-label','View all castles')
    all.innerHTML=`${icon('MapIcon',17)} World <b>${creators.length}</b>`
    all.onclick=()=>camera.zoom<1.01 ? centerMap() : moveTo({zoom:1,x:0,y:0})
    board.append(all)
  }
  region('#compass').innerHTML = compassRose()
  const tools = region('#map-tools')
  tools.innerHTML = `
    <button data-camera="grid" aria-label="Toggle grid and labels" aria-pressed="true" title="Toggle grid and labels">${icon('Layers', 20)}</button>
    <div>
      <button data-camera="in" aria-label="Zoom in" title="Zoom in">${icon('Plus', 21)}</button>
      <button data-camera="out" aria-label="Zoom out" title="Zoom out">${icon('Minus', 21)}</button>
    </div>
    <button data-camera="center" aria-label="Recenter map" title="Recenter map">${icon('Crosshair', 20)}</button>`
  tools.addEventListener('click', e => {
    const target = (e.target as Element).closest('button')
    switch (target?.dataset.camera) {
      case 'in': zoomAt(1.28, w/2, h/2); break
      case 'out': zoomAt(1/1.28, w/2, h/2); break
      case 'grid': target.setAttribute('aria-pressed', String(!world.classList.toggle('clean'))); break
      case 'center': centerMap(); break
    }
  })
  const points = new Map<number, [number, number]>()
  let initial: [number, number] = [0,0]
  let dragged = false
  const geometry = () => {
    const [a, b] = [...points.values()]
    return b ? [(a[0]+b[0])/2, (a[1]+b[1])/2, Math.hypot(a[0]-b[0], a[1]-b[1])] : [a[0], a[1], 0]
  }
  board.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !(e.target as Element).closest('#world')) return
    clearInspector()
    cancelAnimationFrame(frame)
    wheel.stop()
    const pt: [number, number] = [e.clientX, e.clientY]
    if (!points.size) { dragged = false; initial = pt }
    points.set(e.pointerId, pt)
    if (points.size > 1) dragged = true
  })
  board.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && !points.size) {
      const path = (e.target as Element).closest<SVGPathElement>('[data-cell]')
      if (path) inspectTile(path)
      else clearInspector()
    }
    if (!points.has(e.pointerId)) return
    const [cx,cy,d] = geometry()
    if (!dragged && Math.hypot(e.clientX-initial[0],e.clientY-initial[1]) < 5) return
    dragged = true
    board.setPointerCapture(e.pointerId)
    board.classList.add('dragging')
    points.set(e.pointerId, [e.clientX,e.clientY])
    const [nx,ny,nd] = geometry()
    camera.x += nx-cx
    camera.y += ny-cy
    if (d && nd) {
      const rect = board.getBoundingClientRect()
      zoomAt(nd/d, nx-rect.left, ny-rect.top, false)
    } else updateCamera()
  })
  board.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') clearInspector() })
  const release = (e: PointerEvent) => {
    points.delete(e.pointerId)
    if (!points.size) board.classList.remove('dragging')
  }
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', release)
  board.addEventListener('wheel', e => {
    e.preventDefault()
    const dy = e.deltaY * (e.deltaMode===1 ? 16 : e.deltaMode===2 ? h : 1)
    if (!dy) return
    clearInspector()
    const rect = board.getBoundingClientRect()
    const x=e.clientX-rect.left, y=e.clientY-rect.top
    const delta = -Math.min(200, Math.max(-200, dy))*.00165
    if (reduced.matches || e.ctrlKey) return zoomAt(Math.exp(delta), x, y, false)
    cancelAnimationFrame(frame)
    wheel.push(camera.zoom, delta, limit, performance.now())
    const run = (time: number) => {
      camera = anchored(wheel.sample(time), x, y)
      updateCamera()
      if (wheel.active) frame = requestAnimationFrame(run)
    }
    frame = requestAnimationFrame(run)
  }, {passive:false})
  board.addEventListener('click', e => {
    if ((dragged && e.detail) || e.detail > 1) return
    const target = e.target as Element
    if (world.classList.contains('placing')) {
      const cell=target.closest<SVGPathElement>('[data-cell]')?.dataset.cell
      if(cell)pick?.(cell)
      return
    }
    const marked = target.closest<SVGPathElement>('[data-stake]')
    if (marked) return inspectTile(marked, true)
    const node = target.closest<HTMLElement>('[data-owner],[data-cell]')
    if (node?.dataset.owner) select(Number(node.dataset.owner) as CreatorId, !!node.dataset.castle || creators[Number(node.dataset.owner) as CreatorId].home === node.dataset.cell)
    else if (node?.dataset.cell) notify(`${node.dataset.cell} · Neutral land`)
    clearInspector()
  })
  new ResizeObserver(() => centerMap(false)).observe(board)
}
