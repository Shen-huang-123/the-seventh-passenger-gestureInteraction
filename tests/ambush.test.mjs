import test from "node:test";
import assert from "node:assert/strict";
import { createCombat, tick, punch, shockwave } from "../public/combat.mjs";

function encounter(seed, wave = 1, level = 0) {
  const s = createCombat(level);
  Object.assign(s, { hauntSeed: seed, wave, spawnAt: 0 });
  tick(s, .01);
  s.spawnAt = Infinity;
  s.enemies[0].depth = .84;
  return s;
}

test("四关首波不突袭，后两波各有一次不同事件", () => {
  for (let level = 0; level < 4; level++) for (let seed = 0; seed < 8; seed++) {
    const events = [];
    for (let wave = 0; wave < 3; wave++) {
      const s = encounter(seed, wave, level);
      s.enemies[0].depth = 1.15;
      while (s.spawned < 5) {
        s.spawnAt = 0;
        tick(s, .01);
      }
      const tricks = s.enemies.map(e => e.trick).filter(Boolean);
      assert.equal(tricks.length, wave ? 1 : 0);
      events.push(...tricks);
    }
    assert.deepEqual(events.sort(), ["outage", "return"]);
  }
});

test("断电时能提前拦截，放过突袭也保留最后一段距离", () => {
  for (const intercept of [false, true]) {
    const s = encounter(0);
    const enemy = s.enemies[0];
    tick(s, .01);
    assert.equal(s.haunting.lane, enemy.lane);
    tick(s, .4);
    if (intercept) assert.ok(punch(s, enemy.lane));
    for (let i = 0; i < 140; i++) tick(s, .01);
    assert.equal(s.haunting, null);
    assert.equal(s.health, 5);
    if (intercept) assert.equal(s.total, 1);
    else assert.ok(enemy.depth > .27 && enemy.depth < .36);
  }
});

test("诈死只触发一次，倒地补拳、起身后补拳或冲击波都只算一次击杀", () => {
  for (const action of ["early", "late", "blast"]) {
    const s = encounter(1);
    const enemy = s.enemies[0];
    enemy.depth = .57;
    punch(s, enemy.lane);
    assert.equal(s.energy + s.total + s.chain, 0);
    assert.equal(enemy.downAt, s.elapsed);
    if (action === "late") {
      for (let i = 0; i < 210; i++) tick(s, .01);
      assert.ok(enemy.depth < .36 && enemy.depth > .3);
    }
    if (action === "blast") {
      s.energy = 8;
      shockwave(s);
    } else punch(s, enemy.lane);
    assert.equal(s.total, 1);
    assert.equal(enemy.flying, true);
  }
});
