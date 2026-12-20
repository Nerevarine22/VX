import {buttons as B,createBattle,idle,maxTicks,range,toward,tick} from '../src/season/battle.ts'

// A deterministic player. Only ordinary movement, aimed presses and releases
// are recorded. No inventory, stat changes or injected damage.
export function playFrame(s){
  const p=s.player,t=s.ticks*10
  const foes=s.foes.filter(e=>e.hp)
  const dist=e=>range(p,e)
  const threat=foes.find(e=>e.windup)
  const open=foes.find(e=>e.openUntil>t&&dist(e)<=3)
  const enemy=open||foes.sort((a,b)=>dist(a)-dist(b))[0]
  const z=threat?.windup,delta=z?.impact-t
  let move=dist(enemy)>1.52?toward(p,enemy):{x:0,y:0},aim=toward(p,enemy),key=0
  if(z&&z.kind==='charge'&&delta<=80&&delta>-540){
    const side=z.aim.y*(p.x-z.x)-z.aim.x*(p.y-z.y)>0?1:-1
    move={x:z.aim.y*side,y:-z.aim.x*side}
    if(delta>40&&!s.action)key=B.dodge
  }else if(z&&delta<=130&&delta>=0&&z.kind!=='roar'&&z.kind!=='bow'){
    aim=toward(p,threat)
    key=['slam','signal'].includes(z.kind)?B.dodge:B.block
    if(key===B.dodge)move=toward(p,enemy)
  }else if(open&&s.stamina>=25&&s.action?.kind!=='counter'){
    key=B.heavy
  }else if(dist(enemy)<2.0&&s.stamina>=10&&t>=s.attackReady&&(!z||delta>360||z.kind==='roar'||z.kind==='bow')){
    key=s.stamina>=25&&(!z||delta>740)&&(enemy.role==='shield'&&enemy.brokenUntil<=t||z?.kind==='roar')?B.heavy:B.light
  }
  return [1,...[move.x,move.y,aim.x,aim.y].map(x=>Math.round(x*100)),key,0]
}
export function scriptedBattle(setup,result='win'){
  const s=createBattle(setup),frames=[]
  while(!s.outcome&&s.ticks<maxTicks){
    const f=result==='win'?playFrame(s):idle()
    const last=frames.at(-1)
    if(last&&f.every((v,i)=>!i||v===last[i]))last[0]++
    else frames.push(f)
    tick(s,f)
  }
  if(s.outcome!==result)throw Error('Script did not achieve '+result+' '+JSON.stringify([s.stats,s.foes.map(e=>e.hp)]))
  return frames
}
