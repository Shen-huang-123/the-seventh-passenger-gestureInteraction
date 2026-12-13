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

export class Soundtrack {
  constructor(context) {
    this.ctx = context;
    this.music = context.createGain();
    this.music.connect(context.destination);
    this.voices = new Map();
    this.volume = 0;
  }

  balance() {
    const level = this.volume * (this.speaking ? .24 : .82);
    this.music.gain.setTargetAtTime(level, this.ctx.currentTime, this.speaking ? .055 : .24);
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

  silence() {
    this.pending = null;
    if (this.speaking) {
      const { source, gain } = this.speaking;
      this.speaking = null;
      gain.gain.setTargetAtTime(0, this.ctx.currentTime, .008);
      source.stop(this.ctx.currentTime + .04);
      this.balance();
    }
  }

  async say(speaker, line, next) {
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
    gain.gain.value = .86;
    source.connect(gain).connect(this.ctx.destination);
    this.speaking = { source, gain };
    this.balance();
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (this.speaking?.source === source) {
        this.speaking = null;
        this.balance();
      }
    };
    source.start(this.ctx.currentTime + .085);
  }
}
