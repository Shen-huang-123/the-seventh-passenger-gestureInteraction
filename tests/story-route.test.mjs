import test from "node:test";
import assert from "node:assert/strict";
import { createCombat, tick } from "../public/combat.mjs";

test("车窗静听只分散广场首波，下一波恢复正常", () => {
  for (const wave of [0, 1]) {
    const normal = createCombat(1);
    const quiet = createCombat(1);
    quiet.route.window = "listen";
    for (const state of [normal, quiet]) {
      state.wave = wave;
      tick(state, state.spawnAt);
      assert.equal(state.spawned, 1);
    }
    assert.equal(quiet.spawnAt, normal.spawnAt + (wave === 0 ? .18 : 0));
    assert.deepEqual(normal.route, {});
  }
});

test("车票加快终章撤离，但重影仍能堵门，无限模式不撤离", () => {
  for (const gate of ["ticket", "decoy", undefined]) {
    const state = createCombat(3);
    state.route.gate = gate;
    state.spawned = 1;
    state.spawnAt = 10;
    tick(state, 2.1);
    const expected = gate === "ticket" ? 1 : .75;
    assert.ok(Math.abs(state.evacuation - expected) < 1e-6);
    state.enemies.push({ lane: 2, type: "brute", depth: .25, born: state.elapsed });
    tick(state, .01);
    assert.ok(Math.abs(state.evacuation - expected) < 1e-6);
  }
  const endless = createCombat(3, true);
  tick(endless, 1);
  assert.equal(endless.evacuation, 0);
});
