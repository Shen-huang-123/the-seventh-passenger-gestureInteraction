const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { networkInterfaces } = require("node:os");
const { execFile } = require("node:child_process");

const port = Number(process.env.PASSENGER_PORT || 7177);
const openOnStart = process.argv.includes("--open") && process.platform === "win32";
const lan = process.argv.includes("--lan");
const serviceHeader = "X-Passenger-Game";
const accessHeader = "X-Passenger-Access";

function printLanUrls(port) {
  if (!lan) return;
  console.log("同学的试玩地址（选择校园网对应的网卡）：");
  let printed = false;
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    for (const { family, internal, address } of addresses) {
      if (family !== "IPv4" || internal || address.startsWith("169.254.")) continue;
      console.log(`  ${name}  http://${address}:${port}/`);
      printed = true;
    }
  }
  if (!printed) console.log("  暂未找到 IPv4 地址，请连接校园网后重新启动。");
}

function openBrowser(url) {
  execFile("cmd.exe", ["/d", "/c", "start", url], (error) => {
    if (error) console.error(`Open this address in your browser: ${url}`);
  });
}

const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/game.mjs", ["game.mjs", "text/javascript; charset=utf-8"]],
  ["/combat.mjs", ["combat.mjs", "text/javascript; charset=utf-8"]],
  ["/gestures.mjs", ["gestures.mjs", "text/javascript; charset=utf-8"]],
]);
const server = http.createServer((request, response) => {
  const file = files.get(request.url.split("?")[0]);
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  fs.readFile(path.join(__dirname, "public", file[0]), (error, data) => {
    if (error) {
      response.writeHead(500).end();
      return;
    }
    response.writeHead(200, {
      "Content-Type": file[1],
      [serviceHeader]: "seventh-passenger",
      [accessHeader]: lan ? "lan" : "local",
    }).end(data);
  });
});
server.listen(port, lan ? "0.0.0.0" : "127.0.0.1", () => {
  const activePort = server.address().port;
  const url = `http://localhost:${activePort}/`;
  console.log(`第七位乘客  ${url}`);
  printLanUrls(activePort);
  if (openOnStart) openBrowser(url);
});

server.on("error", async (error) => {
  if (openOnStart && error.code === "EADDRINUSE") {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, {
        signal: AbortSignal.timeout(1500),
        redirect: "error",
      });
      const existingGame = response.ok && response.headers.get(serviceHeader) === "seventh-passenger";
      const existingLan = response.headers.get(accessHeader) === "lan";
      await response.body?.cancel();
      if (existingGame) {
        if (lan && !existingLan) {
          console.error("端口上的游戏服务仅限本机。请关掉旧服务，再双击一键启动。");
          process.exitCode = 1;
          return;
        }
        printLanUrls(port);
        openBrowser(`http://localhost:${port}/`);
        return;
      }
    } catch {
      // Fall through to the original startup error.
    }
  }
  console.error(error.message);
  process.exitCode = 1;
});
