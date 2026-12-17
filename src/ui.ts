import {
  ArrowRight, ArrowRightLeft, ChevronDown, ChevronRight, CircleCheck, CircleHelp,
  Clock3, Crosshair, Eye, FastForward, Flag, FlaskConical, Heart, Hexagon, History,
  Layers, Map as MapIcon, MessageCircle, Minus, Plus, Quote, Repeat2, RotateCcw, RotateCw, Box,
  ScrollText, Shield, ShieldCheck, Swords, Trophy, Users, X, Castle, Crown, Keyboard, Pause, Play, Footprints, Hourglass, HeartPulse, LockKeyhole, Wind, Move, Menu, Maximize, Minimize, Gamepad2, Smartphone, createElement,
} from 'lucide'
import { creators as original, realms } from './map.ts'
import { roster as creators } from './world/roster.ts'
import type { CreatorId } from './map.ts'

const icons = {
  ArrowRight, ArrowRightLeft, ChevronDown, ChevronRight, CircleCheck, CircleHelp,
  Clock3, Crosshair, Eye, FastForward, Flag, FlaskConical, Heart, Hexagon, History,
  Layers, MapIcon, MessageCircle, Minus, Plus, Quote, Repeat2, RotateCcw, RotateCw, Box,
  ScrollText, Shield, ShieldCheck, Swords, Trophy, Users, X, Castle, Crown, Keyboard, Pause, Play, Footprints, Hourglass, HeartPulse, LockKeyhole, Wind, Move, Menu, Maximize, Minimize, Gamepad2, Smartphone,
}

export function icon(name: keyof typeof icons, size = 18) {
  return createElement(icons[name], { width: size, height: size, 'stroke-width': 1.8, 'aria-hidden': 'true' }).outerHTML
}

// A raid marker describes the outcome for the attacker. The province color
// always belongs to the current owner, including when testing your own castle.
export const raidMarks = {
  capture: { icon:'Flag', label:'Capture on win', compact:'Capture' },
  risk: { icon:'Shield', label:'Lose on defeat', compact:'At risk' },
} as const
export type RaidMark = keyof typeof raidMarks

export function avatar(id: CreatorId) {
  const portrait=(id-6)%42
  const art=portrait<0 ? `background-position:${sprite(id)}` :
    `background-image:url(/lords.webp);background-size:700% 600%;background-position:${portrait%7*100/6}% ${Math.floor(portrait/7)*20}%`
  return `<span class="avatar" data-portrait="${original[id]?.home??realms[id]?.home??`new-${id}`}" style="--tone:${creators[id].color};${art}" aria-hidden="true"></span>`
}
export const sprite = (id: CreatorId) => `${id % 3 * 50}% ${id % 6 > 2 ? 100 : 0}%`
export const followers = (id: CreatorId) => `${creators[id].followers / 1000}K`
export const fmt = (n: number) => n.toLocaleString('en-US')
export const region = (selector: string) => document.querySelector<HTMLElement>(selector)!
export const touchScreen = matchMedia('(pointer: coarse), (any-pointer: coarse) and (max-width: 1100px), (pointer: none) and (max-width: 600px)')
export const onPhone = matchMedia('(max-width: 820px), (max-width: 1100px) and (orientation: portrait), (max-width: 1100px) and (max-height: 540px)')
export const titleCase = (s: string) => s[0].toUpperCase() + s.slice(1)

export function clock(ms: number) {
  const sec = Math.max(0, Math.ceil(ms / 1000))
  return [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
}

export function coords(ids: string[]) {
  return ids.map(id => `<span>${id}</span>`).join('')
}
