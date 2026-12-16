// Vite embeds the original artwork into the build. Entering a room never
// initiates a fetch or waits for a remote provider.
import gate from './art/gatehouse.webp?inline'
import hall from './art/hall.webp?inline'
import keep from './art/keep.webp?inline'
import actors from './art/actors.webp?inline'

function asset(src: string) {
  const img = new Image()
  img.src = src
  return img
}

export const backdrops = [gate,hall,keep].map(asset)
export const sprites = asset(actors)
export const ready = Promise.all([...backdrops, sprites].map(img => img.decode()))
document.documentElement.style.setProperty('--gate-art', 'url(' + gate + ')')
document.documentElement.style.setProperty('--hall-art', 'url(' + hall + ')')
document.documentElement.style.setProperty('--keep-art', 'url(' + keep + ')')
