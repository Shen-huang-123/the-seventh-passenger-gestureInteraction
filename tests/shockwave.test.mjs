import test from "node:test";
import assert from "node:assert/strict";
import { createCombat, shockwave, tick, MAX_ENERGY } from "../public/combat.mjs";

test("冲击波只击倒未飞行的怪物，保留起始路线和深度并一次耗尽充能", () => {
  const state = createCombat();
  const origin = { x: .28, y: .76 };
  state.enemies = ["walker", "brute", "crawler"].map((type, lane) => ({
    type, lane, depth: .2 + lane * .3, born: 0, flying: lane === 2, flight: 0
  }));
  state.energy = MAX_ENERGY - 1;
  assert.equal(shockwave(state, origin), false);
  state.energy++;
  assert.equal(shockwave(state, origin), true);
  assert.equal(shockwave(state, origin), false);
  assert.equal(state.total, 2);
  assert.equal(state.energy, 0);
  assert.deepEqual(state.impacts, [{ source: "blast", origin, victims: [
    { type: "walker", lane: 0, depth: .2 }, { type: "brute", lane: 1, depth: .5 }
  ] }]);
  tick(state, .04);
  assert.deepEqual(state.enemies.map(e => [e.lane, e.blastDepth]), [[0, .2], [1, .5], [2, undefined]]);
  assert.ok(state.enemies.every(e => e.flying));
});
