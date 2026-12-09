function loadSprite(name) {
  const image = new Image();
  image.src = `./assets/${name}.png`;
  return image;
}

const walker = loadSprite("walker-sheet");
const crawlerSource = loadSprite("crawler");
const brute = loadSprite("brute");
let crawler;

function crawlerSprite() {
  if (crawler || !crawlerSource.naturalWidth) return crawler;
  crawler = document.createElement("canvas");
  crawler.width = crawlerSource.naturalWidth;
  crawler.height = crawlerSource.naturalHeight;
  const ctx = crawler.getContext("2d");
  ctx.drawImage(crawlerSource, 0, 0);
  const image = ctx.getImageData(0, 0, crawler.width, crawler.height);
  const pixels = image.data;
  // Key out the source illustration's purple matte. Keep the original asset intact.
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    if (b > 28 && g < r * .87 && b > g * 1.16 && Math.abs(r - b) < Math.max(14, b * .2)) {
      pixels[i + 3] = 0;
    }
  }
  ctx.putImageData(image, 0, 0);
  return crawler;
}

export function drawMonsterSprite(ctx, enemy, size, elapsed, rushing, reducedMotion) {
  const age = Math.max(0, elapsed - enemy.born);
  const flash = enemy.flying && enemy.flight < .065;
  if (enemy.type === "crawler") {
    const image = crawlerSprite();
    if (!image) return false;
    const reach = rushing ? 1.32 : 1.13;
    ctx.filter = flash ? "brightness(2.25)" : "saturate(.72) brightness(.9)";
    if (rushing) {
      ctx.shadowColor = "#f38646";
      ctx.shadowBlur = 12;
    }
    ctx.drawImage(image, 32, 27, 137, 144, -size * reach / 2, -size * .83, size * reach, size * .87);
    return true;
  }
  if (enemy.type === "brute") {
    if (!brute.naturalWidth) return false;
    ctx.filter = flash ? "brightness(2)" : "saturate(.57) brightness(.76) contrast(1.18)";
    if (enemy.lane < 2) ctx.scale(-1, 1);
    ctx.drawImage(brute, 76, 0, 148, 256, -size * .61, -size * 1.50, size * 1.22, size * 1.51);
    return true;
  }
  if (!walker.naturalWidth) return false;
  const frame = reducedMotion ? 0 : Math.floor(age * 10) % 8;
  ctx.filter = flash ? "brightness(3.5)" : "brightness(1.65) saturate(.67)";
  ctx.drawImage(walker, (4 + frame) * 128 + 42, 2 * 128 + 44, 52, 64,
    -size * .61, -size * 1.38, size * 1.20, size * 1.42);
  return true;
}
