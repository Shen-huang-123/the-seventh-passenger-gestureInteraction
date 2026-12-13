import test from "node:test";
import assert from "node:assert/strict";
import { readCheckpoint, achievements, endings, resolveEnding } from "../public/combat.mjs";

const run = {
  version: 1, level: 3, difficulty: "nightmare", energy: 2, total: 63, best: 4,
  route: { evidence: "photo", window: "listen", gate: "ticket" }, clues: [1, 2, 3], checkpoint: true,
};

test("检票员读档保留难度、线索、战绩和隐藏结局路线", () => {
  const saved = readCheckpoint(JSON.stringify({ ...run, result: "won" }));
  assert.deepEqual(saved, Object.fromEntries(Object.entries(run).filter(([k]) => k !== "version")));
  assert.equal(resolveEnding({ ...saved.route, exit: "together" }), "lostFound");
});

test("拒绝损坏、过期或越界的存档", () => {
  assert.equal(readCheckpoint("{"), null);
  for (const invalid of [{ version: 2 }, { difficulty: "constructor" }, { level: 1 },
    { energy: 9 }, { total: -1 }, { route: { gate: "unknown" } }, { clues: [5] }]) {
    assert.equal(readCheckpoint(JSON.stringify({ ...run, ...invalid })), null);
  }
});

test("旧版通关和结局记录计入成就，无伤与调查分别统计", () => {
  const progress = achievements(new Set([0]), new Set(Object.keys(endings)), new Set(["clues", "boss"]));
  assert.deepEqual(progress.map(row => row[2]), [true, true, true, false, true, true]);
});
