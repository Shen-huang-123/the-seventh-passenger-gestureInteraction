const cdn = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304";
const models = "https://storage.googleapis.com/mediapipe-models";
const distance = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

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
    this.tracks = new Map();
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
      this.tracks.clear();
    }
    this.lastVideo = this.video.currentTime;
    this.lastHand = now;
    const { width, height } = this.guide;
    const aspect = width / height;
    if (now - this.lastFace >= 115) {
      this.lastFace = now;
      const faces = this.face.detectForVideo(this.video, now).detections;
      const box = faces.sort((a, b) => b.boundingBox.width - a.boundingBox.width)[0]?.boundingBox;
      this.head = box ? {
        y: Math.max(0, (box.originY - box.height * 0.12) / height),
        x: 1 - (box.originX + box.width / 2) / width,
        span: box.width / width,
      } : null;
    }
    const result = this.hand.detectForVideo(this.video, now);
    const hands = result.landmarks.map((points, index) => {
      const wrist = points[0];
      const palm = points[9];
      const size = distance(wrist, palm, aspect);
      const curled = [8, 12, 16, 20].filter(tip =>
        distance(points[tip], wrist, aspect) < distance(points[tip - 2], wrist, aspect) * 1.04).length >= 3;
      return { x: 1 - palm.x, y: palm.y, size, curled, label: result.handedness[index]?.[0]?.categoryName ?? String(index) };
    });
    const raised = Boolean(this.head && hands.length === 2 && hands.every(h => h.y < this.head.y));
    if (!raised || !ready) this.heldAt = null;
    else this.heldAt ??= now;
    if (!raised && hands.length === 2) this.fired = false;
    const held = this.heldAt === null ? 0 : Math.min(1, (now - this.heldAt) / 500);
    const blast = held === 1 && !this.fired;
    if (blast) this.fired = true;

    let punch = null;
    let aim = null;
    const seen = new Set();
    for (const h of hands) {
      seen.add(h.label);
      const previous = this.tracks.get(h.label);
      if (!h.curled || h.size < 0.025 || !this.head || raised || h.y < this.head.y) {
        this.tracks.delete(h.label);
        continue;
      }
      const dx = h.x - this.head.x;
      const lane = Math.max(0, Math.min(4, 2 + Math.round(dx / Math.max(.055, this.head.span * .58))));
      aim ??= lane;
      const size = h.size / this.head.span;
      if (!previous || now - previous.time > 250) {
        this.tracks.set(h.label, { base: size, peak: size, time: now, armed: true });
        continue;
      }
      if (size < previous.base * 1.04 || size < previous.peak * .78 && !previous.armed) {
        previous.base = size;
        previous.peak = size;
        previous.armed = true;
      }
      if (previous.armed && size >= previous.base * 1.23 && size - previous.base >= 0.065) {
        punch ??= lane;
        previous.armed = false;
      }
      previous.peak = Math.max(previous.peak, size);
      previous.time = now;
    }
    for (const label of this.tracks.keys()) {
      if (!seen.has(label)) this.tracks.delete(label);
    }
    this.draw(hands, held);
    return { punch, blast, aim, held, raised, handCount: hands.length, hasFace: Boolean(this.head) };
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
