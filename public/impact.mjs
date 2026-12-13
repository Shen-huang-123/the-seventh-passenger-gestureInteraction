export const CHARGE_MS = 360;
export const PRESSURE_MS = 225;

export const falls = Object.fromEntries(["walker", "crawler", "brute"].map(type =>
  [type, [1, 2].map(id => `fall-${type}-${id}.mp3`)]));

const profiles = {
  punch: { freeze: 44, shake: 6, duration: 230, color: "255,204,108", rays: 13 },
  collision: { freeze: 0, shake: 2.8, duration: 190, color: "255,143,67", rays: 8 },
  blast: { freeze: 115, shake: 9, duration: 1300, color: "211,194,153", rays: 0 },
};
const sweepTrails = {
  uppercut: [-.55, 1.65, -.72, .62],
  downcut: [-.45, -1.65, -.65, -.58],
  leftHook: [1.9, .42, .74, -.42],
  rightHook: [-1.9, .42, -.74, -.42],
};

export class ImpactFeedback {
  constructor(reducedMotion) {
    this.reducedMotion = reducedMotion;
    this.samples = new Map();
    this.nextFall = {};
    this.playing = new Set();
    this.clear();
  }

  clear() {
    this.stopFalls();
    this.effects = [];
    this.freezeUntil = 0;
  }

  stopFalls() {
    for (const source of this.playing) source.stop();
    this.playing.clear();
  }

  prepareFalls() {
    if (!this.sound) return;
    for (const file of Object.values(falls).flat()) {
      if (this.samples.has(file)) continue;
      this.samples.set(file, null);
      fetch("./assets/" + file).then(response => {
        if (!response.ok) throw Error(file);
        return response.arrayBuffer();
      }).then(bytes => this.sound.decodeAudioData(bytes))
        .then(buffer => this.samples.set(file, buffer))
        .catch(() => this.samples.delete(file));
    }
  }

  fall({ type, lane, depth }, delay, volume) {
    if (!falls[type] || this.sound?.state !== "running") return;
    const index = this.nextFall[type] ?? 0;
    const buffer = this.samples.get(falls[type][index]) || this.samples.get(falls[type][1 - index]);
    if (!buffer) return;
    this.nextFall[type] = 1 - index;
    const source = this.sound.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = .96 + Math.random() * .08;
    const gain = this.sound.createGain();
    gain.gain.value = volume / ((1 + depth * .75) * Math.sqrt(1 + this.playing.size * .55));
    const pan = this.sound.createStereoPanner();
    pan.pan.value = (lane - 2) * .3;
    source.connect(gain).connect(pan).connect(this.mix);
    this.playing.add(source);
    source.onended = () => this.playing.delete(source);
    source.start(this.sound.currentTime + delay);
  }

  unlock() {
    if (!window.AudioContext) return;
    if (!this.sound) {
      this.sound = new AudioContext();
      this.mix = this.sound.createDynamicsCompressor();
      this.mix.connect(this.sound.destination);
      this.noise = this.sound.createBuffer(1, this.sound.sampleRate * .22, this.sound.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    this.sound.resume().catch(() => {});
  }

  // 短促的金属触点声，首击可在音频上下文恢复前排入播放队列。
  button(kind = "confirm") {
    if (!this.sound || this.sound.state === "closed") return;
    const [pitch, duration, level] = {
      confirm: [570, .115, .14],
      back: [315, .13, .12],
      page: [440, .075, .085],
      move: [760, .046, .06],
    }[kind];
    const tap = this.sound.createBufferSource();
    tap.buffer = this.noise;
    const filter = this.sound.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = pitch * 4;
    this.envelope(tap, .036, level * 1.6, 0, filter);
    const body = this.sound.createBufferSource();
    body.buffer = this.noise;
    body.playbackRate.value = .86 + Math.random() * .18;
    const resonance = this.sound.createBiquadFilter();
    resonance.type = "bandpass";
    resonance.frequency.value = pitch;
    resonance.Q.value = 2.4;
    this.envelope(body, duration, level * 3.2, 0, resonance);
  }

  play(from, to, seconds, volume, type = "triangle", pan = 0) {
    if (this.sound?.state !== "running") return;
    const osc = this.sound.createOscillator();
    osc.type = type;
    osc.frequency.value = from;
    osc.frequency.exponentialRampToValueAtTime(to, this.sound.currentTime + seconds);
    this.envelope(osc, seconds, volume, pan);
  }

  envelope(source, seconds, volume, pan, filter) {
    const now = this.sound.currentTime;
    const gain = this.sound.createGain();
    const stereo = this.sound.createStereoPanner();
    stereo.pan.value = pan;
    gain.gain.setValueAtTime(.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + .006);
    gain.gain.exponentialRampToValueAtTime(.001, now + seconds);
    if (filter) source.connect(filter).connect(gain);
    else source.connect(gain);
    gain.connect(stereo).connect(this.mix);
    source.start(now);
    source.stop(now + seconds);
  }

  crack(seconds, volume, pan, cutoff) {
    if (this.sound?.state !== "running") return;
    const noise = this.sound.createBufferSource();
    noise.buffer = this.noise;
    const filter = this.sound.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = cutoff;
    this.envelope(noise, seconds, volume, pan, filter);
  }

  inhale(pan) {
    mistTexture();
    if (this.sound?.state !== "running") return;
    const now = this.sound.currentTime;
    const noise = this.sound.createBufferSource();
    noise.buffer = this.noise;
    noise.loop = true;
    const band = this.sound.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.setValueAtTime(180, now);
    band.frequency.exponentialRampToValueAtTime(1550, now + .32);
    const gain = this.sound.createGain();
    gain.gain.setValueAtTime(.001, now);
    gain.gain.exponentialRampToValueAtTime(.19, now + .31);
    gain.gain.linearRampToValueAtTime(0, now + .35);
    const stereo = this.sound.createStereoPanner();
    stereo.pan.value = pan;
    noise.connect(band).connect(gain).connect(stereo).connect(this.mix);
    noise.start(now);
    noise.stop(now + .36);
  }

  receive(events, now) {
    for (const event of events) {
      const profile = profiles[event.source];
      this.effects.push({ ...event, ...profile, time: now });
      if (!this.reducedMotion.matches) this.freezeUntil = Math.max(this.freezeUntil, now + profile.freeze);
      const pan = ((event.lane ?? 2) - 2) * .29;
      if (event.source === "punch") {
        if (event.type) this.fall(event, .045, .79);
        this.play(142, 41, .19, .34, "triangle", pan);
        this.crack(.095, .24, pan, 1040);
      } else if (event.source === "collision") {
        this.fall(event, .06, .56);
        const pitch = 135 + Math.min(event.chain, 9) * 20;
        this.play(pitch, pitch * .54, .105, .18, "triangle", pan);
        this.crack(.055, .13, pan, 1550);
      } else {
        const heard = new Set();
        for (const victim of [...(event.victims ?? [])].sort((a, b) => a.depth - b.depth)) {
          if (heard.has(victim.type)) continue;
          this.fall(victim, .07 + victim.depth * PRESSURE_MS / 1000 + heard.size * .055, .64);
          heard.add(victim.type);
        }
        this.play(122, 29, .95, .45, "sine");
        this.play(174, 48, .44, .15);
        this.crack(.16, .29, 0, 630);
        this.crack(.19, .13, -.58, 2450);
        this.crack(.21, .12, .58, 1850);
        this.play(393, 361, 1.2, .031, "sine", -.42);
        this.play(401, 365, 1.08, .025, "sine", .42);
      }
    }
  }

  active(now) {
    this.effects = this.effects.filter(effect => now - effect.time < effect.duration);
    return this.effects;
  }

  offset(effects, now) {
    let x = 0;
    let y = 0;
    if (this.reducedMotion.matches) return [x, y];
    for (const effect of effects) {
      const age = now - effect.time;
      const strength = effect.shake * Math.max(0, 1 - age / 145) ** 2;
      x += Math.cos(age * .089) * strength * (effect.lane < 2 ? -1 : 1);
      y += Math.sin(age * .102 + 1) * strength * .6;
    }
    return [Math.max(-12, Math.min(12, x)), Math.max(-8, Math.min(8, y))];
  }

  draw(ctx, effects, now, project) {
    ctx.save();
    for (const effect of effects) {
      const progress = (now - effect.time) / effect.duration;
      const fade = (1 - progress) ** 2;
      ctx.strokeStyle = `rgba(${effect.color},${fade})`;
      if (effect.source === "blast") continue;
      const [x, ground, size] = project(effect.lane, effect.depth);
      const y = ground - size * .64;
      const radius = Math.max(15, size * .78);
      ctx.lineWidth = 2 + fade * 3;
      ctx.beginPath();
      const ring = this.reducedMotion.matches ? radius * .65 : radius * (.27 + progress * 1.15);
      ctx.ellipse(x, y, ring, ring * .8, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (this.reducedMotion.matches) continue;
      if (effect.source === "punch" && progress < .38) {
        const side = effect.lane < 2 ? -1 : 1;
        const [startX, startY, bendX, bendY] = sweepTrails[effect.kind] ?? [side * 1.8, 1.65, side * .72, .46];
        ctx.lineWidth = Math.max(2, radius * .11);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x + startX * radius, y + startY * radius);
        ctx.quadraticCurveTo(x + bendX * radius, y + bendY * radius, x, y);
        ctx.stroke();
      }
      const travel = 1 - (1 - progress) ** 3;
      ctx.beginPath();
      for (let i = 0; i < effect.rays; i++) {
        const angle = i * 2.39996 + effect.lane;
        const length = radius * (.65 + (i % 4) * .22);
        const dx = Math.cos(angle) * length;
        const dy = Math.sin(angle) * length * .84;
        const end = .35 + travel * 1.45;
        ctx.moveTo(x + dx * end * .57, y + dy * end * .57);
        ctx.lineTo(x + dx * end, y + dy * end);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

// A shared, soft-edged density field for both dry dust and wet spray.
// Generate it once, never read pixels back from the live camera canvas.
function hash(n) {
  const x = Math.sin(n * 187.31 + 14.73) * 43758.5453;
  return x - Math.floor(x);
}

function noise(x, y) {
  const a = Math.floor(x), b = Math.floor(y);
  const u = x - a, v = y - b;
  const row = n => hash(a + n * 131) * (1 - u) + hash(a + 1 + n * 131) * u;
  return row(b) * (1 - v) + row(b + 1) * v;
}

let mist;
function mistTexture() {
  if (mist) return mist;
  mist = document.createElement("canvas");
  mist.width = 192;
  mist.height = 96;
  const ctx = mist.getContext("2d");
  const image = ctx.createImageData(192, 96);
  for (let y = 0; y < 96; y++) {
    for (let x = 0; x < 192; x++) {
      const i = (192 * y + x) * 4;
      const falloff = Math.max(0, 1 - ((x - 96) / 96) ** 2 - ((y - 48) / 48) ** 2);
      let density = 0;
      for (let f = 1; f <= 16; f *= 2) density += noise(x * f / 26, y * f / 24) / f ** .65;
      image.data[i] = 178;
      image.data[i + 1] = 207;
      image.data[i + 2] = 209;
      image.data[i + 3] = 230 * falloff ** 1.6 * Math.max(0, density - .69) ** 1.7;
    }
  }
  ctx.putImageData(image, 0, 0);
  return mist;
}

function fog(ctx, x, y, width, height, alpha, flip) {
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(mistTexture(), -width / 2, -height / 2, width, height);
  ctx.restore();
}

// Refract only a narrow strip of scenery. The player and HUD are drawn later.
let reflection;
function refract(ctx, w, y, height, strength) {
  reflection ??= document.createElement("canvas");
  const width = Math.min(960, Math.ceil(w));
  if (reflection.width !== width) {
    reflection.width = width;
    reflection.height = 96;
  }
  const ratio = ctx.getTransform().a;
  const surface = reflection.getContext("2d");
  const top = y - height / 2;
  surface.clearRect(0, 0, width, 96);
  surface.drawImage(ctx.canvas, 0, top * ratio, ctx.canvas.width, height * ratio, 0, 0, width, 96);
  ctx.save();
  for (let i = 0; i < 24; i++) {
    const t = (i + .5) / 24;
    const ripple = Math.sin(t * Math.PI) ** 2 * strength;
    const dy = Math.sin(t * Math.PI * 4) * ripple * 8;
    const dx = w * ripple * .022;
    ctx.globalAlpha = ripple;
    ctx.drawImage(reflection, 0, i * 4 + dy, width, 4, -dx, top + height * i / 24, w + dx * 2, height / 24 + .5);
  }
  ctx.restore();
}

export function drawPressure(ctx, w, h, horizon, near, age, origin, level, reduced, mobile) {
  const wet = level === 1 || level === 2;
  const short = Math.min(w, h);
  const floor = near - horizon;
  ctx.save();
  if (reduced) {
    ctx.fillStyle = "rgba(151,190,195," + .11 * Math.max(0, 1 - age / 360) + ")";
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return;
  }

  if (age < 0) {
    // Pressure builds at the palm as the surrounding light falls off.
    const t = Math.max(0, 1 + age / CHARGE_MS);
    const x = w * origin.x, y = h * origin.y;
    const shade = ctx.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * .64);
    shade.addColorStop(0, "#a5e4ed38");
    shade.addColorStop(.42, "#00081268");
    shade.addColorStop(1, "#000106dc");
    ctx.globalAlpha = t ** .75;
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4 + t * .35;
      const r = short * (.07 + .36 * hash(i)) * (1 - .93 * t);
      fog(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r, short * .31, short * .105, t * .6, i % 2);
    }
    ctx.restore();
    return;
  }

  // A convex pressure front travels away from the camera, following the
  // same perspective as the five lanes. Backlight scatters in its wake.
  const depth = age / PRESSURE_MS;
  const k = 1 / (1 + depth * 5);
  const front = horizon + floor * k;
  const cx = w * (.5 + (origin.x - .5) * k);
  const decay = Math.max(0, 1 - age / 1300);
  const pulse = Math.exp(-age / 180);
  if (age < 420) refract(ctx, w, front, short * (.16 + .29 * k), 1 - age / 420);
  const haze = ctx.createLinearGradient(0, horizon - h * .27, 0, near);
  haze.addColorStop(0, "#030a10");
  haze.addColorStop(.37, "#bedde0");
  haze.addColorStop(.52, "#6f969b");
  haze.addColorStop(1, "#050d10");
  ctx.globalAlpha = .48 * pulse;
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < 23; i++) {
    const u = i / 11 - 1;
    const side = Math.abs(u);
    const x = cx + u * w * (.33 + .41 * k + .26 * (1 - decay));
    const y = front + floor * (side * side * (.085 + .27 * k) + (hash(i + 58) - .5) * .14);
    const size = short * (.14 + .42 * k + .22 * (1 - decay)) * (.68 + hash(i) * .76);
    const lift = size * (.07 + hash(i + 33) * .24) * (1 - pulse);
    const density = decay * (.29 + .53 * hash(i + 24));
    fog(ctx, x, y - lift, size * 1.7, size * (.28 + .46 * hash(i + 45)), density, i % 2);
    fog(ctx, x, y + lift * .42, size * 1.3, size * .10, density * (wet ? .72 : .36), i % 2);
  }

  // Loose grit, water and torn scraps start at different distances. Each
  // moves only once the wave reaches its patch of platform.
  const count = mobile ? 105 : 230;
  for (let i = 0; i < count; i++) {
    const z = hash(i + 89) ** 2 * .78;
    const life = (age - z * PRESSURE_MS) / (390 + 540 * hash(i + 101));
    if (life <= 0 || life >= 1) continue;
    const side = hash(i + 36) * 2 - 1;
    const paper = !wet && i % 13 === 0;
    const lift = (.03 + hash(i + 456) ** 3 * (paper ? .66 : wet ? .34 : .20)) * short;
    const project = t => {
      const scale = 1 / (1 + (z + .36 * t) * 5);
      const x = w * (.5 + side * (.18 + scale * .49 + t * .4));
      const y = horizon + floor * scale - lift * 4 * t * (1 - t) * Math.sqrt(scale);
      return [x, y];
    };
    const [x, y] = project(life);
    const radius = Math.max(.65, short * .0035 * (1 - life) / (1 + z * 4));
    ctx.globalAlpha = Math.min(1, life * 16) * (1 - life) ** .7;
    if (paper) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(life * 9 + i);
      ctx.scale(1, Math.cos(i + life * 14));
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = i % 2 ? "#b2aaa0" : "#242a2c";
      ctx.fillRect(-4 * radius, -2 * radius, radius * 8, radius * 4);
      ctx.fillStyle = "#833231";
      ctx.fillRect(-4 * radius, 0, radius * 8, radius * .8);
      ctx.restore();
    } else {
      ctx.strokeStyle = wet ? "#d0f2fe" : "#becbc9";
      ctx.lineWidth = radius;
      ctx.beginPath();
      ctx.moveTo(...project(Math.max(0, life - .012)));
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}
