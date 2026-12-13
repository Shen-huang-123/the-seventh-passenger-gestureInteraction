import test from "node:test";
import assert from "node:assert/strict";
import { createCombat, tick, punch, shockwave, MAX_ENERGY } from "../public/combat.mjs";

function clearFirstWave(level, clues = [], endless = false) {
  const state = createCombat(level, endless);
  state.clues = clues;
  for (let i = 0; i < 400 && !state.echo && !state.wave; i++) {
    state.enemies.length = 0;
    tick(state, .05);
  }
  return state;
}

test("白衬衫只在后三关剧情模式出现，静候后恢复出怪", () => {
  assert.equal(clearFirstWave(0).echo, null);
  assert.equal(clearFirstWave(1, [], true).echo, null);
  for (const level of [1, 2, 3]) {
    const state = clearFirstWave(level);
    assert.equal(state.echo.steps, 0);
    assert.equal(state.enemies.length, 0);
    tick(state, 2.81);
    assert.equal(state.echo, null);
    tick(state, .5);
    assert.equal(state.wave, 1);
    tick(state, 1.3);
    assert.equal(state.enemies.length, 1);
  }
});

test("调查只保护对应关卡一次，双手同帧不重复处罚，冲击波不会被扣除", () => {
  const state = clearFirstWave(2, [2]);
  assert.equal(clearFirstWave(1, [2]).echo.guard, false);
  state.energy = MAX_ENERGY;
  punch(state, 0);
  punch(state, 4);
  assert.equal(state.echo.guard, false);
  assert.equal(state.echo.steps, 0);
  tick(state, .4);
  assert.equal(shockwave(state), false);
  assert.equal(state.energy, MAX_ENERGY);
  assert.equal(state.echo.steps, 1);
  tick(state, 2.6);
  punch(state, 3);
  tick(state, .4);
  assert.equal(state.echo.steps, 2);
  punch(state, 1);
  assert.equal(state.health, state.tuning.health - 1);
  tick(state, .4);
  punch(state, 1);
  assert.equal(state.health, state.tuning.health - 1);
  tick(state, .4);
  assert.equal(state.echo, null);
});

test("白衬衫造成致命伤时锁定其死亡演出", () => {
  const state = clearFirstWave(1);
  state.health = 1;
  for (const lane of [1, 0, 3]) {
    punch(state, lane);
    tick(state, .4);
  }
  assert.equal(state.result, "lost");
  assert.deepEqual(state.killer, { type: "echo", lane: 3 });
});
