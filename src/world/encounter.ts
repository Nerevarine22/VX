import type { Card, Slot } from '../defense/lineup.ts'
import { cfg, hero } from '../season/economy.ts'
import { defenders, type MetricValues } from '../season/metrics.ts'
import { raidSetup } from '../season/stag.ts'

// Translate the shared world's frozen card tiers into the same capped
// defense curve as economy raids. The three sites have descending priority.
const metric={Reach:'views',Conversation:'replies',Signal:'quotes',Momentum:'reposts'} as const
const weights=[1,.8,.6]
export function garrison(slots:Slot[]) {
  const raw:MetricValues={}
  for(const [index,{card,tier}] of slots.entries()){
    const key=metric[card]
    raw[key]=cfg.defense.caps[key]*(tier/3*weights[index])**2
  }
  return defenders(raw,slots.map(s=>metric[s.card]))
}

export function effect(card:Card,enemy:ReturnType<typeof garrison>){
  const {base}=cfg.defense
  switch(card){
    case 'Reach':return '+'+(enemy.hp-base.hp)+' king HP'
    case 'Conversation':return '+'+(enemy.guards-base.guards)+' guards'
    case 'Signal':return enemy.spellDamage+' damage per burst'
    case 'Momentum':return '+'+(enemy.damage-base.damage)+' king damage'
  }
}

export function borderSetup(slots:Slot[],seed:number){
  // No deductions from the independent economy or inventory on this map.
  return raidSetup('raid',{hero:hero(),enemy:garrison(slots),seed,pve:false,items:[]})
}
