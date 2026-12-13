// Run from repo root with three@0.187.0 and playwright available to Node.
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const three = path.dirname(require.resolve("three"));
const modules = {
  "/three.module.js": path.join(three,"three.module.js"),
  "/three.core.js": path.join(three,"three.core.js"),
  "/exporter.js": path.resolve(three,"../examples/jsm/exporters/GLTFExporter.js"),
  "/utils/TextureUtils.js": path.resolve(three,"../examples/jsm/utils/TextureUtils.js"),
  "/creatures.mjs": path.join(__dirname,"creatures.mjs")
};
(async()=>{
  const browser=await chromium.launch({channel:"msedge",args:["--enable-unsafe-swiftshader"]});
  try {
    const p=await browser.newPage();
    p.on("pageerror",console.error);
    await p.route("http://model.local/**", route=>{
      const file=new URL(route.request().url()).pathname;
      if(file==="/") return route.fulfill({contentType:"text/html",body:'<script type="importmap">{"imports":{"three":"/three.module.js"}}</script>'});
      if(!modules[file]) return route.abort();
      return route.fulfill({contentType:"text/javascript",path:modules[file]});
    });
    await p.goto("http://model.local/");
    fs.mkdirSync("models",{recursive:true});
    for(const type of ["walker","crawler","brute"]) {
      const {model,image}=await p.evaluate(async t=>(await import("/creatures.mjs")).render(t),type);
      fs.writeFileSync("models/"+type+".glb",Buffer.from(model.split(",")[1],"base64"));
      const sheet = type === "walker" ? "walker-sheet" : type;
      fs.writeFileSync("public/assets/"+sheet+".png",Buffer.from(image.split(",")[1],"base64"));
    }
  } finally {await browser.close()}
})();
