import test from "node:test";
import assert from "node:assert/strict";
import { contact, ImpactFeedback, strikes } from "../public/impact.mjs";

const normal = { source: "punch", type: "walker", depth: .5, chain: 1, lane: 2 };

test("重拳停顿长于普通拳，连锁更短，连击加成有上限", () => {
  const base = contact(normal);
  assert.equal(base.sample, strikes.snap);
  for (const event of [{ ...normal, depth: .18 }, { ...normal, type: "brute" }]) {
    const heavy = contact(event);
    assert.ok(heavy.freeze > base.freeze);
    assert.equal(heavy.sample, strikes.heavy);
    assert.equal(contact({ ...event, chain: 100 }).freeze, 86);
  }
  const chain = contact({ ...normal, source: "collision" });
  assert.ok(chain.freeze < base.freeze);
  assert.equal(chain.sample, strikes.chain);
});

test("左右拳镜头方向相反，减少动态效果时无震动与停顿", () => {
  const motion = { matches: false };
  const feedback = new ImpactFeedback(motion);
  function hit(kind) {
    feedback.clear();
    feedback.receive([{ ...normal, kind }], 100);
    return feedback.offset(feedback.active(100), 100);
  }
  assert.ok(hit("leftHook")[0] < 0);
  assert.ok(hit("rightHook")[0] > 0);
  assert.ok(hit("uppercut")[1] < 0);
  assert.ok(hit("downcut")[1] > 0);
  assert.equal(feedback.active(400).length, 0);
  motion.matches = true;
  assert.deepEqual(hit("straight"), [0, 0, 0]);
  assert.equal(feedback.freezeUntil, 0);
});
