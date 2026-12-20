import type { Effect } from './stag.ts'

// No downloads or combat RNG. A single source buffer supplies filtered wind,
// stone and impact transients. All envelopes run on the audio clock.
export function battleSound(signal:AbortSignal,enabled:boolean,duel=false) {
  let context:AudioContext|undefined,master:GainNode,noise:AudioBuffer
  function unlock() {
    if (!enabled || !window.AudioContext) return
    if (!context) {
      try { context=new AudioContext() } catch { return }
      master=context.createGain()
      master.gain.value=.52
      master.connect(context.destination)
      noise=context.createBuffer(1,context.sampleRate,context.sampleRate)
      const data=noise.getChannelData(0)
      for (let i=0;i<data.length;i++) data[i]=Math.random()*2-1
    }
    if (context.state==='suspended') void context.resume().catch(()=>{})
  }
  window.addEventListener('pointerdown',unlock,{signal,capture:true})
  window.addEventListener('keydown',unlock,{signal,capture:true})
  signal.addEventListener('abort',()=>{ if (context) void context.close() },{once:true})
  if (navigator.userActivation?.hasBeenActive) unlock()
  function mute(value:boolean) {
    enabled=!value
    unlock()
    if (context) master.gain.setTargetAtTime(value?0:.52,context.currentTime,.006)
  }
  const last=new Map<Effect['kind'],number>()
  function play(event:Effect) {
    const c=context
    if (!enabled || c?.state!=='running' || document.hidden) return
    const {kind,heavy}=event,now=c.currentTime
    // One contact sound per kind even on a multi-target cleave.
    if (now-(last.get(kind)??-1)<.035) return
    last.set(kind,now)
    function voice(type:'wind'|'sine'|'triangle',start:number,end:number,duration:number,volume:number,
      rise=.003,delay=0) {
      const t=now+delay
      const gain=c!.createGain()
      gain.gain.setValueAtTime(0,t)
      gain.gain.linearRampToValueAtTime(volume,t+rise)
      gain.gain.exponentialRampToValueAtTime(.0001,t+duration)
      gain.connect(master)
      let source:AudioScheduledSourceNode,frequency:AudioParam
      if (type==='wind') {
        const src=c!.createBufferSource(),filter=c!.createBiquadFilter()
        src.buffer=noise
        filter.type='bandpass'
        filter.Q.value=.8
        src.connect(filter).connect(gain)
        source=src
        frequency=filter.frequency
      } else {
        const tone=c!.createOscillator()
        tone.type=type
        tone.connect(gain)
        source=tone
        frequency=tone.frequency
      }
      frequency.setValueAtTime(start,t)
      frequency.exponentialRampToValueAtTime(end,t+duration)
      source.start(t)
      source.stop(t+duration)
    }
    const ring=(hz:number,volume:number,duration:number,delay=0)=>voice('sine',hz,hz*.992,duration,volume,.002,delay)
    const thud=(hz:number,duration:number)=>voice('triangle',hz,40,duration,.58)
    // The cut peaks on contact. Steel on the guard, parry and a broken
    // defence have different pitches so the result reads without a label.
    if (duel) switch(kind) {
      case 'swing':
        if(event.stage===2)voice('wind',760,4800,.18,.34,.075)
        else if(event.stage===3)voice('wind',2800,390,.25,.49,.12)
        else voice('wind',heavy?485:920,heavy?2050:3400,heavy?.39:.15,.32,heavy?.21:.055)
        return
      case 'shield': voice('wind',5600,820,.095,.6); ring(344,.24,.25); ring(1540,.12,.12); return
      case 'bash': thud(172,.21); voice('wind',2600,370,.13,.52); ring(586,.22,.21,.018); ring(884,.11,.15,.024); return
      case 'parry': voice('wind',6400,2100,.11,.38); thud(214,.11); break
      case 'break': ring(706,.17,.31); ring(459,.27,.22,.056); break
      case 'trample': thud(124,.31); voice('wind',2100,260,.21,.58); return
      case 'wall': voice('wind',3900,480,.21,.61); ring(240,.17,.3,.06); break
      case 'tell':
        if ((event.attack??event.zone?.kind)==='charge') {
          voice('triangle',146,175,.36,.29,.027)
          voice('triangle',219,263,.26,.19,.03)
        }
        break
    }
    switch(kind) {
      case 'swing': voice('wind',heavy?550:880,heavy?2300:3300,heavy?.49:.21,.32,heavy?.25:.07); break
      case 'block':
      case 'shield': voice('wind',6200,800,.13,.5); ring(510,.25,.26); ring(1720,.12,.18); break
      case 'break': voice('wind',4300,320,.22,.8); voice('wind',2300,250,.14,.54,.003,.044); break
      case 'hit':
      case 'counter':
      case 'critical': {
        const finish=duel&&event.stage===3
        const big=heavy || kind==='counter'||finish
        if(duel&&event.stage===2)ring(990,.135,.14)
        if(finish){ring(660,.18,.27);ring(1320,.13,.24,.022)}
        voice('wind',big?1900:4900,380,big?.21:.12,.67)
        thud(big?132:225,big?.35:.15)
        if (kind==='critical') ring(1250,.23,.24)
        break
      }
      case 'hurt': voice('wind',420,135,.19,.38); thud(145,.23); break
      case 'parry': ring(1319,.3,.54); ring(1976,.16,.4); ring(2637,.08,.32,.02); break
      case 'tell':
        if (event.attack==='charge' || event.zone?.kind==='charge') {
          voice('triangle',327,655,.13,.28)
          ring(980,.16,.15)
        } else voice('wind',940,4200,.14,.22,.045)
        break
      case 'roll': voice('wind',740,250,.34,.44,.025); break
      case 'evade': voice('wind',340,4600,.36,.46,.17); voice('sine',310,1140,.35,.11,.14); break
      case 'shot': voice('wind',3800,1100,.16,.44); voice('triangle',380,85,.08,.18); break
      case 'wall':
      case 'impact':
        if (kind==='impact' && (event.attack??event.zone?.kind)!=='slam') break
        thud(89,.6)
        voice('wind',670,100,.54,.77)
        break
      case 'phase':
      case 'roar': voice('triangle',114,52,.79,.27,.15); voice('wind',245,103,.73,.63,.11); break
      case 'potion':
      case 'revive':
      case 'spell': ring(659,.21,.33); ring(988,.16,.39,.06); break
    }
  }
  return {play,mute}
}
