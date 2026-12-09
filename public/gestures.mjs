const cdn = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304";
const models = "https://storage.googleapis.com/mediapipe-models";
const distance = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

function laneAt(x) {
  return Math.max(0, Math.min(4, 2 + Math.round(x / .58)));
}

export class PunchTracker {
  constructor() {
    this.tracks = new Map();
  }

  reset() {
    this.tracks.clear();
  }

  sample(hands, head, now) {
    const punches = [];
    const aims = new Set();
    for (const [label, track] of this.tracks) {
      if (now - track.last > 210) this.tracks.delete(label);
    }
    for (const hand of hands) {
      if (hand.y < head.y || hand.size < .025) continue;
      const point = {
        x: (hand.x - head.x) / Math.max(.095, head.span),
        y: hand.y,
        size: hand.size / head.span,
        time: now,
      };
      let track = this.tracks.get(hand.label);
      if (!hand.curled) {
        // A single uncertain landmark frame during a fast punch should not reset its history.
        if (!track || now - track.lastFist > 85) continue;
      }
      if (!track) {
        track = { history: [], lastFist: now, last: now, strike: null };
        this.tracks.set(hand.label, track);
      }
      if (hand.curled) track.lastFist = now;
      track.last = now;
      aims.add(laneAt(point.x));

      if (track.strike) {
        const { start, end, forward } = track.strike;
        const retracted = forward
          ? point.size <= end.size - (end.size - start.size) * .56
          : Math.abs(point.x - start.x) <= .24;
        if (now - end.time >= 90 && retracted) {
          track.strike = null;
          track.history = [point];
        }
        continue;
      }

      track.history = track.history.filter(previous => now - previous.time <= 190);
      for (const start of track.history) {
        const duration = now - start.time;
        if (duration < 50) continue;
        const growth = point.size - start.size;
        const sideways = point.x - start.x;
        const forward = growth >= Math.max(.055, start.size * .13) && growth / duration >= .00045;
        const hook = Math.abs(sideways) >= .65 && Math.abs(sideways) / duration >= .0048
          && Math.abs(sideways) > Math.abs(point.y - start.y) / head.span * 1.7
          && point.size >= start.size * .93;
        if (!forward && !hook) continue;
        const lane = laneAt(point.x);
        punches.push(lane);
        track.strike = { start, end: point, forward };
        track.history = [];
        break;
      }
      if (!track.strike) track.history.push(point);
    }
    return { punches, aims: [...aims] };
  }
}

export class GestureInput {
  static async open(video, guide, onStatus) {
    if (!navigator.mediaDevices?.getUserMedia) throw Error("请从本机启动地址打开游戏。");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      audio: false,
    });
    let hand;
    let face;
    try {
      video.srcObject = stream;
      await video.play();
      onStatus("正在加载手势模型…");
      const vision = await import(cdn + "/vision_bundle.mjs");
      const files = await vision.FilesetResolver.forVisionTasks(cdn + "/wasm");
      hand = await vision.HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: models + "/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task" },
        runningMode: "VIDEO", numHands: 2,
      });
      face = await vision.FaceDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: models + "/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite" },
        runningMode: "VIDEO",
      });
      return new GestureInput(video, guide, stream, hand, face);
    } catch (error) {
      hand?.close();
      face?.close();
      stream.getTracks().forEach(track => track.stop());
      video.srcObject = null;
      throw error;
    }
  }

  constructor(video, guide, stream, hand, face) {
    Object.assign(this, { video, guide, stream, hand, face });
    this.lastVideo = -1;
    this.lastHand = -Infinity;
    this.lastFace = -Infinity;
    this.head = null;
    this.punchTracker = new PunchTracker();
    this.lastHead = -Infinity;
    this.heldAt = null;
    this.fired = false;
    this.guide.width = video.videoWidth;
    this.guide.height = video.videoHeight;
    video.parentElement.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  }

  stop() {
    this.stream.getTracks().forEach(track => track.stop());
    this.video.srcObject = null;
    this.hand.close();
    this.face.close();
  }

  sample(now, ready) {
    if (this.video.currentTime === this.lastVideo || now - this.lastHand < 32) return null;
    if (now - this.lastHand > 250) {
      this.heldAt = null;
      this.punchTracker.reset();
    }
    this.lastVideo = this.video.currentTime;
    this.lastHand = now;
    const { width, height } = this.guide;
    const aspect = width / height;
    if (now - this.lastFace >= 115) {
      this.lastFace = now;
      const faces = this.face.detectForVideo(this.video, now).detections;
      const box = faces.sort((a, b) => b.boundingBox.width - a.boundingBox.width)[0]?.boundingBox;
      if (box?.width > 0) {
        const x = 1 - (box.originX + box.width / 2) / width;
        const span = box.width / width;
        this.head = {
          y: Math.max(0, (box.originY - box.height * 0.12) / height),
          x: this.head ? this.head.x * .35 + x * .65 : x,
          span: this.head ? this.head.span * .65 + span * .35 : span,
        };
        this.lastHead = now;
      }
    }
    if (now - this.lastHead > 240) this.head = null;
    const result = this.hand.detectForVideo(this.video, now);
    const hands = result.landmarks.map((points, index) => {
      const wrist = points[0];
      const palm = points[9];
      const size = (distance(wrist, palm, aspect) * 2 + distance(points[5], points[17], aspect)) / 3;
      const curled = [8, 12, 16, 20].filter(tip =>
        distance(points[tip], wrist, aspect) < distance(points[tip - 2], wrist, aspect) * 1.04).length >= 3;
      const label = result.handedness?.[index]?.[0]?.categoryName ?? String(index);
      return { x: 1 - palm.x, y: palm.y, size, curled, label };
    });
    if (hands.length === 2 && hands[0].label === hands[1].label) {
      // Keep the two hands distinct if the model briefly reports the same handedness.
      hands.sort((a, b) => a.x - b.x);
      hands[0].label = "Right";
      hands[1].label = "Left";
    }
    const raised = Boolean(this.head && hands.length === 2 && hands.every(h => h.y < this.head.y));
    if (!raised || !ready) this.heldAt = null;
    else this.heldAt ??= now;
    if (!raised && hands.length === 2) this.fired = false;
    const held = this.heldAt === null ? 0 : Math.min(1, (now - this.heldAt) / 500);
    const blast = held === 1 && !this.fired;
    if (blast) this.fired = true;

    if (!this.head || raised) this.punchTracker.reset();
    const attack = this.head && !raised ? this.punchTracker.sample(hands, this.head, now) : { punches: [], aims: [] };
    this.draw(hands, held);
    return { ...attack, blast, held, raised, handCount: hands.length, hasFace: Boolean(this.head) };
  }

  draw(hands, held) {
    const ctx = this.guide.getContext("2d");
    const { width, height } = this.guide;
    ctx.clearRect(0, 0, width, height);
    if (this.head) {
      ctx.strokeStyle = held > 0 ? "#ffcc83" : "#87e7d5";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, this.head.y * height);
      ctx.lineTo(width, this.head.y * height);
      ctx.stroke();
    }
    for (const h of hands) {
      ctx.fillStyle = h.curled ? "#ffcc83" : "#87e7d5";
      ctx.beginPath();
      ctx.arc(h.x * width, h.y * height, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
