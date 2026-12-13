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

test("游戏服务返回场景、人物图片并支持音频分段读取", { timeout: 15000 }, async t => {
  const server = spawn(process.execPath, [path.resolve(__dirname, "../server.cjs")], {
    env: { ...process.env, PASSENGER_PORT: "0" },
  });
  t.after(() => server.kill());
  const [message] = await once(server.stdout, "data");
  const port = message.toString().match(/localhost:(\d+)/)[1];
  for (const name of readdirSync(path.resolve(__dirname, "../public/assets"))) {
    if (name.endsWith(".mp3")) {
      const part = await fetch("http://127.0.0.1:" + port + "/assets/" + name, { headers: { Range: "bytes=0-63" } });
      assert.equal(part.status, 206, name);
      assert.equal(part.headers.get("content-type"), "audio/mpeg", name);
      assert.equal((await part.arrayBuffer()).byteLength, 64, name);
      continue;
    }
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

test("资源目录全量核对静态与动态引用，检查缺失及未采用文件", async () => {
  const { voiceFile, stories, scoreFor } = await import("../public/audio.mjs");
  const root = path.resolve(__dirname, "../public");
  const source = readFileSync(path.join(root, "game.mjs"), "utf8");
  const files = new Set();
  const { falls, strikes, knocks } = await import("../public/impact.mjs");
  for (const file of Object.values(knocks)) files.add(file);
  for (const file of Object.values(strikes)) files.add(file);
  for (const file of Object.values(falls).flat()) files.add(file);
  for (const name of readdirSync(root)) {
    if (!/\.(html|css|m?js)$/.test(name)) continue;
    const code = readFileSync(path.join(root, name), "utf8");
    for (const [, file] of code.matchAll(/(?:["']|url\()(?:\.\/|\/)?assets\/([^"'?#)]+)(?=[?#)]|["'](?!\s*\+))/g)) {
      files.add(file);
    }
  }
  for (const [, file] of source.matchAll(/artwork\("([^"]+)"\)/g)) files.add(file);
  for (const [, id] of source.matchAll(/\bstoryFrame\((\d+)(?=[,)])/g)) files.add(`story-${id}.jpg`);
  const monsters = readFileSync(path.join(root, "monsters.mjs"), "utf8");
  for (const [, type, sheet] of monsters.matchAll(/(\w+):\s*\{\s*file: "([^"]+)"/g)) {
    files.add(sheet + ".png");
    files.add("scare-" + type + ".jpg");
  }
  const lines = source.matchAll(/^\s*\["([^"]+)", "([^"]+)", (?:storyFrame|\w+Shot|ticket|push|threshold|opening|ending|null)/gm);
  for (const [, speaker, line] of lines) {
    const file = voiceFile(speaker, line);
    if (file) files.add(file);
  }
  for (const [, line] of source.matchAll(/"同伴：([^"]+)"/g)) files.add(voiceFile("同伴", line));
  for (const screen of ["menu", "practice", "rescue", "fight", "story", "result"]) {
    for (const level of [0, 1, 2, 3]) {
      const track = scoreFor(screen, level, level ? "won" : "lost", stories[level]);
      files.add("score-" + track + ".mp3");
    }
  }
  files.add("score-" + scoreFor("story", 3, null, "dawn") + ".mp3");
  assert.equal(scoreFor("scare"), null);
  assert.equal(voiceFile("场景", "雨声"), null);
  const assets = new Set();
  function scan(directory, prefix = "") {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const key = prefix + entry.name;
      if (entry.isDirectory()) scan(path.join(directory, entry.name), key + "/");
      else assets.add(key);
    }
  }
  scan(path.join(root, "assets"));
  assert.deepEqual([...files].filter(file => !assets.has(file)), [], "缺失的资源");
  assert.deepEqual([...assets].filter(file => !files.has(file)), [], "请核实未匹配引用的资源并清理");
});
