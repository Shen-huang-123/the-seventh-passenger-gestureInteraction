import test from "node:test";
import assert from "node:assert/strict";
import { createCombat, tick, punch, shockwave } from "../public/combat.mjs";
import { contact } from "../public/impact.mjs";

function closeFight() {
  const state = createCombat(2);
  state.spawnAt = Infinity;
  state.enemies = ["walker", "crawler", "brute", "walker", "walker"].map((type, lane) => ({
    type, lane, born: 0, depth: lane === 3 ? .6 : .181, armored: type === "brute",
  }));
  tick(state, .05);
  return state;
}

test("截击破甲，额外充能，只震退近处相邻敌人", () => {
  const s = closeFight();
  assert.ok(punch(s, 2));
  assert.equal(s.energy, 3);
  assert.equal(s.total, 1);
  assert.equal(s.impacts.length, 1);
  assert.equal(contact(s.impacts[0]).freeze, 110);
  tick(s, .34);
  assert.ok(s.enemies[1].depth > .4);
  assert.equal(s.enemies[1].grabUntil, null);
  assert.equal(s.enemies[0].depth, .18);
  assert.ok(s.enemies[3].depth < .6);
});

test("错过蓄力窗口后普通拳只能破甲，未阻止的扑击结算一次", () => {
  const s = closeFight();
  s.enemies = [s.enemies[2]];
  tick(s, 1.1);
  punch(s, 2);
  assert.equal(s.total, 0);
  assert.equal(s.energy, 0);
  tick(s, .35);
  assert.equal(s.health, 5);
  for (let i = 0; i < 90; i++) tick(s, .05);
  assert.equal(s.health, 3);
});

test("体感直拳同样可截击，冲击波清场不返还能量", () => {
  const s = closeFight();
  s.energy = 7;
  punch(s, null);
  assert.equal(s.energy, 8);
  assert.equal(s.impacts[0].riposte, true);
  shockwave(s);
  assert.equal(s.energy, 0);
  tick(s, .05);
  assert.equal(s.total, 5);
});
