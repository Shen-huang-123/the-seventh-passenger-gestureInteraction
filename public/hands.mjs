const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const fingers = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function hull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  function edge(sequence) {
    const result = [];
    for (const point of sequence) {
      while (result.length >= 2 && turn(result.at(-2), result.at(-1), point) <= 0) result.pop();
      result.push(point);
    }
    return result.slice(0, -1);
  }
  return [...edge(sorted), ...edge(sorted.reverse())];
}

export function handMatte(points, width, height, curled) {
  if (points?.length !== 21 || !width || !height) return null;
  const pixels = points.map(({ x, y }) => ({ x: x * width, y: y * height }));
  if (pixels.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
  const wrist = pixels[0];
  const palm = pixels[9];
  const breadth = Math.max(gap(pixels[5], pixels[17]), gap(wrist, palm) * .58);
  if (breadth < 10) return null;
  const extension = {
    x: wrist.x + (wrist.x - palm.x) * .36,
    y: wrist.y + (wrist.y - palm.y) * .36,
  };
  const outline = [...pixels, extension];
  const margin = breadth * .29 + 5;
  const left = clamp(Math.floor(Math.min(...outline.map(p => p.x)) - margin), 0, width);
  const top = clamp(Math.floor(Math.min(...outline.map(p => p.y)) - margin), 0, height);
  const right = clamp(Math.ceil(Math.max(...outline.map(p => p.x)) + margin), 0, width);
  const bottom = clamp(Math.ceil(Math.max(...outline.map(p => p.y)) + margin), 0, height);
  if (right <= left || bottom <= top) return null;
  const bases = [0, 1, 2, 5, 9, 13, 17];
  return {
    left, top, width: right - left, height: bottom - top, right,
    pixels, palm, wrist, extension, breadth,
    outline: hull(curled ? outline : [...bases.map(index => pixels[index]), extension]),
  };
}

function capture(track, frame, matte, curled) {
  const { left, top, width, height, pixels, outline, breadth, wrist, extension } = matte;
  if (track.canvas.width !== width || track.canvas.height !== height) {
    track.canvas.width = width;
    track.canvas.height = height;
  }
  const ctx = track.context;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.translate(-left, -top);
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = ctx.strokeStyle = "white";
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.filter = `blur(${clamp(breadth * .041, 1.4, 3.4)}px)`;

  ctx.beginPath();
  outline.forEach(({ x, y }, index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.lineWidth = breadth * (curled ? .31 : .37);
  ctx.fill();
  ctx.stroke();
  if (!curled) {
    const fingerWidths = [.27, .24, .24, .22, .19];
    fingers.forEach((finger, index) => {
      for (let section = 0; section < finger.length - 1; section++) {
        const from = pixels[finger[section]];
        const to = pixels[finger[section + 1]];
        ctx.lineWidth = breadth * fingerWidths[index] * (1 - section * .15);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
    });
  }

  ctx.filter = "none";
  if (gap(wrist, extension) >= 2) {
    ctx.globalCompositeOperation = "destination-out";
    const end = ctx.createLinearGradient(wrist.x, wrist.y, extension.x, extension.y);
    end.addColorStop(0, "#0000");
    end.addColorStop(1, "#000");
    ctx.fillStyle = end;
    ctx.fillRect(left, top, width, height);
  }
  ctx.globalCompositeOperation = "source-in";
  ctx.drawImage(frame, left, top, width, height, left, top, width, height);
}

export class FirstPersonHands {
  constructor() {
    this.tracks = new Map();
  }

  reset() {
    this.tracks.clear();
  }

  palmPosition(label) {
    return this.tracks.get(label);
  }

  update(frame, hands, faceSpan, now) {
    for (const hand of hands) {
      const matte = handMatte(hand.landmarks, frame.width, frame.height, hand.curled);
      if (!matte) continue;
      const target = { x: clamp(hand.x, 0, 1), y: clamp(hand.y, 0, 1) };
      let track = this.tracks.get(hand.label);
      if (!track) {
        const canvas = document.createElement("canvas");
        track = { canvas, context: canvas.getContext("2d"), ...target, rendered: now, appeared: now };
        this.tracks.set(hand.label, track);
      }
      capture(track, frame, matte, hand.curled);
      Object.assign(track, {
        target, seen: now, matte,
        faceWidth: frame.width * Math.max(.1, faceSpan ?? .18),
      });
    }
  }

  draw(ctx, w, h, now) {
    for (const [label, hand] of this.tracks) {
      const age = now - hand.seen;
      if (age >= 220) {
        this.tracks.delete(label);
        continue;
      }
      const blend = 1 - Math.exp(-Math.max(1, now - hand.rendered) / 16);
      hand.rendered = now;
      hand.x += (hand.target.x - hand.x) * blend;
      hand.y += (hand.target.y - hand.y) * blend;

      const { width, height, left, top, palm } = hand.matte;
      const targetScale = Math.min(Math.min(w * .43, h * .28) / hand.faceWidth, w * .45 / width, h * .49 / height);
      hand.scale = (hand.scale ?? targetScale) + (targetScale - (hand.scale ?? targetScale)) * blend;
      ctx.save();
      ctx.globalAlpha = clamp((now - hand.appeared) / 48, 0, 1) * (1 - clamp((age - 90) / 130, 0, 1));
      ctx.filter = "brightness(.83) saturate(.79)";
      ctx.translate(w * (.09 + hand.x * .82), h * (.39 + hand.y * .63));
      ctx.scale(-hand.scale, hand.scale);
      ctx.drawImage(hand.canvas, left - palm.x, top - palm.y);
      ctx.restore();
    }
  }
}
