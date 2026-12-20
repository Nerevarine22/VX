// These labels are public profile selectors, never private invite credentials.
// Both the web client and the Worker accept exactly the two seeded seats.
export const testSeats=[0,1] as const
export type TestSeat=typeof testSeats[number]
export function testSeat(value:string|null):TestSeat|undefined {
  return value==='0'?0:value==='1'?1:undefined
}
export function testProfile(seat:number){
  if(seat!==0&&seat!==1)throw Error('Choose one of the two test castles.')
  return 'Demo '+seat
}
export function demoSeat(value:string|null){
  return value==='Demo 0'?0:value==='Demo 1'?1:undefined
}
export const authorization=(value:string)=>demoSeat(value)===undefined?'Bearer '+value:value
