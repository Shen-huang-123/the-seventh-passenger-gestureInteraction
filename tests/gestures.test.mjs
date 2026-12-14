import test from "node:test";
import assert from "node:assert/strict";
import {PalmBlastTracker,PunchTracker} from "../public/gestures.mjs";

const head={x:.5,y:.3,span:.2};
const fist={label:"Left",x:.45,y:.6,size:.10,curled:true,open:false};
const palm={...fist,open:true,curled:false};
function moves(frames){
  const tracker=new PunchTracker();
  return frames.flatMap((point,i)=>tracker.sample([{...fist,...point}],head,i*50).punches.map(p=>p.kind));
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
  for(const [i,d] of [0,.05,.10,0,0,0,0,0,.05,.10].entries()){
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
