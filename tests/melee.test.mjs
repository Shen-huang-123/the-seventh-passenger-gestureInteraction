import test from "node:test";
import assert from "node:assert/strict";
import { createCombat, tick, dodge, punch, STEP_RECOVERY } from "../public/combat.mjs";

function close() {
  const s = createCombat();
  s.spawnAt = Infinity;
  s.enemies = [.19, .5].map(depth => ({ type: "walker", lane: 2, depth, born: 0 }));
  tick(s, .1);
  return s;
}

test("自由瞄准可选同方向后排，挥空、重复点击和越界不转移目标", () => {
  const s = close();
  const [front, back] = s.enemies;
  assert.equal(punch(s, 2, "straight", null), false);
  assert.equal(punch(s, 2, "straight", back), true);
  assert.equal(punch(s, 2, "straight", back), false);
  assert.equal(punch(s, 2, "straight", { ...front }), false);
  front.depth = .9;
  assert.equal(punch(s, 2, "straight", front), false);
  assert.equal(s.total, 1);
});

test("左右闪避均能躲过近身扑击并在短时间内反击", () => {
  for (const side of [-1, 1]) {
    const s = close();
    tick(s, .56);
    assert.ok(dodge(s, side));
    tick(s, .18);
    assert.ok(s.step.evaded);
    assert.equal(s.health, 5);
    assert.equal(s.enemies[0].slipSide, -side);
    assert.equal(dodge(s, -side), false);
    assert.ok(punch(s, 2));
    assert.equal(s.energy, 3);
    tick(s, STEP_RECOVERY);
    assert.ok(dodge(s, -side));
  }
});

test("过早闪避会受伤，停手遭遇禁止闪避", () => {
  const s = close();
  dodge(s, 1);
  for (let i = 0; i < 24; i++) tick(s, .05);
  assert.equal(s.health, 4);
  s.echo = {};
  s.step = null;
  assert.equal(dodge(s, 1), false);
});
