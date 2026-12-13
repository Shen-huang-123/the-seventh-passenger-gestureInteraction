import test from "node:test";
import assert from "node:assert/strict";
import { createCombat, tick, resolveEnding, endings } from "../public/combat.mjs";

test("四条隐藏路线各自需要完整选择，缺一项就回到普通结局", () => {
  const routes = [
    ["photo", "listen", "ticket", "together", "lostFound", "won"],
    ["record", "answer", "decoy", "together", "borrowed", "echo"],
    ["photo", "answer", "ticket", "stay", "exchange", "loop"],
    ["record", "listen", "decoy", "stay", "empty", "won"],
  ];
  for (const [evidence, window, gate, exit, id, result] of routes) {
    const route = { evidence, window, gate, exit };
    assert.equal(resolveEnding(route), id);
    assert.equal(endings[id].result, result);
    for (const key of Object.keys(route)) {
      const partial = { ...route, [key]: undefined };
      assert.equal(resolveEnding(partial), partial.exit === "stay" ? "loop" : "arrival");
    }
  }
});

test("相同终章决定能到达三种结局，所有结局均可达", () => {
  const counts = {};
  for (const exit of ["together", "stay"]) {
    const outcomes = new Set();
    for (const evidence of ["photo", "record"]) {
      for (const window of ["answer", "listen"]) {
        for (const gate of ["ticket", "decoy"]) {
          const id = resolveEnding({ evidence, window, gate, exit });
          counts[id] = (counts[id] ?? 0) + 1;
          outcomes.add(id);
        }
      }
    }
    assert.equal(outcomes.size, 3);
  }
  assert.deepEqual(counts, { arrival: 6, loop: 6, lostFound: 1, borrowed: 1, exchange: 1, empty: 1 });
});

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
