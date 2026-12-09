const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");

const port = Number(process.env.PASSENGER_PORT || 7177);
const openOnStart = process.argv.includes("--open") && process.platform === "win32";
const serviceHeader = "X-Passenger-Game";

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
    response.writeHead(200, { "Content-Type": file[1], [serviceHeader]: "seventh-passenger" }).end(data);
  });
});
server.listen(port, "127.0.0.1", () => {
  const url = `http://localhost:${server.address().port}/`;
  console.log(`第七位乘客  ${url}`);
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
      await response.body?.cancel();
      if (existingGame) {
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
