import { readCheckpoint, achievements, CAMPAIGN_DIFFICULTIES, createCombat, crawlerSurging, punch, punchTarget, shockwave, tick, trainDoorThreat, upcomingDoor, MAX_ENERGY, WAVE_COUNT, endings, resolveEnding, startInspection, dodge } from "./combat.mjs";
import { VerticalCalibration, PunchTracker, desktopCameras, GestureInput, RescueGesture, LeanTracker } from "./gestures.mjs";
import { STEP_RECOVERY } from "./combat.mjs";
import { ImpactFeedback, drawPressure, PRESSURE_MS, CHARGE_MS } from "./impact.mjs";
import { drawStationMist, stationBackdrop, stationHorizon } from "./station.mjs";
import { deathPose, drawMonsterSprite } from "./monsters.mjs";
import { FirstPersonHands } from "./hands.mjs";

const $ = id => document.getElementById(id);
const canvas = $("station");
const game = $("game");
const hud = document.querySelector(".hud");
const battleControls = document.querySelector(".battle-controls");
const storyLine = $("story-line");
const dialogueText = storyLine.parentElement;
const ctx = canvas.getContext("2d");
const preview = $("camera").parentElement;
const title = $("menu").querySelector("h1");
const gauges = document.querySelector(".gauges");
const systemMotion = matchMedia("(prefers-reduced-motion: reduce)");
const prefs = { camera: "", motion: false, voice: 100, effects: 100 };
let save = null, storageError = false;
const badges = new Set();
try {
  save = readCheckpoint(localStorage.getItem("passenger-run"));
  const settings = JSON.parse(localStorage.getItem("passenger-prefs") || "{}");
  if (typeof settings.camera === "string") prefs.camera = settings.camera;
  prefs.motion = settings.motion === true;
  for (const key of ["voice", "effects"]) {
    if (Number.isFinite(settings[key])) prefs[key] = Math.min(100, Math.max(0, settings[key]));
  }
  for (const key of JSON.parse(localStorage.getItem("passenger-badges") || "[]")) badges.add(key);
} catch { storageError = true; }
const reducedMotion = { get matches() { return prefs.motion || systemMotion.matches; } };
document.documentElement.classList.toggle("still", prefs.motion);
const touchLayout = matchMedia("(pointer: coarse), (max-width: 680px)");
const touchControls = $("touch-controls");
const punchKeys = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG"];
const laneGuide = $("lane-guide");
const touchBlast = $("touch-blast");
const impact = new ImpactFeedback(reducedMotion);
impact.effectsVolume = prefs.effects / 100;
const firstPersonHands = new FirstPersonHands();
const titleArt = $("title-art");
function showTitleArt() {
  titleArt.hidden = !titleArt.naturalWidth;
}
titleArt.onload = showTitleArt;
showTitleArt();

document.querySelectorAll(".controls button, dialog button:not(:disabled)").forEach(button => {
  button.addEventListener("pointermove", event => {
    if (event.pointerType === "mouse" && document.activeElement !== button) button.focus({ preventScroll: true });
  });
});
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
let attackUntil = 0;
let musicEnabled = true;
let dialogue = null;
let stageCue = null;
let announcedWave = 0;
const stageTactics = [
  "泛红时出拳截击，或等它扑来再侧闪反击。",
  "爬行者会横扑换道，等它落地再打。",
  "听钟辨门。肩上带两道红痕的重影要连打两拳。",
  "重影贴近车门时会中断撤离，优先打退它。",
];

const waveClues = [
  ["车窗里有人在敲玻璃。", "广播里传出了你的声音。"],
  ["长椅上亮起一点白光。", "铃声刚响一声就断了。"],
  ["水里倒映着一排车窗。", "铁门后传来关门提示音。"],
  ["同伴：两个人了。别往后退！", "同伴：还差那个抱头盔的！"],
];

function showStageCue(title, detail, duration, holdsCombat = false) {
  stageCue = { remaining: duration, holdsCombat };
  $("stage-cue").classList.remove("echo");
  setText("stage-cue-title", title);
  setText("stage-cue-detail", detail);
  $("stage-cue").hidden = false;
}
let selectedChapter = null;
let selectedEndless = false;
let campaignDifficulty = "standard";
const difficultyMenu = $("difficulty-menu");
let startAfterDifficulty = null;
difficultyMenu.addEventListener("close", () => {
  const start = startAfterDifficulty;
  startAfterDifficulty = null;
  if (!["story", "standard", "nightmare"].includes(difficultyMenu.returnValue)) return;
  campaignDifficulty = difficultyMenu.returnValue;
  impact.unlock();
  start?.();
});

function chooseDifficulty(start) {
  if (selectedEndless) {
    start();
    return;
  }
  difficultyMenu.returnValue = "";
  $("replace-note").hidden = !save;
  startAfterDifficulty = start;
  difficultyMenu.showModal();
}
const clearedChapters = new Set();
const discovered = new Set();
try {
  const ids = JSON.parse(localStorage.getItem("seventh-endings") ?? "[]");
  if (Array.isArray(ids)) for (const id of ids) if (Object.hasOwn(endings, id)) discovered.add(id);
} catch {}
try {
  const saved = JSON.parse(localStorage.getItem("seventh-passenger-cleared") ?? "[]");
  if (Array.isArray(saved)) for (const level of saved) if (Number.isInteger(level) && level >= 0 && level < 4) clearedChapters.add(level);
} catch {}
let rescue = null;
let calibration = null;
const calibrationMoves = ["uppercut", "downcut", "leftHook", "rightHook"];
let doorThreat = false;
let retryMode = null;
let chapterEntry = null;
let lean = new LeanTracker();
let reachBlend = 0;
let exitLightAt = null;
let nextAmbience = 0;
let palmShot = null;

function launchPalmShot(hand, now) {
  if (state.energy < MAX_ENERGY || palmShot?.state === state) return;
  if (state.boss) {
    shockwave(state, hand ? firstPersonHands.palmPosition(hand.label) : undefined);
    return;
  }
  if (state.echo) {
    shockwave(state);
    return;
  }
  if (reducedMotion.matches) {
    shockwave(state);
    return;
  }
  const palm = hand ? firstPersonHands.palmPosition(hand.label) ?? hand : { x: .5, y: .72 };
  palmShot = { state, start: now, x: .09 + palm.x * .82, y: .39 + palm.y * .63 };
  impact.inhale((palm.x - .5) * 1.2);
}

let announcedDoor = null;
const doorNames = ["左侧铁门", "中央拱门", "右侧维修门"];
function artwork(filename) {
  const image = new Image();
  image.src = "./assets/" + filename;
  return image;
}

// 每句单独配图，第三项为空时使用章节原画。
function storyFrame(imageId, focus = .5) {
  return { imageId, focus };
}

const storyImages = new Map();
const whiteShirt = artwork("story-23.jpg");
const inspector = artwork("inspector.png");
const guardArt = artwork("guard.png");
function storyImage(imageId) {
  if (imageId === 23) return whiteShirt;
  const image = storyImages.get(imageId) ?? artwork("story-" + imageId + ".jpg");
  storyImages.delete(imageId);
  storyImages.set(imageId, image);
  if (storyImages.size > 3) storyImages.delete(storyImages.keys().next().value);
  return image;
}

const wakeShot = storyFrame(14);
const raincoatShot = storyFrame(18);
const knockShot = storyFrame(29);
const replyShot = storyFrame(30);
const countShot = storyFrame(60);
const push = storyFrame(12);

const arrival = [
  ["场景", "23:47，末班车在隧道里停了。你醒来的时候，手机还贴在耳朵上。", wakeShot],
  ["妈 · 语音留言", "快到站了，给我响一声啊，我好把面下锅。早了，该坨了。", storyFrame(15)],
  ["我", "我按了回拨，没信号。车窗里映着六张脸。算上我……六个。", storyFrame(17)],
  ["场景", "灯灭了。对面的空座上，水一滴一滴落在地板上。灯再亮时，那里坐着个穿黑雨衣的男人。", raincoatShot],
  ["黑雨衣", "你还记得咱俩说好的吗？隔着门敲三下，是问你在不在。", storyFrame(16, .35)],
  ["我", "回两下。", storyFrame(19, .72)],
  ["我", "话一出口，我自己都愣了。我在哪儿见过他？", storyFrame(20)],
  ["场景", "车门分开了。线路图上，本站和下一站之间多亮了一盏小红灯，底下没有站名。", storyFrame(21), null, "evidence"],
  ["站台广播", "本次列车载客七人。第七位乘客，请留在车内。", storyFrame(22)],
  ["场景", "广播念出了你的名字。你刚要应声，门外先有人答了声“到”。白衬衫弯腰探进车厢。刚才那是你的声音。", storyFrame(23)],
  ["黑雨衣", "等一下！别下去——", storyFrame(24, .34)],
  ["我", "我把他往身后一拽，跨下了车。手机掉在座位上，还亮着。", storyFrame(25, .32)],
];

const departure = [
  ["场景", "脚步声停了。你回过头，车窗里有个人也刚刚放下拳头。", null],
  ["我", "我往左走了一步，他还站在原地。", storyFrame(26, .74)],
  ["场景", "他穿着你的衣服，额头抵着玻璃。身后，五个人挤在车厢另一头。窗上方的计数器跳到“7”。", storyFrame(27)],
  ["我", "我抬起右手，他却用两只手死死拽着什么。", storyFrame(28)],
  ["场景", "一截黑色的袖子从他手里滑出去。他扑到窗前，急急地敲了三下。", knockShot, 3, "window"],
  ["场景", "你在玻璃上回了两下。手还贴在窗上，右边那扇窗也响了两下。轻重、间隔，分毫不差。", replyShot, "echo"],
  ["黑雨衣", "听得见了？谢天谢地。上回我敲到手都破了。", storyFrame(31)],
  ["我", "你在哪儿？窗户里这个人是谁？", storyFrame(32)],
  ["黑雨衣", "你先别看他。听我说，这次别替我下车。", storyFrame(33)],
  ["场景", "车窗里的人也在说话。隔着玻璃，你认出了自己的口型。", storyFrame(34)],
  ["我", "走！别回来！", storyFrame(35)],
  ["场景", "列车开走了。你踏上楼梯，身后多了一串脚步声。你抬起脚，悬着没落地。身后那一步也迟迟没落下。", storyFrame(36)],
];

const reflection = { still: artwork("window-reflection.png"), cropHeight: .775, focus: .78 };
const opening = { still: artwork("arrival.jpg"), focus: .5 };
const threshold = { still: artwork("guard.jpg"), focus: .76 };
const evacuation = { still: artwork("evacuation.jpg"), focus: .62 };
const ending = { still: artwork("ending.jpg"), focus: .5 };
const ticket = { still: artwork("ticket.jpg"), focus: .55 };
const noodleShot = storyFrame(69);
const people = artwork("people.png");

const chapters = [
  { name: "末班地铁", scene: "第一章 · 车窗倒影", lines: departure,
    ...reflection },
  { name: "雨夜广场", scene: "第二章 · 有人折返", map: artwork("rain-plaza.jpg"),
    still: artwork("phone-recording.jpg"), focus: .79, horizon: .54,
    origins: [.16, .23, .5, .75, .89], lines: [
      ["场景", "喷泉停了。你循着铃声找过去。长椅上，一部手机斜靠着扶手，镜头正对地铁口。", null],
      ["我", "我的手机？我明明把它落在车上了。", storyFrame(37)],
      ["场景", "屏幕上有十几段录像，全都拍于今晚 23:47。最短的八秒，最长的四十一分钟。", storyFrame(38)],
      ["我", "我点开最长的那段。镜头颠得厉害，拍到半截湿袖子。有人拿着我的手机往楼上跑。", storyFrame(39)],
      ["场景", "穿风衣的女人扶着老人，后面是两个学生，还有个抱着头盔的外卖员。五个。", storyFrame(40)],
      ["场景", "第六个是黑雨衣。他把手机靠在长椅上，低头数了一遍台阶上的人。", storyFrame(41, .43)],
      ["风衣女人 · 录像", "小伙子，车门口那个呢？他说他马上就来。", storyFrame(42)],
      ["场景", "你往后拖了三十七分钟。他还在等。地铁口那件白衬衫近了些。你往回拖了一点，它又近了一步。", storyFrame(43)],
      ["黑雨衣 · 录像", "你这“马上”……可够久的。", storyFrame(44)],
      ["场景", "他用拇指压着开线的袖口，蹲到镜头前。", storyFrame(45)],
      ["黑雨衣 · 录像", "手机我给你搁这儿了。你要是能走到这儿，就去钟楼。听钟。哪边先响，就看哪扇门。", storyFrame(46, .35)],
      ["黑雨衣 · 录像", "还有，你妈来过电话。我没敢接。", storyFrame(47)],
      ["场景", "他转身跑下台阶。画面一黑，传来列车到站声。紧接着，是你刚睡醒时那声哈欠。", storyFrame(48)],
      ["我", "我又点开最短的那段。这次他连台阶都没上。", storyFrame(49)],
      ["黑雨衣 · 录像", "不等了，直接回去接你。", storyFrame(50)],
      ["场景", "钟楼响了。你按下暂停，雨滴悬在半空。只有白衬衫还在走。它贴近镜头，朝你身后看了一眼。", storyFrame(51)],
    ] },
  { name: "沉没钟楼", scene: "第三章 · 门缝里的手", map: artwork("clock-hall.jpg"),
    still: artwork("gate-hand.jpg"), focus: .65, horizon: .62,
    origins: [.14, .18, .5, .82, .86], lines: [
      ["场景", "左边铁门后响了三下。你还没抬手，右边的维修门就替你回了两下。", storyFrame(52, .76), "impostor", "gate"],
      ["场景", "你用车票在左门上敲了两下，把缺角伸进门缝。那人立刻把袖口递了过来。", null, "ironReply"],
      ["门后的人", "这回挺快。上回我在水里站得两条腿都麻了。", storyFrame(53, .68)],
      ["我", "先别动。你袖子上那块白的……", storyFrame(54)],
      ["场景", "两扇门后同时响起他的声音。你摸出缺角的车票，往左边那只手的袖缝上一贴。断开的红线接上了。", ticket],
      ["门后的人", "上次，你拿票边在我袖口划了道口子。你说，下回要是又忘了我的脸，就认这个。", storyFrame(55)],
      ["我", "我想起来了。第一次停车，是他先站起来的。", storyFrame(56)],
      ["黑雨衣 · 回忆", "它们跟着声音走。我下去把它们引开。等人都出来，你就敲窗。", storyFrame(57)],
      ["我", "我看见他扶着椅背，左腿一直在抖。我把他按回座位，自己下去了。", storyFrame(58)],
      ["场景", "你一路敲着车窗，把那些东西引到车尾。六个人跑上了楼梯。你退进最后一节车厢，门关了。", storyFrame(59)],
      ["我", "隔着玻璃，我数了三遍。六个都出去了，我还挺高兴。", countShot],
      ["门后的人", "我也数了三遍。少一个。", storyFrame(61, .62)],
      ["我", "六个下了车，第七个还在车里……我数来数去，偏偏漏了我自己。", storyFrame(62)],
      ["我", "所以，你又下来了？", storyFrame(63)],
      ["门后的人", "嗯。我一脚踏回车里，灯就灭了。再睁眼，你又坐在我对面，听你妈那条留言。", storyFrame(64)],
      ["门后的人", "后来，我试过等你，试过跑快点。每次回来找你，车就重新进站。只有我还记得。", storyFrame(65)],
      ["我", "那，你有一次……试过不回来吗？", storyFrame(66)],
      ["场景", "右边立刻答了声“没有”。左边那只手却慢慢攥紧了你的袖口。过了很久，他才开口。", storyFrame(67)],
      ["门后的人", "试过。走到地面上了。", storyFrame(68)],
      ["门后的人", "有家面馆还开着。老板问我：“几位？”", noodleShot],
      ["门后的人", "我说：“两位。”", storyFrame(70, .31)],
      ["场景", "他猛地把你拽进门。白衬衫的指尖擦过你的后颈。门一合，你们又站在末班车里。座位上，手机还亮着。", storyFrame(71, .72)],
    ] },

  { name: "最后一班车", scene: "终章 · 两个人一起下车",
    map: threshold.still, horizon: .48, still: artwork("companion.png"), focus: .52,
    lines: [
      ["场景", "第五个人跨过黄线。车门响了第一声短鸣。车尾有人用你的声音催他快走。你习惯性地往后退了一步。", storyFrame(77), "warning"],
      ["同伴", "又想退到车尾去？", storyFrame(78)],
      ["场景", "第二声短鸣。门夹住他的肩膀。他还朝你伸着手。袖口那一角车票，正一点点往下滑。", storyFrame(79, .76), "warning"],
      ["我", "车窗里那次……我以为是我没拉住你。", storyFrame(80)],
      ["同伴", "你是故意松手的。松手之前，你还把我往外推了一把。", push],
      ["站台广播", "第七位乘客，请留在车内。", storyFrame(81)],
      ["我", "以前每一次，我都在等第六个人先出去。", storyFrame(13)],
      ["同伴", "这次别替我下车。把手给我。", null, null, "exit"],
    ] },
];

const decisions = {
  evidence: [["photo", "拍下没有站名的红灯"], ["record", "打开录音，听广播"]],
  window: [["answer", "回敲两下，告诉他你在"], ["listen", "把耳朵贴上玻璃，先不出声"]],
  gate: [["ticket", "拿车票试探左门的人"], ["decoy", "往右门扔石子，引开它"]],
  exit: [["together", "握住他的手，一起下车"], ["stay", "把他推出去，自己留下"]],
};
const choiceButtons = [...$("story-choices").querySelectorAll("button")];

function chooseStory(index) {
  if (!dialogue || dialogue.fading || !dialogue.decision) return;
  const key = dialogue.decision;
  const [value] = decisions[key][index];
  dialogue.choice = { key, value };
  dialogue.decision = null;
  const next = dialogue.index + 1;
  if (key === "evidence") {
    dialogue.lines[next + 1] = ["场景", value === "photo"
      ? "快门响了。照片里，白衬衫站在你背后。你猛地回头。门外有人用你的声音答了声“到”。"
      : "录音里有人用你的声音答了声“到”。一秒后，广播才念出你的名字。门外的白衬衫慢慢弯下腰。", arrival[next + 1][2]];
  } else if (key === "window") {
    dialogue.lines[next] = value === "answer"
      ? departure[next]
      : ["场景", "你屏住呼吸。右边的车窗却替你回了两下。玻璃里传来指甲挠动的声音，追着那两声去了。", replyShot, "alone"];
  } else if (key === "gate") {
    dialogue.lines[next] = value === "ticket"
      ? chapters[2].lines[next]
      : ["场景", state.route.evidence === "record"
        ? "你按下录音键。石子在右门弹了两下，水里的脚步声追了过去。你拉开左门，一只手抵住了门板。"
        : "石子在右门上弹了两下。水里一片脚步声追过去。你趁机拉开左门，一只手猛地抵住门板。", null, "decoy"];
  }
  advanceStory();
}

choiceButtons.forEach((button, index) => { button.onclick = () => chooseStory(index); });

function showStory(scene, lines, exitLabel, onDone, chapter = null) {
  dialogue = { scene, lines: lines.slice(), exitLabel, onDone, chapter, index: 0, cue: 0, fading: false };
  if (chapter === chapters[1] && state.route.evidence) {
    const clue = state.route.evidence === "photo"
      ? "你翻到那张红灯的照片，放大了玻璃上的倒影。黑雨衣正举着一角车票，拼命往自己的袖口上指。"
      : "你戴上耳机，把录音拉到最前面。广播还没响，右声道就传来两下敲击。那东西早就知道该怎么答。";
    dialogue.lines.splice(2, 0, ["场景", clue, null, state.route.evidence === "record" ? "alone" : null]);
  }
  if (chapter === chapters[2] && state.route.window === "listen") {
    dialogue.lines[0] = ["场景", "左门敲了三下，右门抢着回了两下。你认得这个间隔。那晚你明明没敲，车窗却也是这么回答的。", lines[0][2], "impostor", "gate"];
  }
  if (chapter === evacuation) {
    const { evidence, window, gate } = state.route;
    if (evidence === "photo" && gate === "ticket") {
      const detail = window === "listen"
        ? "你没有回敲。照片里，玻璃上那只等着回应的手还没放下。你把拼好的车票贴在它掌心，背面浮出了字。"
        : "你把拼好的车票递给他。照片里，你们交换了位置。刚才回敲的那只手，袖口正往下滴水。";
      if (window) dialogue.lines.splice(1, 0, ["场景", detail, ticket]);
    } else if (evidence === "record" && gate === "decoy" && window) {
      const detail = window === "listen"
        ? "你把石子弹在铁门上的声音倒回去。每重放一次，车尾那排脑袋就齐刷刷地朝手机转一次。"
        : "录音快结束时，多了一段你回敲的暗号。紧接着，你听见妈妈在厨房里拧开了水龙头。";
      dialogue.lines.splice(1, 0, ["场景", detail, wakeShot]);
    }
  }
  game.dataset.screen = "story";
  $("menu").hidden = true;
  $("story").hidden = false;
  updateStory();
  $("story-next").focus();
}

function playStoryCue(current, sound) {
  const cue = ++current.cue;
  function after(ms, play) {
    setTimeout(() => {
      if (dialogue === current && current.cue === cue && !current.fading && !document.hidden) play();
    }, ms);
  }
  function knock(material, beats, delay, pan) {
    beats.forEach((beat, i) => {
      after(delay + beat, () => {
        current.pulse = { at: performance.now(), pan };
        impact.knock(material, i, pan);
      });
    });
  }
  const reply = [0, 218];
  // 右侧始终是模仿者。最后回到手背上的暗号时，声音重新居中。
  switch (sound) {
    case "echo": knock("glass", reply, 220, 0); knock("glass", reply, 1180, .78); break;
    case "impostor": knock("iron", [0, 192, 452], 180, -.78); knock("iron", reply, 960, .78); break;
    case "ironReply": knock("iron", [0, 155], 240, -.78); break;
    case "decoy": knock("iron", [0, 118], 240, .78); break;
    case "exchange": knock("glass", [0, 148, 342], 220, 0); knock("glass", reply, 940, 0); break;
    case "alone": knock("glass", reply, 1000, .78); break;
    case "handAsk": knock("hand", [0, 254, 583], 520, 0); break;
    case "handReply": knock("hand", [0, 292], 370, 0); break;
    case "warning":
      after(120, () => {
        current.pulse = { at: performance.now(), warning: true };
        impact.play(880, 880, .22, .075, "sine");
      });
      break;
    case 3: knock("glass", [0, 148, 342], 320, 0); break;
  }
}

const cases = {
  28: ["车窗倒影", "你摊开了手。找出倒影里攥着的东西。", "点画面定位，或用方向键移动准星。"],
  38: ["手机录像", "他在哪一帧把开线的袖口递到了镜头前？", "拖动时间轴或播放关键帧，找到线头后定格。"],
  52: ["沉没钟楼", "谁在问你还在不在？", "逐扇门听。三下是问，两下是答。选中后再确认。"],
};
const frames = [39, 40, 41, 43, 44, 45, 48];
const stamps = ["00:00", "00:26", "01:08", "38:08", "39:20", "40:12", "41:00"];

function investigate(id, imageFor, impact, done) {
  if (!cases[id]) return false;
  const panel = $("investigation"), view = $("case-view"), image = $("case-image");
  const cursor = $("case-reticle"), note = $("case-note"), counter = $("case-count");
  const check = $("case-check"), time = $("case-time"), play = $("case-play"), zoom = $("case-zoom");
  const doors = [...panel.querySelectorAll("[data-door]")];
  const [title, question, hint] = cases[id];
  let x = .5, y = .5, door = -1, solved = false, playing, zoomed = false;
  const timers = [];
  function stop() {
    clearInterval(playing);
    playing = null;
    play.textContent = "播放";
    for (const timer of timers) clearTimeout(timer);
    timers.length = 0;
  }
  function leave() {
    stop();
    panel.close();
    image.removeAttribute("src");
    done(solved);
  }
  function aim(a, b) {
    x = Math.max(0, Math.min(1, a));
    y = Math.max(0, Math.min(1, b));
    cursor.style.left = x * 100 + "%";
    cursor.style.top = y * 100 + "%";
  }
  function frame() {
    const i = Number(time.value);
    image.src = imageFor(frames[i]).src;
    image.style.transform = zoomed ? "scale(1.7)" : "";
    zoom.textContent = zoomed ? "还原" : "放大";
    counter.textContent = stamps[i] + " / 41:00";
    time.setAttribute("aria-valuetext", stamps[i]);
    note.textContent = hint;
  }
  function listen(index) {
    stop();
    door = index;
    doors.forEach((button, i) => button.setAttribute("aria-pressed", String(i === door)));
    const beats = [[0, 192, 452], [], [0, 218]][door];
    counter.textContent = doors[door].textContent;
    note.textContent = beats.length ? "静听……" : "只有水声，听不见敲击。";
    if (!beats.length) impact.crack(.21, .045, 0, 450);
    beats.forEach((ms, i) => timers.push(setTimeout(() => {
      if (!panel.open || document.hidden) return;
      impact.knock("iron", i, (door - 1) * .78);
      note.textContent = "咚　".repeat(i + 1);
    }, ms + 80)));
  }
  $("case-tag").textContent = title + "　/　现场调查";
  $("case-question").textContent = question;
  note.textContent = hint;
  check.textContent = id === 52 ? "确认这扇门" : id === 38 ? "定格取证" : "检查这里";
  $("case-skip").hidden = false;
  $("case-timeline").hidden = id !== 38;
  $("case-doors").hidden = id !== 52;
  cursor.hidden = id !== 28;
  view.tabIndex = id === 28 ? 0 : -1;
  image.style.transform = "";
  image.alt = title;
  counter.textContent = id === 28 ? "23:47" : "三扇门";
  if (id === 38) {
    time.value = "0";
    frame();
  } else image.src = imageFor(id).src;
  aim(.5, .5);
  view.onclick = event => {
    if (id !== 28 || solved) return;
    const box = view.getBoundingClientRect();
    aim((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  };
  time.oninput = () => { stop(); frame(); };
  play.onclick = () => {
    if (playing) return stop();
    if (time.value === time.max) { time.value = "0"; frame(); }
    play.textContent = "暂停";
    playing = setInterval(() => {
      if (document.hidden) return;
      time.stepUp();
      frame();
      if (time.value === time.max) stop();
    }, 1150);
  };
  zoom.onclick = () => { stop(); zoomed = !zoomed; frame(); };
  doors.forEach((button, index) => {
    button.setAttribute("aria-pressed", "false");
    button.onclick = () => listen(index);
  });
  check.onclick = () => {
    if (solved) return leave();
    stop();
    const correct = id === 28 ? x >= .615 && y >= .29 && y <= .76
      : id === 38 ? time.value === "5" : door === 0;
    if (!correct) {
      note.textContent = id === 28 ? "顺着玻璃里那人的手腕，看他手里那块黑布。"
        : id === 38 ? "再找找。镜头贴得很近，能看见袖口的缝线。"
        : door < 0 ? "先选一扇门听听。" : "这是回声或水声。找出先敲三下的人。";
      return;
    }
    solved = true;
    $("case-timeline").hidden = $("case-doors").hidden = $("case-skip").hidden = true;
    counter.textContent = "已取证";
    note.textContent = (id === 28 ? "他攥着黑雨衣。玻璃里重演的是另一次停车。"
      : id === 38 ? "袖口被划开了。下次见到他，记得检查这里。"
      : "左门先敲三下。右门的东西只会抢答。") + " 下一关遭遇白衬衫，可抵消一次误攻。";
    check.textContent = "继续";
    check.focus();
  };
  $("case-skip").onclick = leave;
  panel.oncancel = event => { event.preventDefault(); leave(); };
  panel.onkeydown = event => {
    if (event.key === "Escape") return;
    if (event.code === "Enter" && event.target.tagName !== "BUTTON") {
      event.preventDefault();
      if (!event.repeat) check.click();
    } else if (event.key.startsWith("Arrow") && id === 28 && !solved) {
      event.preventDefault();
      aim(x + .05 * ((event.key === "ArrowRight") - (event.key === "ArrowLeft")),
        y + .05 * ((event.key === "ArrowDown") - (event.key === "ArrowUp")));
    } else if (id === 52 && !solved && /^[123]$/.test(event.key) && !event.repeat) {
      listen(Number(event.key) - 1);
      check.focus();
    }
  };
  panel.showModal();
  (id === 28 ? view : id === 38 ? time : doors[0]).focus();
  return true;
}

function updateStory() {
  const { scene, lines, exitLabel, index } = dialogue;
  const [speaker, line, shot, sound, decision] = lines[index];
  const current = dialogue;
  const id = shot?.imageId;
  if (id && current.investigated !== id && investigate(id, storyImage, impact, solved => {
    if (dialogue !== current) return;
    current.investigated = id;
    if (solved) state.clues.push(state.level + 1);
    updateStory();
    (dialogue.decision ? choiceButtons[0] : $("story-next")).focus({ preventScroll: true });
  })) {
    soundtrack?.silence();
    current.cue++;
    syncMusic();
    return;
  }
  dialogue.decision = decision;
  if (decision) {
    dialogue.choice = null;
    choiceButtons.forEach((button, i) => {
      button.querySelector("span").textContent = decisions[decision][i][1];
    });
  }
  $("story-choices").hidden = !decision;
  $("story-next").hidden = Boolean(decision);
  if (!decision && (choiceButtons.includes(document.activeElement) || document.activeElement === document.body)) {
    $("story-next").focus({ preventScroll: true });
  }
  dialogue.pulse = null;
  dialogue.shot = shot?.imageId ? { ...shot, still: storyImage(shot.imageId) } : shot ?? dialogue.chapter;
  const next = lines[index + 1]?.[2];
  if (next?.imageId && next.imageId !== shot?.imageId) storyImage(next.imageId);
  if (index === 0 && document.activeElement === $("story-back")) $("story-next").focus();
  $("story-back").disabled = index === 0;
  syncMusic();
  speakStory();
  playStoryCue(current, sound);
  setText("story-scene", scene);
  setText("story-count", `${index + 1} / ${lines.length}`);
  $("story-track").style.setProperty("--read", (index + 1) / lines.length * 100 + "%");
  setText("story-speaker", speaker);
  const spoken = document.createElement("span");
  spoken.className = "story-spoken";
  spoken.textContent = line;
  const visible = document.createElement("span");
  visible.setAttribute("aria-hidden", "true");
  // 成对标点和时刻整体出现，避免逐字显示时被拆开。
  const characters = line.match(/……|——|\d{2}:\d{2}|./gu);
  const interval = Math.min(42, 1500 / characters.length);
  for (const [position, character] of characters.entries()) {
    const glyph = document.createElement("span");
    glyph.className = "story-glyph";
    if (character.length > 1) glyph.style.whiteSpace = "nowrap";
    glyph.style.animationDelay = `${position * interval}ms`;
    glyph.textContent = character;
    visible.append(glyph);
  }
  storyLine.replaceChildren(spoken, visible);
  setText("story-next-label", index === lines.length - 1 ? exitLabel : "继续");
}

function closeStory() {
  soundtrack?.silence();
  const { onDone, choice } = dialogue;
  if (choice) state.route[choice.key] = choice.value;
  dialogue = null;
  $("story").hidden = true;
  onDone();
}

async function advanceStory(step = 1) {
  const current = dialogue;
  if (!current || current.fading || current.index + step < 0 || (step > 0 && current.decision)) return;
  impact.button(step < 0 ? "back" : "page");
  current.fading = true;
  const last = current.index + step === current.lines.length;
  const fadeMs = last ? 200 : 140;
  soundtrack?.silence(step > 0 && !reducedMotion.matches ? fadeMs / 1000 : 0);
  if (!reducedMotion.matches) {
    const target = last ? $("story") : dialogueText;
    const fade = target.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: fadeMs, easing: "ease-in"
    });
    await fade.finished;
    if (dialogue !== current) return;
  }
  if (last) {
    closeStory();
    return;
  }
  current.index += step;
  current.fading = false;
  updateStory();
  if (!reducedMotion.matches) {
    dialogueText.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
  }
}

let soundModule;
let soundtrack;
let voiceEnabled = true;
try {
  musicEnabled = localStorage.getItem("seventh-music") !== "off";
  voiceEnabled = localStorage.getItem("seventh-voice") !== "off";
} catch {}

function syncMusic() {
  if (document.hidden || pauseMenu.open || interruptedMode !== null || scare) impact.stopFalls();
  if (!soundModule || !impact.sound) return;
  soundtrack ??= new soundModule.Soundtrack(impact.sound);
  soundtrack.voiceOutput.gain.value = prefs.voice / 100;
  const screen = game.dataset.screen;
  const paused = document.hidden || pauseMenu.open || interruptedMode !== null;
  const chapter = dialogue?.chapter;
  const story = chapter === ending ? "dawn" : chapter === evacuation ? "reach"
    : soundModule.stories[chapters.indexOf(chapter)] ?? "glass";
  const track = screen === "platform" && exploration?.pursuit ? "rails"
    : soundModule.scoreFor(screen, state.level, state.result, story);
  if (paused || scare || !voiceEnabled || !["fight", "story"].includes(screen)) soundtrack.silence();
  soundtrack.play(musicEnabled && !scare ? track : null, Number(musicVolume.value) / 100, paused);
}

function speakStory() {
  if (!dialogue || dialogue.fading || !voiceEnabled || document.hidden || $("investigation").open) return;
  const { lines, index } = dialogue;
  const [speaker, line] = lines[index];
  let position;
  if (speaker === "门后的人") position = "door";
  else if (speaker === "黑雨衣" && dialogue.chapter?.lines === departure) position = "glass";
  else if (speaker === "同伴") position = "near";
  soundtrack?.say(speaker, line, lines[index + 1], { position });
}

function unlockAudio() {
  if (impact.sound?.state === "running" && soundtrack) return;
  impact.unlock();
  syncMusic();
}
for (const event of ["pointerdown", "keydown", "click"]) {
  document.addEventListener(event, unlockAudio, { capture: true });
}
// 鼠标、触屏、键盘确认共用 click，翻页与战斗动作由各自的处理函数发声。
document.addEventListener("pointermove", event => {
  if (event.pointerType !== "mouse" || event.buttons || !(event.movementX || event.movementY)) return;
  const item = event.target.closest(".controls button:enabled, #difficulty-list button:enabled, #chapter-list button:enabled");
  if (item && item !== document.activeElement) item.focus({ preventScroll: true });
});
document.addEventListener("click", event => {
  const control = event.target.closest("button, summary");
  if (!control || control.matches(":disabled, [aria-disabled=true], #story-next, #story-back, #rescue-grab")
      || touchControls.contains(control)) return;
  if (control.matches('[value="cancel"], #exit, #loss-home, #camera-leave, #pause-exit, #story-skip')) {
    impact.button("back");
  } else if (control.matches("[aria-pressed], summary")) {
    impact.button("move");
  } else {
    impact.button();
  }
}, true);
for (const dialog of document.querySelectorAll("dialog:not(#camera-recovery)")) {
  dialog.addEventListener("cancel", () => impact.button("back"));
}
// 旧版启动器未提供音频模块时仍可进入游戏。
import("./audio.mjs").then(module => {
  soundModule = module;
  syncMusic();
  speakStory();
}).catch(() => setText("status", "音频未加载，请重启游戏服务后刷新。"));
function setText(id, text) {
  const element = $(id);
  if (element.textContent !== text) element.textContent = text;
}

function updateManualLabel() {
  setText("manual-mode-label", touchLayout.matches ? "触屏模式" : "键盘模式");
  setText("keyboard-mode-note", touchLayout.matches ? "点怪物或按键出拳" : "鼠标点击 / A S D F G");
}
updateManualLabel();
touchLayout.addEventListener("change", updateManualLabel);

function markPracticeMove(kind) {
  if (practiced.has(kind)) return;
  practiced.add(kind);
  const card = practiceCards.get(kind);
  card.dataset.done = "true";
  card.querySelector(".gesture-state").textContent = "已识别";
  setText("practice-count", `${practiced.size} / ${practiceCards.size}`);
}

function strike(lane, kind, point, aimed) {
  if (state.echo) return punch(state, lane, kind);
  const target = aimed === undefined ? punchTarget(state, lane, kind) : aimed;
  const spot = point ?? hitAreas.find(area => area.enemy === target);
  const hit = punch(state, lane, kind, aimed);
  if (mode === "keyboard" && (!state.boss || hit)) {
    const x = spot?.x ?? canvas.clientWidth * (.5 + (lane - 2) * .16);
    const y = spot?.y ?? canvas.clientHeight * .48;
    const side = Math.abs(x / canvas.clientWidth - .5) < .09 ? -(state.swing?.side ?? -1) : x < canvas.clientWidth / 2 ? -1 : 1;
    state.swing = { x, y, side, start: performance.now(), hit };
    const effect = state.impacts.at(-1);
    if (hit && spot && effect?.source === "punch") effect.contactPoint = { x, y };
  }
  if (!hit) impact.crack(.14, .14, ((lane ?? 2) - 2) * .29, 510);
  return hit;
}

function prepareInspector() {
  state.boss.entryHealth = state.health;
  lean = new LeanTracker();
  chapterEntry = { ...chapterEntry, checkpoint: true, energy: state.energy, total: state.total, best: state.best };
  saveJourney();
  setText("retry-level", "重试检票员");
  stageCue = null;
  $("stage-cue").hidden = true;
  announcedWave = state.wave;
  palmShot = null;
}

const dodgeButtons = [...$("inspection").querySelectorAll("button")];
for (const button of dodgeButtons) {
  button.onclick = () => {
    if (mode && !pauseMenu.open) dodge(state, Number(button.dataset.dodge));
  };
}

function updateInspector() {
  const boss = state.boss;
  const hidden = !boss || !mode || game.dataset.screen !== "fight";
  if ($("inspection").hidden !== hidden) $("inspection").hidden = hidden;
  if (hidden) return;
  const { phase, left, duration, safe, hp, dodges } = boss;
  const warning = phase === "warn";
  const camera = mode === "camera";
  const controls = camera ? "向箭头侧倾，再回正" : touchLayout.matches ? "点亮起的闪避键" : "按对应方向键 ← / →";
  const prompts = {
    enter: ["检票员", camera ? "面向镜头站直，等亮起箭头再侧倾" : controls + "，闪开后出拳"],
    warn: [safe < 0 ? "← 向左闪" : "向右闪 →", controls + " · " + (dodges + 1) + " / " + (4 - hp)],
    slip: ["闪开了", camera ? "回到中间" : dodges < 4 - hp ? "还有下一击" : "准备反击"],
    open: ["现在出拳", camera ? "挥拳击碎票封" : touchLayout.matches ? "轻触任意出拳键" : "按 A S D F G 任一键"],
    recoil: ["票封破裂", "还剩 " + hp + " 道"],
    miss: ["错过机会", "下次闪开后立刻出拳"],
    hurt: ["被抓住了", "生命 −1 · 看准亮起的方向"],
    fall: ["验票结束", "车门正在开启"],
  };
  setText("boss-order", prompts[phase][0]);
  setText("boss-tip", prompts[phase][1]);
  $("inspection").style.setProperty("--time", left / duration);
  for (const button of dodgeButtons) {
    button.classList.toggle("safe", warning && Number(button.dataset.dodge) === safe);
  }
  if (boss.sounded !== phase) {
    boss.sounded = phase;
    if (warning) impact.knock("iron", boss.turn % 3, -safe * .85);
    if (phase === "open") impact.knock("glass", 0, 0);
    if (phase === "slip") impact.crack(.2, .19, -safe * .75, 640);
    if (phase === "enter" || phase === "fall") impact.play(108, 34, 1.15, .24, "sine");
  }
}

function begin(selected, level = 0, carry = false, endless = false, evidence = null) {
  lean = new LeanTracker();
  finger = null;
  directAim = false;
  mousePosition = null;
  canvas.classList.remove("in-reach");
  hitAreas.length = 0;
  impact.prepareCombatSounds();
  if (selected === "keyboard" && input) {
    input.stop();
    input = null;
  }
  $("retry-level").hidden = true;
  setText("retry-level", "重试本关");
  $("inspection").hidden = true;
  doorThreat = false;
  exitLightAt = null;
  calibration = null;
  setTrace(false);
  renderPersonal();
  $("calibration").hidden = true;
  nextAmbience = 0;
  const previous = state;
  state = createCombat(level, endless, campaignDifficulty);
  if (discovered.size && selected !== "practice" && !endless) {
    state.reflection = { at: 2.4 + Math.random() * 1.6, side: Math.random() < .5 ? -1 : 1 };
  }
  if (evidence) state.route.evidence = evidence;
  $("health").max = state.tuning.health;
  $("health").style.setProperty("--segments", state.tuning.health);
  if (carry) {
    state.energy = previous.energy;
    state.total = previous.total;
    state.best = previous.best;
    state.route = { ...previous.route };
    state.clues = [...previous.clues];
  }
  let consequence;
  if (level === 1 && state.route.window === "answer") {
    state.energy = MAX_ENERGY;
    consequence = "他听见了你的回应，替你引来一群怪物。冲击波已充满。";
  } else if (level === 1 && state.route.window === "listen") {
    consequence = "它们追错了方向。第一波敌人会分散抵达。";
  } else if (level === 3 && state.route.gate === "ticket") {
    consequence = "他认出了你的车票，提前带人排好队。每人撤离快 0.7 秒。";
  } else if (level === 3 && state.route.gate === "decoy") {
    state.energy = MAX_ENERGY;
    consequence = "石子引开了白衬衫。你有时间蓄满冲击波。";
  }
  chapterEntry = { energy: state.energy, total: state.total, best: state.best, route: { ...state.route }, clues: [...state.clues] };
  announcedDoor = null;
  setText("level-name", chapters[level].name);
  impact.clear();
  mode = selected;
  attackUntil = 0;
  game.dataset.screen = selected === "practice" ? "practice" : "fight";
  announcedWave = 0;
  if (selected !== "practice") showStageCue(chapters[level].name, endless ? "无限模式 · 坚持尽可能多的波次" : consequence ?? stageTactics[level], consequence ? 2.8 : 1.35, true);
  if (carry && previous.checkpoint && level === 3 && !endless) {
    state.energy = previous.energy;
    startInspection(state);
    prepareInspector();
  } else if (selected !== "practice" && !endless) saveJourney();
  touchControls.hidden = selected !== "keyboard";
  touchBlast.setAttribute("aria-disabled", "true");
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
  if (selected !== "practice") $("station").focus({ preventScroll: true });
  syncMusic();
}

const cameraRecovery = $("camera-recovery");
const pauseMenu = $("pause-menu");
const musicVolume = $("music-volume");
try { musicVolume.value = localStorage.getItem("seventh-passenger-volume") ?? "52"; } catch {}
setText("volume-value", musicVolume.value + "%");
musicVolume.oninput = () => {
  syncMusic();
  setText("volume-value", musicVolume.value + "%");
  try { localStorage.setItem("seventh-passenger-volume", musicVolume.value); } catch {}
};
let pausedAt = 0;
$("pause").onclick = () => {
  if (!mode || pauseMenu.open) return;
  pausedAt = performance.now();
  finger = null;
  $("pause-manual").hidden = mode === "keyboard";
  pauseMenu.showModal();
  syncMusic();
};
pauseMenu.onclose = () => {
  const delay = performance.now() - pausedAt;
  if (palmShot) palmShot.start += delay;
  if (state.swing && state.swing.start <= pausedAt) state.swing.start += delay;
  for (const effect of impact.effects) effect.time += delay;
  if (impact.freezeUntil > pausedAt) impact.freezeUntil += delay;
  syncMusic();
};
$("resume").onclick = () => pauseMenu.close();
$("pause-exit").onclick = () => finish();
$("pause-manual").onclick = () => {
  input?.stop();
  input = null;
  mode = "keyboard";
  game.dataset.screen = "fight";
  preview.hidden = $("practice").hidden = true;
  hud.hidden = touchControls.hidden = false;
  pauseMenu.close();
  $("pause").focus();
};
let interruptedMode = null;
let cameraDiagnostic = "";

function pauseCamera(error, disconnected = false) {
  interruptedMode = mode;
  mode = null;
  const name = error?.name || "CameraError";
  const message = error?.message || "视频轨道已结束";
  cameraDiagnostic = `${name}: ${message}\n章节 ${state.level + 1} · 波次 ${state.wave + 1}`;
  input?.stop();
  input = null;
  gesture = null;
  lastSample = -Infinity;
  firstPersonHands.reset();
  preview.hidden = true;
  syncMusic();
  setText("camera-recovery-note", disconnected
    ? "摄像头连接已断开。本局进度已保留。"
    : "手势识别模型出错。本局进度已保留。");
  cameraRecovery.showModal();
}

cameraRecovery.addEventListener("cancel", event => event.preventDefault());
$("camera-reconnect").onclick = async () => {
  const reconnect = $("camera-reconnect");
  const manual = $("camera-manual");
  const leave = $("camera-leave");
  reconnect.disabled = manual.disabled = leave.disabled = true;
  setText("camera-recovery-note", "正在重新连接摄像头…");
  try {
    input = await GestureInput.open($("camera"), $("guide"), message => setText("camera-recovery-note", message), prefs.camera);
    mode = interruptedMode;
    interruptedMode = null;
    preview.hidden = false;
    cameraRecovery.close();
    syncMusic();
  } catch (error) {
    cameraDiagnostic += `\n重新连接失败：${error.name}: ${error.message}`;
    setText("camera-recovery-note", error.name === "DesktopCameraError" ? error.message : error.name === "NotAllowedError"
      ? "浏览器未允许摄像头。可以重新授权，或切换键盘／触屏继续。"
      : "摄像头未能重新连接。可以再试，或切换键盘／触屏继续。");
  } finally {
    reconnect.disabled = manual.disabled = leave.disabled = false;
  }
};
$("camera-manual").onclick = () => {
  interruptedMode = null;
  mode = "keyboard";
  game.dataset.screen = "fight";
  $("practice").hidden = true;
  hud.hidden = false;
  touchControls.hidden = false;
  cameraRecovery.close();
  $("exit").focus();
  syncMusic();
};
$("camera-copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(cameraDiagnostic);
    setText("camera-recovery-note", "诊断信息已复制。");
  } catch {
    setText("camera-recovery-note", cameraDiagnostic);
  }
};
$("camera-leave").onclick = () => finish();

function finish(message = "") {
  stageCue = null;
  $("stage-cue").hidden = true;
  if (pauseMenu.open) pauseMenu.close();
  interruptedMode = null;
  if (cameraRecovery.open) cameraRecovery.close();
  selectedChapter = null;
  selectedEndless = false;
  rescue = null;
  $("rescue").hidden = true;
  const result = state.result;
  $("menu").classList.toggle("loss", result === "lost");
  setText("destination", ({ lost: "未能下车", won: "列车到站", loop: "循环运行", echo: "信号中断" })[result] ?? "终点不明");
  $("loss-home").hidden = result !== "lost";
  retryMode = result === "lost" ? mode : null;
  mode = null;
  attackUntil = 0;
  game.dataset.screen = result ? "result" : "menu";
  touchControls.hidden = true;
  hud.hidden = true;
  impact.clear();
  firstPersonHands.reset();
  syncMusic();
  if (retryMode !== "camera") {
    input?.stop();
    input = null;
  }
  preview.hidden = true;
  $("practice").hidden = true;
  battleControls.hidden = true;
  $("hint").textContent = "";
  $("menu").hidden = false;
  title.textContent = result === "won" ? "七位乘客均已下车" : result === "lost" ? "留在" + chapters[state.level].name : "第七位乘客";
  if (result === "loop") title.textContent = "又是 23:47";
  if (state.ending && endings[state.ending].hint) title.textContent = endings[state.ending].name;
  if (result) {
    const progress = state.endless ? `无限模式 · 到达第 ${state.wave + 1} 波` : `${state.tuning.label}难度`;
    $("brief").replaceChildren(progress, document.createElement("br"), `击倒 ${state.total} 只　最高 ${state.best} 连击`);
    const labels = { photo: "拍照", record: "录音", answer: "回敲", listen: "静听",
      ticket: "验票", decoy: "引开", together: "同行", stay: "留下" };
    const path = Object.keys(decisions).filter(key => state.route[key]);
    if (path.length) {
      const route = document.createElement("span");
      route.className = "result-route";
      for (const key of path) {
        const stop = document.createElement("span");
        stop.title = decisions[key].find(([id]) => id === state.route[key])[1];
        stop.textContent = labels[state.route[key]];
        route.append(stop);
      }
      $("brief").append(route);
    }
  } else $("brief").innerHTML = initialBrief;
  $("status").textContent = message;
  $("retry-level").hidden = !retryMode;
  (retryMode ? $("retry-level") : $("start")).focus();
}

$("loss-home").onclick = () => {
  state = createCombat();
  finish();
};

$("retry-level").onclick = () => {
  if (!retryMode) return;
  const level = state.level;
  if (retryMode === "camera" && !input) {
    selectedChapter = level;
    selectedEndless = state.endless;
    openCamera(chapterEntry);
    return;
  }
  Object.assign(state, chapterEntry);
  begin(retryMode, level, true, state.endless);
  gesture = null;
  lastSample = -Infinity;
};

function clearChapter() {
  if (state.boss?.hp === 0) {
    earn("boss");
    if (state.health === state.boss.entryHealth) earn("perfect");
  }
  stageCue = null;
  $("stage-cue").hidden = true;
  const selected = mode;
  const level = state.level;
  const chapter = chapters[level];
  const next = chapters[level + 1];
  if (next) recordClear(level);
  mode = null;
  hud.hidden = battleControls.hidden = touchControls.hidden = preview.hidden = true;
  setText("hint", "");
  setText("attack-callout", "");
  impact.clear();
  soundtrack?.silence();
  showStory(chapter.scene, chapter.lines, next ? "前往" + next.name : "走向车门", () => {
    if (next) {
      if (level === 2) showStory("终章 · 守住车门", [
        ["场景", "车厢里的五个人都在。外卖员抱着头盔，给老人腾了个位子。没人知道自己刚才跑过一场大雨。", storyFrame(72)],
        ["我", "门一开，我就把它们引——", storyFrame(73)],
        ["同伴", "你看，又来了。", storyFrame(74)],
        ["我", "……好。我守在门口，你扶他们下去。", storyFrame(75)],
        ["同伴", "数到五就停。剩下两个，咱们一起走。", storyFrame(76)],
        ["场景", "你把手机揣进口袋。风衣女人第一个迈下车。这次你没动。黑暗里，几十双脚同时往前迈了一步。", null],

      ], "守住车门", () => begin(selected, level + 1, true), evacuation);
      else begin(selected, level + 1, true);
    } else if (state.route.exit === "stay") {
      if (showHiddenEnding()) return;
      showStory("尾声 · 回程", [
        ["场景", "你把他推过黄线。第三声短鸣。门缝里只剩下他攥紧的拳头。", push, "warning"],
        ["场景", "站台上，六个人往楼梯跑。你数到六，终于松了一口气。", countShot],
        ["场景", state.route.window === "listen"
          ? "你把耳朵贴在玻璃上。这次你听清了。一直替你回话的声音，就从你喉咙里传出来。"
          : "你急得敲了三下。站台上的他停住脚步，转身往回跑。", knockShot, 3],
        ["场景", "灯灭了。手机贴在耳边。屏幕上的时间又变回了 23:47。", wakeShot],
        arrival[1],
        ["场景", "这回你记得。对面的座位还空着，水已经滴到了你的鞋面上。", raincoatShot],
      ], "查看结局", () => completeEnding("loop"), opening);
    } else {
      rescue = new RescueGesture();
      reachBlend = 0;
      game.dataset.screen = "rescue";
      syncMusic();
      $("rescue").hidden = false;
      setText("rescue-note", input ? "把张开的手伸到画面中央，再握拳拉住他。" : "伸手拉住他，一起下车。");
      $("rescue-grab").focus();
      impact.play(620, 510, .2, .10, "sine");
    }
  }, chapter);
}

function completeEnding(id) {
  save = null;
  $("continue").hidden = true;
  try { localStorage.removeItem("passenger-run"); } catch { storageError = true; }
  const outcome = endings[id];
  state.result = outcome.result;
  state.ending = id;
  if (outcome.result === "won") recordClear(state.level);
  discovered.add(id);
  try { localStorage.setItem("seventh-endings", JSON.stringify([...discovered])); } catch {}
  const label = outcome.hint ? "隐藏结局" : "结局";
  finish(`${label} · ${outcome.name}　已发现 ${discovered.size} / ${Object.keys(endings).length}`);
}

function showHiddenEnding() {
  const id = resolveEnding(state.route);
  if (!endings[id].hint) return false;
  const scenes = {
    lostFound: [
      ["场景", "你们一起滚到站台上。票背那行小字终于看清了。失物招领，站台尽头，凭票领取。", ticket, "warning"],
      ["场景", "你举起手机。照片里那盏没有站名的红灯，此刻正亮在一扇小窗上方。", wakeShot],
      ["场景", "你把整张车票递进去。窗口里推出来一摞照片。每一张里，你都留在车上，他都在往回跑。", replyShot],
      ["场景", "每翻一张，你就多记起一次他回来找你的夜晚。翻到最后，他一个人坐在面馆里。桌上放着两碗面。", noodleShot],
      ["场景", "这一次，你记得那家店怎么走。你拉着他穿过两条街，推开那扇油腻腻的玻璃门。", ending],
      ["场景", "老板抬头看了看你们，伸手揭开扣在第二只碗上的盘子。面还冒着热气。", noodleShot],
    ],
    borrowed: [
      ["场景", "第三声短鸣。你们跌到站台上。手机里的录音还在走，白衬衫却没跟出来。", ending, "warning"],
      ["场景", "录音里多了一通打给家里的电话。通话时长，四十一分钟。", wakeShot],
      arrival[1],
      ["场景", "那是四十一分钟前的留言。你听见自己的声音答应了一声，接着是石子落地的两声轻响。", replyShot, "decoy"],
      ["场景", "电话那头，厨房的水停了。有人在你家门外敲了三下。", knockShot, 3],
      ["场景", "你拨通家里的电话，已经晚了。妈妈隔着防盗门，回了两下。", opening, "alone"],
      ["场景", "门锁响了。你听见自己在玄关换鞋。", wakeShot],
    ],
    exchange: [
      ["场景", "你把他推出去。关门前，他伸手往你衣袋里塞了一样东西。", push, "warning"],
      ["场景", "是那张照片。照片里，被推出去的人穿着你的衣服。你低下头，黑雨衣的袖口正在滴水。", raincoatShot],
      ["场景", "站台上的人攥着整张车票，茫然地摸着空荡荡的袖口。", ticket],
      ["场景", "你敲了三下。他想都没想就回了两下。", replyShot, "exchange"],
      ["场景", "灯灭了。再亮起来，他坐在你对面，手机贴在耳边。他已经不认识你了。", wakeShot],
      ["场景", "你把湿袖子拧干。这一次，轮到你想办法让他记起来。", raincoatShot],
    ],
    empty: [
      ["场景", "你把他推下车，自己退到车尾。白衬衫跟着你，一步，两步。你一直没出声。", push],
      ["场景", "你把录音倒回钟楼，按下循环播放，把手机滑进最后一排座椅底下。", wakeShot],
      ["场景", "石子撞响铁门。几十只手同时伸向座椅底下。白衬衫也弯下了腰。", knockShot, "decoy"],
      ["场景", "车门还留着一道缝。缝里卡着一只湿透的鞋。他在外面，光着一只脚等你。", threshold],
      ["场景", "你侧身挤出去。第三声短鸣。车门咬住了他的鞋。你们都没回头。", replyShot, "warning"],
      ["场景", "值班室的监控上，七个人走出了车站。空车一路驶向隧道深处。", ending],
      ["场景", "第二天，失物招领处收到一部手机。电量只剩百分之一。录音已经循环了九千多遍。", wakeShot],
    ],
  };
  showStory("尾声 · " + endings[id].name, scenes[id], "查看结局", () => completeEnding(id),
    endings[id].result === "won" ? ending : opening);
  return true;
}

function takeHand() {
  if (!rescue) return;
  rescue = null;
  $("rescue").hidden = true;
  exitLightAt = performance.now();
  impact.play(320, 248, .25, .13, "sine");
  impact.play(720, 550, .52, .06, "sine");
  if (showHiddenEnding()) return;
  showStory("尾声 · 到站", [
    ["场景", "第三声短鸣。你握紧他的手，后脚猛蹬车厢地板。两个人一齐跌过门槛。", storyFrame(82), "warning"],
    ["场景", "车门在身后合上。隔着玻璃，有人急急地敲了三下。你摸到掌心里那一角硬纸。你们谁都没松手。", storyFrame(83), 3],
    ["站台广播", "本次列车……", storyFrame(84)],
    ["场景", "你忍住没回。车窗里，那只手等了一会儿，自己又敲了两下。", storyFrame(85), "alone"],
    ["站台广播", "七位乘客均已下车。", storyFrame(86)],
    ["场景", "列车开走了。楼梯口，外卖员把头盔举过头顶，朝你们使劲挥了挥。", storyFrame(87)],
    ["我", "我掏出手机——23:48。", storyFrame(88)],
    ["场景", "你拨了家里的号码，只响了一声，电话就接通了。", storyFrame(89)],
    ["妈", "到啦？水正好开了。", storyFrame(90)],
    ["我", "妈，多下一碗。", storyFrame(91)],
    ["同伴", "哎，我还没说要去你家呢。", storyFrame(92, .3)],
    ["场景", "走到楼梯前，他停下来喘气。你伸手扶他，他用指节在你手背上轻轻敲了三下。", storyFrame(94, .62), "handAsk"],
    ["场景", "你回了两下。", storyFrame(93), "handReply"],
    ["同伴", "……我那碗，少放点葱。", storyFrame(95)],

  ], "查看结算", () => completeEnding("arrival"), ending);
}
$("rescue-grab").onclick = takeHand;

function setTrace(enabled) {
  $("trace-toggle").setAttribute("aria-pressed",String(enabled));
  $("motion-stats").hidden=!enabled;
  if(input)input.diagnostics=enabled ? $("motion-stats") : null;
  $("motion-trial").hidden=!enabled || !input?.punchTracker?.profile;
  if(!enabled && input?.punchTracker?.experimental)input.punchTracker=new PunchTracker(input.punchTracker.profile);
  $("motion-enable").checked=!!input?.punchTracker?.experimental;
}
$("motion-enable").onchange=()=>{
  if(input?.punchTracker?.profile)input.punchTracker=new PunchTracker(input.punchTracker.profile,$("motion-enable").checked);
};
$("trace-toggle").onclick=()=>setTrace($("motion-stats").hidden);

function renderPersonal() {
  const learning = calibration instanceof VerticalCalibration;
  const saved = input?.punchTracker?.profile;
  $("motion-trial").hidden=learning || !saved || $("motion-stats").hidden;
  $("motion-enable").checked=!!input?.punchTracker?.experimental;
  $("practice").classList.toggle("learning", learning);
  $("personal-clear").hidden = !saved;
  $("calibration-record").hidden = learning;
  setText("personal-calibrate", learning ? "取消校准" : saved ? "重新校准拳路" : "个人拳路校准");
  if (!learning && !calibration) $("calibration").hidden = true;
}
$("personal-calibrate").onclick = () => {
  calibration = calibration instanceof VerticalCalibration ? null : new VerticalCalibration();
  renderPersonal();
  if (calibration) {
    $("calibration").hidden = false;
    setText("calibration-progress", "只举一只手，等箭头出现再挥拳");
  }
};
$("personal-clear").onclick = () => {
  input.punchTracker = new PunchTracker();
  store("passenger-vertical", null);
  calibration = null;
  renderPersonal();
};
function learnPunch(sample, now) {
  const profile = calibration.sample(sample.hands,input.head,input.guide.width / input.guide.height,now);
  sample.punches = [];
  sample.blast = false;
  if (!profile) {
    setText("calibration-progress", calibration.prompt);
    return;
  }
  input.punchTracker = new PunchTracker(profile);
  input.palmBlast.reset();
  calibration = null;
  renderPersonal();
  $("calibration").hidden = false;
  $("calibration-record").hidden = true;
  store("passenger-vertical", profile);
  setText("calibration-progress",storageError ? "本次生效，未能确认保存。" : "已保存。握拳停稳，看取景框里的箭头挥拳。");
}

function showCalibration() {
  const { results, detected } = calibration;
  const expected = calibrationMoves[Math.floor(results.length / 10)];
  if (expected) {
    setText("calibration-progress", `${punchNames[expected]} ${results.length % 10 + 1} / 10 · ${detected ? "识别为 " + punchNames[detected] : "本次尚未识别"}`);
  } else {
    const summary = calibrationMoves.map((kind, i) => {
      const attempts = results.slice(i * 10, i * 10 + 10);
      const missed = attempts.filter(value => !value).length;
      const correct = attempts.filter(value => value === kind).length;
      return `${punchNames[kind]} ${correct}/10 · 串拳 ${10 - missed - correct} · 漏判 ${missed}`;
    });
    setText("calibration-progress", summary.join("｜"));
  }
  $("calibration-record").disabled = !expected;
}

$("calibrate").onclick = () => {
  calibration = { results: [], detected: null };
  renderPersonal();
  $("calibration").hidden = false;
  showCalibration();
};
$("calibration-record").onclick = () => {
  if (!calibration || calibration.results.length >= 40) return;
  calibration.results.push(calibration.detected);
  calibration.detected = null;
  showCalibration();
};

function recordClear(level) {
  clearedChapters.add(level);
  try { localStorage.setItem("seventh-passenger-cleared", JSON.stringify([...clearedChapters])); } catch {}
}

const chapterMenu = $("chapter-menu");
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { storageError = true; }
}
function earn(id) {
  badges.add(id);
  store("passenger-badges", [...badges]);
}
function saveJourney() {
  save = { version: 1, level: state.level, difficulty: campaignDifficulty, ...chapterEntry };
  store("passenger-run", save);
  $("continue").hidden = false;
  if (new Set(save.clues).size === 3) earn("clues");
}
$("continue").hidden = !save;
$("continue").onclick = () => {
  if (!save) return;
  setText("save-name", save.checkpoint ? "终章 · 检票员" : chapters[save.level].name);
  setText("save-detail", CAMPAIGN_DIFFICULTIES[save.difficulty].label + "难度　线索 " + save.clues.length + " / 3　击退 " + save.total);
  $("journey").showModal();
};
function loadJourney(camera) {
  $("journey").close();
  campaignDifficulty = save.difficulty;
  selectedChapter = save.level;
  selectedEndless = false;
  if (camera) return openCamera(save);
  impact.unlock();
  state = { ...save };
  begin("keyboard", save.level, true);
}
$("load-manual").onclick = () => loadJourney(false);
$("load-camera").onclick = () => loadJourney(true);
$("journey-back").onclick = () => $("journey").close();

const options = $("preferences");
const cameraChoice = $("camera-choice");
const desktop = location.protocol === "passenger:";
let cameraListVersion = 0;
async function refreshCameras() {
  if (!desktop) return;
  const version = ++cameraListVersion;
  let list;
  try {
    list = desktopCameras(await navigator.mediaDevices.enumerateDevices());
  } catch {
    if (version !== cameraListVersion) return;
    setText("camera-hint", "无法读取设备，请检查系统摄像头权限。");
    setText("camera-mode-note", "无法读取摄像头");
    cameraChoice.disabled = true;
    return;
  }
  if (version !== cameraListVersion) return;
  const selected = prefs.camera ? list.find(item => item.deviceId === prefs.camera) : list[0];
  const missing = prefs.camera && !selected;
  const name = selected?.label.replace(/ *\([a-f0-9]{4}:[a-f0-9]{4}\)$/i, "") || (missing ? "所选摄像头已断开" : "未发现电脑摄像头");
  cameraChoice.replaceChildren(new Option("自动 · " + (list[0]?.label || "未发现设备"), ""),
    ...list.map(item => new Option(item.label, item.deviceId)));
  if (missing) cameraChoice.add(new Option("所选摄像头已断开", prefs.camera));
  cameraChoice.value = prefs.camera;
  cameraChoice.disabled = !list.length && !missing;
  setText("camera-mode-note", name);
  $("camera-mode-note").title = selected?.label || name;
  setText("camera-hint", missing ? "请接回设备或重新选择。游戏不会自动换用其他摄像头。" :
    !selected ? "请接入电脑摄像头，也可以选择键盘模式。" :
    "下次连接时生效。自动模式优先使用内置摄像头。");
}
if (desktop) {
  $("camera-setting").hidden = false;
  cameraChoice.onchange = () => {
    prefs.camera = cameraChoice.value;
    store("passenger-prefs", prefs);
    refreshCameras();
  };
  navigator.mediaDevices?.addEventListener("devicechange", refreshCameras);
  refreshCameras();
}
function renderSettings() {
  for (const [id, value] of [["score", musicVolume.value], ["voice", prefs.voice], ["effects", prefs.effects]]) {
    const slider = $(id + "-level");
    slider.value = value;
    slider.previousElementSibling.value = value + "%";
  }
  setText("motion", "减少动态效果　" + (prefs.motion ? "开启" : "跟随系统"));
  setText("fullscreen", document.fullscreenElement ? "退出全屏" : "进入全屏");
  $("fullscreen").hidden = !document.fullscreenEnabled;
}
$("options").onclick = $("pause-options").onclick = () => {
  renderSettings();
  refreshCameras();
  const list = achievements(clearedChapters, discovered, badges);
  setText("badge-count", "本地成就　" + list.filter(item => item[2]).length + " / " + list.length);
  $("badges").replaceChildren(...list.map(([name, hint, unlocked]) => {
    const li = document.createElement("li");
    li.classList.toggle("earned", unlocked);
    li.textContent = (unlocked ? "◆ " : "◇ ") + name + "　" + hint;
    return li;
  }));
  setText("save-note", storageError ? "本地记录无法正常读写，关闭后可能丢失进度。" :
    "进入章节或检票员战时自动保存。开始其他剧情章节会覆盖进度，练习与无限模式不影响存档。");
  options.showModal();
};
$("prefs-back").onclick = () => options.close();
function applyPrefs() {
  document.documentElement.classList.toggle("still", prefs.motion);
  impact.effectsVolume = prefs.effects / 100;
  if (impact.output) impact.output.gain.value = impact.effectsVolume;
  if (soundtrack) soundtrack.voiceOutput.gain.value = prefs.voice / 100;
  store("passenger-prefs", prefs);
  renderSettings();
}
$("motion").onclick = () => { prefs.motion = !prefs.motion; applyPrefs(); };
document.addEventListener("fullscreenchange", renderSettings);
$("fullscreen").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { setText("fullscreen", "当前设备无法全屏"); }
};
for (const key of ["voice", "effects"]) $(key + "-level").oninput = event => {
  prefs[key] = Number(event.target.value);
  applyPrefs();
};
$("score-level").oninput = event => {
  musicVolume.value = event.target.value;
  musicVolume.oninput();
  renderSettings();
};
$("defaults").onclick = () => {
  Object.assign(prefs, { camera: "", motion: false, voice: 100, effects: 100 });
  refreshCameras();
  if (!musicEnabled) $("prefs-music").click();
  if (!voiceEnabled) options.querySelector("[data-voice]").click();
  musicVolume.value = 52;
  musicVolume.oninput();
  applyPrefs();
};
$("chapter-reset").onclick = () => {
  selectedChapter = null;
  selectedEndless = false;
  setText("status", "已选择从序章开始。");
};
function chooseMap(endless) {
  const archive = $("ending-archive");
  archive.hidden = endless;
  archive.open = false;
  setText("ending-progress", `结局记录　${discovered.size} / ${Object.keys(endings).length}`);
  $("ending-list").replaceChildren(...Object.entries(endings).map(([id, outcome]) => {
    const row = document.createElement("li");
    row.textContent = discovered.has(id)
      ? "已发现　" + outcome.name
      : outcome.hint ?? (id === "arrival" ? "有人还在等你吃面。" : "如果你又松开手呢？");
    row.classList.toggle("found", discovered.has(id));
    return row;
  }));
  setText("chapter-menu-title", endless ? "无限模式" : "章节选择");
  setText("chapter-menu-note", endless ? "选择站点，守到最后一刻。" : "通关后解锁，进度保存在本机。");
  const view = chapterMenu.querySelector(".route-view");
  view.style.backgroundImage = "";
  $("chapter-list").replaceChildren(...chapters.map((chapter, level) => {
    const entry = document.createElement("button");
    const unlocked = endless || clearedChapters.has(level);
    entry.type = "button";
    entry.disabled = !unlocked;
    const title = document.createElement("span");
    const status = document.createElement("span");
    title.textContent = unlocked ? chapter.name : `第 ${level + 1} 关`;
    status.textContent = endless ? ["狭长站台", "两翼包夹", "听钟辨位", "车门防线"][level] : unlocked ? "已通关" : "未解锁";
    const previewMap = () => {
      if (!unlocked) return;
      const url = chapter.map?.src ?? "./assets/abandoned-platform.png";
      view.style.backgroundImage = 'url("' + url + '")';
      for (const item of $("chapter-list").children) item.classList.toggle("current", item === entry);
    };
    entry.onpointermove = () => { if (unlocked && document.activeElement !== entry) entry.focus({ preventScroll: true }); };
    entry.onfocus = previewMap;
    entry.append(title, status);
    entry.onclick = () => {
      selectedChapter = level;
      selectedEndless = endless;
      chapterMenu.close();
      setText("status", (endless ? "无限模式" : "章节重玩") + " · " + chapter.name + "。请选择操作方式。");
      $("keyboard").focus();
    };
    return entry;
  }));
  if (!clearedChapters.size && !endless) view.style.backgroundImage = 'url("./assets/arrival.jpg")';
  chapterMenu.showModal();
}
$("chapter-select").onclick = () => chooseMap(false);
$("endless-select").onclick = () => chooseMap(true);

for (const [kind, card] of practiceCards) {
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "gesture-retry";
  retry.textContent = "重试";
  retry.setAttribute("aria-label", "重试" + (punchNames[kind] ?? "张掌"));
  retry.onclick = () => {
    practiced.delete(kind);
    delete card.dataset.done;
    card.querySelector(".gesture-state").textContent = "待识别";
    setText("practice-count", `${practiced.size} / ${practiceCards.size}`);
    setText("attack-callout", "请重试 · " + (punchNames[kind] ?? "张掌"));
    attackUntil = performance.now() + 1300;
  };
  card.append(retry);
}

async function openCamera(retryEntry = null) {
  if (!window.isSecureContext) {
    setText("status", "此地址可用键盘或触屏。摄像头请使用本机 localhost 或 HTTPS 试玩地址。");
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    setText("status", "这个浏览器无法打开摄像头，可以选择另一种试玩方式。");
    return;
  }
  impact.unlock();
  if (input) {
    input.stop();
    input = null;
  }
  $("start").disabled = $("keyboard").disabled = $("retry-level").disabled = true;
  $("status").textContent = "等待摄像头权限…";
  try {
    input = await GestureInput.open($("camera"), $("guide"), message => $("status").textContent = message, prefs.camera);
    if (selectedChapter === null) begin("practice", 0, false, false, state.route.evidence);
    else {
      if (retryEntry) Object.assign(state, retryEntry);
      begin("camera", selectedChapter, Boolean(retryEntry), selectedEndless);
    }
  } catch (error) {
    console.error(error);
    $("status").textContent = error.name === "DesktopCameraError" ? error.message : error.name === "NotAllowedError"
      ? "摄像头权限未开启。请在浏览器地址栏允许摄像头。"
      : error.name === "NotFoundError" ? "没有找到摄像头。请检查设备的摄像头后重试。"
        : "摄像头或手势模型加载失败。请检查摄像头和网络后重试。";
  } finally {
    $("start").disabled = $("keyboard").disabled = $("retry-level").disabled = false;
  }
}

$("start").onclick = () => chooseDifficulty(() => {
  state.route = {};
  if (selectedChapter !== null) {
    openCamera();
    return;
  }
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    openCamera();
    return;
  }
  showStory("序章 · 末班车停站", arrival, "开启摄像头", () => {
    game.dataset.screen = "menu";
    syncMusic();
    $("menu").hidden = false;
    openCamera();
  }, opening);
});
$("fight").onclick = () => begin("camera", 0, false, false, state.route.evidence);
let exploration = null;
$("explore").onclick = async event => {
  const button = $("explore");
  if (exploration || button.disabled) return;
  impact.unlock();
  const previous = game.dataset.screen;
  button.disabled = true;
  $("menu").hidden = true;
  game.dataset.screen = "platform";
  $("platform").hidden = false;
  setText("walk-task", "正在进入站台…");
  setText("walk-line", "");
  $("walk-exit").disabled = true;
  const leave = (board = false, message = "") => {
    exploration?.dispose();
    exploration = null;
    $("platform").hidden = true;
    $("menu").hidden = false;
    button.disabled = false;
    game.dataset.screen = previous;
    setText("status", message);
    button.focus();
    syncMusic();
    if (board) {
      selectedChapter = null;
      selectedEndless = false;
      $("keyboard").click();
    }
  };
  try {
    const { enterPlatform } = await import("./platform.mjs");
    exploration = enterPlatform({ impact, reducedMotion, leave, inspector, mouse: event.pointerType !== "touch" });
    $("walk-exit").disabled = false;
    $("walk-view").focus();
    syncMusic();
  } catch (error) {
    console.error(error);
    leave(false, "无法加载 3D 站台，请检查硬件加速或重启新版游戏服务。仍可从原模式开始。");
  }
};
$("keyboard").onclick = () => chooseDifficulty(() => {
  state.route = {};
  if (selectedChapter !== null) {
    impact.unlock();
    begin("keyboard", selectedChapter, false, selectedEndless);
    return;
  }
  showStory("序章 · 末班车停站", arrival, "进入站台", () => {
    impact.unlock();
    begin("keyboard", 0, false, false, state.route.evidence);
  }, opening);
});
$("story-next").onclick = () => advanceStory();
$("story-back").onclick = () => advanceStory(-1);
$("story-skip").onclick = closeStory;
$("exit").onclick = () => finish();
// 按绘制顺序从前往后检查真实轮廓，透明处可以打到后排。
const hitAreas = [];
let directAim = false;
let mousePosition = null;
let finger = null;
function aimedEnemy({ x, y }, touch = false) {
  if (mode !== "keyboard" || game.dataset.screen !== "fight" || pauseMenu.open || state.result) return;
  const visible = (px, py) => hitAreas.findLast(a => !a.enemy.flying && a.contains(px, py))?.enemy;
  const exact = visible(x, y);
  if (exact || !touch) return exact;
  for (const [dx, dy] of [[0,-10],[0,10],[-10,0],[10,0]]) {
    const nearby = visible(x + dx, y + dy);
    if (nearby) return nearby;
  }
}
function evade(side) {
  if (!mode || game.dataset.screen !== "fight" || pauseMenu.open || stageCue?.holdsCombat) return;
  if (dodge(state, side)) impact.crack(.19, .14, side * .72, 620);
}
function updateFootwork() {
  const ui = $("footwork");
  const hidden = !mode || game.dataset.screen !== "fight" || !!(state.boss || state.echo || state.result);
  if (hidden !== ui.hidden) ui.hidden = hidden;
  if (hidden) return;
  const age = state.step ? state.elapsed - state.step.at : Infinity;
  const ready = age >= STEP_RECOVERY;
  const danger = ready && state.enemies.some(e => !e.flying && e.grabUntil != null &&
    e.grabUntil - state.elapsed <= .42 && e.grabUntil - state.elapsed > -.24);
  const control = mode === "camera" ? "侧倾" : touchLayout.matches ? "横滑" : "←  →";
  setText("footwork", danger ? control + "  现在闪" : !ready
    ? (state.step.evaded && age < .84 && !(state.elapsed - state.counterAt < .76) ? "闪开了 · 反击" : "回身中") : control + "  闪避");
  ui.classList.toggle("timing", danger);
  ui.style.setProperty("--ready", Math.min(1, age / STEP_RECOVERY) * 100 + "%");
}
function freePunch(point, touch) {
  if (mode !== "keyboard" || game.dataset.screen !== "fight" || pauseMenu.open || state.result) return;
  if (state.boss) {
    if (state.boss.phase === "open") strike(2);
    return;
  }
  if (state.echo) return strike(2);
  directAim = true;
  const enemy = aimedEnemy(point, touch);
  strike(enemy?.lane ?? 2, "straight", point, enemy ?? null);
}
canvas.addEventListener("pointermove", event => {
  if (event.pointerType === "mouse" && mode === "keyboard") mousePosition = { x: event.offsetX, y: event.offsetY };
  if (finger?.id === event.pointerId) {
    const dx = event.offsetX - finger.x;
    if (Math.abs(dx) > Math.max(32, canvas.clientWidth * .065) && Math.abs(dx) > Math.abs(event.offsetY - finger.y)) {
      finger = null;
      evade(Math.sign(dx));
    }
  }
});
canvas.addEventListener("pointerleave", () => { mousePosition = null; });
canvas.addEventListener("pointerdown", event => {
  if (event.button !== 0 || mode !== "keyboard" || game.dataset.screen !== "fight" ||
      pauseMenu.open || state.result || stageCue?.holdsCombat) return;
  const point = { x: event.offsetX, y: event.offsetY };
  if (event.pointerType === "mouse") freePunch(point, false);
  else if (event.isPrimary) {
    finger = { ...point, id: event.pointerId };
    canvas.setPointerCapture(event.pointerId);
  }
});
canvas.addEventListener("pointerup", event => {
  if (finger?.id !== event.pointerId) return;
  finger = null;
  freePunch({ x: event.offsetX, y: event.offsetY }, true);
});
canvas.addEventListener("lostpointercapture", event => {
  if (finger?.id === event.pointerId) finger = null;
});
canvas.addEventListener("contextmenu", event => {
  if (mode !== "keyboard" || game.dataset.screen !== "fight" || pauseMenu.open || state.result) return;
  event.preventDefault();
  if (event.pointerType === "mouse") launchPalmShot(null, performance.now());
});
touchControls.onclick = event => {
  if (mode !== "keyboard") return;
  const button = event.target.closest("button");
  if (!button) return;
  if (button === touchBlast) {
    launchPalmShot(null, performance.now());
  }
  else strike(Number(button.dataset.lane));
};
const soundOptions = [...document.querySelectorAll("[data-voice]")];
function updateSoundButtons() {
  for (const id of ["music", "pause-music", "menu-music", "prefs-music"]) {
    $(id).setAttribute("aria-pressed", String(musicEnabled));
    setText(id, musicEnabled ? "音乐开" : "音乐关");
  }
  for (const button of soundOptions) {
    button.setAttribute("aria-pressed", String(voiceEnabled));
    button.textContent = voiceEnabled ? "配音开" : "配音关";
  }
}
updateSoundButtons();
$("prefs-music").onclick = $("menu-music").onclick = $("pause-music").onclick = $("music").onclick = () => {
  musicEnabled = !musicEnabled;
  try { localStorage.setItem("seventh-music", musicEnabled ? "on" : "off"); } catch {}
  updateSoundButtons();
  syncMusic();
};
for (const button of soundOptions) button.onclick = () => {
  voiceEnabled = !voiceEnabled;
  try { localStorage.setItem("seventh-voice", voiceEnabled ? "on" : "off"); } catch {}
  updateSoundButtons();
  syncMusic();
  speakStory();
  if (dialogue) $("story-next").focus({ preventScroll: true });
};
document.addEventListener("visibilitychange", () => {
  syncMusic();
  speakStory();
});
window.addEventListener("pagehide", () => { input?.stop(); input = null; });
window.addEventListener("keydown", event => {
  if (game.dataset.screen === "platform" || event.target === cameraChoice) return;
  if (scare || $("investigation").open || event.defaultPrevented) return;
  const dialog = options.open ? options : document.querySelector("dialog[open]");
  const menu = dialog || (!$("menu").hidden && $("menu"));
  if (menu && !event.target.closest("input, summary, a")) {
    const items = [...menu.querySelectorAll("button:enabled")].filter(item => item.getClientRects().length);
    if (items.length && ["ArrowDown", "ArrowUp"].includes(event.code)) {
      event.preventDefault();
      const current = items.indexOf(document.activeElement);
      const index = current < 0 && !dialog ? 0 : current;
      const delta = event.code === "ArrowDown" ? 1 : -1;
      const next = index < 0 ? 0 : (index + delta + items.length) % items.length;
      if (items[next] !== document.activeElement) impact.button("move");
      items[next].focus();
      return;
    }
    if (items.length && event.code === "Enter" && !event.repeat && event.target === document.body) {
      event.preventDefault();
      items[0].click();
      return;
    }
  }
  if (pauseMenu.open) return;
  if (dialogue?.decision) {
    const digit = ["Digit1", "Digit2", "Numpad1", "Numpad2"].indexOf(event.code);
    if (digit >= 0) {
      event.preventDefault();
      if (!event.repeat) chooseStory(digit % 2);
      return;
    }
    if (["ArrowUp", "ArrowDown", "ArrowRight"].includes(event.code)) {
      event.preventDefault();
      if (!event.repeat) choiceButtons[event.code === "ArrowUp" ? 0 : 1].focus();
      return;
    }
    if (choiceButtons.includes(event.target) && ["Enter", "Space"].includes(event.code)) {
      if (event.repeat) event.preventDefault();
      return;
    }
  }
  if (dialogue && (event.code === "ArrowLeft" || event.code === "ArrowRight")) {
    event.preventDefault();
    if (!event.repeat) advanceStory(event.code === "ArrowLeft" ? -1 : 1);
    return;
  }
  if (dialogue && event.code === "Enter" && event.target !== $("story-skip") && event.target !== $("story-back") && !event.target.matches("[data-voice]")) {
    event.preventDefault();
    if (!event.repeat) $("story-next").click();
    return;
  }
  if (dialogue && !event.repeat && event.code === "Escape") {
    event.preventDefault();
    impact.button("back");
    dialogue = null;
    $("story").hidden = true;
    state = createCombat();
    finish();
    return;
  }
  if (!mode || event.repeat) return;
  if (["ArrowLeft", "ArrowRight"].includes(event.code) && game.dataset.screen === "fight") {
    event.preventDefault();
    evade(event.code === "ArrowLeft" ? -1 : 1);
    return;
  }

  if (event.code === "Escape") {
    event.preventDefault();
    $("pause").click();
    return;
  }
  if (mode !== "keyboard") return;
  const lane = punchKeys.indexOf(event.code);
  if (lane !== -1) {
    directAim = false;
    mousePosition = null;
    strike(lane);
  }
  if (event.code === "Space" && event.target !== $("music") && !touchControls.contains(event.target)) {
    event.preventDefault();
    launchPalmShot(null, performance.now());
  }
});

function approachLane(enemy) {
  if (enemy.flying || reducedMotion.matches) return enemy.lane;
  const age = state.elapsed - enemy.born;
  if (state.elapsed - enemy.shiftAt < .32) {
    return enemy.fromLane + (enemy.lane - enemy.fromLane) * phase(state.elapsed - enemy.shiftAt, 0, .32);
  }
  const offset = Math.sin(age * 1.56 + enemy.born * 3.8) * .21 + Math.sin(enemy.born * 4) * .12;
  return enemy.lane + offset * phase(enemy.depth, .17, .56) * phase(age, 0, .9);
}

// 与实际按键共用命中判定。同一路只标最前方可击中的怪。
function drawPunchKeys(point, w, h, enabled) {
  const labels = [];
  const font = Math.max(16, Math.min(23, w * .016));
  const gap = font * 1.4;
  for (let lane = 0; lane < punchKeys.length; lane++) {
    const enemy = enabled ? punchTarget(state, lane) : null;
    laneGuide.children[lane].classList.toggle("aimed", !!enemy);
    if (!enemy || directAim) continue;
    const [x, feet] = point(approachLane(enemy), enemy.depth);
    const y = Math.min(feet + font * 1.1, h - 68);
    labels.push({ x, y, key: punchKeys[lane].slice(-1), urgent: enemy.grabUntil > state.elapsed });
  }
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "#020505";
  ctx.shadowBlur = 5;
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(4, 9, 10, .82)";
  for (const [i, label] of labels.entries()) {
    // 远处相邻目标透视收拢时，将字母上下错开。
    while (labels.slice(0, i).some(p => Math.abs(p.x - label.x) < gap && Math.abs(p.y - label.y) < gap)) {
      label.y -= gap;
    }
    const { x, y, key, urgent } = label;
    ctx.font = "600 " + Math.round(font * (urgent ? 1.15 : 1)) + "px Consolas, monospace";
    ctx.fillStyle = urgent ? "#ff9276" : "#fff3d9";
    ctx.strokeText(key, x, y);
    ctx.fillText(key, x, y);
  }
  ctx.restore();
}

function polygon(fill, points) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fill();
}

function drawEnemy(enemy, x, y, size, height, launch, targeted) {
  const crawler = enemy.type === "crawler";
  const brute = enemy.type === "brute";
  const winding = !enemy.flying && enemy.grabUntil > state.elapsed;
  const rushing = crawlerSurging(enemy, state.elapsed) || (!enemy.flying && (enemy.rushAt != null || enemy.grabUntil != null));
  const sway = reducedMotion.matches ? 0 : Math.sin(state.elapsed * (rushing ? 28 : 15) + enemy.born * 6) * .09;
  const body = !enemy.flying ? brute ? "#282522" : "#132021" : enemy.flight < .065 ? "#fff1bc" : "#d48053";
  ctx.save();
  const thrown = enemy.blastDepth !== undefined;
  ctx.translate(x, y);
  if (thrown) ctx.globalAlpha = Math.max(0, .82 - launch * 6);
  else if (enemy.flying) ctx.globalAlpha = Math.max(0, 1 - enemy.flight * 6);
  ctx.save();
  ctx.scale(size * (crawler || brute ? .98 : .64), size * .18);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, "#020507c2");
  shadow.addColorStop(.45, "#03070880");
  shadow.addColorStop(1, "#03070800");
  ctx.fillStyle = shadow;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  if (enemy.type === "walker" && enemy.stride < 1) ctx.scale(-1, 1);
  if (!enemy.flying && state.level !== 2 && enemy.depth < .86) {
    ctx.save();
    ctx.globalAlpha = .14 * (1 - phase(enemy.depth, .42, .86));
    ctx.transform(1, 0, (2 - enemy.lane) * .085, -.42, 0, 0);
    drawMonsterSprite(ctx, enemy, size, state.elapsed, rushing, reducedMotion.matches);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (thrown && launch > 0) {
    const direction = enemy.lane - 2 || Math.cos(enemy.born * 7);
    const arc = Math.min(1, launch / .61);
    const lift = (brute ? .105 : crawler ? .145 : .19) / (1 + enemy.blastDepth);
    ctx.translate(direction * size * arc, -height * lift * 4 * arc * (1 - arc));
    ctx.rotate(direction * arc * (brute ? .85 : 1.65));
    ctx.globalAlpha = Math.min(1, (1 - arc) * 3);
  } else if (!thrown && enemy.flying && !reducedMotion.matches) {
    const arc = Math.min(1, enemy.flight / .52);
    const side = enemy.hitKind === "leftHook" ? -1 : enemy.hitKind === "rightHook" ? 1 : 0;
    const lift = enemy.hitKind === "uppercut" ? .24 : enemy.hitKind === "downcut" ? .032 : .13;
    const mass = brute ? .73 : 1;
    const kick = Math.min(1, enemy.flight * 12);
    ctx.translate(side * size * .68 * kick, -height * mass * lift * 4 * arc * (1 - arc));
    ctx.rotate((side || (enemy.lane < 2 ? -1 : 1)) * mass * (.16 + arc * (side ? 2.5 : 1.3)));
    ctx.scale(1 + .09 * (1 - kick), 1 - .12 * (1 - kick));
    ctx.globalAlpha = Math.min(1, (1 - arc) * 4);
  }
  if (enemy.exposedUntil > state.elapsed && !enemy.flying) {
    const lean = reducedMotion.matches ? .13 : .34 * Math.sin(Math.PI * (state.elapsed - enemy.slippedAt) / .95);
    ctx.rotate(enemy.slipSide * lean);
    ctx.shadowColor = "#f3b574";
    ctx.shadowBlur = 12;
  } else if (enemy.staggerUntil > state.elapsed) ctx.rotate(.13);
  if (!enemy.flying && enemy.downAt != null) {
    const age = state.elapsed - enemy.downAt;
    const folded = reducedMotion.matches ? .5 : phase(age, 0, .18) * (1 - phase(age, 1.08, 1.55));
    ctx.rotate((enemy.lane < 2 ? 1 : -1) * folded * .95);
    ctx.scale(1, 1 - folded * .56);
    ctx.shadowColor = "#c15338";
    ctx.shadowBlur = 9;
  }
  if (!enemy.flying && enemy.windup != null) {
    ctx.shadowColor = "#ffc884";
    ctx.shadowBlur = 12;
  }
  if (winding) {
    const progress = 1 - (enemy.grabUntil - state.elapsed) / enemy.grabDuration;
    const glow = ctx.createRadialGradient(0, -size * .67, 0, 0, -size * .67, size);
    glow.addColorStop(0, "#fa562a99");
    glow.addColorStop(1, "#b7231100");
    ctx.fillStyle = glow;
    ctx.fillRect(-size, -size * 1.67, size * 2, size * 2);
    if (!reducedMotion.matches) ctx.rotate((enemy.lane <= 2 ? -1 : 1) * Math.sin(progress * Math.PI) * .14);
    ctx.filter = "sepia(.65) saturate(2.8) hue-rotate(-32deg) brightness(1.28)";
  } else if (targeted && !rushing) {
    ctx.filter = "brightness(1.22)";
    ctx.shadowColor = "#f2c7aa80";
    ctx.shadowBlur = 8;
  }
  if (!enemy.flying && enemy.depth > .55) ctx.globalAlpha = Math.max(.35, 1 - (enemy.depth - .55) * .95);
  const masks = mode === "keyboard" && !enemy.flying && enemy.depth <= .78 ? hitAreas : null;
  if (drawMonsterSprite(ctx, enemy, size, state.elapsed, rushing, reducedMotion.matches, masks)) {
    if (enemy.armored && !enemy.flying) {
      ctx.strokeStyle = "#fc8765";
      ctx.lineWidth = Math.max(2, size * .024);
      ctx.shadowColor = "#e23f27";
      ctx.shadowBlur = 6;
      ctx.beginPath();
      for (const x of [.16, .24]) {
        ctx.moveTo(size * x, -size * 1.14);
        ctx.lineTo(size * (x - .08), -size * .99);
      }
      ctx.stroke();
    }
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

// Keep the entrances in view on narrow phones. Extend the ceiling and
// foreground vertically while preserving the proportions around the doors.
function drawLocation(chapter, w, h, ratio) {
  if (!chapter?.map) {
    ctx.drawImage(stationBackdrop(w, h, ratio), 0, 0, w, h);
    return;
  }
  const image = chapter.map;
  if (!image.naturalWidth) {
    ctx.drawImage(stationBackdrop(w, h, ratio), 0, 0, w, h);
    return;
  }
  const sceneHeight = Math.min(h, w * .75);
  if (sceneHeight === h) {
    ctx.drawImage(image, 0, 0, w, h);
    return;
  }
  const inset = (h - sceneHeight) / 2;
  const breaks = [0, .25, .72, 1];
  const rows = [0, inset + .25 * sceneHeight, inset + .72 * sceneHeight, h];
  for (let i = 0; i < 3; i++) {
    ctx.drawImage(image, 0, image.naturalHeight * breaks[i], image.naturalWidth,
      image.naturalHeight * (breaks[i + 1] - breaks[i]), 0, rows[i], w, rows[i + 1] - rows[i]);
  }
}

function drawPlazaWater(w, horizon, near, point, effects, now) {
  const time = state.elapsed;
  const drops = touchLayout.matches ? 32 : 76;
  ctx.save();
  for (let i = 0; i < drops; i++) {
    const depth = ((i * .618 + time * (.85 + i % 4 * .13)) % 1);
    const beam = (i * .371) % 1;
    const x = w * (.07 + beam * .22 - depth * .018);
    const y = horizon - (1 - depth) * horizon * .39;
    const light = Math.sin(Math.PI * depth) * Math.sin(Math.PI * beam);
    ctx.strokeStyle = `rgba(183, 208, 216, ${light * (.12 + i % 5 * .035)})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 2, y + 3 + i % 7);
    ctx.stroke();
  }

  for (const enemy of state.enemies) {
    if (enemy.flying) continue;
    const stride = .38;
    const age = (time - enemy.born) % stride;
    if (age >= .25) continue;
    // Place the splash behind the foot that already moved on.
    const [x, y] = point(approachLane(enemy), enemy.depth + age * .14);
    const size = 3 + 8 * (y - horizon) / Math.max(1, near - horizon);
    const progress = age / .25;
    ctx.globalAlpha = Math.min(1, progress * 8) * (1 - progress) ** 2;
    ctx.beginPath();
    ctx.ellipse(x, y, size * (1 + age * 5), size * .25, 0, .3, 2.5);
    for (let drop = -2; drop <= 2; drop++) {
      const offset = drop * size * (.35 + age * 3);
      const lift = Math.sin(Math.PI * progress) * size * (1 - Math.abs(drop) * .26);
      ctx.moveTo(x + offset, y - lift);
      ctx.lineTo(x + offset * 1.12, y - lift + 2);
    }
    ctx.strokeStyle = "#bcd9deba";
    ctx.stroke();
  }

  for (const effect of effects) {
    if (effect.source !== "punch" && effect.source !== "collision") continue;
    const age = (now - effect.time) / effect.duration;
    ctx.strokeStyle = "#bbd2d66b";
    for (let ring = 0; ring < 5; ring++) {
      const phase = age * 1.5 - ring * .11;
      if (phase <= 0 || phase >= 1) continue;
      ctx.globalAlpha = Math.sin(Math.PI * phase) * (1 - age) * .75;
      const depth = effect.depth + ring * .095;
      const [x, y] = point(effect.lane, depth);
      ctx.beginPath();
      ctx.ellipse(x, y, (3 + phase * 18) / (1 + depth), 1 + phase * 2, 0, .35, 2.85);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// 用原画坐标约束雨痕，使它们随车窗移动，并止于窗框。
function drawWindowDrops(sw, sh, elapsed) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.lineCap = "round";
  const opacity = ctx.globalAlpha;
  for (let i = 0; i < 32; i++) {
    const x = sw * (.06 + ((i * 43) % 97) / 97 * .39);
    const phase = (elapsed / (3400 + i % 7 * 590) + i * .618) % 1;
    const y = sh * (.015 + .29 * phase ** 1.65);
    const radius = sh * (.00085 + (i % 4) * .00024);
    const length = sh * (.015 + .067 * phase);
    const trail = ctx.createLinearGradient(x, y - length, x, y);
    trail.addColorStop(0, "rgba(139,213,224,0)");
    trail.addColorStop(1, "rgba(139,213,224,.19)");
    ctx.globalAlpha = opacity * Math.min(1, phase * 6, (1 - phase) * 8);
    ctx.strokeStyle = trail;
    ctx.lineWidth = radius;
    ctx.beginPath();
    ctx.moveTo(x + radius, y - length);
    ctx.quadraticCurveTo(x - radius, y - length * .35, x, y);
    ctx.stroke();
    ctx.fillStyle = "rgba(203,241,248,.48)";
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// 只保留上一个实际画出的镜头。新图未解码时不切回章节封面。
function drawStoryShot(now, w, h, ratio) {
  const { shot, chapter } = dialogue;
  const stillMode = reducedMotion.matches;
  const ready = shot?.still?.naturalWidth;
  const next = ready ? shot : dialogue.view?.shot ?? chapter;
  if (!next?.still?.naturalWidth) {
    drawLocation(chapter, w, h, ratio);
    return;
  }
  if (dialogue.view?.shot.still !== next.still) {
    dialogue.previous = dialogue.view;
    dialogue.view = { shot: next, start: now };
  }
  const height = Math.min(h, w * 1.12);
  const view = dialogue.view;
  const age = now - view.start;
  const id = view.shot.imageId;
  const urgent = imageId => imageId === 23 || imageId === 51 || imageId === 71 || imageId === 82;
  const memory = imageId => imageId >= 56 && imageId <= 70;
  const blend = stillMode ? 1 : Math.min(1, age / (urgent(id) ? 110 : memory(id) ? 440 : 260));
  function paint({ shot, start }, alpha) {
    const { still, focus = .5, imageId } = shot;
    const sw = still.naturalWidth;
    const sh = still.naturalHeight * (shot.cropHeight ?? 1);
    const elapsed = now - start;
    const pullBack = imageId === 36 || imageId === 43 || imageId === 87 || imageId === 94;
    const t = Math.min(1, elapsed / (memory(imageId) ? 8500 : 6200));
    const glide = t * (2 - t);
    const push = urgent(imageId) ? .055 * (1 - Math.exp(-elapsed / 440)) : .033 * glide;
    const zoom = stillMode ? 1 : 1 + (pullBack ? .045 * (1 - glide) : push);
    const scale = Math.max(w / sw, height / sh) * zoom;
    const cw = w / scale, ch = height / scale;
    ctx.globalAlpha = alpha;
    ctx.drawImage(still, (sw - cw) * focus, (sh - ch) * .45, cw, ch, 0, 0, w, height);
    if (imageId === 18 && !stillMode) {
      ctx.save();
      ctx.scale(scale, scale);
      ctx.translate(-(sw - cw) * focus, -(sh - ch) * .45);
      drawWindowDrops(sw, sh, elapsed);
      ctx.restore();
    }
  }
  ctx.save();
  ctx.imageSmoothingQuality = "high";
  if (blend < 1 && dialogue.previous) {
    paint(dialogue.previous, 1);
    paint(view, blend * blend * (3 - 2 * blend));
  } else {
    dialogue.previous = null;
    paint(view, 1);
  }
  ctx.globalAlpha = 1;
  if (!stillMode && ready) {
    // 黑雨衣出现前，车厢照明短暂掉电。
    if (id === 18 && age < 500) {
      ctx.fillStyle = `rgba(1,6,8,${.82 * Math.sin(Math.PI * age / 500) ** 2})`;
      ctx.fillRect(0, 0, w, height);
    }
    const pulse = dialogue.pulse;
    if (pulse) {
      const t = Math.max(0, now - pulse.at) / (pulse.warning ? 650 : 220);
      if (t < 1) {
        const x = w * (pulse.warning ? .68 : .5 + pulse.pan * .54);
        const y = height * (pulse.warning ? .04 : .44);
        const light = ctx.createRadialGradient(x, y, 0, x, y, Math.min(w, height) * .78);
        const warm = id === 93 || id === 94;
        light.addColorStop(0, pulse.warning ? "#ff4720" : warm ? "#ffd296" : "#bfe5f0");
        light.addColorStop(1, "transparent");
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        ctx.globalAlpha = (pulse.warning ? .42 : warm ? .055 : .14) * (1 - t) ** 2;
        ctx.fillStyle = light;
        ctx.fillRect(0, 0, w, height);
        ctx.restore();
      }
    }
  }
  if (height < h) {
    const shade = ctx.createLinearGradient(0, height * .75, 0, height);
    shade.addColorStop(0, "transparent");
    shade.addColorStop(1, "#090e0f");
    ctx.fillStyle = shade;
    ctx.fillRect(0, height * .75, w, h - height * .75);
  }
  ctx.restore();
}

function drawReflection(w, h, horizon) {
  const { at, side } = state.reflection;
  const age = state.elapsed - at;
  if (age < 0 || age > 1.65) return;
  ctx.save();
  ctx.translate(side < 0 ? 0 : w, horizon + h * .28);
  ctx.scale(-side, 1);
  const opacity = phase(age, 0, .58) * (1 - phase(age, 1.12, 1.65));
  ctx.globalAlpha = opacity * (reducedMotion.matches ? .18 : .36);
  ctx.globalCompositeOperation = "screen";
  ctx.filter = "grayscale(1) blur(2px)";
  const figure = { type: "walker", depth: .6, born: 0 };
  drawMonsterSprite(ctx, figure, h * .48, 0, false, true);
  ctx.restore();
}

function drawOutage(w, h, point) {
  const { start, lane } = state.haunting;
  const t = state.elapsed - start;
  const [x, y] = point(lane, .65);
  const dim = phase(t, 0, .36) * (1 - phase(t, .93, 1.65));
  ctx.save();
  ctx.globalAlpha = dim * (reducedMotion.matches ? .32 : .92);
  const light = ctx.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * .49);
  light.addColorStop(0, "#70211588");
  light.addColorStop(.48, "#160c0ce0");
  light.addColorStop(1, "#020405");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function signalAmbush() {
  const reflection = state.reflection;
  if (reflection && !reflection.heard && state.elapsed >= reflection.at) {
    reflection.heard = true;
    impact.knock("glass", 2, reflection.side * .91);
  }
  if (stageCue?.attacker?.flying) {
    stageCue = null;
    $("stage-cue").hidden = true;
  }
  const event = state.haunting;
  if (event && !event.heard) {
    event.heard = true;
    const pan = (event.lane - 2) * .43;
    impact.knock("iron", 1, pan);
    impact.play(145, 31, .84, .15, "sine", pan);
    showStageCue("断电", "盯住亮处，趁它扑来前出拳", 1.38);
    stageCue.attacker = event.enemy;
  }
  for (const enemy of state.enemies) {
    if (enemy.flying) continue;
    const pan = (enemy.lane - 2) * .43;
    if (enemy.downAt != null && !enemy.downHeard) {
      enemy.downHeard = true;
      impact.knock("hand", 2, pan);
      showStageCue("它还在动", "趁它倒地，再补一拳", 1.35);
      stageCue.attacker = enemy;
    }
    if (enemy.rushAt != null && !enemy.rushHeard) {
      enemy.rushHeard = true;
      impact.crack(.3, .17, pan, 480);
    }
  }
}

function drawInspector(w, h, near) {
  const { phase, left, duration, safe, hp } = state.boss;
  const t = 1 - left / duration;
  const warning = phase === "warn";
  const still = reducedMotion.matches;
  const reach = phase === "hurt" ? (1 - t) ** 3 : phase === "slip" ? Math.sin(Math.PI * t) : 0;
  const entry = phase === "enter" ? (1 - t) ** 2 : 0;
  const drop = phase === "fall" ? t * t : 0;
  const recoil = phase === "recoil" ? (1 - t) ** 3 : 0;
  const motion = still ? 0 : 1;
  const height = Math.min(h * .84, w * 1.26) * (1 + motion * (.22 * reach - .44 * entry - .16 * recoil));
  const width = height * 2 / 3;
  const x = w * .5 - safe * w * motion * (.15 * reach + (warning ? .045 * t : 0));
  const y = near - height + motion * (drop * height + Math.sin(state.elapsed * 3) * h * .003);
  ctx.save();
  if (warning) {
    const edge = safe === 1 ? 0 : w;
    const wash = ctx.createLinearGradient(edge, 0, w * .53, 0);
    wash.addColorStop(0, `rgba(206,49,23,${.22 + t * .47})`);
    wash.addColorStop(1, "rgba(148,38,20,0)");
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalAlpha = 1 - drop;
  ctx.fillStyle = "#040708a0";
  ctx.beginPath();
  ctx.ellipse(x, near, width * .33, height * .029, 0, 0, 2 * Math.PI);
  ctx.fill();
  if (inspector.naturalWidth) ctx.drawImage(inspector, x - width / 2, y, width, height);
  if (phase === "open" || hp > 0) {
    const tx = x + width * .14, ty = y + height * .31;
    const glow = ctx.createRadialGradient(tx, ty, 0, tx, ty, width * .28);
    glow.addColorStop(0, phase === "open" ? "#ffda8aee" : "#ec402867");
    glow.addColorStop(1, "transparent");
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = glow;
    ctx.fillRect(tx - width / 3, ty - width / 3, width * .67, width * .67);
  }
  ctx.restore();
}

function drawGuard(w, h, now, step) {
  const still = reducedMotion.matches;
  const unit = Math.min(h, w * .94);
  const swing = state.swing;
  const age = swing ? now - swing.start : Infinity;
  const reach = still ? 0 : phase(age, 0, 80) * (1 - phase(age, 110, 320));
  if (guardArt.naturalWidth) for (const side of [-1, 1]) {
    const extension = side === swing?.side ? reach : 0;
    const breath = still ? 0 : Math.sin(state.elapsed * 2.6 + side * .55) * unit * .006;
    const restX = w * (.5 + side * .36) + step * unit * .08;
    const restY = h - unit * .13 + breath - (touchLayout.matches ? 58 : 0);
    const x = restX + ((swing?.x ?? restX) - restX) * extension;
    const y = restY + (Math.max(h * .22, swing?.y ?? restY) - restY) * extension;
    const extended = extension > .39;
    const width = unit * (extended ? .36 : .24);
    const angle = Math.atan2(x - w * (.5 + side * .45), h + unit * .13 - y);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(side, 1);
    const length = Math.max(width * 2.1, Math.hypot(x - w * (.5 + side * .45), h - y) * 1.36);
    ctx.globalAlpha = .92;
    ctx.drawImage(guardArt, extended ? 594 : 0, 0, extended ? 660 : 570, 1254,
      -width * .5, -width * (extended ? .21 : .38), width, length);
    ctx.restore();
  }
  if (directAim && mousePosition && !state.boss) {
    const { x, y } = mousePosition;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = canvas.classList.contains("in-reach") ? "#ff9874" : "#fff3db";
    ctx.strokeStyle = "#090a0ad9";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }
}

function draw(now) {
  if (game.dataset.screen === "result" && state.result === "lost") {
    if (canvas.width !== Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)) ||
        canvas.height !== Math.round(canvas.clientHeight * Math.min(devicePixelRatio, 2))) {
      drawAftermath(1);
    }
    return;
  }
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (rescue) {
    const chapter = chapters.at(-1);
    const still = chapter.still;
    if (still.naturalWidth) {
      const sourceHeight = still.naturalHeight * (chapter.cropHeight ?? 1);
      const target = rescue.label === undefined || reducedMotion.matches ? 0 : 1;
      reachBlend += (target - reachBlend) * .15;
      const scale = Math.max(w / still.naturalWidth, h / sourceHeight) * (1 + reachBlend * .11);
      const sw = w / scale;
      const sh = h / scale;
      ctx.drawImage(still, (still.naturalWidth - sw) * chapter.focus, (sourceHeight - sh) * .42, sw, sh, 0, 0, w, h);
    } else drawLocation(chapter, w, h, ratio);
    firstPersonHands.draw(ctx, w, h, now);
    return;
  }
  if (game.dataset.screen === "story") {
    drawStoryShot(now, w, h, ratio);
    if (exitLightAt !== null) {
      const progress = reducedMotion.matches ? 1 : Math.min(1, (now - exitLightAt) / 1100);
      const coolLight = ctx.createLinearGradient(0, 0, w, 0);
      coolLight.addColorStop(0, "transparent");
      coolLight.addColorStop(1, `rgba(170,212,219,${progress * .24})`);
      ctx.fillStyle = coolLight;
      ctx.fillRect(0, 0, w, h);
    }
    return;
  }
  if (game.dataset.screen === "menu" || game.dataset.screen === "result") return;
  const center = w * .5;
  const chapter = chapters[state.level];
  const sceneHeight = Math.min(h, w * .75);
  const horizon = chapter.map ? (h - sceneHeight) / 2 + sceneHeight * chapter.horizon : h * stationHorizon();
  const dockTop = mode === "keyboard" && touchLayout.matches ? touchControls.offsetTop : h;
  const near = Math.min(h * .94, Math.max(horizon + 28, dockTop - 12));
  const scale = depth => 1 / (1 + Math.max(0, depth) * (2.3 + 1.7 * depth));
  const bodySize = Math.min(h * .46, w * .275);
  const point = (lane, d) => {
    if (!chapter.origins) {
      const spread = .195 * (1 - phase(d, .52, 1.15) * .66) / (1 + Math.max(0, d) * .68);
      return [center + (lane - 2) * w * spread, horizon + (near - horizon) * scale(d)];
    }
    const left = Math.max(0, Math.min(3, Math.floor(lane)));
    const origin = chapter.origins[left] + (lane - left) * (chapter.origins[left + 1] - chapter.origins[left]);
    const approach = Math.max(0, (scale(d) - scale(1.15)) / (1 - scale(1.15)));
    const closeX = .5 + (lane - 2) * .18;
    return [w * (origin + (closeX - origin) * approach), horizon + (near - horizon) * approach];
  };
  const effects = impact.active(now);
  const [kickX, shakeY, zoom] = impact.offset(effects, now);
  const stepAge = state.elapsed - state.step?.at;
  const step = !state.boss && !state.echo && !reducedMotion.matches && stepAge < .75
    ? state.step.side * phase(stepAge, 0, .15) * (1 - phase(stepAge, .29, .75)) : 0;
  const shakeX = kickX - step * Math.min(w * .05, 48);
  const blast = effects.findLast(effect => effect.source === "blast");
  const age = blast ? Math.max(0, now - blast.time) : 0;
  // 场景与敌人共用镜头，限制偏移避免小屏幕露出画布边缘。
  const recoil = Math.max(zoom, Math.abs(shakeX) * 2 / w, Math.abs(shakeY) * 2 / h);
  ctx.translate(shakeX - w * recoil / 2, shakeY - h * recoil / 2);
  ctx.scale(1 + recoil, 1 + recoil);
  if (chapter.map) drawLocation(chapter, w, h, ratio);
  if (state.boss) drawInspector(w, h, near);
  if (!chapter.map) ctx.drawImage(stationBackdrop(w, h, ratio), -12, -8, w + 24, h + 16);
  if (state.level === 0) drawStationMist(ctx, w, h, state.elapsed, reducedMotion.matches);
  if (state.level === 1 && !reducedMotion.matches) drawPlazaWater(w, horizon, near, point, effects, now);
  if (state.haunting) drawOutage(w, h, point);
  if (state.reflection && !state.boss && !state.echo) drawReflection(w, h, horizon);
  if (state.level === 2 && announcedDoor !== null) {
    const doorX = w * [.16, .5, .84][announcedDoor];
    const beat = Math.min(1, Math.max(0, state.spawnAt - state.elapsed) / 1.25);
    ctx.beginPath();
    ctx.strokeStyle = "rgba(212, 190, 144, .52)";
    ctx.lineWidth = 1.5;
    const radius = reducedMotion.matches ? .04 : .05 - .027 * beat;
    ctx.ellipse(doorX, horizon, w * radius, sceneHeight * .01, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const charging = palmShot?.state === state;
  let target = null;
  if (!charging && (!blast || age > 400)) {
    if (mode === "keyboard" && touchLayout.matches) target = punchTarget(state, state.aim);
    else if (mode === "camera" && gesture?.hasFace) target = punchTarget(state, null);
  }
  if (charging || blast) {
    const origin = charging ? palmShot : blast.origin ?? { x: .5, y: .82 };
    drawPressure(ctx, w, h, horizon, near, charging ? now - palmShot.start - CHARGE_MS : age,
      origin, state.level, reducedMotion.matches, touchLayout.matches);
  }
  const hovered = mousePosition && aimedEnemy(mousePosition);
  canvas.classList.toggle("in-reach", Boolean(hovered || state.boss?.phase === "open"));
  canvas.classList.toggle("free-aim", !!(directAim && mousePosition && !state.boss && !state.echo));
  hitAreas.length = 0;
  for (const enemy of [...state.enemies].sort((a, b) => b.depth - a.depth)) {
    const thrown = enemy.blastDepth !== undefined && !reducedMotion.matches;
    const launch = thrown ? Math.max(0, (blast ? age : 1300) - enemy.blastDepth * PRESSURE_MS) / 1000 : 0;
    const depth = thrown ? enemy.blastDepth + launch * 2.35 : enemy.depth;
    const lane = approachLane(enemy);
    const [x, y] = point(lane, depth);
    const size = bodySize * scale(depth) * (enemy.type === "brute" ? .86 : 1 + (1 - (enemy.stride ?? 1)) * .48);
    drawEnemy(enemy, x, y, size, h, launch, enemy === target || enemy === hovered);
  }
  if (state.level === 3 && game.dataset.screen === "fight") {
    const doorX = w * .91;
    const doorY = horizon + sceneHeight * .11;
    const size = Math.min(w, h);
    const traveler = state.evacuation % 1;
    ctx.save();
    if (doorThreat) {
      const glow = ctx.createRadialGradient(doorX, doorY - size * .14, 0, doorX, doorY - size * .14, size * .18);
      glow.addColorStop(0, "#ba342865");
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(doorX - size * .18, doorY - size * .32, size * .36, size * .36);
    }
    const silhouette = (frame, x, y, height) => {
      if (!people.naturalWidth) return;
      const width = height * .627;
      ctx.drawImage(people, frame * 627, 125, 627, 1000, x - width / 2, y - height, width, height);
    };
    silhouette(0, doorX, doorY, size * .23);
    if (traveler > 0 && traveler < 1) {
      ctx.globalAlpha = Math.sin(Math.PI * traveler);
      silhouette(1, doorX - traveler * w * .30, doorY + traveler * h * .08, size * .14);
    }
    ctx.restore();
  }

  if (state.echo && whiteShirt.naturalWidth) {
    const echo = state.echo;
    const zoom = reducedMotion.matches ? 1 : 1 + echo.steps * .17;
    const scale = Math.max(w / whiteShirt.naturalWidth, h / whiteShirt.naturalHeight) * zoom;
    const width = whiteShirt.naturalWidth * scale, height = whiteShirt.naturalHeight * scale;
    ctx.save();
    ctx.globalAlpha = Math.min(.96, .79 + echo.steps * .065) * Math.min(1, ((echo.failed ? .75 : 2.8) - echo.quiet) * 2);
    ctx.drawImage(whiteShirt, (w - width) / 2, (h - height) * .22, width, height);
    ctx.restore();
  }
  if (!state.echo && !state.boss && mode === "keyboard" && !touchLayout.matches && game.dataset.screen === "fight" && !state.killer) {
    drawPunchKeys(point, w, h, !charging && (!blast || age > 400));
  }
  impact.draw(ctx, effects, now, (lane, depth) => [...point(lane, depth), bodySize * scale(depth)]);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (mode === "keyboard" && !state.echo && !state.killer && game.dataset.screen === "fight") drawGuard(w, h, now, step);
  if (mode === "camera" || mode === "practice") firstPersonHands.draw(ctx, w, h, now);

  if (state.killer) {
    const [x, y] = point(state.killer.lane, 0);
    return { x: x + shakeX, y: y + shakeY, size: bodySize, w, h };
  }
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
    if (calibration instanceof VerticalCalibration) {
      setText("practice-title", "个人校准　" + (calibration.samples.length+1) + " / 4");
      setText("practice-note","上挥从胸前开始，下砸从脸旁开始。各两次，挥完慢慢收回。");
      return;
    }
    const complete = practiced.size === practiceCards.size;
    setText("practice-title", !tracked ? "先对准摄像头" : complete ? "手势就绪" : "试挥拳和张掌");
    setText("practice-note", !tracked ? "让脸进入取景框，留出双手挥拳的空间。"
      : gesture.handCount === 0 ? "没看到手。把手移回取景框，再握拳挥出。"
        : "前挥、上下勾、左右扫都能出拳。原地张开一只手可以试放冲击波。");
    setText("fight", complete ? "进入站台" : "跳过练习，开始战斗");
  } else {
    setText("hint", !tracked ? "追踪中断 · 战斗暂停，请回到取景框"
      : state.boss ? "侧倾闪避，回正后再闪。也可按左右方向键。"
      : state.echo ? "保持脸部在画面内，放下双手。"
      : gesture.handCount === 0 ? "未检测到手 · 将手移回取景框"
      : state.energy === MAX_ENERGY ? "能量已满 · 张开一只手释放冲击波"
        : "直拳打最近 · 左右摆拳打对应一侧");
  }
}

let scare = null;

function startScare(now) {
  const { type, lane } = state.killer;
  const pan = (lane - 2) * .35;
  // Combat has removed the attacker. Capture the remaining scene before hiding
  // the touch controls, since their height determines where the lane ends.
  const origin = draw(now);
  const scene = document.createElement("canvas");
  scene.width = canvas.width;
  scene.height = canvas.height;
  scene.getContext("2d").drawImage(canvas, 0, 0);
  const blur = document.createElement("canvas");
  blur.width = Math.ceil(origin.w / 5);
  blur.height = Math.ceil(origin.h / 5);
  const soft = blur.getContext("2d");
  soft.filter = "blur(2px) brightness(.48)";
  soft.drawImage(scene, -6, -6, blur.width + 12, blur.height + 12);
  const pose = type === "inspector"
    ? { closeup: inspector.naturalWidth ? inspector : scene, image: inspector, size: 1, cx: .5, cy: .14, feet: 1, span: .5 }
    : type === "echo"
    ? { closeup: whiteShirt.naturalWidth ? whiteShirt : scene, image: whiteShirt, size: 1, cx: .5, cy: .25, feet: 1, span: .5 }
    : deathPose(type);
  scare = { start: now, pan, type, origin, scene, blur, pose, still: reducedMotion.matches };
  game.dataset.screen = "scare";
  laneGuide.hidden = true;
  setText("hint", "");
  syncMusic();
  hud.hidden = preview.hidden = touchControls.hidden = battleControls.hidden = true;
  $("stage-cue").hidden = true;
  if (!scare.still) impact.crack(.19, .075, pan, 850);
}

function phase(time, from, to) {
  const t = Math.max(0, Math.min(1, (time - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

// Reopen on the empty location. Keep the final frame under the result controls.
function drawAftermath(light) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
  if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
  ctx.save();
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = "#030304";
  ctx.fillRect(0, 0, w, h);
  if (light > 0) {
    const tilt = reducedMotion.matches ? 0 : (state.killer.lane < 2 ? -1 : 1) * (.12 + .04 * (1 - light));
    const scale = 1.16 + Math.abs(Math.sin(tilt)) * Math.max(w / h, h / w);
    ctx.translate(w / 2, h * .44);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);
    ctx.translate(-w / 2, -h / 2);
    ctx.globalAlpha = light * .64;
    drawLocation(chapters[state.level], w, h, ratio);
  }
  ctx.restore();
}

function drawScare(now) {
  const { start, type, origin, scene, blur, pose: p, still, pan } = scare;
  const age = now - start;
  const blackout = still ? 1100 : 1540;
  const recover = blackout + 660;
  const end = recover + 1050;
  if (age >= blackout) {
    drawAftermath(phase(age, recover, end));
    if (age >= end) {
      scare = null;
      finish();
    }
    return;
  }
  const { w, h } = origin;
  const rush = still ? 1 : Math.min(1, age / 245);
  if (!still && age >= 225 && !scare.hit) {
    scare.hit = true;
    impact.crack(.2, .21, pan * .3, 1300);
    impact.play(132, 31, .65, .32, "sine");
    impact.play({ walker: 480, crawler: 760, brute: 175, echo: 320, inspector: 220 }[type], 65, .46, .09, "triangle", pan * .3);
    impact.play(1920, 1740, 1.55, .018, "sine");
  }
  const fall = still ? 0 : phase(age, 430, blackout);
  const travel = rush * rush * (3 - 2 * rush);
  const shake = still ? 0 : Math.exp(-Math.abs(age - 235) / 86);
  const zoom = 1 + .1 * shake + .17 * fall;
  ctx.save();
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  ctx.drawImage(scene, 0, 0, w, h);
  ctx.globalAlpha = travel;
  ctx.drawImage(blur, 0, 0, w, h);
  ctx.globalAlpha = 1;

  // Accelerate the original transparent body towards the lens, keeping its
  // face on a continuous path from the lane to the centre of the screen.
  const first = origin.size * p.size;
  const x = origin.x + (p.cx - .5) * first;
  const y = origin.y + (p.cy - p.feet) * first;
  const side = first + (h * .88 / p.span - first) * rush ** 3;
  // The view tips as the player loses balance, then the edges close in.
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((pan < 0 ? -1 : 1) * (.075 * fall + .023 * shake * Math.sin(age * .061)));
  ctx.translate(-w / 2, -h / 2 - h * .072 * fall);
  const dx = w * .016 * shake * Math.sin(age * .14);
  const dy = h * .018 * shake * Math.cos(age * .11);
  // Cut on impact. Dissolving between different poses creates a second face.
  const closeup = p.closeup && (type === "echo" || rush >= .95 || !p.image.naturalWidth);
  if (!closeup && p.image.naturalWidth) {
    const extent = side * zoom;
    ctx.drawImage(p.image, p.x, p.y, p.width, p.height,
      x + (w / 2 - x) * travel + dx - p.cx * extent,
      y + (h / 2 - y) * travel + dy - p.cy * extent, extent, extent);
  }
  if (closeup) {
    const image = p.closeup;
    const focus = w >= h ? .5 : { walker: .46, crawler: .5, brute: .675, echo: .5, inspector: .5 }[type];
    const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight) * (zoom + (still ? 0 : .045) + (type === "echo" ? .45 + travel * .65 : 0));
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    ctx.drawImage(image, w / 2 - width * focus + dx, (h - height) * (type === "inspector" ? .09 : type === "echo" ? .16 : .5) + dy, width, height);
  }
  ctx.restore();
  // A brief impact occlusion masks the cut from sprite to portrait.
  const blink = still ? 0 : phase(age, 185, 231) * (1 - phase(age, 235, 308));
  const fade = phase(age, still ? 500 : 740, blackout);
  ctx.translate(w / 2, h / 2);
  ctx.scale(w / 2, h / 2);
  const edge = ctx.createRadialGradient(0, 0, .06, 0, 0, 1.36);
  edge.addColorStop(0, "transparent");
  edge.addColorStop(1, "#030304");
  ctx.fillStyle = edge;
  ctx.globalAlpha = Math.min(1, .42 * travel + fall);
  ctx.fillRect(-1, -1, 2, 2);
  ctx.fillStyle = "#030304";
  ctx.globalAlpha = Math.max(blink * .84, fade);
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function frame(now) {
  const dt = Math.min(.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (game.dataset.screen === "platform") {
    if (!document.hidden && exploration) {
      const previous = exploration.pursuit;
      exploration.update(dt);
      if (exploration && previous !== exploration.pursuit) syncMusic();
    }
    requestAnimationFrame(frame);
    return;
  }
  if (scare) {
    drawScare(now);
    requestAnimationFrame(frame);
    return;
  }
  if (pauseMenu.open) {
    requestAnimationFrame(frame);
    return;
  }
  if (stageCue && mode && !document.hidden) {
    stageCue.remaining -= dt;
    if (stageCue.remaining <= 0) {
      stageCue = null;
      $("stage-cue").hidden = true;
    }
  }
  if (rescue && input && !document.hidden) {
    try {
      const sample = input.sample(now, false, true);
      if (sample?.frame) firstPersonHands.update(sample.frame, sample.hands, sample.faceSpan, now);
      if (sample?.hasFace && rescue.sample(sample.hands, now)) takeHand();
      else if (sample) setText("rescue-note", rescue.label !== undefined
        ? "手已经伸到了。现在握拳拉住他。" : "把张开的手伸到画面中央，再握拳。");
    } catch {
      input.stop();
      input = null;
      setText("rescue-note", "摄像头已中断。点「拉住他」继续。");
    }
  }
  if (input && mode && !document.hidden) {
    try {
      if (input.stream?.getVideoTracks().some(track => track.readyState === "ended")) {
        pauseCamera(null, true);
        requestAnimationFrame(frame);
        return;
      }
      const sample = input.sample(now, mode === "practice" || state.energy >= MAX_ENERGY, true);
      if (sample) {
        lastSample = now;
        gesture = sample;
        if (mode === "practice" && calibration instanceof VerticalCalibration) learnPunch(sample,now);
        if (mode === "camera") {
          const side = lean.sample(sample.faceX, sample.faceSpan, now, state.boss ? state.boss.phase === "enter" : state.elapsed < .65);
          if (side) evade(side);
        }
        if (sample.frame) firstPersonHands.update(sample.frame, sample.hands, sample.faceSpan, now);
        if (sample.punches.length) {
          const names = [...new Set(sample.punches.map(({ kind }) => punchNames[kind]))];
          setText("attack-callout", (mode === "practice" ? "已识别 · " : "") + names.join(" + "));
          attackUntil = now + 490;
        }
        if (mode === "practice") {
          if (calibration?.results && calibration.results.length < 40 && !calibration.detected && sample.punches.length) {
            calibration.detected = sample.punches[0].kind;
            showCalibration();
          }
          if (sample.punches.length) {
            for (const { kind } of sample.punches) markPracticeMove(kind);
            impact.receive(sample.punches.map(punch => ({ ...punch, source: "punch", depth: .48 })), now);
          }
          if (sample.blast) {
            markPracticeMove("blast");
            setText("attack-callout", state.echo ? "" : "张掌 · 冲击波");
            attackUntil = now + 490;
            impact.receive([{ source: "blast" }], now);
          }
        } else {
          let hit = false;
          // Resolve side punches first so a simultaneous straight can pick a different enemy.
          const isWide = ({ kind }) => kind !== "leftHook" && kind !== "rightHook";
          const ordered = sample.punches.map(({ kind, intent }) => ({ kind: intent ?? kind }))
            .sort((a, b) => Number(isWide(a)) - Number(isWide(b)));
          for (const { kind } of ordered) {
            if (strike(null, kind)) hit = true;
          }
          if (!hit && sample.punches.length && !state.boss) state.feedback = "识别到出拳 · 范围内无目标";
          if (sample.blast) {
            launchPalmShot(sample.blastHand, now);
            setText("attack-callout", "张掌 · 冲击波");
            attackUntil = now + CHARGE_MS;
          }
        }
      }
    } catch (error) {
      console.error(error);
      pauseCamera(error);
    }
  }
  const tracked = Boolean(gesture?.hasFace && now - lastSample < 300);
  if (palmShot && (palmShot.state !== state || !mode)) palmShot = null;
  if (palmShot && !document.hidden && now - palmShot.start >= CHARGE_MS) {
    const { x, y } = palmShot;
    palmShot = null;
    shockwave(state, { x, y });
  }
  if (!document.hidden && (mode === "keyboard" || mode === "camera" && tracked)) {
    impact.receive(state.impacts.splice(0), now);
    const health = state.health;
    const runningTime = Math.min(dt, Math.max(0, (now - impact.freezeUntil) / 1000));
    const wasEcho = state.echo;
    const wasBoss = state.boss;
    if (runningTime > 0 && !stageCue?.holdsCombat) tick(state, runningTime);
    if (!wasBoss && state.boss) prepareInspector();
    for (const enemy of state.enemies) {
      if (enemy.flying || !(enemy.grabUntil > state.elapsed) || enemy.warnedAt === enemy.grabUntil) continue;
      enemy.warnedAt = enemy.grabUntil;
      const pan = (enemy.lane - 2) * .42;
      impact.crack(.27, .12, pan, 380);
      impact.play(68, 39, .34, .14, "sine", pan);
    }
    if (!state.result && !state.boss && !state.echo) signalAmbush();
    if (state.echo) {
      const echo = state.echo;
      if (!wasEcho) {
        palmShot = null;
        impact.knock("glass", 0, .7);
        showStageCue("白衬衫 · 停手", "", Infinity);
        $("stage-cue").classList.add("echo");
      }
      if (echo.last !== echo.heard && Number.isFinite(echo.last)) {
        echo.heard = echo.last;
        impact.knock("glass", echo.steps % 3, (echo.lane - 2) * .35);
      }
      const warning = echo.failed ? "它碰到了你 · 生命 −1" : echo.saved ? "线索替你挡了一次" :
        echo.guard ? "已识破 · 可抵消一次误攻" : `它跟了 ${echo.steps} 步 · 第三步受伤`;
      setText("stage-cue-detail", warning + "　不要出拳或放冲击波");
      $("stage-cue").style.setProperty("--quiet", echo.failed ? 0 : echo.quiet / 2.8);
    } else if (wasEcho) {
      stageCue = null;
      $("stage-cue").hidden = true;
      $("stage-cue").classList.remove("echo");
    }
    if (state.wave !== announcedWave) {
      announcedWave = state.wave;
      const clue = state.endless ? "" : waveClues[state.level][state.wave - 1];
      if (voiceEnabled && clue?.startsWith("同伴：")) {
        // 两段原声的响度相差约 3 dB，保留第一声略强的紧迫感。
        const trimDb = state.wave === 1 ? -1.8 : .6;
        soundtrack?.say("同伴", clue.slice(3), null, { position: "near", trimDb });
      }
      const last = !state.endless && state.wave === WAVE_COUNT - 1;
      showStageCue(last ? "最后一波" : `第 ${state.wave + 1} 波`, clue, clue ? 1.65 : .75);
    }
    impact.receive(state.impacts.splice(0), now);
    if (state.health < health && !state.killer) impact.play(88, 35, .24, .21);
    const door = upcomingDoor(state);
    if (door !== null && door !== announcedDoor) {
      const pan = (door - 1) * .8;
      impact.play(176, 170, .9, .22, "sine", pan);
      impact.play(419, 412, .55, .10, "sine", pan);
    }
    announcedDoor = door;
    const imminent = trainDoorThreat(state);
    if (imminent && !doorThreat) impact.play(540, 440, .28, .14, "triangle");
    doorThreat = imminent;
    if (musicEnabled && state.elapsed >= nextAmbience) {
      const level = state.level;
      nextAmbience = state.elapsed + [2.5, .64, 3.8, 1.8][level];
      if (level === 1) impact.play(740, 380, .12, .035, "sine", Math.sin(state.elapsed));
      else impact.crack(level === 2 ? .55 : .42, .038, 0, [370, 0, 230, 560][level]);
    }
    if (state.result === "won") clearChapter();
    else if (state.result === "lost" && state.killer) {
      startScare(now);
      drawScare(now);
      requestAnimationFrame(frame);
      return;
    } else if (state.result) finish();
  }
  const doorHint = state.level === 3 && !state.endless ? ` · 已下车 ${Math.floor(state.evacuation)} / 5${doorThreat ? " · 撤离暂停" : ""}`
    : announcedDoor === null ? "" : " · " + doorNames[announcedDoor];
  setText("wave", state.endless ? `无限 · 第 ${state.wave + 1} 波${doorHint}` : `${state.tuning.label} · 第 ${state.wave + 1} / ${WAVE_COUNT} 波${doorHint}`);
  $("health").value = state.health;
  const critical = state.health === 1 && game.dataset.screen === "fight";
  if (game.classList.contains("critical") !== critical) game.classList.toggle("critical", critical);
  $("energy").value = state.energy;
  setText("health-value", `${state.health} / ${$("health").max}`);
  setText("energy-value", `${state.energy} / ${MAX_ENERGY}`);
  gauges.dataset.ready = String(Boolean(mode === "keyboard" || mode === "camera") && state.energy === MAX_ENERGY);
  if (mode === "keyboard") {
    const disabled = String(state.energy < MAX_ENERGY || palmShot?.state === state);
    if (touchBlast.getAttribute("aria-disabled") !== disabled) touchBlast.setAttribute("aria-disabled", disabled);
  }
  const countering = state.elapsed - state.counterAt < .76 && !state.boss && !state.echo;
  $("combo").classList.toggle("riposte", countering);
  setText("combo", !mode ? "" : countering ? "截击" : state.elapsed - state.feedbackAt < .32 && state.feedback ? state.feedback
    : state.chain > 1 && state.elapsed - state.chainAt < 1.55 ? `${state.chain} 连击` : "");
  if (now >= attackUntil) setText("attack-callout", "");
  updateInspector();
  updateFootwork();
  const hideGuide = Boolean(state.boss) || mode !== "keyboard" || game.dataset.screen !== "fight" || touchLayout.matches;
  if (laneGuide.hidden !== hideGuide) laneGuide.hidden = hideGuide;
  if (!hideGuide) laneGuide.classList.toggle("mouse", directAim);
  if (mode === "keyboard" && touchLayout.matches) {
    for (const button of touchControls.querySelectorAll("[data-lane]")) {
      const threat = punchTarget(state, Number(button.dataset.lane));
      button.classList.toggle("urgent", threat?.grabUntil > state.elapsed);
    }
  }
  if (mode === "keyboard") {
    setText("hint", "");
  }
  updateCameraHud(tracked);
  draw(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
