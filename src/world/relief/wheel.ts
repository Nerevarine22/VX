// One continuous zoom per wheel gesture. Integrate in log scale so that a
// notch feels the same at a castle and at the edge of the continent.
export class WheelZoom {
  private speed=0
  private time=0
  private rate=0
  private value=1
  private goal=1

  get active(){return this.value!==this.goal}
  stop(){this.goal=this.value}

  push(current:number,delta:number,limit:(scale:number)=>number,now:number){
    // A reversal brakes immediately. Never make the user unwind pending
    // notches before the map starts moving the other way.
    if(!this.active||(this.goal-current)*delta<=0){
      this.goal=current
      this.speed=0
      this.time=now
    }
    this.value=current
    this.goal=limit(this.goal*Math.exp(delta))
    // Fine wheel deltas need less coasting than discrete mouse notches.
    this.rate=.044-.019*Math.min(1,Math.abs(delta)/.15)
    return this.goal
  }

  sample(now:number){
    if(!this.active||now<=this.time)return this.value
    const dt=now-this.time
    this.time=now
    // Exact critically damped response. Repeated events retain velocity
    // and the frame clock, including several inputs within a single frame.
    const gap=Math.log(this.goal/this.value)
    const decay=Math.exp(-this.rate*dt)
    const slope=this.rate*gap-this.speed
    const remaining=(gap+slope*dt)*decay
    this.speed=(this.speed+this.rate*slope*dt)*decay
    if(remaining*gap<=0||Math.abs(remaining)<.00035)this.value=this.goal
    else this.value=this.goal*Math.exp(-remaining)
    return this.value
  }
}
