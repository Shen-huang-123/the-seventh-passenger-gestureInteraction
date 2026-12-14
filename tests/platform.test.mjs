import test from "node:test";
import assert from "node:assert/strict";
import {staminaStep,canTarget,chargeAfter,shelterAt,searchCar,doorRush,doorBounce,gripMotion,windowGaze,litFace,inspectTarget,moveOnPlatform,pursue,resist,cabinGoal,listen,carriageRoute,watchPane,footPath,legAngles,balanceAt} from "../public/platform.mjs";

test("推开分两步退后，不穿过立柱，退距不随帧率变化",()=>{
  assert.equal(balanceAt(0).travel,0);
  assert.ok(balanceAt(.31).travel>.6 && balanceAt(.31).travel<.8);
  assert.equal(balanceAt(.63).travel,1.22);
  for(const fps of [20,60,120]){
    for(const blocked of [true,false]){
      const h={x:blocked?-1.9:0,z:-4.7,grab:0,stun:3.2,recoil:1.22,rx:0,rz:-1};
      for(let i=0;i<fps;i++)pursue(h,{x:0,z:0},0,0,1/fps);
      assert.equal(h.recoil,0);
      if(blocked)assert.ok(h.z>=-5.3 && h.z<-5);
      else assert.ok(Math.abs(h.z+5.92)<1e-6);
      assert.ok(Math.abs(h.stun-2.2)<1e-6);
    }
  }
});

test("听客朝最后一步偏头，静止转向不会产生新声源",()=>{
  for(const side of [-1,1]){
    const b={x:4.94,z:-10,quiet:0},p={x:4.94+side*.45,z:-8};
    listen(b,p,true,.05);
    const start=b.soundAngle;
    assert.ok(side*b.attention>0);
    for(let i=0;i<40;i++){
      p.yaw=i;
      listen(b,p,false,.05);
    }
    assert.equal(b.soundAngle,start);
    assert.ok(Math.abs(b.attention)<.02);
    assert.equal(listen(b,p,false,.11),"clear");
  }
});

test("检票员和听客的支撑脚保持落点，摆动脚沿弧线回到下一步",()=>{
  for(const length of [.71,.61]){
    for(let i=0;i<=50;i++){
      const t=i/100;
      const p=footPath(t,length,.14);
      assert.equal(p.y,0);
      assert.ok(Math.abs(2*t*length+p.z-length/2)<1e-8);
    }
    assert.equal(footPath(.75,length,.14).y,.14);
    assert.deepEqual(footPath(1,length,.14),footPath(0,length,.14));
  }
});

test("检票员大腿与小腿的角度能还原整步脚踝位置",()=>{
  for(let i=0;i<100;i++){
    const t=i/100;
    const {y,z}=footPath(t,.71,.142);
    const drop=1.04-.048*Math.cos(t*4*Math.PI)-.019-.115-y;
    const {hip,knee}=legAngles(drop,z,.51,.46);
    assert.ok(Math.abs(.51*Math.cos(hip)+.46*Math.cos(hip+knee)-drop)<1e-6);
    assert.ok(Math.abs(-.51*Math.sin(hip)-.46*Math.sin(hip+knee)-z)<1e-6);
  }
});

test("每局抽取二至四轮，事件不重复，听客可出现在任一轮",()=>{
  const permutations=new Set();
  let seed=19;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  for(let i=0;i<2000;i++){
    const route=carriageRoute(random);
    assert.ok(route.length>=2 && route.length<=4);
    assert.ok(route.includes(3));
    assert.ok(route.every(id=>[3,4,5,6].includes(id)));
    assert.equal(new Set(route).size,route.length);
    permutations.add(route.join(""));
  }
  assert.equal(permutations.size,6+18+24);
});

test("手印需要在近处注视，背对、低头和远离会丢失进度",()=>{
  for(const fps of [20,60,120]){
    let focus=0;
    for(let i=0;i<fps;i++)focus=watchPane(focus,1.6,0,0,1/fps);
    assert.ok(Math.abs(focus-.8)<.001);
    for(const [dist,yaw,pitch] of [[3,0,0],[1,Math.PI,0],[1,0,.7]])
      assert.ok(watchPane(focus,dist,yaw,pitch,.05)<focus);
    assert.equal(watchPane(focus,1.6,0,0,.3),1);
  }
});

test("听客必须先靠近，玩家原地转头不影响静止脱险",()=>{
  for(const fps of [20,60,120]){
    const beast={x:4.94,z:-16.8,alert:false,quiet:0},p={x:4.94,z:-8};
    let outcome;
    for(let i=0;i<fps*5;i++){
      p.yaw=i/fps;
      outcome=listen(beast,p,false,1/fps);
      if(i<fps)assert.equal(beast.quiet,0);
      if(outcome!=="hunt")break;
    }
    assert.equal(outcome,"clear");
    assert.ok(beast.quiet>=2.1);
  }
});

test("移动打断静止计时，持续跑动会被听客追上",()=>{
  const beast={x:4.94,z:-11,alert:true,quiet:1.5},p={x:4.94,z:-9};
  assert.equal(listen(beast,p,true,.05),"hunt");
  assert.equal(beast.quiet,0);
  let outcome;
  for(let i=0;i<20;i++){
    p.z-=.1;
    outcome=listen(beast,p,true,.05);
    if(outcome==="caught")break;
  }
  assert.equal(outcome,"caught");
});

test("假停只预警一次，视线能打断随后冲刺，冷却期间恢复正常追赶",()=>{
  const h={x:0,z:-6,grab:0,stun:0},p={x:0,z:0};
  const tick=yaw=>pursue(h,p,yaw,0,.05,()=>.1);
  assert.ok(tick(Math.PI).warning);
  for(let i=0;i<10;i++){
    const state=tick(Math.PI);
    assert.ok(state.bracing && !state.warning);
    assert.equal(h.z,-6);
  }
  assert.ok(tick(Math.PI).step>.2);
  const before=h.z;
  assert.equal(tick(0).step,0);
  assert.equal(h.z,before);
  assert.equal(h.move,null);
  assert.ok(tick(Math.PI).step<.12);
});

test("侧绕分左右，贴柱时选择畅通路径，进车后停止追逐",()=>{
  const p={x:0,z:0};
  for(const roll of [.6,.9]){
    const h={x:0,z:-5,stun:0,grab:0};
    pursue(h,p,Math.PI,0,.05,()=>roll);
    assert.equal(Math.sign(h.x),roll>.75?-1:1);
    const safe=pursue(h,{x:3.2,z:-11},Math.PI,0,.05);
    assert.equal(safe.step,0);
    assert.equal(h.move,null);
  }
  const h={x:-1.18,z:-6.6,stun:0,grab:0};
  for(let i=0;i<100;i++){
    pursue(h,p,Math.PI,0,.05,()=>.9);
    assert.ok(Math.abs(h.x+1.9)>=.7 || Math.abs(h.z+6)>=.7);
  }
  assert.ok(h.grab>0);
});

test("扑击前可退开，抓牢后不能单击推开，超时才判失败",()=>{
  const h={x:0,z:-1.25,grab:0,stun:0},p={x:0,z:0};
  for(let i=0;i<10;i++)assert.ok(pursue(h,p,0,0,.05).canPush);
  pursue(h,{x:0,z:.5},0,0,.05);
  assert.equal(h.grab,0);
  for(let i=0;i<13;i++)pursue(h,p,0,0,.05);
  const grip=pursue(h,p,0,0,.05);
  assert.ok(grip.gripping && !grip.canPush);
  for(let i=0;i<63;i++)assert.ok(!pursue(h,p,0,0,.05).caught);
  assert.ok(pursue(h,p,0,0,.05).caught);
});

test("挣脱进度按时间累积，短暂松手只回落，进度不越界",()=>{
  for(const fps of [20,60,120]){
    let progress=0;
    for(let i=0;i<fps/2;i++)progress=resist(progress,true,1/fps);
    assert.ok(progress>.45 && progress<.47);
    const partial=resist(progress,false,.2);
    assert.ok(partial>0 && partial<progress);
    for(let i=0;i<fps;i++)progress=resist(progress,true,1/fps);
    assert.equal(progress,1);
  }
  assert.equal(resist(0,false,.05),0);
});

test("盯住检票员能止步，移开视线后开始抓取，推开会打断",()=>{
  const h={x:0,z:-2,grab:0,stun:0},p={x:0,z:0};
  assert.ok(pursue(h,p,0,0,.05).canPush);
  assert.equal(h.z,-2);
  for(let i=0;i<12;i++)pursue(h,p,Math.PI,0,.05);
  assert.ok(h.grab>0);
  Object.assign(h,{stun:3.2,recoil:1.22,rx:0,rz:-1});
  for(let i=0;i<40;i++)pursue(h,p,0,0,.05);
  assert.equal(h.grab,0);
  assert.ok(h.z<-2);
});

test("检票员绕过长椅与立柱，不能穿障碍抓人或进入车厢",()=>{
  const h={x:.12,z:-10,grab:0,stun:0};
  const p={x:-4,z:-2.4};
  for(let i=0;i<200;i++){
    pursue(h,p,0,1,.05);
    assert.ok(Math.abs(h.x+2.55)>=.79 || Math.abs(h.z+2.4)>=1.82);
    assert.ok(Math.abs(h.x+1.9)>=.7 || Math.abs(h.z+6)>=.7);
  }
  assert.ok(pursue(h,p,0,1,.05).caught);
  Object.assign(h,{x:2.8,z:-11});
  assert.equal(pursue(h,{x:3,z:-11},0,0,.05).caught,false);
  assert.equal(h.grab,0);
});

function walk(player,x,z,open=false) {
  for(let i=0;i<100;i++) moveOnPlatform(player,x/100,z/100,open);
}

test("站台实体阻挡玩家，仍可沿长椅和立柱侧面移动",()=>{
  const p={x:0,z:1};
  walk(p,-4,0);
  assert.ok(p.x>=-1.2);
  walk(p,0,-3.4);
  walk(p,-4,0);
  assert.ok(p.x>=-1.76 && p.x<-1.6);
  walk(p,0,-50);
  assert.ok(p.z>-6);
});

test("只允许通过开启的 07 车门，跨过关门线之前可以退回站台",()=>{
  const p={x:0,z:-11};
  walk(p,6,0);
  assert.equal(p.x,2.88);
  walk(p,1,0,true);
  assert.ok(p.x>3.5 && p.x<4.12);
  walk(p,0,3,true);
  assert.ok(p.z<-10.25);
  walk(p,-5,0,true);
  walk(p,0,4,true);
  walk(p,6,0,true);
  assert.equal(p.x,2.88);
});

test("进车后门关闭，过道两端和座位阻挡玩家，三处门厅可以横移",()=>{
  const p={x:4.94,z:-11};
  const move=(dx,dz)=>moveOnPlatform(p,dx,dz,false,true);
  for(const z of [-17,-11,-5]){
    p.z=z;move(-4,0);assert.equal(p.x,3.74);
    for(let i=0;i<25;i++)move(0,.1);
    assert.ok(p.z<z+.73);
    move(5,0);assert.equal(p.x,6.16);
    p.x=4.94;
  }
  for(let i=0;i<200;i++)move(0,-.1);
  assert.equal(p.z,-19.56);
  move(3,0);assert.equal(p.x,5.46);
  for(let i=0;i<200;i++)move(0,.1);
  assert.equal(p.z,-2.44);
});

test("可按视角任选第一条线索，查齐两处才提示隔门",()=>{
  const p={x:4.94,z:-11};
  assert.equal(cabinGoal(p,0,0),1);
  assert.equal(cabinGoal(p,0,Math.PI),0);
  assert.equal(cabinGoal(p,1,Math.PI),1);
  assert.equal(cabinGoal(p,2,0),0);
  assert.equal(cabinGoal(p,3),2);
});

test("调查需在正面近距离看向物件，离开对应阶段后失效",()=>{
  const pillar={x:-1.9,z:2.72},radio={x:4.95,z:-11};
  assert.equal(inspectTarget(pillar,0,0,0),"locker");
  assert.equal(inspectTarget(pillar,Math.PI,0,0),null);
  assert.equal(inspectTarget({x:-1.9,z:5},0,0,0),null);
  assert.equal(inspectTarget({x:-1.9,z:.4},Math.PI,0,0),null);
  assert.equal(inspectTarget(pillar,0,0,1),null);
  assert.equal(inspectTarget(radio,-Math.PI/2,-.27,3,"first"),"intercom");
  assert.equal(inspectTarget(radio,-Math.PI/2,-.27,3,"clear"),null);
  assert.equal(inspectTarget(radio,-Math.PI/2,1,3,"first"),null);
});

test("听客潜伏时不追击，持续照脸只减速一次，静止依然脱险",()=>{
  const player={x:4.94,z:-9};
  const beast={x:4.94,z:-15,hidden:1.08,quiet:0,recoil:0};
  assert.equal(litFace(beast,player,0,-.1),true);
  assert.equal(litFace(beast,player,Math.PI,0),false);
  assert.equal(litFace(beast,player,0,.55),false);
  for(let i=0;i<22;i++)listen(beast,player,false,.05,true);
  assert.equal(beast.z,-15);
  assert.equal(beast.recoil,0);
  for(let i=0;i<4;i++)listen(beast,player,false,.05,true);
  assert.ok(beast.recoil>0);
  assert.ok(beast.z<-14.4);
  for(let i=0;i<20;i++)listen(beast,player,false,.05,i>1);
  assert.equal(beast.recoil,0);
  let result="hunt";
  for(let i=0;i<80 && result==="hunt";i++)result=listen(beast,player,false,.05,true);
  assert.equal(result,"clear");
});

test("空车窗倒影需要持续注视，转身或走远时消退进度回落，消失后不再出现",()=>{
  const player={x:4.95,z:-7},front=-Math.PI/2;
  assert.equal(windowGaze(0,player,0,0,.05),0);
  assert.equal(windowGaze(0,player,front,-.9,.05),0);
  assert.ok(windowGaze(.5,{x:4.95,z:-14},front,0,.05)<.5);
  assert.ok(windowGaze(.5,player,0,0,.05)<.5);
  for(const fps of [30,60,120]){
    let time=0;
    for(let i=0;i<fps*1.7;i++)time=windowGaze(time,player,front,0,1/fps);
    assert.equal(time,1.6);
    assert.equal(windowGaze(time,player,0,0,.05),1.6);
  }
});

test("扣腕由受力侧先合拢，回弹结束后镜头回稳",()=>{
  for(const lead of [-1,1]){
    assert.equal(gripMotion(.075,-lead,lead,0,false).close,0);
    assert.ok(gripMotion(.075,lead,lead,0,false).close>0);
    assert.equal(gripMotion(.145,lead,lead,0,false).impact,1);
    for(const side of [-1,1]){
      const held=gripMotion(.55,side,lead,.8,false);
      assert.equal(held.close,1);
      assert.equal(held.impact,0);
      assert.deepEqual(gripMotion(.3,side,lead,.8,true),{close:1,impact:0,pull:0});
    }
  }
});

test("只有近处且站稳的检票员能撞门，门缝短暂打开后完全闭合",()=>{
  const close={x:0,z:-10,stun:0};
  assert.equal(doorRush(close),true);
  assert.equal(doorRush({...close,stun:.1}),false);
  assert.equal(doorRush({...close,recoil:.3}),false);
  assert.equal(doorRush({...close,z:-4}),false);
  assert.equal(doorBounce(-.1),0);
  assert.equal(doorBounce(0),0);
  assert.equal(doorBounce(.34),1);
  assert.equal(doorBounce(.68),0);
  assert.equal(doorBounce(2),0);
});

test("两处门边可躲藏，暗处能等到绿灯，开灯和滞留过道都会暴露",()=>{
  assert.equal(shelterAt(-11.6),-11);
  assert.equal(shelterAt(-4.4),-5);
  assert.equal(shelterAt(-8),null);
  for(const fps of [30,60,120]){
    for(const z of [-11,-5]){
      for(const [hide,light,result] of [[true,false,"escape"],[true,true,"caught"],[false,false,"caught"]]){
        const beast={x:4.94,z:-19.25,wait:4.8,attention:0,quiet:0,exposure:0};
        let status="search";
        for(let i=0;i<fps*17 && status==="search";i++){
          status=searchCar(beast,{z},hide,light,1/fps);
        }
        assert.equal(status,result);
      }
    }
  }
});
test("短暂误开手电后关灯不会累计暴露，跑到车尾也不能跳过搜寻",()=>{
  const beast={x:4.94,z:-12,wait:0,attention:0,quiet:0,exposure:0};
  for(let i=0;i<6;i++)assert.equal(searchCar(beast,{z:-11},true,true,.05),"search");
  assert.equal(searchCar(beast,{z:-11},true,false,.05),"search");
  assert.equal(beast.exposure,0);
  beast.z=-3.6;
  assert.equal(searchCar(beast,{z:-2.44},false,false,.05),"caught");
});

test("手电用尽可回电，电量不越界",()=>{
  assert.equal(chargeAfter(1,true,60),0);
  assert.equal(chargeAfter(0,true,.1),0);
  assert.equal(chargeAfter(0,false,9),.05);
  assert.equal(chargeAfter(.99,false,20),1);
});
test("空罐落点限定在过道内，朝侧墙或太近的门不会消耗",()=>{
  assert.equal(canTarget(-11,0),-17);
  assert.equal(canTarget(-11,Math.PI),-5);
  assert.equal(canTarget(-11,Math.PI/2),null);
  assert.equal(canTarget(-19,0),null);
  assert.equal(canTarget(-15.75,0),-19.27);
});
test("听客追声时仍能抓住挡路的人，躲好或拉开距离可以提前脱险",()=>{
  for(const [z,hidden,lure,result] of [[-15,false,-9,"caught"],[-11,true,-9,"escape"],[-7,false,-12,"escape"],[-5,false,-18,"escape"]]){
    const b={x:4.94,z:-16,lure,quiet:0,exposure:0,wait:0};
    let status="search";
    for(let i=0;i<100 && status==="search";i++)status=searchCar(b,{z},hidden,false,.05);
    assert.equal(status,result);
    if(result==="escape")assert.equal(b.z,lure);
  }
});

test("奔跑或屏息共用四秒体力，耗尽后松手恢复再使用",()=>{
  for(const fps of [30,60,120]){
    const state={energy:1,rest:0,tired:false};
    for(let i=0;i<4*fps;i++)staminaStep(state,1/fps,true);
    assert.equal(state.energy,0);
    assert.ok(state.tired);
    for(let i=0;i<3*fps;i++)staminaStep(state,1/fps,true);
    assert.ok(state.tired);
    staminaStep(state,1/fps,false);
    assert.equal(state.tired,false);
    for(let i=0;i<8*fps;i++)staminaStep(state,1/fps,false);
    assert.equal(state.energy,1);
  }
});
test("脚步声加速追逐但不能打破注视约束",()=>{
  const follow=(yaw,run)=>pursue({x:0,z:-3,stun:0,grab:0},{x:0,z:0},yaw,0,.05,()=>0,run);
  assert.ok(follow(Math.PI,true).step>follow(Math.PI,false).step);
  assert.equal(follow(0,true).step,0);
});
test("听客提前听到奔跑，屏息减少搜寻停留但无法遮挡手电",()=>{
  const base={wait:4.8,x:4.94,z:-11.8,attention:0,quiet:0,exposure:0};
  const runner={...base},player={z:-11};
  searchCar(runner,player,false,false,.05,true);
  assert.ok(runner.wait<.5);
  const quiet={...base,wait:0},normal={...quiet};
  searchCar(quiet,player,true,false,.05,false,true);
  searchCar(normal,player,true,false,.05);
  assert.ok(quiet.z>normal.z);
  let result;
  for(let i=0;i<10;i++)result=searchCar(quiet,player,true,true,.05,false,true);
  assert.equal(result,"caught");
});
