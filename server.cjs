const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { networkInterfaces } = require("node:os");
const { createHash } = require("node:crypto");

const port = Number(process.env.PASSENGER_PORT || 7177);
const lan = process.argv.includes("--lan");
const serviceHeader = "X-Passenger-Game";
const accessHeader = "X-Passenger-Access";
const buildHeader = "X-Passenger-Server-Build";
const build = createHash("sha256").update(fs.readFileSync(__filename)).digest("hex");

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

const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/game.mjs", ["game.mjs", "text/javascript; charset=utf-8"]],
  ["/combat.mjs", ["combat.mjs", "text/javascript; charset=utf-8"]],
  ["/gestures.mjs", ["gestures.mjs", "text/javascript; charset=utf-8"]],
  ["/impact.mjs", ["impact.mjs", "text/javascript; charset=utf-8"]],
  ["/station.mjs", ["station.mjs", "text/javascript; charset=utf-8"]],
  ["/monsters.mjs", ["monsters.mjs", "text/javascript; charset=utf-8"]],
  ["/hands.mjs", ["hands.mjs", "text/javascript; charset=utf-8"]],
  ["/assets/embarcadero-platform.jpg", ["assets/embarcadero-platform.jpg", "image/jpeg"]],
  ["/assets/concrete-floor.jpg", ["assets/concrete-floor.jpg", "image/jpeg"]],
  ["/assets/rusted-metal.jpg", ["assets/rusted-metal.jpg", "image/jpeg"]],
  ["/assets/abandoned-platform.png", ["assets/abandoned-platform.png", "image/png"]],
  ["/assets/last-train-cover.png", ["assets/last-train-cover.png", "image/png"]],
  ["/assets/window-reflection.png", ["assets/window-reflection.png", "image/png"]],
  ["/assets/rain-plaza.jpg", ["assets/rain-plaza.jpg", "image/jpeg"]],
  ["/assets/clock-hall.jpg", ["assets/clock-hall.jpg", "image/jpeg"]],
  ["/assets/phone-recording.jpg", ["assets/phone-recording.jpg", "image/jpeg"]],
  ["/assets/gate-hand.jpg", ["assets/gate-hand.jpg", "image/jpeg"]],
  ["/assets/arrival.jpg", ["assets/arrival.jpg", "image/jpeg"]],
  ["/assets/ticket.jpg", ["assets/ticket.jpg", "image/jpeg"]],
  ["/assets/evacuation.jpg", ["assets/evacuation.jpg", "image/jpeg"]],
  ["/assets/guard.jpg", ["assets/guard.jpg", "image/jpeg"]],
  ["/assets/ending.jpg", ["assets/ending.jpg", "image/jpeg"]],
  ["/assets/companion.png", ["assets/companion.png", "image/png"]],
  ["/assets/people.png", ["assets/people.png", "image/png"]],
  ["/assets/walker-sheet.png", ["assets/walker-sheet.png", "image/png"]],
  ["/assets/crawler.png", ["assets/crawler.png", "image/png"]],
  ["/assets/brute.png", ["assets/brute.png", "image/png"]],
  ["/assets/walker-run.png", ["assets/walker-run.png", "image/png"]],
  ["/assets/crawler-run.png", ["assets/crawler-run.png", "image/png"]],
  ["/assets/brute-run.png", ["assets/brute-run.png", "image/png"]],
  ["/assets/horror-suspense.ogg", ["assets/horror-suspense.ogg", "audio/ogg"]],
]);

function streamAudio(request, response, filename) {
  fs.stat(filename, (error, stat) => {
    if (error) {
      response.writeHead(404).end();
      return;
    }
    const headers = { "Content-Type": "audio/ogg", "Accept-Ranges": "bytes" };
    const range = request.headers.range;
    let start = 0;
    let end = stat.size - 1;
    if (range) {
      const spans = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (spans?.[1]) {
        start = Number(spans[1]);
        if (spans[2]) end = Math.min(end, Number(spans[2]));
      } else if (spans?.[2]) {
        start = Math.max(0, stat.size - Number(spans[2]));
      } else {
        start = stat.size;
      }
      if (start > end) {
        response.writeHead(416, { ...headers, "Content-Range": `bytes */${stat.size}` }).end();
        return;
      }
      headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
    }
    headers["Content-Length"] = end - start + 1;
    response.writeHead(range ? 206 : 200, headers);
    if (request.method === "HEAD") return response.end();
    const stream = fs.createReadStream(filename, { start, end });
    stream.on("error", () => response.destroy());
    response.on("close", () => stream.destroy());
    stream.pipe(response);
  });
}

const server = http.createServer((request, response) => {
  const file = files.get(request.url.split("?")[0]);
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  const filename = path.join(__dirname, "public", file[0]);
  if (file[1] === "audio/ogg") {
    streamAudio(request, response, filename);
    return;
  }
  fs.readFile(filename, (error, data) => {
    if (error) {
      response.writeHead(500).end();
      return;
    }
    response.writeHead(200, {
      "Content-Type": file[1],
      [serviceHeader]: "seventh-passenger",
      [accessHeader]: lan ? "lan" : "local",
      [buildHeader]: build,
      "Cache-Control": "no-cache",
    }).end(data);
  });
});
server.listen(port, lan ? "0.0.0.0" : "127.0.0.1", () => {
  const activePort = server.address().port;
  const url = `http://localhost:${activePort}/`;
  console.log(`本机试玩  ${url}`);
  printLanUrls(activePort);
});

server.on("error", async (error) => {
  if (lan && error.code === "EADDRINUSE") {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, {
        signal: AbortSignal.timeout(1500),
        redirect: "error",
      });
      const existingGame = response.ok && response.headers.get(serviceHeader) === "seventh-passenger";
      const existingLan = response.headers.get(accessHeader) === "lan";
      const currentBuild = response.headers.get(buildHeader) === build;
      await response.body?.cancel();
      if (existingGame) {
        if (!currentBuild) {
          console.error(`${port} 端口正在运行旧版游戏服务。请关闭旧的启动窗口，再双击一键启动。`);
          process.exitCode = 1;
          return;
        }
        if (!existingLan) {
          console.error("端口上的游戏服务仅限本机。请关掉旧服务，再双击一键启动。");
          process.exitCode = 1;
          return;
        }
        console.log(`服务已在运行。本机试玩  http://localhost:${port}/`);
        printLanUrls(port);
        return;
      }
    } catch {
      // Fall through to the original startup error.
    }
  }
  console.error(error.message);
  process.exitCode = 1;
});
