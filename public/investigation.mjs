const $ = id => document.getElementById(id);
const cases = {
  28: ["车窗倒影", "你摊开了手。找出倒影里攥着的东西。", "点画面定位，或用方向键移动准星。"],
  38: ["手机录像", "他在哪一帧把开线的袖口递到了镜头前？", "拖动时间轴或播放关键帧，找到线头后定格。"],
  52: ["沉没钟楼", "谁在问你还在不在？", "逐扇门听。三下是问，两下是答。选中后再确认。"],
};
const frames = [39, 40, 41, 43, 44, 45, 48];
const stamps = ["00:00", "00:26", "01:08", "38:08", "39:20", "40:12", "41:00"];

export function investigate(id, imageFor, impact, done) {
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
