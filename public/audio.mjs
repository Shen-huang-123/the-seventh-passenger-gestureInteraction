export const battles = ["rails", "storm", "bells", "depart"];
export const stories = ["glass", "rain", "memory", "reach"];

export function scoreFor(screen, level, result, story) {
  switch (screen) {
    case "fight": return battles[level];
    case "practice": return "practice";
    case "story": return story;
    case "rescue": return "reach";
    case "scare": return null;
    case "result": return result === "won" ? "home" : "lost";
    default: return "platform";
  }
}

// 同一句台词换人、改字都会改变文件名，避免字幕和旧音轨错配。
export function voiceFile(speaker, line) {
  if (!speaker || speaker === "场景") return null;
  let hash = 0;
  for (const char of speaker + "|" + line) hash = (Math.imul(hash, 31) + char.codePointAt(0)) >>> 0;
  return "voice-" + hash.toString(16).padStart(8, "0") + ".mp3";
}

// 电话、录像和广播的频带已在成品中处理。这里只处理现场对白。
const locations = {
  glass: { pan: 0, treble: -3 },
  door: { pan: -.36, treble: -4 },
  near: { pan: -.12, treble: 0 },
};

export class Soundtrack {
  constructor(context) {
    this.ctx = context;
    this.voiceOutput = context.createGain();
    this.voiceOutput.connect(context.destination);
    this.music = context.createGain();
    this.duck = context.createGain();
    this.music.connect(this.duck).connect(context.destination);
    this.voices = new Map();
    this.volume = 0;
  }

  balance() {
    this.music.gain.setTargetAtTime(this.volume * .82, this.ctx.currentTime, .12);
  }

  // 将对白避让和玩家音量分开，翻页和调整音量都不会冲掉句间留白。
  duckMusic(active) {
    const now = this.ctx.currentTime;
    const gain = this.duck.gain;
    gain.cancelScheduledValues(now);
    if (active) gain.setTargetAtTime(.30, now, .035);
    else gain.setTargetAtTime(1, now + .36, .32);
  }

  play(track, volume, paused) {
    this.volume = volume;
    this.balance();
    if (this.current?.track === track) {
      const { audio } = this.current;
      if (paused) audio.pause();
      else if (audio.paused) audio.play().catch(() => {});
      return;
    }
    const previous = this.current;
    this.current = null;
    if (previous) {
      const duration = track ? .24 : .025;
      previous.gain.gain.setTargetAtTime(0, this.ctx.currentTime, duration);
      setTimeout(() => {
        previous.audio.pause();
        previous.audio.removeAttribute("src");
        previous.audio.load();
        previous.node.disconnect();
        previous.gain.disconnect();
      }, duration * 5000);
    }
    if (!track || paused) return;
    const audio = new Audio("./assets/score-" + track + ".mp3");
    audio.loop = true;
    const node = this.ctx.createMediaElementSource(audio);
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    node.connect(gain).connect(this.music);
    this.current = { track, audio, node, gain };
    audio.onplaying = () => {
      if (this.current?.audio === audio) gain.gain.setTargetAtTime(1, this.ctx.currentTime, .28);
    };
    audio.play().catch(error => {
      if (error.name === "AbortError") return;
      if (this.current?.audio === audio) {
        this.current = null;
        console.warn("配乐加载失败", track, error);
      }
    });
  }

  loadVoice(file) {
    if (!this.voices.has(file)) {
      const job = fetch("./assets/" + file).then(response => {
        if (!response.ok) throw Error(file);
        return response.arrayBuffer();
      }).then(bytes => this.ctx.decodeAudioData(bytes)).catch(error => {
        this.voices.delete(file);
        console.warn("语音加载失败", error);
        return null;
      });
      this.voices.set(file, job);
      if (this.voices.size > 4) this.voices.delete(this.voices.keys().next().value);
    }
    return this.voices.get(file);
  }

  silence(tailSeconds = 0) {
    this.pending = null;
    if (this.speaking) {
      const { source, gain, endsAt } = this.speaking;
      if (tailSeconds > 0 && endsAt <= this.ctx.currentTime + tailSeconds) return;
      this.speaking = null;
      const fade = tailSeconds > 0 ? .09 : .04;
      gain.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 5);
      source.stop(this.ctx.currentTime + fade);
      this.duckMusic(false);
    }
  }

  async say(speaker, line, next, { position, trimDb = 0 } = {}) {
    this.silence();
    const file = voiceFile(speaker, line);
    const request = this.pending = {};
    const buffer = file && this.loadVoice(file);
    const ahead = next && voiceFile(next[0], next[1]);
    if (ahead) this.loadVoice(ahead);
    if (!buffer) return;
    const data = await buffer;
    if (!data || request !== this.pending || document.hidden) return;
    const source = this.ctx.createBufferSource();
    source.buffer = data;
    const gain = this.ctx.createGain();
    const location = locations[position];
    const chain = [source];
    if (location?.treble) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = "highshelf";
      filter.frequency.value = 2600;
      filter.gain.value = location.treble;
      chain.push(filter);
    }
    if (location) {
      const pan = this.ctx.createStereoPanner();
      pan.pan.value = location.pan;
      chain.push(pan);
    }
    // 单声道经过等功率声像分配后，补偿左右声道各自的电平下降。
    const compensate = location && data.numberOfChannels === 1 ? 1.32 : 1;
    gain.gain.value = .86 * compensate * 10 ** (trimDb / 20);
    chain.push(gain);
    chain.reduce((node, nextNode) => node.connect(nextNode)).connect(this.voiceOutput);
    const start = this.ctx.currentTime + .065;
    this.speaking = { source, gain, endsAt: start + data.duration };
    this.duckMusic(true);
    source.onended = () => {
      for (const node of chain) node.disconnect();
      if (this.speaking?.source === source) {
        this.speaking = null;
        this.duckMusic(false);
      }
    };
    source.start(start);
  }
}
