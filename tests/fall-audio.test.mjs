import test from "node:test";
import assert from "node:assert/strict";
import { createCombat, punch, tick, shockwave, MAX_ENERGY } from "../public/combat.mjs";
import { ImpactFeedback } from "../public/impact.mjs";

function listener() {
  const impact = new ImpactFeedback({ matches: true });
  const calls = [];
  impact.fall = ({ type, lane }, delay) => calls.push({ type, lane, delay });
  return { impact, calls };
}

test("挥空和练习不播死亡音，出拳与连锁各播一次对应怪物", () => {
  const state = createCombat();
  const { impact, calls } = listener();
  impact.receive([{ source: "punch", lane: 3 }, { source: "blast" }], 0);
  state.enemies = ["walker", "crawler"].map((type, i) => ({ type, lane: 1, depth: .3 + i * .05, born: 0 }));
  punch(state, 4);
  punch(state, 1);
  tick(state, .04);
  tick(state, .04);
  impact.receive(state.impacts, 0);
  assert.deepEqual(calls.map(c => c.type), ["walker", "crawler"]);
});

test("群体击倒按距离错开音效，同类取最近一只，已击飞目标不再发声", () => {
  const state = createCombat();
  const { impact, calls } = listener();
  state.enemies = ["walker", "brute", "walker", "crawler"].map((type, lane) =>
    ({ type, lane, depth: [.7, .5, .2, .1][lane], flying: lane === 3 }));
  state.energy = MAX_ENERGY;
  shockwave(state);
  impact.receive(state.impacts, 0);
  assert.deepEqual(calls.map(c => c.lane), [2, 1]);
  assert.ok(calls[0].delay < calls[1].delay);
});
