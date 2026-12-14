import test from "node:test";
import assert from "node:assert/strict";
import {VerticalCalibration,validProfile,PalmBlastTracker,PunchTracker} from "../public/gestures.mjs";

const head={x:.5,y:.3,span:.2};
const fist={label:"Left",x:.45,y:.6,size:.10,curled:true,open:false};
const palm={...fist,open:true,curled:false};
function moves(frames){
  const tracker=new PunchTracker();
  return [...frames,frames.at(-1),frames.at(-1)].flatMap((point,i)=>tracker.sample([{...fist,...point}],head,i*50).punches.map(p=>p.kind));
}

test("连续小幅前伸可出直拳，单帧尺寸跳变和轻微抖动不出拳",()=>{
  assert.deepEqual(moves([{}, {size:.105}, {size:.112}]),["straight"]);
  assert.deepEqual(moves([{}, {}, {size:.16}, {}, {x:.46}, {size:.098}]),[]);
});
test("横扫、上勾及下砸可用短行程识别，快速回收不追加反向拳",()=>{
  for(const [axis,sign,kind] of [["x",1,"rightHook"],["x",-1,"leftHook"],["y",1,"downcut"],["y",-1,"uppercut"]]){
    const amount=axis==="x" ? .085 : .062;
    assert.deepEqual(moves([0,.45,1,.3,-.45,0].map(f=>({[axis]:fist[axis]+amount*sign*f}))),[kind]);
  }
});
test("双手独立触发，回收后同手可以再出拳",()=>{
  const tracker=new PunchTracker();
  const hits=[];
  for(const [i,d] of [0,.05,.10,.1,.1,0,0,0,0,.05,.10,.10,.10].entries()){
    const hands=[{...fist,x:.45-d},{...fist,label:"Right",x:.55+d}];
    hits.push(...tracker.sample(hands,head,i*50).punches.map(p=>p.kind));
  }
  assert.deepEqual(hits,["leftHook","rightHook","leftHook","rightHook"]);
});
test("短暂张掌不释放，持续张掌只释放一次，短时丢手不重复触发",()=>{
  const tracker=new PalmBlastTracker();
  const check=(t,h=palm,ready=true)=>!!tracker.sample(h?[h]:[],ready,t);
  assert.equal(check(0),false);
  assert.equal(check(60),false);
  assert.equal(check(100,fist),false);
  assert.equal(check(150),false);
  assert.equal(check(210),false);
  assert.equal(check(270),true);
  assert.equal(check(330,null),false);
  for(const t of [455,510,580])assert.equal(check(t),false);
  assert.equal(check(890,fist),false);
  assert.equal(check(950,palm,false),false);
  assert.equal(check(1010),false);
  assert.equal(check(1070),false);
  assert.equal(check(1130),true);
});

test("手的左右标签互换时不会产生两次相反的挥拳",()=>{
  const tracker=new PunchTracker();
  for(const i of [0,1,2,3]){
    const swap=i===2;
    const hands=[{...fist,x:.36,label:swap?"Right":"Left"},{...fist,x:.64,label:swap?"Left":"Right"}];
    assert.equal(tracker.sample(hands,head,i*50).punches.length,0);
  }
});
test("张掌握回及撤手不触发直拳，横向移动时不会提前算成直拳",()=>{
  assert.deepEqual(moves([palm,{}, {size:.11}, {size:.13}, {size:.14}]),[]);
  assert.deepEqual(moves([{}, {x:.48,size:.106}, {x:.51,size:.113}, {x:.57,size:.115}]),["rightHook"]);
});

test("未蓄满时，握拳转张掌不会误出直拳，另一手仍能打出",()=>{
  const tracker=new PunchTracker();
  const hits=[];
  for(const [i,size] of [.1,.107,.115,.12,.121].entries()){
    const hands=[{...(i>=3?palm:fist),size},{...fist,label:"Right",x:.7,size}];
    hits.push(...tracker.sample(hands,head,i*40).punches);
  }
  assert.deepEqual(hits.map(h=>h.kind),["straight"]);
});
test("早期尺寸变化后按主位移方向确认，头部检测跳变不算挥拳",()=>{
  for(const [axis,sign,kind] of [["x",-1,"leftHook"],["x",1,"rightHook"],["y",-1,"uppercut"],["y",1,"downcut"]]){
    assert.deepEqual(moves([{}, {size:.107}, {size:.116}, {[axis]:fist[axis]+sign*.05}, {[axis]:fist[axis]+sign*.14}]),[kind]);
  }
  const tracker=new PunchTracker();
  for(let i=0;i<8;i++)assert.equal(tracker.sample([fist],{...head,y:.3+i*.05},i*40).punches.length,0);
});

test("蓄满张掌时清除双手待判定动作，标签变化也不会同帧出拳",()=>{
  const tracker=new PunchTracker();
  for(let i=0;i<10;i++){
    const h={...fist,size:.1+i*.01,label:i>3?"Right":"Left"};
    assert.equal(tracker.sample([h],head,i*40,1,i===3).punches.length,0);
  }
});
test("大幅前伸在收回时手臂偏移仍判为直拳",()=>{
  assert.deepEqual(moves([{}, {size:.113}, {size:.135}, {x:.56,size:.116}, {x:.57,size:.10}]),["straight"]);
});

test("个人校准独立采集两组上下动作，拒绝反向和纯横移",()=>{
  const c=new VerticalCalibration();
  let now=0,profile;
  function frame(y,x=.45){
    now+=50;
    profile=c.sample([{...fist,y,x}],head,1,now);
  }
  function hold(y=.6){for(let i=0;i<12;i++)frame(y)}
  hold();frame(.71);
  hold();frame(.6,.7);
  assert.equal(c.samples.length,0);
  for(const d of [-.16,-.14,.09,.1]){
    const y=d<0 ? .6 : .4;
    hold(y);
    for(const v of [.5,.85,1,.5])frame(y+d*v);
  }
  assert.ok(validProfile(profile));
  assert.ok(profile.up>profile.down);
  assert.equal(validProfile({...profile,down:-1}),false);
});
test("校准后按起手高度区分上下，慢慢回位不会发出反向拳",()=>{
  for(const sign of [-1,1]){
    const tracker=new PunchTracker({version:1,center:1.5,high:.5,up:.25,down:.25});
    const punches=[];
    for(const [i,d] of [0,0,0,0,.04,.055,.11,.12,.09,.07,.05,.03,.01,0].entries()){
      const hand={...fist,y:(sign>0 ? .4 : fist.y)+sign*d,size:.1+d*.48};
      punches.push(...tracker.sample([hand],head,i*50).punches);
    }
    assert.deepEqual(punches.map(p=>p.kind),[sign<0?"uppercut":"downcut"]);
  }
});

test("垂直加速后丢手可补一次，静止丢手、慢放、张掌不补",()=>{
  for(const [y,delta,kind] of [[.65,-.04,"uppercut"],[.4,.04,"downcut"],[.4,0,null],[.4,.009,null]]){
    const tracker=new PunchTracker({version:1,center:1.75,high:.5,up:.4,down:.3},true);
    const hits=[];
    for(let i=0;i<11;i++){
      const hands=i>5?[]:[{...fist,y:y+(i===5?delta:0)}];
      hits.push(...tracker.sample(hands,head,i*50).punches);
    }
    assert.deepEqual(hits.map(p=>p.kind),kind?[kind]:[]);
  }
  const tracker=new PunchTracker({version:1,center:1.75,high:.5,up:.4,down:.3},true);
  for(let i=0;i<12;i++){
    const hands=i<6?[{...fist,y:i===5?.44:.4}]:i===6?[palm]:[];
    assert.equal(tracker.sample(hands,head,i*50,1,i===6).punches.length,0);
  }
});
test("个人模式下缓慢放手后的小幅加速不触发下砸",()=>{
  const tracker=new PunchTracker({version:1,center:1.75,high:.5,up:.4,down:.3},true);
  for(const [i,y] of [.4,.4,.4,.4,.42,.442,.465,.468,.50,.52].entries()){
    assert.equal(tracker.sample([{...fist,y}],head,i*50).punches.length,0);
  }
});
