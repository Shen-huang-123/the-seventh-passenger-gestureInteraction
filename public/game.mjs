import { createCombat, punch, punchTarget, shockwave, tick, MAX_ENERGY, WAVE_COUNT, LANE_COUNT } from "./combat.mjs";
import { GestureInput } from "./gestures.mjs";
import { ImpactFeedback } from "./impact.mjs";

const $ = id => document.getElementById(id);
const canvas = $("station");
const game = $("game");
const hud = document.querySelector(".hud");
const ctx = canvas.getContext("2d");
const preview = $("camera").parentElement;
const title = $("menu").querySelector("h1");
const gauges = document.querySelector(".gauges");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const impact = new ImpactFeedback(reducedMotion);
const initialBrief = $("brief").innerHTML;
const punchNames = { straight: "直拳", uppercut: "上勾拳", downcut: "下勾拳", leftHook: "左摆拳", rightHook: "右摆拳" };
let state = createCombat();
let mode = null;
let input = null;
let gesture = null;
let lastSample = -Infinity;
let practiceStep = 0;
let lastFrame = performance.now();
let menuSize = "";
let attackUntil = 0;

function setText(id, text) {
  const element = $(id);
  if (element.textContent !== text) element.textContent = text;
}

function strike(lane, kind) {
  const hit = punch(state, lane, kind);
  if (!hit) impact.play(240, 110, .075, .035, "triangle", (lane - 2) * .29);
  return hit;
}

function begin(selected) {
  state = createCombat();
  impact.clear();
  mode = selected;
  attackUntil = 0;
  game.dataset.screen = selected === "practice" ? "practice" : "fight";
  hud.hidden = selected === "practice";
  if (selected === "practice") {
    gesture = null;
    lastSample = -Infinity;
    practiceStep = 0;
    $("fight").disabled = true;
    $("fight").textContent = "跳过练习，开始战斗";
  }
  $("menu").hidden = true;
  $("exit").hidden = false;
  $("practice").hidden = selected !== "practice";
  preview.hidden = selected === "keyboard";
  preview.classList.toggle("calibrating", selected === "practice");
  if (selected !== "practice") $("exit").focus();
}

function finish(message = "") {
  const result = state.result;
  mode = null;
  attackUntil = 0;
  game.dataset.screen = result ? "result" : "menu";
  hud.hidden = true;
  impact.clear();
  input?.stop();
  input = null;
  preview.hidden = true;
  $("practice").hidden = true;
  $("exit").hidden = true;
  $("hint").textContent = "";
  $("menu").hidden = false;
  title.textContent = result === "won" ? "站台已清空" : result === "lost" ? "留在站台" : "第七位乘客";
  if (result) $("brief").textContent = `击倒 ${state.total} 只 · 最高 ${state.best} 连击`;
  else $("brief").innerHTML = initialBrief;
  $("status").textContent = message;
  $("start").focus();
}

$("start").onclick = async () => {
  if (!window.isSecureContext) {
    setText("status", "此访问地址只能用键盘。摄像头请使用本机 localhost 或 HTTPS 试玩地址。");
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    setText("status", "这个浏览器无法打开摄像头，可以先用键盘试玩。");
    return;
  }
  impact.unlock();
  $("start").disabled = $("keyboard").disabled = true;
  $("status").textContent = "等待摄像头权限…";
  try {
    input = await GestureInput.open($("camera"), $("guide"), message => $("status").textContent = message);
    begin("practice");
  } catch (error) {
    console.error(error);
    $("status").textContent = error.name === "NotAllowedError"
      ? "摄像头权限未开启。请在浏览器地址栏允许摄像头，或选键盘试玩。"
      : error.name === "NotFoundError" ? "没有找到摄像头。接上摄像头后可以重试，也可以用键盘试玩。"
        : "摄像头或手势模型加载失败。请检查摄像头和网络后重试，也可以用键盘试玩。";
  } finally {
    $("start").disabled = $("keyboard").disabled = false;
  }
};
$("fight").onclick = () => begin("camera");
$("keyboard").onclick = () => {
  impact.unlock();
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
    shockwave(state);
  }
});

function polygon(fill, points) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fill();
}

function drawMenuStation(w, h) {
  const vanishing = [w * .69, h * .46];
  const recede = ([x, y], t) => [vanishing[0] + (x - vanishing[0]) * t, vanishing[1] + (y - vanishing[1]) * t];
  const floor = ctx.createLinearGradient(0, h * .42, 0, h);
  floor.addColorStop(0, "#607e74");
  floor.addColorStop(.42, "#304b49");
  floor.addColorStop(1, "#131e21");
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, w, h);
  polygon("#1a2b2f", [[0, 0], [w, 0], vanishing]);
  polygon("#263d3c", [[0, 0], vanishing, [0, h]]);
  polygon("#1d2729", [[w * .93, h], vanishing, [w, h * .58], [w, h]]);
  polygon("#bd9361", [[w * .82, h], vanishing, [w * .86, h]]);

  for (let i = 14; i >= 1; i--) {
    const t = (i / 14) ** 2;
    const seam = recede([0, h], t)[1];
    ctx.fillStyle = "#0d171999";
    ctx.fillRect(recede([0, h], t)[0], seam, w * t, Math.max(1, 3 * t));

    const beam = recede([w * .36, -h * .08], t);
    const beamEnd = recede([w, h * .08], t);
    polygon("#0c1b1f", [beam, beamEnd, [beamEnd[0], beamEnd[1] + 17 * t], [beam[0], beam[1] + 17 * t]]);
    if (i % 2 === 0) {
      const [x, y] = recede([w * .55, h * .035], t);
      const [endX, endY] = recede([w * .95, h * .13], t);
      ctx.save();
      ctx.shadowColor = "#8ed9cd";
      ctx.shadowBlur = 24 * t;
      polygon("#c3e8d8", [[x, y], [endX, endY], [endX, endY + 5 * t], [x, y + 5 * t]]);
      ctx.restore();
    }
  }
  const train = ctx.createLinearGradient(w * .68, 0, w, h);
  train.addColorStop(0, "#7b9a8c");
  train.addColorStop(.62, "#3a5b59");
  train.addColorStop(1, "#182b30");
  const trainEdge = y => [w * 1.11, h * y];
  const strip = (top, bottom, far, near) =>
    [recede(trainEdge(top), far), recede(trainEdge(top), near), recede(trainEdge(bottom), near), recede(trainEdge(bottom), far)];
  polygon(train, strip(.09, .91, .05, 1));
  polygon("#b0c3ab99", strip(.13, .16, .07, 1));
  polygon("#c58e5799", strip(.62, .66, .06, 1));
  polygon("#192a2d", strip(.87, .91, .06, 1));
  const panels = [.07, .12, .19, .27, .40, .59, .83, 1];
  for (let i = 0; i < panels.length - 1; i++) {
    const far = panels[i];
    const near = panels[i + 1];
    polygon("#13282b", strip(.28, .50, far + .009, near - .009));
    polygon(i % 3 === 0 ? "#91baac45" : "#4e777038", strip(.30, .44, far + .015, near - .014));
    polygon("#14232499", strip(.16, .87, near - .004, near));
  }
  const [x, y] = vanishing;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, h * .4);
  glow.addColorStop(0, "#b8e2cb55");
  glow.addColorStop(1, "#98e4d300");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
}

function draw(now) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (game.dataset.screen === "menu" || game.dataset.screen === "result") {
    const size = `${canvas.width} x ${canvas.height}`;
    if (menuSize !== size) drawMenuStation(w, h);
    menuSize = size;
    return;
  }
  menuSize = "";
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
  const effects = impact.active(now);
  const [shakeX, shakeY] = impact.offset(effects, now);
  ctx.translate(shakeX, shakeY);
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

  const aims = mode === "keyboard" ? [state.aim] : gesture?.aims ?? [];
  if (mode && (mode === "keyboard" || gesture?.hasFace)) {
    for (const lane of aims) {
      const aimed = punchTarget(state, lane);
      polygon(aimed ? "#ffce8062" : "#ffce802e", [point(lane - .46, 0), point(lane - .46, .79), point(lane + .46, .79), point(lane + .46, 0)]);
    }
  }
  for (const enemy of [...state.enemies].sort((a, b) => b.depth - a.depth)) {
    const [x,y] = point(enemy.lane, enemy.depth);
    const size = Math.min(h * .32, w * .16) * scale(enemy.depth);
    ctx.save();
    ctx.translate(x, y - (enemy.flying ? Math.sin(Math.min(enemy.flight * 6, Math.PI)) * h * .16 : 0));
    if (enemy.flying && !reducedMotion.matches) ctx.rotate(enemy.flight * 8);
    ctx.fillStyle = "#090e10a6";
    ctx.beginPath();
    ctx.ellipse(0, 0, size * .44, size * .1, 0, 0, Math.PI * 2);
    ctx.fill();
    const sway = Math.sin(state.elapsed * 18 + enemy.depth * 12) * size * .1;
    const body = !enemy.flying ? "#192126" : enemy.flight < .065 ? "#fff1bc" : "#d48053";
    polygon(body, [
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

  impact.draw(ctx, effects, now, (lane, depth) => [...point(lane, depth), Math.min(h * .32, w * .16) * scale(depth)], w, h);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (state.elapsed - state.hurtAt < .24) {
    ctx.fillStyle = "#b5353844";
    ctx.fillRect(0, 0, w, h);
  }
}

function updateCameraHud(tracked) {
  if (mode !== "practice" && mode !== "camera") return;
  const practicing = mode === "practice";
  setText("tracking", !tracked ? "未检测到脸" : gesture.handCount ? `已检测 ${gesture.handCount} 只手` : "已检测到脸");
  if (practicing) {
    $("fight").disabled = !tracked;
    setText("practice-title", !tracked ? "先对准摄像头" : ["试挥一拳", "试放冲击波", "手势就绪"][practiceStep]);
    setText("practice-note", !tracked ? "让脸进入取景框，头顶留出双手的位置。"
      : ["握拳向前打出直拳，向上或向下挥出勾拳，向左或向右横扫出摆拳。打一拳后收回。",
        "在取景框里原地张开一只手，释放冲击波。",
        "出拳和冲击波都已识别，准备进站。"][practiceStep]);
    if (practiceStep === 2) setText("fight", "进入站台");
  } else {
    setText("hint", !tracked ? "追踪中断 · 战斗暂停，请回到取景框"
      : state.energy === MAX_ENERGY ? "能量已满 · 张开一只手释放冲击波"
        : "左右手可交替或同时出拳 · 每拳打完收回");
  }
}

function frame(now) {
  const dt = Math.min(.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (input && !document.hidden) {
    try {
      const sample = input.sample(now, mode === "practice" ? practiceStep === 1 : state.energy >= MAX_ENERGY);
      if (sample) {
        lastSample = now;
        gesture = sample;
        if (sample.punches.length) {
          const names = [...new Set(sample.punches.map(({ kind }) => punchNames[kind]))];
          setText("attack-callout", names.join(" + "));
          attackUntil = now + 490;
        }
        if (mode === "practice") {
          if (sample.punches.length) {
            if (practiceStep === 0) practiceStep = 1;
            impact.receive(sample.punches.map(punch => ({ ...punch, source: "punch", depth: .48 })), now);
          }
          if (practiceStep === 1 && sample.blast) {
            practiceStep = 2;
            impact.receive([{ source: "blast" }], now);
          }
        } else {
          let hitLane = null;
          for (const { lane, kind } of sample.punches) {
            if (strike(lane, kind)) hitLane = lane;
          }
          if (hitLane !== null) {
            state.aim = hitLane;
            state.feedback = "";
          }
          if (sample.blast) shockwave(state);
        }
      }
    } catch (error) {
      console.error(error);
      finish("手势识别中断。请重试摄像头，或使用键盘试玩。");
    }
  }
  const tracked = Boolean(gesture?.hasFace && now - lastSample < 300);
  if (!document.hidden && (mode === "keyboard" || mode === "camera" && tracked)) {
    impact.receive(state.impacts.splice(0), now);
    const health = state.health;
    const runningTime = Math.min(dt, Math.max(0, (now - impact.freezeUntil) / 1000));
    if (runningTime > 0) tick(state, runningTime);
    impact.receive(state.impacts.splice(0), now);
    if (state.health < health) impact.play(88, 35, .24, .21);
    if (state.result) finish();
  }
  setText("wave", `第 ${state.wave + 1} / ${WAVE_COUNT} 波`);
  $("health").value = state.health;
  $("energy").value = state.energy;
  setText("health-value", `${state.health} / ${$("health").max}`);
  setText("energy-value", `${state.energy} / ${MAX_ENERGY}`);
  gauges.dataset.ready = String(Boolean(mode === "keyboard" || mode === "camera") && state.energy === MAX_ENERGY);
  setText("combo", state.elapsed - state.feedbackAt < .32 && state.feedback ? state.feedback
    : state.chain > 1 && state.elapsed - state.chainAt < 1.55 ? `${state.chain} 连击` : "");
  if (now >= attackUntil) setText("attack-callout", "");
  if (mode === "keyboard") setText("hint", "A S D F G · 从左到右出拳　｜　空格 · 冲击波");
  updateCameraHud(tracked);
  draw(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
