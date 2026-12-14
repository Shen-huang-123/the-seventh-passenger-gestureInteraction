import test from "node:test";
import assert from "node:assert/strict";
import {moveOnPlatform,pursue} from "../public/platform.mjs";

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

test("只允许通过开启的 07 车门，并能沿原路退出",()=>{
  const p={x:0,z:-11};
  walk(p,6,0);
  assert.equal(p.x,2.88);
  walk(p,3,0,true);
  assert.equal(p.x,4.85);
  walk(p,0,3,true);
  assert.ok(p.z<-10.25);
  walk(p,-5,0,true);
  walk(p,0,4,true);
  walk(p,6,0,true);
  assert.equal(p.x,2.88);
});
