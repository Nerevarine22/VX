import { dot, stag, type Point, type Zone } from './stag.ts'
import { inside } from './stagEnemies.ts'

// The charge's impact tick releases the king. Only the part of the lane
// ahead of his current position (including the round end caps) is live.
export function chargeGuide(player:Point,king:Point,z:Zone,time:number) {
  const offset={x:king.x-z.x,y:king.y-z.y}
  const travelled=time<z.impact?0:Math.max(0,Math.min(z.radius,dot(offset,z.aim)))
  const lane=travelled===0?z:{...z,x:king.x,y:king.y,radius:z.radius-travelled}
  const locked=time>=z.lock
  const clear=locked&&!inside(player,lane)
  const side={x:-z.aim.y,y:z.aim.x}
  // Test both edges in world space. Near a wall one direction can end
  // inside the danger zone even at the arena's movement limit.
  const half=(z.width??0)/2
  const lateral=dot(player,side)-dot(z,side)
  function exit(sign:number) {
    if(!locked||clear)return false
    const distance=sign*(half+.05)-lateral
    return Math.hypot(player.x+side.x*distance,player.y+side.y*distance)<=stag.arenaRadius-stag.hero.radius
  }
  return {lane,locked,clear,side,positive:exit(1),negative:exit(-1)}
}
