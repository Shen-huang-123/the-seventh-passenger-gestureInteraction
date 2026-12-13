import test from "node:test";
import assert from "node:assert/strict";
import { createCombat, tick, dodge, punch, shockwave } from "../public/combat.mjs";
import { LeanTracker } from "../public/gestures.mjs";

function finale() {
  const s = createCombat(3);
  Object.assign(s, { wave: 2, spawned: 12, evacuation: 5, nextWave: 0 });
  tick(s, .01);
  assert.equal(s.boss.phase, "enter");
  return s;
}
const advance = s => tick(s, s.boss.left + .001);

test("终章撤离后依次闪避一、二、三次，每轮只破一道票封", () => {
  const s = finale();
  s.energy = 8;
  for (let round = 1; round <= 3; round++) {
    advance(s);
    for (let i = 0; i < round; i++) {
      assert.equal(s.boss.phase, "warn");
      assert.equal(punch(s, 0), false);
      assert.equal(dodge(s, -s.boss.safe), false);
      assert.equal(dodge(s, s.boss.safe), true);
      advance(s);
    }
    assert.equal(s.boss.phase, "open");
    assert.ok(round === 1 ? shockwave(s) : punch(s, 4));
    assert.equal(punch(s, 1), false);
    assert.equal(s.boss.hp, 3 - round);
  }
  assert.equal(s.result, null);
  advance(s);
  assert.equal(s.result, "won");
});

test("错过反击保留票封，闪避超时记录检票员为致死者", () => {
  const s = finale();
  advance(s);
  dodge(s, s.boss.safe);
  advance(s);
  advance(s);
  assert.equal(s.boss.phase, "miss");
  assert.equal(s.boss.hp, 3);
  advance(s);
  s.health = 1;
  advance(s);
  assert.equal(s.result, "lost");
  assert.equal(s.killer.type, "inspector");
});

test("侧倾过滤抖动、丢脸和持续偏移，回正后可再次触发", () => {
  const t = new LeanTracker();
  const move = (x, ms) => t.sample(x, .2, ms, ms === 0);
  assert.deepEqual([move(.5, 0), move(.46, 44), move(.38, 60), move(undefined, 90),
    move(.37, 180), move(.37, 280), move(.37, 410), move(.5, 530),
    move(.62, 640), move(.62, 750)], [0,0,0,0,0,-1,0,0,0,1]);
});

test("广场爬行者只换道一次，钟楼重影破防后再击飞", () => {
  const s = createCombat(1);
  s.wave = 1;
  s.spawned = 1;
  tick(s, .56);
  const crawler = s.enemies[0];
  const before = crawler.lane;
  crawler.depth = .9;
  tick(s, .01);
  assert.equal(Math.abs(crawler.lane - before), 1);
  assert.equal(crawler.sidestep, null);
  const tower = createCombat(2);
  tower.wave = 1;
  tower.spawned = 6;
  tick(tower, 1.26);
  const brute = tower.enemies[0];
  brute.depth = .5;
  assert.ok(brute.armored);
  punch(tower, brute.lane);
  assert.ok(!brute.flying && !brute.armored);
  punch(tower, brute.lane);
  assert.ok(brute.flying);
});
