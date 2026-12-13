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
  [2, 2, 2, 2, 2, 1, 1, 3, 3],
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
    level, endless, tuning, route: {}, clues: [], echo: null, echoDone: false,
    evacuation: 0,
    health: tuning.health, energy: 0, wave: 0, enemies: [], elapsed: 0,
    spawnAt: level === 2 ? 1.25 : .55, spawned: 0, nextWave: null, result: null, total: 0,
    chain: 0, best: 0, chainAt: -10, feedback: "", feedbackAt: -10,
    hurtAt: -10, killer: null, aim: 2, impacts: [],
  };
}

function defeat(state, enemy, source, kind) {
  enemy.flying = true;
  enemy.flight = 0;
  enemy.hitKind = kind;
  if (source === "blast") enemy.blastDepth = enemy.depth;
  state.total++;
  state.chain = state.elapsed - state.chainAt < 1.55 ? state.chain + 1 : 1;
  state.chainAt = state.elapsed;
  state.best = Math.max(state.chain, state.best);
  state.energy = Math.min(MAX_ENERGY, state.energy + 1);
  if (source !== "blast") state.impacts.push({ source, kind, type: enemy.type, lane: enemy.lane, depth: enemy.depth, chain: state.chain });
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

export function punch(state, lane, kind = "straight") {
  if (state.result) return;
  if (state.echo) {
    imitate(state, lane);
    return false;
  }
  const target = punchTarget(state, lane, kind);
  state.aim = target?.lane ?? lane ?? state.aim;
  state.feedbackAt = state.elapsed;
  state.feedback = target ? "" : "挥空";
  if (target) {
    defeat(state, target, "punch", kind);
  }
  return Boolean(target);
}

export function shockwave(state, origin) {
  if (state.result || state.energy < MAX_ENERGY) return false;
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

export function tick(state, dt) {
  if (state.result) return;
  state.elapsed += dt;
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
    state.enemies.push({
      lane: schedule[index], depth: 1.15, flying: false,
      type: variants[pattern][index] ?? "walker", born: state.elapsed,
    });
    state.spawnAt = state.elapsed + Math.max(.20, ([.37, .43, .33][pattern] - difficulty * .008) * state.tuning.interval);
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
    const pace = enemy.type === "brute" ? .68 : enemy.type === "crawler"
      ? crawlerSurging(enemy, state.elapsed) ? 1.88 : .34
      : 1;
    enemy.depth -= dt * (.135 + pattern * .018 + difficulty * .004) * pace * state.tuning.speed;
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
      state.result = "won";
    } else {
      state.wave++;
      state.spawned = 0;
      state.spawnAt = state.elapsed + (state.level === 2 ? 1.25 : .15);
      state.nextWave = null;
    }
  }
}
