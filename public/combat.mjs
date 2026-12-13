export const MAX_HEALTH = 5;

// 只有亲自做过四次选择才能进入隐藏路线。跳章和跳过沿用原结局。
export const endings = {
  arrival: { name: "到站", result: "won" },
  loop: { name: "回程", result: "loop" },
  lostFound: { name: "失物招领", result: "won", hint: "照片里，有人一直指着袖口。" },
  borrowed: { name: "借声", result: "echo", hint: "它听过你的回答，还听过谁的声音？" },
  exchange: { name: "换班", result: "loop", hint: "两个人都记得暗号，谁拿着整张票？" },
  empty: { name: "空车", result: "won", hint: "你不出声，什么能替你把它引走？" },
};

export function resolveEnding({ evidence, window, gate, exit }) {
  if (exit === "together") {
    if (evidence === "photo" && window === "listen" && gate === "ticket") return "lostFound";
    if (evidence === "record" && window === "answer" && gate === "decoy") return "borrowed";
  }
  if (exit === "stay") {
    if (evidence === "photo" && window === "answer" && gate === "ticket") return "exchange";
    if (evidence === "record" && window === "listen" && gate === "decoy") return "empty";
    return "loop";
  }
  return "arrival";
}
export const CAMPAIGN_DIFFICULTIES = {
  story: { label: "剧情", health: 7, speed: .82, interval: 1.18 },
  standard: { label: "标准", health: MAX_HEALTH, speed: 1, interval: 1 },
  nightmare: { label: "噩梦", health: 3, speed: 1.22, interval: .83 },
};
export const MAX_ENERGY = 8;
export const WAVE_COUNT = 3;
export const LANE_COUNT = 5;
const patterns = [
  [2, 2, 0, 4, 1, 1, 3, 3, 2],
  [0, 0, 4, 4, 2, 2, 2, 1, 3, 1, 3],
  [1, 3, 1, 3, 2, 2, 0, 4, 2, 0, 4, 1, 3, 2],
];
const variants = [
  { 6: "crawler", 8: "crawler" },
  { 1: "crawler", 3: "crawler", 6: "brute", 8: "crawler", 10: "brute" },
  { 0: "crawler", 2: "crawler", 3: "crawler", 5: "brute", 6: "brute", 9: "crawler", 10: "crawler", 13: "brute" },
];

const routes = [
  patterns,
  [
    [0, 0, 3, 4, 1, 1, 4, 3, 0],
    [4, 1, 4, 0, 3, 3, 1, 0, 4, 1, 3],
    [0, 4, 1, 3, 0, 4, 3, 1, 4, 0, 1, 3, 0, 4],
  ],
  [
    [2, 2, 2, 0, 1, 0, 4, 3, 4],
    [1, 0, 1, 3, 4, 3, 2, 2, 2, 0, 1],
    [4, 3, 4, 2, 2, 2, 0, 1, 0, 3, 4, 3, 2, 2],
  ],
  [
    [1, 1, 3, 3, 2, 2, 2],
    [0, 4, 1, 3, 2, 2, 1, 3, 2],
    [0, 0, 4, 4, 1, 3, 2, 2, 2, 1, 3, 2],
  ],
];

function doorForLane(lane) {
  return lane < 2 ? 0 : lane === 2 ? 1 : 2;
}

export function upcomingDoor(state) {
  const lane = routes[state.level][state.wave % WAVE_COUNT][state.spawned];
  return state.level === 2 && lane !== undefined ? doorForLane(lane) : null;
}

export function crawlerSurging(enemy, elapsed) {
  return enemy.type === "crawler" && (elapsed - enemy.born) % 1.36 >= .52;
}

export function createCombat(level = 0, endless = false, difficulty = "standard") {
  const tuning = CAMPAIGN_DIFFICULTIES[endless ? "standard" : difficulty] ?? CAMPAIGN_DIFFICULTIES.standard;
  return {
    level, endless, tuning, route: {}, clues: [], echo: null, echoDone: false, boss: null,
    hauntSeed: Math.floor(Math.random() * 8), haunting: null,
    evacuation: 0,
    health: tuning.health, energy: 0, wave: 0, enemies: [], elapsed: 0,
    spawnAt: level === 2 ? 1.25 : .55, spawned: 0, nextWave: null, result: null, total: 0,
    chain: 0, best: 0, chainAt: -10, feedback: "", feedbackAt: -10,
    hurtAt: -10, killer: null, aim: 2, impacts: [],
  };
}

function defeat(state, enemy, source, kind) {
  const riposte = source === "punch" && (enemy.grabUntil > state.elapsed || enemy.exposedUntil > state.elapsed);
  enemy.flying = true;
  enemy.flight = 0;
  enemy.hitKind = kind;
  if (source === "blast") enemy.blastDepth = enemy.depth;
  state.total++;
  state.chain = state.elapsed - state.chainAt < 1.55 ? state.chain + 1 : 1;
  state.chainAt = state.elapsed;
  state.best = Math.max(state.chain, state.best);
  state.energy = Math.min(MAX_ENERGY, state.energy + (riposte ? 3 : 1));
  if (source !== "blast") state.impacts.push({ source, kind, type: enemy.type, lane: enemy.lane, depth: enemy.depth, chain: state.chain, riposte });
  if (riposte) {
    state.counterAt = state.elapsed;
    for (const other of state.enemies) {
      if (other.flying || other.depth > .5 || Math.abs(enemy.lane - other.lane) !== 1) continue;
      other.grabUntil = null;
      other.repelAt = state.elapsed;
      other.repelFrom = other.depth;
      other.staggerUntil = state.elapsed + .65;
    }
  }
}

export function punchTarget(state, lane, kind = "straight") {
  const center = (LANE_COUNT - 1) / 2;
  const matches = lane !== null ? enemy => enemy.lane === lane
    : kind === "leftHook" ? enemy => enemy.lane < center
      : kind === "rightHook" ? enemy => enemy.lane > center
        : () => true;
  return state.enemies.filter(e => !e.flying && e.depth <= 0.78 && matches(e))
    .reduce((nearest, enemy) => !nearest || enemy.depth < nearest.depth ? enemy : nearest, null);
}

// 白衬衫只在清场间隙出现。一次连续动作只算一次，避免双手同时出拳被重复处罚。
function imitate(state, lane) {
  const echo = state.echo;
  if (echo.failed || state.elapsed - echo.last < .32) return;
  echo.last = state.elapsed;
  echo.lane = lane ?? 2;
  echo.quiet = 0;
  if (echo.guard) {
    echo.guard = false;
    echo.saved = true;
    return;
  }
  echo.saved = false;
  echo.steps++;
  if (echo.steps >= 3) {
    echo.failed = true;
    state.health--;
    state.hurtAt = state.elapsed;
    if (!state.health) {
      state.killer = { type: "echo", lane: echo.lane };
      state.result = "lost";
    }
  }
}

export function startInspection(state) {
  state.wave = WAVE_COUNT - 1;
  state.evacuation = 5;
  state.enemies = [];
  state.nextWave = null;
  state.boss = { hp: 3, phase: "enter", left: 2.6, duration: 2.6, dodges: 0, safe: 0, turn: 0 };
}

function phase(boss, name, duration) {
  boss.phase = name;
  boss.duration = boss.left = duration;
}

export const STEP_RECOVERY = 1.25;
export function dodge(state, side) {
  const boss = state.boss;
  if (state.result || state.echo || Math.abs(side) !== 1) return false;
  if (!boss) {
    if (state.elapsed - state.step?.at < STEP_RECOVERY) return false;
    state.step = { at: state.elapsed, side };
    return true;
  }
  if (boss.phase !== "warn" || side !== boss.safe) return false;
  boss.dodges++;
  phase(boss, "slip", .64);
  return true;
}

function inspect(state, dt) {
  const boss = state.boss;
  boss.left -= dt;
  if (boss.left > 0) return;
  if (boss.phase === "fall") {
    state.result = "won";
  } else if (boss.phase === "warn") {
    state.health--;
    state.hurtAt = state.elapsed;
    if (!state.health) {
      state.killer = { type: "inspector", lane: 2 - boss.safe };
      state.result = "lost";
    }
    phase(boss, "hurt", 1.15);
  } else if (boss.phase === "slip" && boss.dodges >= 4 - boss.hp) {
    phase(boss, "open", 2.1 * state.tuning.interval);
  } else if (boss.phase === "open") {
    boss.dodges = 0;
    phase(boss, "miss", 1);
  } else {
    // 闪避方向随回合变化；受伤保留本轮已成功的闪避。
    boss.safe = [-1, 1, -1, -1, 1, 1, -1][boss.turn++ % 7];
    phase(boss, "warn", (1.05 + boss.hp * .32) * state.tuning.interval);
  }
}

function counter(state, kind, blast) {
  const boss = state.boss;
  if (boss.phase !== "open") return false;
  boss.hp--;
  boss.dodges = 0;
  state.feedbackAt = state.elapsed;
  state.feedback = "撕开票封";
  if (blast) {
    state.energy = 0;
    state.impacts.push({ source: "blast", origin: blast, victims: [] });
  } else {
    state.energy = Math.min(MAX_ENERGY, state.energy + 2);
    state.impacts.push({ source: "punch", lane: 2, depth: .04, kind, chain: 1 });
  }
  if (!boss.hp) state.total++;
  phase(boss, boss.hp ? "recoil" : "fall", boss.hp ? 1.1 : 1.6);
  return true;
}

export function punch(state, lane, kind = "straight", aimed) {
  if (state.result) return;
  if (state.boss) return counter(state, kind);
  if (state.echo) {
    imitate(state, lane);
    return false;
  }
  // Explicit null is a missed free-aim strike. Only directional controls auto-select.
  const target = aimed === undefined ? punchTarget(state, lane, kind)
    : aimed && state.enemies.includes(aimed) && !aimed.flying && aimed.depth <= .78 ? aimed : null;
  state.aim = target?.lane ?? lane ?? state.aim;
  state.feedbackAt = state.elapsed;
  state.feedback = target ? "" : "挥空";
  if (target) {
    if (target.grabUntil > state.elapsed || target.exposedUntil > state.elapsed) {
      target.armored = false;
      defeat(state, target, "punch", kind);
      return true;
    }
    if (target.trick === "return") {
      target.grabUntil = null;
      target.trick = null;
      target.downAt = state.elapsed;
      target.depth = Math.min(.74, Math.max(.46, target.depth + .09));
      state.feedback = "它还在动 · 补一拳";
      state.impacts.push({ source: "punch", lane: target.lane, depth: target.depth, kind, chain: 1 });
      return true;
    }
    if (target.armored) {
      target.grabUntil = null;
      target.armored = false;
      target.depth = Math.min(.78, target.depth + .10);
      target.staggerUntil = state.elapsed + .55;
      state.feedback = "破防 · 再打一拳";
      state.impacts.push({ source: "punch", lane: target.lane, depth: target.depth, kind, chain: 1 });
      return true;
    }
    defeat(state, target, "punch", kind);
  }
  return Boolean(target);
}

export function shockwave(state, origin) {
  if (state.result || state.energy < MAX_ENERGY) return false;
  if (state.boss) return counter(state, "blast", origin ?? { x: .5, y: .82 });
  if (state.echo) {
    imitate(state, 2);
    return false;
  }
  const victims = [];
  for (const enemy of state.enemies) {
    if (enemy.flying) continue;
    victims.push({ type: enemy.type, lane: enemy.lane, depth: enemy.depth });
    defeat(state, enemy, "blast");
  }
  state.energy = 0;
  state.impacts.push({ source: "blast", origin, victims });
  state.feedbackAt = state.elapsed;
  state.feedback = "冲击波";
  return true;
}

export function trainDoorThreat(state) {
  return !state.endless && state.level === 3 && state.enemies.some(enemy => !enemy.flying && enemy.type === "brute" && enemy.depth < .30);
}

// 每组三波互换停电和诈死的顺序，第一波保留原有教学节奏。
function trickFor(state, pattern, index) {
  if (!pattern) return null;
  const seed = state.hauntSeed + 13 * Math.floor(state.wave / WAVE_COUNT);
  const slot = pattern === 1 ? (seed & 2) : (seed & 4) ? 4 : 1;
  if (slot !== index) return null;
  return (seed & 1) === pattern - 1 ? "outage" : "return";
}

function ambush(state, enemy, dt) {
  if (enemy.trick === "outage" && enemy.depth <= .88) {
    enemy.trick = null;
    enemy.windup = state.elapsed;
    state.haunting = { start: state.elapsed, lane: enemy.lane, enemy };
  }
  const start = enemy.downAt ?? enemy.windup;
  if (start == null) return false;
  const delay = enemy.downAt != null ? 1.55 : .95;
  if (state.elapsed - start < delay) {
    if (enemy.windup != null && state.elapsed - start >= .36) enemy.depth = Math.min(.76, enemy.depth);
    return true;
  }
  if (enemy.rushAt == null) {
    enemy.rushAt = state.elapsed;
    enemy.rushFrom = enemy.depth;
  }
  // 只冲到中距离，最后一段始终按普通步速靠近。
  const progress = Math.min(1, (state.elapsed - enemy.rushAt + dt) / .48);
  enemy.depth = enemy.rushFrom + (.36 - enemy.rushFrom) * progress ** 2;
  if (progress === 1) enemy.rushAt = enemy.downAt = enemy.windup = null;
  return true;
}

export function tick(state, dt) {
  if (state.result) return;
  state.elapsed += dt;
  if (state.haunting && state.elapsed - state.haunting.start >= 1.65) state.haunting = null;
  if (state.boss) {
    inspect(state, dt);
    return;
  }
  if (state.echo) {
    const echo = state.echo;
    echo.quiet += dt;
    if (echo.quiet >= (echo.failed ? .75 : 2.8)) {
      state.echo = null;
      state.nextWave = state.elapsed + .48;
    }
    return;
  }
  const pattern = state.wave % WAVE_COUNT;
  const difficulty = state.endless ? Math.min(state.wave, 18) : 0;
  const schedule = routes[state.level][pattern];
  if (state.spawned < schedule.length && state.elapsed >= state.spawnAt) {
    const index = state.spawned++;
    const type = variants[pattern][index] ?? "walker";
    const lane = schedule[index];
    state.enemies.push({
      lane, depth: 1.15, flying: false, type, born: state.elapsed,
      stride: type === "walker" ? [1, .93, 1.12, .84, 1.04][(index + pattern) % 5] : 1,
      trick: type === "walker" ? trickFor(state, pattern, index) : null,
      armored: type === "brute" && state.level >= 2,
      sidestep: type === "crawler" && state.level === 1 ? lane + (lane < 2 ? 1 : -1) : null,
    });
    state.spawnAt = state.elapsed + Math.max(.20, ([.37, .43, .33][pattern] - difficulty * .008) * state.tuning.interval);
    // 近身的一组之后留出观察下一侧入口的空隙。
    if (index % 4 === 1) state.spawnAt += .71 * state.tuning.interval;
    else if (index % 4 === 3) state.spawnAt += .38 * state.tuning.interval;
    if (state.level === 1 && state.wave === 0 && state.route.window === "listen") state.spawnAt += .18;
    if (state.level === 2 && index + 1 < schedule.length && doorForLane(schedule[index]) !== upcomingDoor(state)) {
      state.spawnAt = state.elapsed + 1.25;
    }
  }
  const attackers = state.enemies.filter(enemy => !enemy.flying);
  for (const enemy of state.enemies.filter(enemy => enemy.flying)) {
    const previous = enemy.depth;
    enemy.depth += dt * 1.8;
    enemy.flight += dt;
    for (const other of attackers) {
      if (!other.flying && other.lane === enemy.lane && other.depth >= previous - 0.01 && other.depth <= enemy.depth + 0.03) {
        defeat(state, other, "collision");
      }
    }
  }
  for (const enemy of attackers) {
    if (enemy.flying) continue;
    if (enemy.repelAt != null) {
      const progress = Math.min(1, (state.elapsed - enemy.repelAt) / .32);
      enemy.depth = enemy.repelFrom + .23 * (1 - (1 - progress) ** 3);
      if (progress === 1) enemy.repelAt = null;
    }
    if (enemy.staggerUntil > state.elapsed) continue;
    if (ambush(state, enemy, dt)) continue;
    if (enemy.sidestep != null && enemy.depth < .97) {
      enemy.fromLane = enemy.lane;
      enemy.lane = enemy.sidestep;
      enemy.sidestep = null;
      enemy.shiftAt = state.elapsed;
    }
    const pace = enemy.type === "brute" ? .68 : enemy.type === "crawler"
      ? crawlerSurging(enemy, state.elapsed) ? 1.88 : .34
      : enemy.stride ?? 1;
    const before = enemy.depth;
    if (enemy.grabUntil != null) {
      if (state.elapsed >= enemy.grabUntil - .2 && state.elapsed - state.step?.at < .48) {
        enemy.grabUntil = null;
        enemy.depth = .23;
        enemy.slippedAt = state.elapsed;
        enemy.slipSide = -state.step.side;
        enemy.exposedUntil = enemy.staggerUntil = state.elapsed + .95;
        state.step.evaded = true;
        state.feedback = "闪开了 · 反击";
        state.feedbackAt = state.elapsed;
        continue;
      }
      if (state.elapsed < enemy.grabUntil) continue;
      enemy.depth = .18 * (1 - (state.elapsed - enemy.grabUntil) / .30);
    } else {
      enemy.depth -= dt * (.135 + pattern * .018 + difficulty * .004) * pace * state.tuning.speed;
      if (before > .18 && enemy.depth <= .18) {
        enemy.depth = .18;
        enemy.grabDuration = (enemy.type === "brute" ? 1.06 : enemy.type === "crawler" ? .66 : .84) * state.tuning.interval;
        enemy.grabUntil = state.elapsed + enemy.grabDuration;
        continue;
      }
    }
    if (enemy.depth <= 0) {
      state.health = Math.max(0, state.health - (enemy.type === "brute" ? 2 : 1));
      state.hurtAt = state.elapsed;
      if (!state.health) {
        state.killer = { type: enemy.type, lane: enemy.lane };
        break;
      }
    }
  }
  state.enemies = state.enemies.filter(e => e.flying ? e.flight < 0.72 && e.depth < 1.55 : e.depth > 0);
  const evacuationTarget = Math.min(5, (state.wave + 1) * 2);
  if (!state.endless && state.level === 3 && state.spawned > 0 && !trainDoorThreat(state)) {
    const seconds = state.route.gate === "ticket" ? 2.1 : 2.8;
    state.evacuation = Math.min(evacuationTarget, state.evacuation + dt / seconds);
  }
  if (!state.health) {
    state.result = "lost";
  } else if (state.spawned === schedule.length && state.enemies.length === 0) {
    if (!state.endless && state.level === 3 && state.evacuation < evacuationTarget) return;
    if (!state.endless && state.level > 0 && state.wave === 0 && !state.echoDone) {
      state.echoDone = true;
      state.echo = { steps: 0, last: -Infinity, lane: 2, quiet: 0, guard: state.clues.includes(state.level) };
      return;
    }
    state.nextWave ??= state.elapsed + 1.25;
    if (state.elapsed < state.nextWave) return;
    if (!state.endless && state.wave === WAVE_COUNT - 1) {
      if (state.level === 3) startInspection(state);
      else state.result = "won";
    } else {
      state.wave++;
      state.spawned = 0;
      state.spawnAt = state.elapsed + (state.level === 2 ? 1.25 : .15);
      state.nextWave = null;
    }
  }
}

export function readCheckpoint(raw) {
  try {
    const s = JSON.parse(raw);
    const valid = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max;
    if (s.version !== 1 || !valid(s.level, 3) || typeof s.difficulty !== "string" ||
        !Object.hasOwn(CAMPAIGN_DIFFICULTIES, s.difficulty) ||
        !valid(s.energy, MAX_ENERGY) || !valid(s.total, 10000) || !valid(s.best, 10000) ||
        !Array.isArray(s.clues) || !s.clues.every(n => valid(n, s.level) && n > 0) ||
        !s.route || typeof s.route !== "object" || Array.isArray(s.route) ||
        (s.checkpoint !== undefined && (s.checkpoint !== true || s.level !== 3))) return null;
    const choices = { evidence: ["photo","record"], window: ["listen","answer"], gate: ["ticket","decoy"] };
    for (const [key, value] of Object.entries(s.route))
      if (!Object.hasOwn(choices, key) || !choices[key].includes(value)) return null;
    const { level, difficulty, energy, total, best, route, clues, checkpoint } = s;
    return { level, difficulty, energy, total, best, route, clues, checkpoint };
  } catch { return null; }
}

export function achievements(cleared, discovered, badges) {
  return [
    ["末班车", "守住地铁站台", cleared.has(0)],
    ["目击者", "同一周目完成三次调查", badges.has("clues")],
    ["免票通行", "击败检票员", badges.has("boss")],
    ["毫发无伤", "检票员战中没有受伤", badges.has("perfect")],
    ["另一条路", "发现一个隐藏结局", [...discovered].some(id => endings[id]?.hint)],
    ["六张车票", "收集全部六个结局", discovered.size === Object.keys(endings).length],
  ];
}
