import test from "node:test";
import assert from "node:assert/strict";
import {moveOnPlatform} from "../public/platform.mjs";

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
