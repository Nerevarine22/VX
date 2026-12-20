import { cfg, check, epochStart } from './economy.ts'

const D=cfg.defense
export type Metric = keyof typeof D.caps
export type MetricValues = Partial<Record<Metric,number|null>>
export const defaultSlots:Metric[]=['views','likes','replies']
export const metricKeys=Object.keys(D.caps) as Metric[]

export function validateSlots(slots:unknown):Metric[] {
  check(Array.isArray(slots) && slots.length===D.slots && new Set(slots).size===D.slots,
    'Choose three different defense metrics.')
  for (const key of slots) check(typeof key==='string' && Object.hasOwn(D.caps,key), 'Unknown defense metric.')
  return [...slots]
}

// Pure balance math. The publishing boundary below resolves missing samples
// before calling this function. An empty input produces the baseline PvE profile.
export function defenders(raw:MetricValues,slots:readonly string[]) {
  const n={} as Record<Metric,number>
  for (const key of metricKeys) n[key]=0
  for (const key of validateSlots(slots)) {
    const value=raw[key]??0
    check(Number.isFinite(value) && value>=0, 'Invalid defense metric value.')
    if (key==='engagementRate' && (raw.views??0)<D.minimumViewsForER) continue
    n[key]=Math.sqrt(Math.min(1,value/D.caps[key]))
  }
  const b=D.base, m=D.bonus
  const hp=b.hp+Math.round(m.hp*n.views)
  const armor=m.armor*n.likes
  const guards=b.guards+Math.round(m.guards*n.replies)
  const elites=Math.round(m.elites*n.smartFollowers)
  const damage=b.damage+Math.round(m.damage*n.reposts)
  const swingSeconds=b.swingSeconds/(1+m.speed*n.engagementRate)
  const spellDamage=Math.round(m.spell*n.quotes)
  const ehp=hp/(1-armor)+b.guardHp*guards+b.eliteHp*elites
  const pressure=damage/swingSeconds+guards*b.guardDamage/b.guardSeconds+
    elites*b.eliteDamage/b.eliteSeconds+spellDamage/b.spellSeconds
  return {hp,armor,guards,elites,damage,swingSeconds,spellDamage,ehp,pressure}
}
export type Defenders = ReturnType<typeof defenders>

// Values cover one complete UTC epoch of original posts. Capture failures
// and partial results retain their provenance and never combine across days.
export type Sample = {
  source:string, profile:string, epoch:number, startSec:number, endSec:number,
  capturedSec:number, coverage:number, values:MetricValues,
}
export interface MetricsProvider {
  read(seat:number,completedEpoch:number):Sample|null
}
export type Defense = {
  epoch:number, slots:Metric[], enemy:Defenders, status:'fresh'|'stale'|'base',
  raw:MetricValues, sample:Sample|null, received:Sample|null,
}
const validCount = (n:unknown):n is number => typeof n==='number' && Number.isSafeInteger(n) && n>=0
const reactions:Metric[]=['likes','replies','reposts','quotes']

export function engagementRate(values:MetricValues):number|null {
  const views=values.views
  if (!validCount(views) || !reactions.every(key=>validCount(values[key]))) return null
  if (views<D.minimumViewsForER) return 0
  return reactions.reduce((sum,key)=>sum+values[key]!,0)/views
}

function usable(sample:Sample|null,completed:number,slots:Metric[]):sample is Sample {
  if (!sample || sample.epoch!==completed || sample.coverage!==1 ||
    sample.startSec!==epochStart(completed) || sample.endSec!==epochStart(completed+1) ||
    !Number.isSafeInteger(sample.capturedSec) || sample.capturedSec<sample.endSec) return false
  return slots.every(key=>key==='engagementRate'
    ? engagementRate(sample.values)!==null : validCount(sample.values[key]))
}
function copySample(sample:Sample|null):Sample|null {
  return sample && {...sample,values:{...sample.values}}
}
export function publishDefense(epoch:number,selection:readonly string[],incoming:Sample|null,previous?:Defense):Defense {
  // An already published epoch is immutable, even if a late result arrives.
  if (previous && previous.epoch===epoch) return previous
  check(!previous || epoch>previous.epoch, 'Defense cannot move backwards.')
  const slots=validateSlots(selection), received=copySample(incoming)
  const completed=epoch-1, prior=previous?.sample??null
  let sample:Sample|null=null
  if (usable(received,completed,slots)) sample=received
  else if (prior && prior.epoch<completed && completed-prior.epoch<=D.maxStaleEpochs &&
    usable(prior,prior.epoch,slots)) sample=copySample(prior)
  const raw:MetricValues=sample ? {...sample.values,engagementRate:engagementRate(sample.values)} : {}
  return {epoch,slots,enemy:defenders(raw,slots),raw,sample,received,
    status:!sample?'base':sample.epoch===completed?'fresh':'stale'}
}

// Stable local seats. Additional mock counters are explicit so every card can
// be tried without network access. Engagement always comes from this same set.
const profiles=[
  {profile:'Base',views:0,likes:0,replies:0,reposts:0,quotes:0,smartFollowers:0},
  {profile:'Mid',views:10000,likes:100,replies:25,reposts:16,quotes:4,smartFollowers:6},
  {profile:'High',views:40000,likes:400,replies:100,reposts:64,quotes:16,smartFollowers:25},
]
export class MockMetricsProvider implements MetricsProvider {
  read(seat:number,completedEpoch:number):Sample {
    check(validCount(seat) && Number.isSafeInteger(completedEpoch), 'Invalid mock profile or epoch.')
    const {profile,...values}=profiles[seat%profiles.length]
    const startSec=epochStart(completedEpoch), endSec=epochStart(completedEpoch+1)
    return {source:'Mock',profile,epoch:completedEpoch,startSec,endSec,capturedSec:endSec,coverage:1,values}
  }
}
const provider=new MockMetricsProvider()
export const mockDefense = (seat:number,epoch:number,slots:readonly string[]=defaultSlots) =>
  publishDefense(epoch,slots,provider.read(seat,epoch-1))
