import { createCombat, punch, shockwave, tick, MAX_ENERGY, WAVE_COUNT, LANE_COUNT } from "./combat.mjs";
import { GestureInput } from "./gestures.mjs";

const $ = id => document.getElementById(id);
const canvas = $("station");
const ctx = canvas.getContext("2d");
const preview = $("camera").parentElement;
const title = $("menu").querySelector("h1");
const initialBrief = $("brief").textContent;
let state = createCombat();
let mode = null;
let input = null;
let gesture = null;
let lastFrame = performance.now();
let sound;

function tone(from, to, length, volume) {
  if (sound?.state !== "running") return;
  const osc = sound.createOscillator();
  const gain = sound.createGain();
  const now = sound.currentTime;
  osc.type = "triangle";
  osc.frequency.setValueAtTime(from, now);
  osc.frequency.exponentialRampToValueAtTime(to, now + length);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(.001, now + length);
  osc.connect(gain).connect(sound.destination);
  osc.start(now);
  osc.stop(now + length);
}

function strike(lane) {
  if (punch(state, lane)) tone(125, 38, .16, .27);
  else tone(280, 100, .08, .07);
}

function blast() {
  if (shockwave(state)) tone(165, 24, .65, .34);
}

function begin(selected) {
  state = createCombat();
  mode = selected;
  gesture = null;
  $("menu").hidden = true;
  $("exit").hidden = false;
  preview.hidden = selected !== "camera";
}

function openSound() {
  if (!window.AudioContext) return;
  sound ??= new AudioContext();
  sound.resume().catch(() => {});
}

function finish(message = "") {
  const result = state.result;
  mode = null;
  input?.stop();
  input = null;
  preview.hidden = true;
  $("exit").hidden = true;
  $("hint").textContent = "";
  $("menu").hidden = false;
  title.textContent = result === "won" ? "站台已清空" : result === "lost" ? "留在站台" : "第七位乘客";
  $("brief").textContent = result ? `击倒 ${state.total} 只 · 最高 ${state.best} 连击` : initialBrief;
  $("status").textContent = message;
}

$("start").onclick = async () => {
  openSound();
  $("start").disabled = $("keyboard").disabled = true;
  $("status").textContent = "等待摄像头权限…";
  try {
    input = await GestureInput.open($("camera"), $("guide"), message => $("status").textContent = message);
    begin("camera");
  } catch (error) {
    console.error(error);
    $("status").textContent = error.name === "NotAllowedError"
      ? "摄像头权限未开启。请在浏览器地址栏允许摄像头，或选键盘试玩。"
      : "摄像头或手势模型加载失败。请检查摄像头和网络后重试，也可以用键盘试玩。";
  } finally {
    $("start").disabled = $("keyboard").disabled = false;
  }
};
$("keyboard").onclick = () => {
  openSound();
  begin("keyboard");
};
$("exit").onclick = () => finish();
window.addEventListener("pagehide", () => { input?.stop(); input = null; });
window.addEventListener("keydown", event => {
  if (!mode || event.repeat) return;
  if (event.code === "Escape") finish();
  if (mode !== "keyboard") return;
  const lane = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG"].indexOf(event.code);
  if (lane !== -1) strike(lane);
  if (event.code === "Space") {
    event.preventDefault();
    blast();
  }
});

function polygon(fill, points) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fill();
}

function draw() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const center = w * .5;
  const horizon = h * .39;
  const scale = depth => 1 / (1 + Math.max(0, depth) * 5);
  const point = (lane, d) => [center + (lane - 2) * w * .17 * scale(d), horizon + h * .55 * scale(d)];
  const light = ctx.createLinearGradient(0, 0, 0, h);
  light.addColorStop(0, "#111f23");
  light.addColorStop(.40, "#3a5050");
  light.addColorStop(1, "#0e191b");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  polygon("#303d3e", [[0,h], [center,horizon], [w,h]]);
  polygon("#27393b", [[0,0],[center,horizon],[0,h]]);
  polygon("#1c2b30", [[w,0],[center,horizon],[w,h]]);
  polygon("#a88b56", [point(-.85, 0), point(-.85, 2.4), point(-.65, 2.4), point(-.65, 0)]);
  for (let lane = -.5; lane < LANE_COUNT; lane++) {
    const [x,y] = point(lane, 0);
    ctx.strokeStyle = "#8294914d";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(center, horizon);
    ctx.stroke();
  }
  for (let i = 11; i >= 1; i--) {
    const s = scale(i * .08);
    const x = center + w * .47 * s;
    const y = horizon - h * .33 * s;
    ctx.fillStyle = i % 2 ? "#b5ddd5" : "#7d9d9b";
    ctx.fillRect(center - w * .27 * s, y, w * .54 * s, Math.max(1, 6 * s));
    ctx.fillStyle = "#111c1e";
    ctx.fillRect(x, y, w * .036 * s, h * .85 * s);
  }

  if (mode) {
    const [a,b] = point(state.aim - .46, 0);
    polygon("#ffce8036", [[a,b], point(state.aim - .46, .79), point(state.aim + .46, .79), point(state.aim + .46, 0)]);
  }
  for (const enemy of [...state.enemies].sort((a, b) => b.depth - a.depth)) {
    const [x,y] = point(enemy.lane, enemy.depth);
    const size = Math.min(h * .32, w * .16) * scale(enemy.depth);
    ctx.save();
    ctx.translate(x, y - (enemy.flying ? Math.sin(Math.min(enemy.flight * 5, Math.PI)) * h * .16 : 0));
    if (enemy.flying) ctx.rotate(enemy.flight * 8);
    ctx.fillStyle = "#090e10a6";
    ctx.beginPath();
    ctx.ellipse(0, 0, size * .44, size * .1, 0, 0, Math.PI * 2);
    ctx.fill();
    const sway = Math.sin(state.elapsed * 18 + enemy.depth * 12) * size * .1;
    polygon(enemy.flying ? "#d48053" : "#192126", [
      [-size*.29,0], [-size*.18,-size*.48], [-size*.39,-size*.57], [-size*.34,-size*.81],
      [-size*.15,-size*.87], [-size*.14,-size*1.14], [size*.14,-size*1.17],
      [size*.19,-size*.86], [size*.35,-size*.78], [size*.37,-size*.52],
      [size*.18,-size*.51], [size*.28+sway,0], [size*.05,0], [0,-size*.32], [-size*.08,0],
    ]);
    ctx.fillStyle = enemy.flying ? "#fff0b3" : "#ff9160";
    ctx.fillRect(-size*.1,-size*1.03,size*.07,size*.025);
    ctx.fillRect(size*.035,-size*1.03,size*.07,size*.025);
    ctx.restore();
  }

  const pulse = state.elapsed - state.blastAt;
  if (pulse < .52) {
    ctx.strokeStyle = `rgba(255,214,128,${1 - pulse / .52})`;
    ctx.lineWidth = 10 * (1 - pulse / .52) + 1;
    ctx.beginPath();
    ctx.ellipse(center, h*.83 - pulse*h*.44, 20 + pulse*w*1.5, 10 + pulse*h*.24, 0, 0, Math.PI*2);
    ctx.stroke();
  }
  const hit = state.elapsed - state.impactAt;
  if (hit < .21) {
    const [x,y] = point(state.aim, .44);
    ctx.strokeStyle = `rgba(255,226,157,${1-hit/.21})`;
    ctx.lineWidth = 3;
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a)*hit*150, y - h*.08 + Math.sin(a)*hit*150);
      ctx.lineTo(x + Math.cos(a)*(22+hit*230), y - h*.08 + Math.sin(a)*(22+hit*230));
      ctx.stroke();
    }
  }
  if (state.elapsed - state.hurtAt < .24) {
    ctx.fillStyle = "#b5353844";
    ctx.fillRect(0, 0, w, h);
  }
}

function frame(now) {
  const dt = Math.min(.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (input && mode === "camera" && !document.hidden) {
    try {
      const sample = input.sample(now, state.energy >= MAX_ENERGY);
      if (sample) {
        gesture = sample;
        if (sample.aim !== null) state.aim = sample.aim;
        if (sample.punch !== null) strike(sample.punch);
        if (sample.blast) blast();
      }
    } catch (error) {
      console.error(error);
      finish("手势识别中断。请重试摄像头，或使用键盘试玩。");
    }
  }
  if (mode && !document.hidden && (mode === "keyboard" || gesture?.hasFace)) {
    const total = state.total;
    const health = state.health;
    tick(state, dt);
    if (state.total > total) tone(165, 62, .11, .18);
    if (state.health < health) tone(88, 35, .24, .21);
    if (state.result) finish();
  }
  $("wave").textContent = `第 ${state.wave + 1} / ${WAVE_COUNT} 波`;
  $("health").value = state.health;
  $("energy").value = state.energy;
  $("combo").textContent = state.elapsed - state.feedbackAt < .32 && state.feedback ? state.feedback
    : state.chain > 1 && state.elapsed - state.chainAt < 1.55 ? `${state.chain} 连击` : "";
  if (mode === "keyboard") $("hint").textContent = "A S D F G · 从左到右出拳　｜　空格 · 冲击波";
  if (mode === "camera") $("hint").textContent = !gesture?.hasFace ? "让脸进入取景框，并在头顶预留空间"
    : gesture.held > 0 ? `冲击波蓄力 ${Math.round(gesture.held * 100)}%`
    : state.energy === MAX_ENERGY ? "能量已满 · 双手举过头顶 0.5 秒"
    : "单手握拳向前挥，再收回 · 按出拳方向瞄准";
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
