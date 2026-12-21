import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group,Vector3} from 'three'
import {assemble} from '../src/raid/live/rig.js'
import {animate,motion} from '../src/raid/live/motion.ts'
import {tipHeight,stagFrames,headings} from '../src/raid/poses.ts'
import sheets from '../src/raid/art/stag-rects.json' with {type:'json'}
import {buttons as B,createBattle,idle,tick,trainingSetup} from '../src/season/battle.ts'

const input=(key,x=0,y=-100)=>[1,0,0,x,y,key,0]
function update(s,ms,f=idle()){
  while(s.ticks*10<ms)tick(s,f)
}
function dummy(){
  const s=createBattle(trainingSetup('targets'))
  const swings=[],contacts=[]
  s.effect=e=>{
    if(e.kind==='swing')swings.push(e.stage)
    if(e.kind==='hit'||e.kind==='critical')contacts.push([s.time,e.stage])
  }
  return {s,swings,contacts}
}

test('Sword chain · three quick taps and a held attack both give three distinct confirmations, then reset',()=>{
  for(const hold of [true,false]){
    const {s,swings,contacts}=dummy()
    if(hold)update(s,1420,input(B.light))
    else{
      for(const ms of [0,110,530]){
        update(s,ms)
        tick(s,input(B.light))
      }
    }
    update(s,1420)
    assert.deepEqual(contacts,[[100,1],[520,2],[980,3]])
    assert.equal(s.stamina,120)
    assert(Math.abs(s.foes[0].hp-280.2)<1e-6)
    assert.equal(s.action.end,1420)
    tick(s,input(B.light))
    assert.deepEqual(swings,[1,2,3,1])
  }
})
test('Sword chain · whiffing on two, letting the window expire, guarding, rolling and heavy all end the chain',()=>{
  for(const stop of ['miss','late',B.block,B.dodge,B.heavy]){
    const {s,swings}=dummy()
    tick(s,input(B.light))
    update(s,200)
    if(stop==='miss')tick(s,input(B.light,0,100))
    else if(stop!=='late')tick(s,input(stop))
    update(s,stop===B.heavy?1620:1000)
    tick(s,input(B.light))
    assert.deepEqual(swings,stop==='miss'?[1,2,1]:stop===B.heavy?[1,4,1]:[1,1])
  }
})
test('Sword chain · hitting a closed shield does not advance, cleaving two enemies advances once',()=>{
  const {s,swings,contacts}=dummy()
  const [king,shield]=s.foes
  king.y=-5
  shield.x=0
  shield.y=s.player.y-2
  shield.face={x:0,y:1}
  tick(s,input(B.light))
  update(s,400)
  assert.equal(contacts.length,0)
  king.x=1.05;king.y=shield.y
  shield.face={x:0,y:-1}
  tick(s,input(B.light))
  update(s,800)
  assert.deepEqual(contacts,[[500,1],[500,1]])
  tick(s,input(B.light))
  assert.deepEqual(swings,[1,1,2])
})

test('Sword rig · connected poses, distinct windups and a centered tip on all three impact frames',()=>{
  const rig=assemble(new Group(),'hero',true,true)
  const p={x:0,y:0},state=motion(p,Math.PI/2)
  const tip=(beat,phase,reduced=false)=>{
    const pose={duel:true,block:false,chain:{beat,phase,weight:1}}
    animate(rig,state,'hero',p,Math.PI/2,1,phase<1?phase:0,phase>=1?1:0,0,0,reduced,pose)
    return rig.limbs[0].grip.localToWorld(new Vector3(0,1.095,0))
  }
  for(const beat of [1,2]){
    assert(tip(beat,2).distanceTo(tip(beat+1,0))<1e-5)
  }
  for(const reduced of [false,true])for(const beat of [1,2,3]){
    const contact=tip(beat,1,reduced)
    assert(Math.abs(contact.x)<1e-5&&contact.z>1.7)
    for(let i=0;i<=60;i++)assert(tip(beat,i/30,reduced).y>0)
  }
  assert(tip(1,.45).x<-1.8)
  assert(tip(2,.4).x>1.45&&tip(2,.4).y<.45)
  assert(tip(3,.6).y>2.75)
})

test('Charge · boots stay on the ground while the king coils, then the torso drives forward',()=>{
  const r=assemble(new Group(),'king',true,true,'king')
  const p={x:0,y:0},m=motion(p,Math.PI/2)
  const sample=(wind,rush,reduced=false)=>animate(r,m,'king',p,Math.PI/2,1,wind,0,0,0,reduced,
    {duel:true,gear:'king',block:false,charge:true,rush})
  for(let i=0;i<=30;i++){
    sample(i/30,0)
    for(const {boot} of r.limbs)for(const z of [-.136,.226]){
      const sole=boot.localToWorld(new Vector3(0,-.094,z))
      assert(sole.y>=0&&sole.y<.06)
    }
  }
  const braced=r.body.position.z
  sample(1,1)
  assert(r.body.position.z>braced+.2)
  sample(1,1,true)
  assert.equal(r.body.position.z,braced)
})

test('Spell · the sword rises and resets, with matching tip anchors in all eight sprite facings',()=>{
  const r=assemble(new Group(),'hero',true,true)
  const p={x:0,y:0},sheet=sheets.hero
  assert(sheet.columns>stagFrames.channel&&sheets.king.columns>stagFrames.deflect)
  for(let i=0;i<headings;i++){
    const bearing=Math.PI/2-i*2*Math.PI/headings,m=motion(p,bearing)
    const sample=channel=>{
      animate(r,m,'hero',p,bearing,0,0,0,0,0,false,{duel:true,channel,block:false})
      return r.limbs[0].grip.localToWorld(new Vector3(0,tipHeight('hero'),0))
    }
    const rest=sample(0),tip=sample(1),scale=sheet.size/sheet.span
    assert(tip.y>rest.y+.4)
    assert.deepEqual(sheet.tips[i],[Math.round(scale*tip.x),Math.round(scale*(.8*tip.z-.6*1.55*tip.y))])
    assert(sample(0).distanceTo(rest)<1e-6)
  }
})

test('Shield bash · drives the shield forward without deflecting any cut, then returns to the same pose',()=>{
  const rig=assemble(new Group(),'hero',true,true)
  const p={x:0,y:0},state=motion(p,Math.PI/2)
  const [sword,shield]=rig.limbs
  for(const beat of [1,2,3])for(const reduced of [false,true]){
    const sample=bash=>{
      const pose={duel:true,block:false,bash,chain:{beat,phase:1,weight:1}}
      animate(rig,state,'hero',p,Math.PI/2,1,0,1,0,0,reduced,pose)
      return shield.grip.localToWorld(new Vector3(0,0,.2))
    }
    const start=sample(0),extended=sample(1)
    assert(extended.z>start.z+.2)
    assert(shield.grip.getWorldDirection(new Vector3()).z>.9)
    assert(Math.abs(sword.grip.localToWorld(new Vector3(0,1.095,0)).x)<1e-5)
    assert(sample(0).distanceTo(start)<1e-5)
  }
})

test('Duel weapons · planted feet, continuous swings and centered contacts',()=>{
  for(const move of ['heavy','counter','sweep','slam','shield']){
    const role=move==='shield'?'guard':move==='sweep'||move==='slam'?'king':'hero'
    const gear=role==='guard'?'shield':role==='king'?'king':undefined
    const rig=assemble(new Group(),role,true,true,gear)
    const p={x:0,y:0},state=motion(p,Math.PI/2)
    const pose={duel:true,gear,block:false,heavy:role==='hero',counter:move==='counter',slam:move==='slam'}
    const grip=rig.limbs[0].grip
    for(const reduced of [false,true]){
      let last
      for(let i=0;i<=200;i++){
        const phase=i/100
        const wind=i<100?phase:0,release=i>=100?2-phase:0
        animate(rig,state,role,p,Math.PI/2,0,wind,release,0,0,reduced,pose)
        const tip=grip.localToWorld(new Vector3(0,tipHeight(gear),0))
        assert(tip.y>0,move+' clipped through the paving at '+phase)
        if(last)assert(tip.distanceTo(last)<.85,move+' jumped at '+phase)
        if(i===100){
          assert(Math.abs(tip.x)<1e-5&&tip.z>1.7,move+' missed the center')
          if(pose.slam)assert(tip.y<.08)
          if(!reduced){
            const y=Math.min(...rig.limbs.map(l=>l.boot.localToWorld(new Vector3(0,-.087,.1)).y))
            assert(y>=0&&y<.06,move+' lost foot contact')
          }
        }
        last=tip
      }
    }
  }
})

test('Duel dash · blade trails the grounded stride with no roll or residual pose',()=>{
  const rig=assemble(new Group(),'hero',true,true)
  const p={x:0,y:0},state=motion(p,Math.PI/2)
  const sample=dash=>{
    animate(rig,state,'hero',p,Math.PI/2,0,0,0,dash,0,false,{duel:true,block:false})
    return rig.limbs[0].grip.localToWorld(new Vector3(0,tipHeight(),0))
  }
  const rest=sample(0)
  for(let i=0;i<=50;i++){
    const point=sample(.21*(1-i/50))
    assert(point.y>0)
    assert(Math.abs(rig.root.rotation.x)<1e-6&&Math.abs(rig.body.rotation.x)<1)
    if(i===16)assert(point.z<0)
  }
  assert(sample(0).distanceTo(rest)<1e-6)
  assert(sheets.hero.columns>=stagFrames.counter+3)
  assert(sheets.king.columns>=stagFrames.slam+4)
})
