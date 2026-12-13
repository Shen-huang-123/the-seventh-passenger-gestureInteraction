const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { readdirSync, readFileSync } = require("node:fs");
const path = require("node:path");
const { once } = require("node:events");

test("剧情独立插图与分镜逐一对应，无重复、缺图或闲置文件", () => {
  const game = readFileSync(path.resolve(__dirname, "../public/game.mjs"), "utf8");
  const shots = Array.from(game.matchAll(/\bstoryFrame\((\d+)(?=[,)])/g), match => `story-${match[1]}.jpg`);
  const files = readdirSync(path.resolve(__dirname, "../public/assets"))
    .filter(name => /^story-\d+\.jpg$/.test(name));
  assert.ok(shots.length > 0);
  assert.equal(new Set(shots).size, shots.length);
  assert.deepEqual(shots.sort(), files.sort());
});

test("游戏服务能返回所有场景和人物图片", { timeout: 15000 }, async t => {
  const server = spawn(process.execPath, [path.resolve(__dirname, "../server.cjs")], {
    env: { ...process.env, PASSENGER_PORT: "0" },
  });
  t.after(() => server.kill());
  const [message] = await once(server.stdout, "data");
  const port = message.toString().match(/localhost:(\d+)/)[1];
  for (const name of readdirSync(path.resolve(__dirname, "../public/assets"))) {
    if (!/\.(png|jpg)$/.test(name)) continue;
    const response = await fetch(`http://127.0.0.1:${port}/assets/${name}`);
    assert.equal(response.status, 200, name);
    assert.equal(response.headers.get("content-type"), name.endsWith(".png") ? "image/png" : "image/jpeg", name);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length > 0, name);
    if (["walker-sheet.png", "crawler.png", "brute.png"].includes(name)) {
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], name === "walker-sheet.png" ? [1536, 1024] : [1254, 1254], name);
    }
  }
});
