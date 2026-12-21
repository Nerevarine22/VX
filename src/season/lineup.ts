export const lineups=[
  {name:'Duel',guards:1},
  {name:'Hard',guards:3},
  {name:'Brutal',guards:6},
] as const
export type GuardCount=typeof lineups[number]['guards']

export function guardCount(search:string):GuardCount {
  const value=new URLSearchParams(search).get('guards')
  return lineups.find(l=>String(l.guards)===value)?.guards??1
}
export const duelURL=(guards:GuardCount=1)=>'?raids&drill=duel'+(guards===1?'':'&guards='+guards)
