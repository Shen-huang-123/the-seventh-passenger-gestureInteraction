const fs = require("node:fs");
const path = require("node:path");
if (process.platform !== "win32" || process.arch !== "x64") throw Error("需要 Windows x64");
const root = path.resolve(__dirname, "..");
const out = path.join(root, "dist", "Passenger-win-x64");
const runtime = path.dirname(require("electron"));
if (path.basename(runtime) !== "dist") throw Error("未找到 Electron 运行时");
const app = path.join(out, "resources", "app");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(runtime, out, { recursive: true, filter: file => path.basename(file) !== "default_app.asar" });
fs.mkdirSync(app, { recursive: true });
for (const name of ["desktop.cjs", "package.json", "public"])
  fs.cpSync(path.join(root, name), path.join(app, name), { recursive: true });
fs.renameSync(path.join(out, "electron.exe"), path.join(out, "第七位乘客.exe"));
console.log(out);
