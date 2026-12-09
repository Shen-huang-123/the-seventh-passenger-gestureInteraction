const profiles = {
  punch: { freeze: 44, shake: 6, duration: 230, color: "255,204,108", rays: 13 },
  collision: { freeze: 0, shake: 2.8, duration: 190, color: "255,143,67", rays: 8 },
  blast: { freeze: 65, shake: 11, duration: 630, color: "162,242,225", rays: 0 },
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

  setAmbience(active, tension = 0) {
    if (this.sound?.state !== "running") return;
    const level = active ? .13 + tension * .05 : 0;
    if (level === this.ambienceLevel || !active && !this.ambience) return;
    if (!this.ambience) this.createAmbience();
    this.ambienceLevel = level;
    const now = this.sound.currentTime;
    this.ambience.gain.setTargetAtTime(level, now, active ? .45 : .17);
  }

  createAmbience() {
    const audio = this.sound;
    const bus = audio.createGain();
    bus.gain.value = 0;
    bus.connect(this.mix);
    const voices = [
      [49, "sine", .30],
      [73.42, "triangle", .09],
      [103.83, "sine", .11],
      [146.01, "sine", .046],
    ];
    for (const [frequency, type, volume] of voices) {
      const voice = audio.createOscillator();
      const gain = audio.createGain();
      const drift = audio.createOscillator();
      const vibrato = audio.createGain();
      voice.type = type;
      voice.frequency.value = frequency;
      gain.gain.value = volume;
      drift.frequency.value = .11 + frequency / 1260;
      vibrato.gain.value = frequency > 90 ? 2.2 : .65;
      drift.connect(vibrato).connect(voice.frequency);
      voice.connect(gain).connect(bus);
      drift.start();
      voice.start();
    }

    const air = audio.createBufferSource();
    const buffer = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    air.buffer = buffer;
    air.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 310;
    filter.Q.value = 1.7;
    const airGain = audio.createGain();
    airGain.gain.value = .32;
    const swell = audio.createOscillator();
    const swing = audio.createGain();
    swell.frequency.value = .28;
    swing.gain.value = .18;
    swell.connect(swing).connect(airGain.gain);
    air.connect(filter).connect(airGain).connect(bus);
    air.start();
    swell.start();
    this.ambience = bus;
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
        this.play(130, 29, .64, .37, "sine");
        this.play(350, 58, .40, .16);
        this.crack(.21, .28, 0, 650);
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

  draw(ctx, effects, now, project, width, height) {
    ctx.save();
    for (const effect of effects) {
      const progress = (now - effect.time) / effect.duration;
      const fade = (1 - progress) ** 2;
      ctx.strokeStyle = `rgba(${effect.color},${fade})`;
      if (effect.source === "blast") {
        this.drawBlast(ctx, width, height, progress);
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

  drawBlast(ctx, width, height, progress) {
    if (this.reducedMotion.matches) {
      ctx.lineWidth = 5;
      ctx.strokeRect(3, 3, width - 6, height - 6);
      return;
    }
    for (let ring = 0; ring < 3; ring++) {
      const t = progress - ring * .095;
      if (t < 0) continue;
      ctx.lineWidth = 3 + (1 - t) * 10;
      ctx.strokeStyle = `rgba(162,242,225,${(1 - progress) ** 2})`;
      ctx.beginPath();
      ctx.ellipse(width * .5, height * (.89 - t * .40), width * (.05 + t * .84), height * (.035 + t * .22), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
