// IDs are persistent keys in the territory ledger and portrait sheet.
// Append new homes only. The original six use the same IDs as practice.
export const oldHomes = [
  'H2','H10',
  'Q2','W3','AA2','AG2','AL3',
  'O6','T7','Y6','AD7','AI6','AN7',
  'Q11','W10','AB11','AH11','AM11',
  'E15','J16','O15','T16','Y15','AD16','AI15','AN16',
  'D21','I20','N21','S21','X20','AC21','AH21','AM20',
  'E26','J27','O26','T26','Y27','AD26','AI27','AN26',
]
// Stable IDs, grouped around river crossings, passes and the southern coast.
// Moved NPC sites lie outside the original 42×30 board.
export const homes = [
  'I2','G11',
  'Q2','AV6','BB9','BD4','AY14',
  'O6','T7','BL16','BQ12','BU19','BX14',
  'Q11','AS23','AU29','BC25','BA20',
  'F37','L35','M43','H48','R51','AD16','X45','AD42',
  'R38','AB55','AH51','AJ39','AP47','AC21','AV45','AM20',
  'AX51','BE54','BJ43','BP47','BT39','BZ51','AI27','CA44',
]
export const columns=102, rows=80
const names = [
  'wynter','bracken','ash','nyx','sol','violet','thorn','flint','lark','moss','cael','kestrel',
  'fox','mira','raven','ember','wren','luna','frost','haze','finn','noct','willow','gray',
]
const tails = [
  'roam','song','fall','drift','wind','spire','crest','vale','ward','stone','shade','watch',
  'borne','lock','ridge','cloud','tide','wick','bluff','keep','field','brook','trail','ford',
]
const colors = [
  ['#84cbdc','#2a819e'], ['#f1aba6','#b95057'], ['#c0b0f4','#7651ad'], ['#bbd396','#698641'],
  ['#8fe0c0','#2f8f70'], ['#dea2d1','#9f447e'], ['#a5bdf9','#4e6ac2'], ['#f6b69a','#b95a37'],
]

// Keep adjacent territories visually distinct. Palette slots follow homes.
const heraldry = [
  3,2, 7,4,2,1,0, 6,5,3,0,5,3, 4,1,6,3,7,
  6,4,5,0,2,1,6,4, 1,2,3,7,5,4,7,2, 4,7,6,3,0,2,5,0,
]

// Stable across browser sessions and Worker restarts, regardless of iteration order.
export function roll(id:number, stream:number) {
  let x = (Math.imul(id+1,0x9e3779b1) ^ Math.imul(stream+37,0x85ebca6b)) >>> 0
  x = Math.imul(x ^ x>>>16,0x7feb352d)
  x = Math.imul(x ^ x>>>15,0x846ca68b)
  return ((x ^ x>>>16) >>> 0) / 4294967296
}

export const lords = homes.map((home,i) => {
  const id=i+6
  const handle = '@'+names[Math.floor(roll(id,1)*names.length)]+tails[Math.floor(roll(id,13)*tails.length)]
  const major = i>7 && roll(id,3)<.16
  const followers = 100*Math.floor(major ? 520+roll(id,4)*440 : 110+roll(id,4)*370)
  const [color,fill] = colors[heraldry[i]]
  return {handle,followers,color,fill,home}
})
