import test from "node:test";
import assert from "node:assert/strict";
import {eventDirector,stationSound} from "../public/ambience.mjs";

test("环境事件保持安静间隔、不连续重复，减少动态时不改变照明",()=>{
  for(const still of [false,true]){
    const tick=eventDirector(()=>.98);
    let previous=null,end=0,count=0;
    for(let frame=0;frame<3600;frame++){
      const event=tick(.05,"car",false,still);
      if(!event)continue;
      if(still)assert.notEqual(event.kind,"surge");
      if(event.age===0){
        assert.ok(frame*.05>=end);
        assert.notEqual(event.kind,previous);
        end=frame*.05+event.duration+11.9;
        previous=event.kind;
        count++;
      }
    }
    assert.ok(count>=6);
  }
});

test("追逐、剧情、换场打断环境事件，解除后不会立刻补播",()=>{
  const tick=eventDirector(()=>0);
  assert.ok(tick(4,"platform",false,false));
  assert.equal(tick(.05,"platform",true,false),null);
  assert.equal(tick(2,"platform",false,false),null);
  assert.ok(tick(11,"platform",false,false));
  assert.equal(tick(.05,"car",false,false),null);
  for(let i=0;i<100;i++)assert.equal(tick(.05,"car",true,false),null);
  assert.equal(tick(2,"car",false,false),null);
  assert.equal(stationSound({}),null);
});

test("破窗只在允许的空闲车厢出现",()=>{
  for(const [room,enabled] of [["platform",true],["car",false],["car",true]]){
    const tick=eventDirector(()=>.99);
    assert.equal(tick(8,room,false,false,enabled).kind==="glass",room==="car" && enabled);
    assert.equal(tick(.05,room,true,false,enabled),null);
  }
});
