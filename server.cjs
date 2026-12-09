const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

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
    response.writeHead(200, { "Content-Type": file[1] }).end(data);
  });
});
server.listen(Number(process.env.PASSENGER_PORT || 7177), "127.0.0.1", () => {
  console.log(`第七位乘客  http://localhost:${server.address().port}`);
});
