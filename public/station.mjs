const layer = document.createElement("canvas");
const backdrop = new Image();
backdrop.src = "./assets/abandoned-platform.png";
export const stationHorizon = () => backdrop.naturalWidth ? .51 : .39;
const texture = new Image();
texture.src = "./assets/concrete-floor.jpg";
const rust = new Image();
rust.src = "./assets/rusted-metal.jpg";
let cachedFrame = "";

function polygon(ctx, fill, points) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fill();
}

function wash(ctx, w, h, x, y, radius, center, edge) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, center);
  gradient.addColorStop(1, edge);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
}

function drawPlatform(ctx, w, h, horizon, project) {
  const floor = [[-w * .2, h * 1.08], [w * .5, horizon], [w * 1.2, h * 1.08]];
  ctx.save();
  polygon(ctx, "#263735", floor);
  ctx.clip();
  if (texture.naturalWidth) {
    const textureHeight = texture.naturalHeight;
    ctx.globalAlpha = .40;
    for (let y = Math.ceil(horizon + h * .02); y < h + 14; y += 2) {
      const span = (y - horizon) / (h * .55);
      const tileWidth = Math.max(14, w * .43 * span);
      const sourceY = ((1 / span) * 116) % (textureHeight - 4);
      for (let x = w * .5 - Math.ceil(w / tileWidth / 2) * tileWidth; x < w + 16; x += tileWidth) {
        ctx.drawImage(texture, 0, sourceY, texture.naturalWidth, 3, x, y, tileWidth + .5, 2.2);
      }
    }
    ctx.globalAlpha = 1;
  }
  const shadow = ctx.createLinearGradient(0, horizon, 0, h);
  shadow.addColorStop(0, "#192a2bea");
  shadow.addColorStop(.28, "#16272938");
  shadow.addColorStop(1, "#060e10b5");
  ctx.fillStyle = shadow;
  ctx.fillRect(0, horizon, w, h);
  for (const depth of [.08, .16, .27, .42, .62, .86]) {
    polygon(ctx, "#0b191a8c", [project(-.1, .94, depth), project(1.1, .94, depth),
      project(1.1, .945, depth), project(-.1, .945, depth)]);
  }
  ctx.restore();
}

function drawTrain(ctx, w, h, project) {
  const plane = (top, bottom, far, near) =>
    [project(1.09, top, far), project(1.09, top, near), project(1.09, bottom, near), project(1.09, bottom, far)];
  const shell = ctx.createLinearGradient(w * .51, h * .22, w, h * .71);
  shell.addColorStop(0, "#223b3b");
  shell.addColorStop(.42, "#526059");
  shell.addColorStop(.77, "#283638");
  shell.addColorStop(1, "#141b20");
  polygon(ctx, "#101d1f", plane(.87, 1.09, .045, 1.2));
  polygon(ctx, shell, plane(.055, .91, .045, 1.2));
  if (rust.naturalWidth) {
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = .40;
    ctx.globalCompositeOperation = "soft-light";
    ctx.drawImage(rust, w * .51, 0, w * .66, h);
    ctx.restore();
  }
  polygon(ctx, "#93a29a51", plane(.14, .154, .05, 1.2));
  polygon(ctx, "#8e4c3c", plane(.63, .672, .05, 1.2));
  polygon(ctx, "#aca69538", plane(.684, .69, .05, 1.2));
  const doors = [.06, .1, .16, .24, .35, .49, .67, .91, 1.2];
  for (let i = 0; i < doors.length - 1; i++) {
    const far = doors[i];
    const near = doors[i + 1];
    const gap = (near - far) * .12;
    if (i === 6) {
      polygon(ctx, "#111419", plane(.208, .888, far + gap * .7, near - gap * .3));
      polygon(ctx, "#080b10", plane(.23, .861, far + gap, near - gap * .8));
      polygon(ctx, "#401816", plane(.258, .869, far + gap, far + .089));
      polygon(ctx, "#182125", plane(.23, .859, near - .062, near - gap * .65));
      polygon(ctx, "#884c44", plane(.857, .886, far + gap * .9, near - gap * .8));
      polygon(ctx, "#e28b68", plane(.26, .274, far + .038, far + .091));
      const [doorX, doorY] = project(1.09, .86, .756);
      wash(ctx, w, h, doorX, doorY, h * .30, "#c23d2c57", "#c23d2c00");
      polygon(ctx, "#a1362a55", [project(1.09, .88, .70), project(1.09, .88, .84),
        project(.695, .955, 1.04), project(.66, .95, .82)]);
      continue;
    }
    polygon(ctx, "#101e22", plane(.28, .53, far + gap, near - gap));
    polygon(ctx, i % 3 === 1 ? "#535f556f" : "#28373577", plane(.302, .496, far + gap * 1.3, near - gap * 1.3));
    polygon(ctx, "#c0d4b32e", plane(.311, .336, far + gap * 1.3, near - gap * 1.3));
    polygon(ctx, "#131d20bd", plane(.17, .884, near - gap * .3, near));
  }
}

function render(ctx, w, h, horizon) {
  const project = (x, y, depth) => [w * (.5 + (x - .5) * depth), horizon + (h * y - horizon) * depth];
  const walls = ctx.createLinearGradient(0, 0, 0, h);
  walls.addColorStop(0, "#101c20");
  walls.addColorStop(.40, "#253432");
  walls.addColorStop(1, "#101a1e");
  ctx.fillStyle = walls;
  ctx.fillRect(0, 0, w, h);
  polygon(ctx, "#142429", [[0, 0], [w, 0], [w * .5, horizon]]);
  drawPlatform(ctx, w, h, horizon, project);
  polygon(ctx, "#222f2e", [project(-.1, .11, 1.2), project(-.1, .11, 0), project(-.1, .95, 1.2)]);
  for (const depth of [.12, .2, .32, .47, .68, .94]) {
    const next = depth + .035;
    polygon(ctx, "#152522", [project(.017, .14, depth), project(.017, .14, next),
      project(.017, .945, next), project(.017, .945, depth)]);
    polygon(ctx, "#52696888", [project(.012, .14, depth), project(.021, .14, depth),
      project(.021, .945, depth), project(.012, .945, depth)]);
  }
  const sign = [project(.014, .28, .72), project(.014, .28, .47),
    project(.014, .36, .47), project(.014, .36, .72)];
  polygon(ctx, "#132321", sign);
  ctx.save();
  const [signX, signY] = sign[0];
  ctx.translate(signX + w * .012, signY + h * .023);
  ctx.transform(1, .06, 0, 1, 0, 0);
  ctx.fillStyle = "#e0bd80";
  ctx.font = `700 ${Math.min(w * .016, h * .027)}px "Microsoft YaHei", sans-serif`;
  ctx.fillText("末班地铁", 0, 0, w * .08);
  ctx.restore();
  drawTrain(ctx, w, h, project);
  polygon(ctx, "#b39359", [project(.872, .94, 0), project(.872, .94, 1.25), project(.895, .94, 1.25)]);

  const fixtures = [[.11, "dark"], [.18, "red"], [.26, "dark"], [.37, "cold"], [.53, "dark"], [.75, "cold"], [1.04, "dark"]];
  for (const [depth, light] of fixtures) {
    polygon(ctx, "#112126", [project(.03, .025, depth), project(.98, .025, depth),
      project(.98, .049, depth), project(.03, .049, depth)]);
    const [x, y] = project(.5, .053, depth);
    if (light !== "dark") wash(ctx, w, h, x, y, h * depth * .56,
      light === "red" ? "#ff533341" : "#a2edcf31", "#a2edcf00");
    const tube = light === "cold" ? "#bbded7c9" : light === "red" ? "#f18265" : "#233437";
    polygon(ctx, tube, [project(.31, .048, depth), project(.69, .048, depth),
      project(.69, .057, depth), project(.31, .057, depth)]);
  }
  const [wireX, wireY] = project(.29, .06, .81);
  ctx.beginPath();
  ctx.moveTo(wireX, wireY);
  ctx.bezierCurveTo(wireX - w * .008, wireY + h * .13, wireX + w * .054, wireY + h * .17, wireX + w * .041, wireY + h * .216);
  ctx.strokeStyle = "#070e12";
  ctx.lineWidth = Math.max(1, w * .0025);
  ctx.stroke();
  wash(ctx, w, h, w * .5, horizon, h * .21, "#839e8f43", "#7ea39c00");
  wash(ctx, w, h, w * .58, h * .6, h * .23, "#be9c6028", "#be9c6000");
  wash(ctx, w, h, w * .515, horizon - h * .028, h * .17, "#b84a333d", "#b84a3300");
  ctx.fillStyle = "#d97054";
  ctx.fillRect(w * .514, horizon - h * .029, Math.max(2, w * .003), Math.max(2, h * .003));
  const vignette = ctx.createRadialGradient(w * .5, h * .48, h * .20, w * .5, h * .48, Math.hypot(w, h) * .55);
  vignette.addColorStop(0, "#03080a00");
  vignette.addColorStop(1, "#03080ae8");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
}

export function drawStationMist(ctx, w, h, elapsed, reducedMotion) {
  const drift = reducedMotion ? 0 : Math.sin(elapsed * .66) * .038;
  ctx.save();
  ctx.translate(w * (.5 + drift), h * .491);
  ctx.scale(1, .21);
  const radius = w * .35;
  const mist = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  mist.addColorStop(0, "rgba(164,185,165,.19)");
  mist.addColorStop(1, "#a4b9a500");
  ctx.fillStyle = mist;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  ctx.restore();
  const doorDrift = reducedMotion ? 0 : Math.sin(elapsed * .43) * .042;
  ctx.save();
  ctx.translate(w * (.78 - doorDrift), h * .702);
  ctx.scale(1, .25);
  const spill = ctx.createRadialGradient(0, 0, 0, 0, 0, w * .22);
  spill.addColorStop(0, "#b85a4c48");
  spill.addColorStop(1, "#b85a4c00");
  ctx.fillStyle = spill;
  ctx.fillRect(-w * .22, -w * .22, w * .44, w * .44);
  ctx.restore();
  const dim = reducedMotion ? .09 : .09 + (1 - Math.cos(elapsed * 1.77)) * .05;
  wash(ctx, w, h, w * .46, h * .26, h * .47, `rgba(1,9,11,${dim})`, "#01090b00");
}

export function stationBackdrop(w, h, ratio) {
  const key = `${w}:${h}:${ratio}:${backdrop.naturalWidth}:${texture.naturalWidth}:${rust.naturalWidth}`;
  if (key !== cachedFrame) {
    cachedFrame = key;
    layer.width = Math.max(1, Math.round(w * ratio));
    layer.height = Math.max(1, Math.round(h * ratio));
    const ctx = layer.getContext("2d");
    ctx.scale(ratio, ratio);
    if (backdrop.naturalWidth) {
      // Crop around the vanishing point so the playable lanes stay aligned.
      const anchorX = .49;
      const anchorY = stationHorizon();
      const scale = Math.max(w * .5 / (backdrop.naturalWidth * anchorX),
        w * .5 / (backdrop.naturalWidth * (1 - anchorX)), h / backdrop.naturalHeight);
      const width = backdrop.naturalWidth * scale;
      const height = backdrop.naturalHeight * scale;
      ctx.drawImage(backdrop, w * .5 - width * anchorX, (h - height) * anchorY, width, height);
    } else {
      render(ctx, w, h, h * stationHorizon());
    }
  }
  return layer;
}
