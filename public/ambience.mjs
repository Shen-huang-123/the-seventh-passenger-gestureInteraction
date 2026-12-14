// Quiet intervals are measured in simulation time. Never queue a delayed scare
// across a story beat, a fight or a change of room.
export function eventDirector(random=Math.random){
  let current=null,room="",delay=0,previous="";
  return (dt,location,busy,still,glass=false)=>{
    if(room!==location){
      room=location;
      current=null;
      delay=4+random()*3;
    }
    if(busy){
      current=null;
      delay=Math.max(delay,2.5);
      return null;
    }
    if(current && still && current.kind==="surge")current=null;
    if(current){
      current.age+=dt;
      if(current.age<current.duration)return current;
      current=null;
    }
    delay-=dt;
    if(delay>0)return null;
    const options=["breath","steps","surge",...(glass && location==="car"?["glass"]:[])].filter(kind=>
      kind!==previous && !(still && kind==="surge"));
    previous=options[Math.floor(random()*options.length)];
    delay=12+random()*10;
    current={kind:previous,age:0,duration:previous==="breath"?1.5:3.2,
      side:random()<.5?-1:1,index:0};
    return current;
  };
}

// All layers route through the game's effects bus. Reuse one noise buffer
// with different start offsets to avoid correlated left and right channels.
export function stationSound(impact){
  const ctx=impact.sound;
  if(!ctx || !impact.mix)return null;
  const master=ctx.createGain();
  master.gain.value=0;
  master.connect(impact.mix);
  const buffer=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);
  const data=buffer.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  const sources=[];
  function band(frequency,q,offset){
    const source=ctx.createBufferSource();
    source.buffer=buffer;source.loop=true;
    const filter=ctx.createBiquadFilter();
    filter.type="bandpass";
    filter.frequency.value=frequency;
    filter.Q.value=q;
    const level=ctx.createGain(),pan=ctx.createStereoPanner();
    level.gain.value=0;
    source.connect(filter).connect(level).connect(pan).connect(master);
    source.start(0,offset);
    sources.push(source);
    return (gain,direction,hz)=>{
      level.gain.setTargetAtTime(gain,ctx.currentTime,.13);
      pan.pan.setTargetAtTime(direction,ctx.currentTime,.09);
      filter.frequency.setTargetAtTime(hz,ctx.currentTime,.22);
    };
  }
  const draft=band(315,1.4,0),rail=band(78,1.6,.91),metal=band(820,4,1.74);
  let last=-1;
  function update(time,yaw,inCar,rolling,duck,event){
    if(ctx.state!=="running" || ctx.currentTime-last<.045)return;
    last=ctx.currentTime;
    const drift=Math.sin(time*.49)+.38*Math.sin(time*1.7);
    const pass=event?.kind==="steps"?Math.sin(Math.PI*event.age/event.duration):0;
    const joint=Math.sin(time*4.59)**12;
    master.gain.setTargetAtTime(duck ? .22 : 1,last,duck ? .04 : .28);
    draft(inCar ? .029 : .113+.018*drift,Math.sin(yaw+.36*drift)*.72,290+48*drift);
    rail(inCar ? .084+rolling*(.22+.095*joint) : .107,Math.cos(yaw)*.32,65+rolling*17+4*drift);
    metal(rolling*(.029+.015*joint)+pass*.092,
      Math.cos(yaw)*(pass?event.side:.39),720+166*drift+340*pass);
  }
  function mute(){
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0,ctx.currentTime,.012);
    last=-1;
  }
  function dispose(){
    mute();
    sources.at(-1).onended=()=>master.disconnect();
    for(const source of sources)source.stop(ctx.currentTime+.055);
  }
  return {update,mute,dispose};
}
