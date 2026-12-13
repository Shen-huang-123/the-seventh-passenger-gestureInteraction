const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { readdirSync } = require("node:fs");
const path = require("node:path");
const { once } = require("node:events");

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
    assert.ok((await response.arrayBuffer()).byteLength > 0, name);
  }
});
