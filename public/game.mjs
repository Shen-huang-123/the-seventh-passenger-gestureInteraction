import { createCombat, crawlerSurging, punch, punchTarget, shockwave, tick, MAX_ENERGY, WAVE_COUNT, LANE_COUNT } from "./combat.mjs";
import { GestureInput } from "./gestures.mjs";
import { ImpactFeedback } from "./impact.mjs";
import { drawStationMist, stationBackdrop, stationHorizon } from "./station.mjs";
import { drawMonsterSprite } from "./monsters.mjs";
import { FirstPersonHands } from "./hands.mjs";

const $ = id => document.getElementById(id);
const canvas = $("station");
const game = $("game");
const hud = document.querySelector(".hud");
const battleControls = document.querySelector(".battle-controls");
const score = $("score");
const storyLine = $("story-line");
const ctx = canvas.getContext("2d");
const preview = $("camera").parentElement;
const title = $("menu").querySelector("h1");
const gauges = document.querySelector(".gauges");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const impact = new ImpactFeedback(reducedMotion);
const firstPersonHands = new FirstPersonHands();
const initialBrief = $("brief").innerHTML;
const punchNames = { straight: "直拳", uppercut: "上勾拳", downcut: "下勾拳", leftHook: "左摆拳", rightHook: "右摆拳" };
const practiceCards = new Map([...document.querySelectorAll("[data-gesture]")].map(card => [card.dataset.gesture, card]));
const practiced = new Set();
let state = createCombat();
let mode = null;
let input = null;
let gesture = null;
let lastSample = -Infinity;
let lastFrame = performance.now();
let menuSize = "";
let attackUntil = 0;
let musicEnabled = true;
let dialogue = null;
const reflection = new Image();
reflection.src = "./assets/window-reflection.png";

const arrival = [
  ["场景", "车门缓缓分开。冷风从站台灌进来，湿漉漉的地面映着车厢里最后一盏红灯。"],
  ["我", "路线图上没有这一站。刚才车里……算上我，明明只有六个人。"],
  ["站台广播", "第七位乘客，请留在车内。"],
  ["我", "广播又喊了一遍。这一次，它念的是我的名字。"],
  ["场景", "你跨下车门。站台深处传来脚步声，一开始只有一双，随后越来越多。"],
];
const departure = [
  ["场景", "脚步声停了。站台上只剩滴水声。你转身看向列车，车门还开着。"],
  ["我", "车窗里那个人……穿的是我的衣服。"],
  ["场景", "你往后退了一步。玻璃里的人却贴得更近，抬手敲了三下。"],
  ["车内的声音", "这次别替我下车。"],
  ["场景", "车门合上，红灯灭了。你追到站台尽头，只看到一截通往地面的楼梯。"],
];

function showStory(scene, lines, exitLabel, onDone) {
  dialogue = { scene, lines, exitLabel, onDone, index: 0 };
  game.dataset.screen = "story";
  $("menu").hidden = true;
  $("story").hidden = false;
  updateStory();
  $("story-next").focus();
}

function updateStory() {
  const { scene, lines, exitLabel, index } = dialogue;
  const [speaker, line] = lines[index];
  setText("story-scene", scene);
  setText("story-count", `${index + 1} / ${lines.length}`);
  setText("story-speaker", speaker);
  const spoken = document.createElement("span");
  spoken.className = "story-spoken";
  spoken.textContent = line;
  const visible = document.createElement("span");
  visible.setAttribute("aria-hidden", "true");
  const characters = [...line];
  const interval = Math.min(42, 1500 / characters.length);
  for (const [position, character] of characters.entries()) {
    const glyph = document.createElement("span");
    glyph.className = "story-glyph";
    glyph.style.animationDelay = `${position * interval}ms`;
    glyph.textContent = character;
    visible.append(glyph);
  }
  storyLine.replaceChildren(spoken, visible);
  setText("story-next", index === lines.length - 1 ? exitLabel : "继续");
}

function closeStory() {
  const { onDone } = dialogue;
  dialogue = null;
  $("story").hidden = true;
  onDone();
}

function syncMusic() {
  if (musicEnabled && !document.hidden && (mode === "keyboard" || mode === "camera")) {
    score.volume = .52;
    score.play().catch(() => {});
  } else {
    score.pause();
  }
}

function setText(id, text) {
  const element = $(id);
  if (element.textContent !== text) element.textContent = text;
}

function markPracticeMove(kind) {
  if (practiced.has(kind)) return;
  practiced.add(kind);
  const card = practiceCards.get(kind);
  card.dataset.done = "true";
  card.querySelector(".gesture-state").textContent = "已识别";
  setText("practice-count", `${practiced.size} / ${practiceCards.size}`);
}

function strike(lane, kind) {
  const hit = punch(state, lane, kind);
  if (!hit) impact.play(240, 110, .075, .035, "triangle", ((lane ?? 2) - 2) * .29);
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
    firstPersonHands.reset();
    gesture = null;
    lastSample = -Infinity;
    practiced.clear();
    for (const card of practiceCards.values()) {
      delete card.dataset.done;
      card.querySelector(".gesture-state").textContent = "待识别";
    }
    setText("practice-count", `0 / ${practiceCards.size}`);
    $("fight").disabled = true;
    $("fight").textContent = "跳过练习，开始战斗";
  }
  $("menu").hidden = true;
  battleControls.hidden = false;
  $("practice").hidden = selected !== "practice";
  preview.hidden = selected === "keyboard";
  preview.classList.toggle("calibrating", selected === "practice");
  if (selected !== "practice") $("exit").focus();
  syncMusic();
}

function finish(message = "") {
  const result = state.result;
  mode = null;
  attackUntil = 0;
  game.dataset.screen = result ? "result" : "menu";
  hud.hidden = true;
  impact.clear();
  firstPersonHands.reset();
  syncMusic();
  score.currentTime = 0;
  input?.stop();
  input = null;
  preview.hidden = true;
  $("practice").hidden = true;
  battleControls.hidden = true;
  $("hint").textContent = "";
  $("menu").hidden = false;
  title.textContent = result === "won" ? "站台已清空" : result === "lost" ? "留在站台" : "第七位乘客";
  if (result) $("brief").textContent = `击倒 ${state.total} 只 · 最高 ${state.best} 连击`;
  else $("brief").innerHTML = initialBrief;
  $("status").textContent = message;
  $("start").focus();
}

async function openCamera() {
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
}

$("start").onclick = () => {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    openCamera();
    return;
  }
  showStory("序章 · 末班车停站", arrival, "开启摄像头", () => {
    game.dataset.screen = "menu";
    $("menu").hidden = false;
    openCamera();
  });
};
$("fight").onclick = () => begin("camera");
$("keyboard").onclick = () => {
  showStory("序章 · 末班车停站", arrival, "进入站台", () => {
    impact.unlock();
    begin("keyboard");
  });
};
$("story-next").onclick = () => {
  if (++dialogue.index === dialogue.lines.length) closeStory();
  else updateStory();
};
$("story-skip").onclick = closeStory;
$("exit").onclick = () => finish();
$("music").onclick = () => {
  musicEnabled = !musicEnabled;
  $("music").setAttribute("aria-pressed", String(musicEnabled));
  setText("music", musicEnabled ? "音乐开" : "音乐关");
  syncMusic();
};
document.addEventListener("visibilitychange", syncMusic);
window.addEventListener("pagehide", () => { input?.stop(); input = null; });
window.addEventListener("keydown", event => {
  if (dialogue && !event.repeat && event.code === "Escape") {
    event.preventDefault();
    dialogue = null;
    $("story").hidden = true;
    finish();
    return;
  }
  if (!mode || event.repeat) return;
  if (event.code === "Escape") finish();
  if (mode !== "keyboard") return;
  const lane = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG"].indexOf(event.code);
  if (lane !== -1) strike(lane);
  if (event.code === "Space" && event.target !== $("music")) {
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

function drawEnemy(enemy, x, y, size, height) {
  const crawler = enemy.type === "crawler";
  const brute = enemy.type === "brute";
  const rushing = crawlerSurging(enemy, state.elapsed);
  const sway = reducedMotion.matches ? 0 : Math.sin(state.elapsed * (rushing ? 28 : 15) + enemy.born * 6) * .09;
  const body = !enemy.flying ? brute ? "#282522" : "#132021" : enemy.flight < .065 ? "#fff1bc" : "#d48053";
  ctx.save();
  ctx.translate(x, y - (enemy.flying ? Math.sin(Math.min(enemy.flight * 6, Math.PI)) * height * .16 : 0));
  ctx.fillStyle = "#050a0bc0";
  ctx.beginPath();
  ctx.ellipse(0, 0, size * (crawler || brute ? .65 : .38), size * .10, 0, 0, Math.PI * 2);
  ctx.fill();
  if (enemy.flying && !reducedMotion.matches) ctx.rotate(enemy.flight * 8);
  if (drawMonsterSprite(ctx, enemy, size, state.elapsed, rushing, reducedMotion.matches)) {
    ctx.restore();
    return;
  }
  const shape = crawler
    ? [[-.71,0],[-.59,-.44],[-.44,-.54],[-.34,-.37],[-.15,-.58],[-.11,-.72],[.1,-.73],[.18,-.55],[.42,-.54],[.56,-.39],[.72+sway,0],[.5,0],[.35,-.29],[.16,-.22],[.03,-.46],[-.21,-.25],[-.42,-.31],[-.53,0]]
    : brute
      ? [[-.45,0],[-.37,-.56],[-.71,-.37],[-.70,-.82],[-.57,-1.00],[-.24,-1.11],[-.19,-1.29],[.18,-1.31],[.26,-1.12],[.60,-1.06],[.70,-.86],[.65,-.42],[.39,-.61],[.43+sway,0],[.12,0],[0,-.51],[-.11,0]]
      : [[-.24,0],[-.17,-.48],[-.36,-.37],[-.34,-.75],[-.19,-.91],[-.15,-1.13],[.10,-1.2],[.19,-1.12],[.18,-.86],[.36,-.68],[.39,-.32],[.17,-.53],[.27+sway,0],[.05,0],[0,-.32],[-.07,0]];
  const outline = shape.map(([px, py]) => [px * size, py * size]);
  polygon(body, outline);
  ctx.lineWidth = Math.max(.7, size * .016);
  ctx.strokeStyle = brute ? "#b4876b98" : "#86a29e82";
  ctx.stroke();

  const eyeY = size * (crawler ? -.61 : brute ? -1.2 : -1.07);
  const eyeSize = Math.max(1.25, size * (rushing ? .075 : .045));
  ctx.fillStyle = enemy.flying ? "#ffe5a8" : crawler ? rushing ? "#ffbb78" : "#ff9861" : brute ? "#ff5d4b" : "#e5d0a5";
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = rushing ? 9 : 4;
  ctx.fillRect(-size * .12, eyeY, eyeSize, Math.max(1, size * .021));
  ctx.fillRect(size * .055, eyeY, eyeSize, Math.max(1, size * .021));
  ctx.restore();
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
  if (game.dataset.screen === "story") {
    menuSize = "";
    if (dialogue.lines === departure && dialogue.index > 0 && reflection.naturalWidth) {
      // The lower portion of the source has a baked-in empty dialogue frame.
      const imageWidth = reflection.naturalWidth;
      const imageHeight = Math.floor(reflection.naturalHeight * .775);
      const scale = Math.max(w / imageWidth, h / imageHeight);
      const cropWidth = w / scale;
      const cropHeight = h / scale;
      ctx.drawImage(reflection, (imageWidth - cropWidth) * .78, (imageHeight - cropHeight) * .45,
        cropWidth, cropHeight, 0, 0, w, h);
    } else {
      ctx.drawImage(stationBackdrop(w, h, ratio), 0, 0, w, h);
    }
    return;
  }
  if (game.dataset.screen === "menu" || game.dataset.screen === "result") {
    const size = `${canvas.width} x ${canvas.height}`;
    if (menuSize !== size) drawMenuStation(w, h);
    menuSize = size;
    return;
  }
  menuSize = "";
  const center = w * .5;
  const horizon = h * stationHorizon();
  const scale = depth => 1 / (1 + Math.max(0, depth) * 5);
  const point = (lane, d) => [center + (lane - 2) * w * .135 * scale(d), horizon + (h * .94 - horizon) * scale(d)];
  const effects = impact.active(now);
  const [shakeX, shakeY] = impact.offset(effects, now);
  ctx.translate(shakeX, shakeY);
  ctx.drawImage(stationBackdrop(w, h, ratio), -12, -8, w + 24, h + 16);
  drawStationMist(ctx, w, h, state.elapsed, reducedMotion.matches);
  for (let lane = -.5; lane < LANE_COUNT; lane++) {
    const [x,y] = point(lane, 0);
    ctx.strokeStyle = "#a0b3a735";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(center, horizon);
    ctx.stroke();
  }

  const nearest = mode === "camera" && gesture?.hasFace ? punchTarget(state, null) : null;
  const lane = mode === "keyboard" ? state.aim : nearest?.lane;
  if (lane !== undefined) {
    const aimed = nearest ?? punchTarget(state, lane);
    polygon(aimed ? "#ffce8062" : "#ffce802e", [point(lane - .46, 0), point(lane - .46, .79), point(lane + .46, .79), point(lane + .46, 0)]);
  }
  for (const enemy of [...state.enemies].sort((a, b) => b.depth - a.depth)) {
    const [x,y] = point(enemy.lane, enemy.depth);
    const size = Math.min(h * .32, w * .16) * scale(enemy.depth);
    drawEnemy(enemy, x, y, size, h);
  }

  impact.draw(ctx, effects, now, (lane, depth) => [...point(lane, depth), Math.min(h * .32, w * .16) * scale(depth)], w, h);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (mode === "camera" || mode === "practice") firstPersonHands.draw(ctx, w, h, now);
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
    const complete = practiced.size === practiceCards.size;
    setText("practice-title", !tracked ? "先对准摄像头" : complete ? "手势就绪" : "试挥拳和张掌");
    setText("practice-note", !tracked ? "让脸进入取景框，留出双手挥拳的空间。"
      : gesture.handCount === 0 ? "把手移进取景框，画面会显示你的手。"
        : "前挥、上下勾、左右扫都能出拳。原地张开一只手可以试放冲击波。");
    setText("fight", complete ? "进入站台" : "跳过练习，开始战斗");
  } else {
    setText("hint", !tracked ? "追踪中断 · 战斗暂停，请回到取景框"
      : state.energy === MAX_ENERGY ? "能量已满 · 张开一只手释放冲击波"
        : "直拳打最近 · 左右摆拳打对应一侧");
  }
}

function frame(now) {
  const dt = Math.min(.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (input && !document.hidden) {
    try {
      const sample = input.sample(now, mode === "practice" || state.energy >= MAX_ENERGY, true);
      if (sample) {
        lastSample = now;
        gesture = sample;
        if (sample.frame) firstPersonHands.update(sample.frame, sample.hands, sample.faceSpan, now);
        if (sample.punches.length) {
          const names = [...new Set(sample.punches.map(({ kind }) => punchNames[kind]))];
          setText("attack-callout", names.join(" + "));
          attackUntil = now + 490;
        }
        if (mode === "practice") {
          if (sample.punches.length) {
            for (const { kind } of sample.punches) markPracticeMove(kind);
            impact.receive(sample.punches.map(punch => ({ ...punch, source: "punch", depth: .48 })), now);
          }
          if (sample.blast) {
            markPracticeMove("blast");
            setText("attack-callout", "张掌 · 冲击波");
            attackUntil = now + 490;
            impact.receive([{ source: "blast" }], now);
          }
        } else {
          let hit = false;
          // Resolve side punches first so a simultaneous straight can pick a different enemy.
          const isWide = ({ kind }) => kind !== "leftHook" && kind !== "rightHook";
          const ordered = [...sample.punches].sort((a, b) => Number(isWide(a)) - Number(isWide(b)));
          for (const { kind } of ordered) {
            if (strike(null, kind)) hit = true;
          }
          if (hit) state.feedback = "";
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
    if (state.result) {
      finish();
      if (state.result === "won") showStory("第一章 · 车窗倒影", departure, "查看结算", finish);
    }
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
