import test from "node:test";
import assert from "node:assert/strict";
import { createCombat, tick } from "../public/combat.mjs";

for (const type of ["walker", "crawler", "brute"]) {
  test(type + " 致命命中后同帧其它怪物不能覆盖击杀者", () => {
    const state = createCombat(3, true);
    state.health = type === "brute" ? 3 : 2;
    state.enemies = ["walker", type, "brute"].map((type, lane) => ({ type, lane, depth: .0001, born: 0 }));
    tick(state, .04);
    assert.equal(state.result, "lost");
    assert.deepEqual(state.killer, { type, lane: 1 });
    assert.equal(createCombat().killer, null);
  });
}

test("普通受伤不触发死亡演出", () => {
  const state = createCombat();
  state.enemies = [{ type: "brute", depth: .001, lane: 3, born: 0 }];
  tick(state, .04);
  assert.equal(state.killer, null);
  assert.equal(state.health, state.tuning.health - 2);
});
