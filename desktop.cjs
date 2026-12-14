const { app, BrowserWindow, protocol, session, net, dialog } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const origin = "passenger://station/";
protocol.registerSchemesAsPrivileged([{ scheme: "passenger", privileges: {
  standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true,
} }]);
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  protocol.handle("passenger", request => {
    const name = new URL(request.url).pathname.slice(1) || "index.html";
    if (!request.url.startsWith(origin) || !/^(?:index\.html|style\.css|[\w-]+\.mjs|assets\/[\w-]+\.(?:png|jpg|mp3))$/.test(name))
      return new Response(null, { status: 404 });
    return net.fetch(pathToFileURL(path.join(__dirname, "public", name)).href);
  });
  const win = new BrowserWindow({
    width: 1366, height: 800, minWidth: 800, minHeight: 540,
    autoHideMenuBar: true, backgroundColor: "#080e10",
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.removeMenu();
  const trusted = contents => contents === win.webContents && contents.getURL().startsWith(origin);
  session.defaultSession.setPermissionCheckHandler((contents, permission) =>
    trusted(contents) && ["media", "fullscreen", "pointerLock"].includes(permission));
  session.defaultSession.setPermissionRequestHandler(async (contents, permission, done, details) => {
    if (!trusted(contents)) return done(false);
    if (permission === "fullscreen" || permission === "pointerLock") return done(true);
    if (permission !== "media" || details.mediaTypes?.join() !== "video") return done(false);
    const { response } = await dialog.showMessageBox(win, {
      message: "允许使用摄像头识别出拳和侧倾吗？", buttons: ["允许", "取消"], cancelId: 1,
    });
    done(response === 0);
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", event => event.preventDefault());
  app.on("second-instance", () => { win.restore(); win.focus(); });
  await win.loadURL(origin);
});
app.on("window-all-closed", () => app.quit());
