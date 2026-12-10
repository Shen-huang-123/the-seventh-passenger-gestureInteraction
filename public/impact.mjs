const profiles = {
  punch: { freeze: 44, shake: 6, duration: 230, color: "255,204,108", rays: 13 },
  collision: { freeze: 0, shake: 2.8, duration: 190, color: "255,143,67", rays: 8 },
  blast: { freeze: 115, shake: 9, duration: 1040, color: "211,194,153", rays: 0 },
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
    this.clear();
  }

  clear() {
    this.effects = [];
    this.freezeUntil = 0;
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

  receive(events, now) {
    for (const event of events) {
      const profile = profiles[event.source];
      this.effects.push({ ...event, ...profile, time: now });
      if (!this.reducedMotion.matches) this.freezeUntil = Math.max(this.freezeUntil, now + profile.freeze);
      const pan = ((event.lane ?? 2) - 2) * .29;
      if (event.source === "punch") {
        this.play(142, 41, .19, .34, "triangle", pan);
        this.crack(.095, .24, pan, 1040);
      } else if (event.source === "collision") {
        const pitch = 135 + Math.min(event.chain, 9) * 20;
        this.play(pitch, pitch * .54, .105, .18, "triangle", pan);
        this.crack(.055, .13, pan, 1550);
      } else {
        this.play(93, 32, .88, .43, "sine");
        this.play(220, 75, .48, .12);
        this.crack(.32, .32, 0, 880);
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

  draw(ctx, effects, now, project, level) {
    ctx.save();
    for (const effect of effects) {
      const progress = (now - effect.time) / effect.duration;
      const fade = (1 - progress) ** 2;
      ctx.strokeStyle = `rgba(${effect.color},${fade})`;
      if (effect.source === "blast") {
        if (!effect.airborne || this.reducedMotion.matches) this.drawBlast(ctx, project, level, progress);
        continue;
      }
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

  drawBlast(ctx, project, level, progress) {
    const still = this.reducedMotion.matches;
    const sweep = 1 - (1 - progress) ** 1.8;
    const fade = Math.min(1, progress * 20) * (1 - progress) ** 1.35;
    const color = ["221,195,152", "195,226,230", "192,204,196"][level];
    const depth = still ? .31 : .025 + sweep * 1.34;
    const [left] = project(-1.2, depth);
    const [right] = project(5.2, depth);
    const [center, ground, size] = project(2, depth);
    const spread = Math.max(7, size * (level === 0 ? .52 : .34));
    const glow = ctx.createLinearGradient(0, ground - spread, 0, ground + spread);
    glow.addColorStop(0, `rgba(${color},0)`);
    glow.addColorStop(.44, `rgba(${color},${fade * .72})`);
    glow.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.moveTo(left, ground - spread * .38);
    ctx.quadraticCurveTo(center, ground - spread * 1.9, right, ground - spread * .38);
    ctx.quadraticCurveTo(center, ground + spread * 2, left, ground - spread * .38);
    ctx.fill();
    if (still) return;

    ctx.strokeStyle = `rgba(${color},${fade * .64})`;
    ctx.lineWidth = Math.max(1, spread * .13);
    ctx.beginPath();
    ctx.moveTo(left, ground - spread * .38);
    ctx.quadraticCurveTo(center, ground - spread * 1.7, right, ground - spread * .38);
    ctx.stroke();

    for (let i = 0; i < 48; i++) {
      const age = progress * 1.45 - (i % 8) * .065;
      if (age <= 0 || age >= 1) continue;
      const lane = -.7 + (i * .618 % 1) * 5.4;
      const [x, y, projectedSize] = project(lane, Math.max(0, depth - age * .46));
      const lift = Math.sin(Math.PI * age) * projectedSize * (.08 + (i % 7) * .026);
      ctx.fillStyle = `rgba(${color},${Math.sin(Math.PI * age) * fade})`;
      const width = 1 + (i % 4) * (level === 0 ? 1.8 : .8);
      ctx.beginPath();
      ctx.ellipse(x, y - lift, width, level === 0 ? 1.5 : .75, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}
