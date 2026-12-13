// Source rectangles exclude adjacent poses. The last pose is reserved for attacks.
const creatures = {
  walker: {
    file: "walker-sheet", width: 512, height: 512, columns: 3,
    baseline: [502, 502, 506, 508, 497, 508],
    walk: [0, 4, 1, 5, 2], fps: 6, reach: 3, size: 1.61
  },
  crawler: {
    file: "crawler", width: 627, height: 627, columns: 2,
    baseline: [460, 528, 485, 538],
    walk: [0, 1, 0, 2], fps: 7, reach: 3, size: 1.41
  },
  brute: {
    file: "brute", width: 627, height: 627, columns: 2,
    baseline: [598, 608, 626, 625],
    walk: [0, 1, 0, 2], fps: 4, reach: 3, size: 1.73
  }
};

for (const sheet of Object.values(creatures)) {
  sheet.image = new Image();
  sheet.image.src = `./assets/${sheet.file}.png?v=night-1`;
}

for (const [type, sheet] of Object.entries(creatures)) {
  sheet.closeup = new Image();
  sheet.closeup.src = `./assets/scare-${type}.jpg`;
}

// Face centre and visible height within the transparent attack frame.
export function deathPose(type) {
  const { closeup, image, width, height, reach, columns, baseline, size } = creatures[type];
  const [cx, cy, span] = {
    walker: [.48, .119, .23], crawler: [.52, .476, .33], brute: [.52, .15, .29]
  }[type];
  return {
    image, closeup: closeup.naturalWidth ? closeup : null,
    x: reach % columns * width, y: Math.floor(reach / columns) * height,
    width, height, cx, cy, span, feet: baseline[reach] / height, size
  };
}

export function drawMonsterSprite(ctx, enemy, size, elapsed, rushing, reducedMotion) {
  const sheet = creatures[enemy.type];
  if (!sheet?.image.naturalWidth) return false;
  const age = Math.max(0, elapsed - enemy.born);
  const attack = enemy.depth < .105 || rushing;
  const step = Math.floor(age * sheet.fps * (enemy.stride ?? 1)) % sheet.walk.length;
  const frame = reducedMotion ? 0 : attack ? sheet.reach : sheet.walk[step];
  const side = size * sheet.size * (rushing && !reducedMotion ? 1.14 : 1);
  if (enemy.flying && enemy.blastDepth === undefined && enemy.flight < .065) {
    ctx.filter = reducedMotion ? "brightness(1.2)" : "brightness(1.68)";
  }
  if (rushing) {
    ctx.shadowColor = "#bd502f";
    ctx.shadowBlur = 8;
  }
  const { width, height, columns, baseline } = sheet;
  ctx.drawImage(sheet.image, frame % columns * width, Math.floor(frame / columns) * height,
    width, height, -side / 2, -side * baseline[frame] / height, side, side);
  return true;
}
