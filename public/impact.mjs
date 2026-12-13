export const CHARGE_MS = 360;
export const PRESSURE_MS = 225;

export const falls = Object.fromEntries(["walker", "crawler", "brute"].map(type =>
  [type, [1, 2].map(id => `fall-${type}-${id}.mp3`)]));

export const strikes = { snap: "strike-snap.mp3", heavy: "strike-heavy.mp3", chain: "strike-chain.mp3" };
export const knocks = { glass: "knock-glass.mp3", iron: "knock-iron.mp3", hand: "knock-hand.mp3" };

export function contact(event) {
  if (event.source === "blast") return { freeze: 115, shake: 9, duration: 1300 };
  const side = event.kind === "leftHook" ? -1 : event.kind === "rightHook" ? 1 : 0;
  const lift = event.kind === "uppercut" ? -1 : event.kind === "downcut" ? 1 : 0;
  const combo = Math.min(5, (event.chain ?? 1) - 1);
  const heavy = event.type === "brute" || event.depth < .23;
  const chain = event.source === "collision";
  return {
    side, lift, heavy, duration: chain ? 215 : 285,
    freeze: event.riposte ? 110 : chain ? 16 : (heavy ? 76 : 52) + 2 * combo,
    shake: chain ? 3.4 : (heavy ? 9 : 5.5) + .4 * combo,
    sample: chain ? strikes.chain : heavy ? strikes.heavy : strikes.snap
  };
}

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

  prepareCombatSounds() {
    if (!this.sound) return;
    for (const file of [...Object.values(falls).flat(), ...Object.values(strikes), ...Object.values(knocks)]) {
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

  knock(material, index, pan) {
    if (this.sound?.state !== "running") return;
    const buffer = this.samples.get(knocks[material]);
    if (!buffer) return;
    // 每个文件收录三次独立触碰，每段半秒。模仿者按原顺序复现。
    const tap = this.sound.createBufferSource();
    tap.buffer = buffer;
    const gain = this.sound.createGain();
    const level = { glass: .61, iron: .77, hand: .32 }[material];
    gain.gain.value = level * [1, .76, .92][index];
    const stereo = this.sound.createStereoPanner();
    stereo.pan.value = pan;
    tap.connect(gain).connect(stereo).connect(this.mix);
    tap.start(this.sound.currentTime, index * .5, .5);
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
      this.output = this.sound.createGain();
      this.output.gain.value = this.effectsVolume ?? 1;
      this.mix.connect(this.output).connect(this.sound.destination);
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

  hitSound(event, profile, pan) {
    const chain = event.source === "collision";
    const sample = this.samples.get(profile.sample);
    if (sample && this.sound?.state === "running") {
      const hit = this.sound.createBufferSource();
      hit.buffer = sample;
      hit.playbackRate.value = .96 + Math.random() * .075 + Math.min(5, (event.chain ?? 1) - 1) * .022;
      const gain = this.sound.createGain();
      gain.gain.value = chain ? .54 : .84;
      const stereo = this.sound.createStereoPanner();
      stereo.pan.value = pan;
      hit.connect(gain).connect(stereo).connect(this.mix);
      hit.start();
    } else this.crack(.08, .26, pan, 1350);
    this.play(chain ? 170 : 130, profile.heavy ? 36 : 50, chain ? .11 : .2,
      chain ? .14 : profile.heavy ? .36 : .25, "sine", pan);
  }

  receive(events, now) {
    for (const event of events) {
      const profile = contact(event);
      this.effects.push({ ...event, ...profile, time: now });
      if (!this.reducedMotion.matches) this.freezeUntil = Math.max(this.freezeUntil, now + profile.freeze);
      const pan = ((event.lane ?? 2) - 2) * .29;
      if (event.source !== "blast") {
        this.hitSound(event, profile, pan);
        if (event.type) this.fall(event, .075, event.source === "punch" ? .74 : .49);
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
    if (this.reducedMotion.matches) return [0, 0, 0];
    let x = 0, y = 0, zoom = 0;
    for (const effect of effects) {
      const age = Math.max(0, now - effect.time);
      const decay = Math.max(0, 1 - age / 195) ** 2;
      const kick = effect.shake * decay * Math.cos(age * .053);
      x += kick * (effect.side || (effect.lane < 2 ? -.48 : .48));
      y += kick * (effect.lift || .67);
      zoom = Math.max(zoom, effect.shake * .0037 * decay);
    }
    return [Math.max(-11, Math.min(11, x)), Math.max(-8, Math.min(8, y)), zoom];
  }

  draw(ctx, effects, now, project) {
    ctx.save();
    for (const effect of effects) {
      if (effect.source === "blast") continue;
      const t = Math.max(0, (now - effect.time) / effect.duration);
      const [center, ground, size] = project(effect.lane, effect.depth);
      const x = effect.contactPoint?.x ?? center;
      const y = effect.contactPoint?.y ?? ground - size * (effect.type === "crawler" ? .37 : .88);
      const radius = Math.max(18, size * (effect.heavy ? .98 : .76));
      const still = this.reducedMotion.matches;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, "#fff6da");
      glow.addColorStop(.26, "#eec49088");
      glow.addColorStop(1, "#9e6a4100");
      ctx.globalAlpha = Math.max(0, 1 - t * 3.5) * (still ? .42 : .88);
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      if (still) continue;

      // 沿拳路散开的水滴和碎屑。固定种子让同一粒碎屑在连续帧里保持方向。
      const travel = 1 - (1 - t) ** 3;
      const count = effect.source === "collision" ? 13 : effect.heavy ? 36 : 24;
      ctx.lineCap = "round";
      for (let i = 0; i < count; i++) {
        const seed = i * 13 + effect.time;
        const angle = hash(seed) * Math.PI * 2;
        const span = radius * (.32 + hash(seed + 1) * 1.14);
        const dx = (Math.cos(angle) + effect.side * .82) * span;
        const dy = (Math.sin(angle) * .84 - .23 + effect.lift * .76) * span;
        const head = travel + .12 + hash(seed + 4) * .2;
        const length = .014 + .16 * hash(seed + 5) ** 2 * (1 - t) ** 2;
        const tail = head - length;
        ctx.globalAlpha = (1 - t) ** 1.55 * (.5 + hash(seed + 2) * .5);
        const width = Math.max(.8, Math.min(2.3, radius * .013)) * (.45 + hash(seed + 3));
        ctx.fillStyle = i % 3 ? "#eee8d9" : "#4c231c";
        const fall = radius * t * t;
        const edge = width / Math.max(1, Math.hypot(dx, dy));
        ctx.beginPath();
        ctx.moveTo(x + dx * tail, y + dy * tail + fall);
        ctx.lineTo(x + dx * head - dy * edge, y + dy * head + dx * edge + fall);
        ctx.lineTo(x + dx * head + dy * edge, y + dy * head - dx * edge + fall);
        ctx.fill();
      }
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
