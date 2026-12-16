// Vite emits local, independently cached files. Decode once, before combat.
// Keep large WebP strings out of JS parsing and inherited style properties.
import gate from './art/gatehouse.webp'
import hall from './art/hall.webp'
import keep from './art/keep.webp'
import actors from './art/actors.webp'

function asset(src:string) {
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  return img
}

export const backdrops = [gate,hall,keep].map(asset)
export const sprites = asset(actors)
export const ready = Promise.allSettled([...backdrops,sprites].map(img=>img.decode()))
document.documentElement.style.setProperty('--gate-art', 'url(' + gate + ')')
document.documentElement.style.setProperty('--hall-art', 'url(' + hall + ')')
document.documentElement.style.setProperty('--keep-art', 'url(' + keep + ')')
