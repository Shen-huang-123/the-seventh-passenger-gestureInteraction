const sprites = {};
for (const type of ["walker", "crawler", "brute"]) {
  const image = new Image();
  const filename = type === "walker" ? "walker-sheet" : type;
  image.src = `./assets/${filename}.png?v=3d1`;
  sprites[type] = image;
}

// Each sheet has two rows of four square frames. Anchors follow the ground
// plane of the orthographic cameras in tools/creatures.mjs.
export function drawMonsterSprite(ctx, enemy, size, elapsed, rushing, reducedMotion) {
  const image = sprites[enemy.type];
  if (!image?.naturalWidth) return false;
  const low = enemy.type === "crawler";
  const heavy = enemy.type === "brute";
  const speed = low ? (rushing ? 19 : 12) : heavy ? 7 : 10;
  const age = Math.max(0, elapsed - enemy.born);
  const frame = reducedMotion ? 0 : Math.floor(age * speed) % 8;
  const cell = image.naturalWidth / 4;
  const side = size * (low ? (rushing ? 1.91 : 1.65) : heavy ? 1.84 : 1.6);
  if (enemy.flying && enemy.flight < .065) ctx.filter = "brightness(2.8)";
  if (low && rushing) {
    ctx.shadowColor = "#f38646";
    ctx.shadowBlur = 12;
  }
  ctx.drawImage(image, frame % 4 * cell, Math.floor(frame / 4) * cell, cell, cell,
    -side / 2, -side * (low ? .875 : .956), side, side);
  return true;
}
