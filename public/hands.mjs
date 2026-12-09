const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const fadeAfter = 115;
const forgetAfter = 240;

function rounded(ctx, x, y, w, h, radius, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
}

function drawGlove(ctx, hand) {
  const glove = ctx.createLinearGradient(-.78, -.8, .41, .91);
  glove.addColorStop(0, "#84928a");
  glove.addColorStop(.33, "#526864");
  glove.addColorStop(.77, "#222f34");
  glove.addColorStop(1, "#172326");

  ctx.fillStyle = "#202e32";
  ctx.beginPath();
  ctx.moveTo(-.43, .31);
  ctx.lineTo(.34, .33);
  ctx.lineTo(.63, 2.75);
  ctx.lineTo(-.63, 2.75);
  ctx.closePath();
  ctx.fill();
  for (let band = 0; band < 3; band++) {
    rounded(ctx, -.40, .48 + band * .105, .79, .08, .025, band === 1 ? "#8b734e" : "#465052");
  }

  if (hand.open > .06) {
    const fingertips = [[-.39, -.88], [-.12, -1.15], [.16, -1.09], [.41, -.83]];
    ctx.strokeStyle = "#819189";
    ctx.lineWidth = .20;
    ctx.lineCap = "round";
    fingertips.forEach(([x, y], index) => {
      const spread = hand.open * (index - 1.4) * .07;
      ctx.beginPath();
      ctx.moveTo(x, -.28);
      ctx.quadraticCurveTo(x + spread * .5, -.5, x + spread, -.47 + hand.open * (y + .47));
      ctx.stroke();
    });
  }

  ctx.beginPath();
  ctx.moveTo(-.51, .27);
  ctx.bezierCurveTo(-.78, .11, -.78, -.29, -.50, -.43);
  ctx.bezierCurveTo(-.44, -.71, .12, -.73, .43, -.57);
  ctx.bezierCurveTo(.63, -.46, .60, -.10, .49, .22);
  ctx.lineTo(.35, .47);
  ctx.lineTo(-.38, .45);
  ctx.closePath();
  ctx.fillStyle = glove;
  ctx.fill();
  ctx.strokeStyle = "#b8c3ab86";
  ctx.lineWidth = .024;
  ctx.stroke();

  ctx.strokeStyle = hand.open > .5 ? "#2f4644" : "#a9b1a08f";
  ctx.lineWidth = .028;
  ctx.beginPath();
  ctx.moveTo(-.42, hand.open > .5 ? -.19 : -.36);
  ctx.quadraticCurveTo(-.01, -.57 + hand.open * .73, .40, -.30 + hand.open * .26);
  ctx.stroke();

  ctx.fillStyle = "#536761";
  ctx.beginPath();
  ctx.ellipse(-.50 - hand.open * .13, -.03 - hand.open * .19, .19, .32, -.47 - hand.open * .44, 0, Math.PI * 2);
  ctx.fill();
}

export class FirstPersonHands {
  constructor() {
    this.tracks = new Map();
  }

  reset() {
    this.tracks.clear();
  }

  update(hands, faceSpan, time) {
    for (const hand of hands) {
      const next = {
        x: clamp(hand.x, 0, 1),
        y: clamp(hand.y, 0, 1),
        size: clamp(hand.size / Math.max(.1, faceSpan ?? .18), .23, .70),
        angle: clamp(hand.angle, -1.4, 1.4),
        open: hand.open ? 1 : 0,
        flip: hand.thumbSide > 0 ? -1 : 1,
      };
      const previous = this.tracks.get(hand.label);
      if (previous) {
        previous.target = next;
        previous.seen = time;
      } else {
        this.tracks.set(hand.label, { ...next, target: next, seen: time, rendered: time });
      }
    }
  }

  draw(ctx, w, h, now) {
    for (const [label, hand] of this.tracks) {
      const age = now - hand.seen;
      if (age >= forgetAfter) {
        this.tracks.delete(label);
        continue;
      }
      const blend = 1 - Math.exp(-Math.max(1, now - hand.rendered) / 25);
      hand.rendered = now;
      for (const key of ["x", "y", "size", "angle", "open"]) {
        hand[key] += (hand.target[key] - hand[key]) * blend;
      }
      const scale = Math.min(w * .19, h * .125) * hand.size / .41;
      ctx.save();
      ctx.globalAlpha = 1 - clamp((age - fadeAfter) / (forgetAfter - fadeAfter), 0, 1);
      ctx.translate(w * (.09 + hand.x * .82), h * (.39 + hand.y * .63));
      ctx.rotate(hand.angle);
      ctx.scale(scale * hand.target.flip, scale);
      drawGlove(ctx, hand);
      ctx.restore();
    }
  }
}
