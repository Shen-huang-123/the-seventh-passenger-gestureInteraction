const cdn = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304";
const models = "https://storage.googleapis.com/mediapipe-models";
const distance = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
const jointDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const fingerTips = [8, 12, 16, 20];
const laneWidth = .58;

// 以检票员登场时的站姿为中心。一次侧倾必须回正后才能触发下一次。
export class LeanTracker {
  sample(x, span, now, calibrating) {
    if (!Number.isFinite(x) || !span) {
      this.since = null;
      return 0;
    }
    if (this.center == null || calibrating) {
      this.center = this.center == null ? x : this.center * .88 + x * .12;
      this.armed = true;
      this.since = null;
      return 0;
    }
    const offset = x - this.center;
    const threshold = Math.max(.052, Math.min(.12, span * .48));
    if (Math.abs(offset) < threshold * .48) this.armed = true;
    if (!this.armed || Math.abs(offset) < threshold) {
      this.since = null;
      return 0;
    }
    const side = Math.sign(offset);
    if (this.since == null || this.side !== side || now - this.since > 320) {
      this.since = now;
      this.side = side;
    }
    if (now - this.since < 95) return 0;
    this.armed = false;
    this.since = null;
    return side;
  }
}

function laneAt(x, previous) {
  if (previous !== undefined && Math.abs(x - (previous - 2) * laneWidth) < laneWidth / 2 + .08) return previous;
  return Math.max(0, Math.min(4, 2 + Math.round(x / laneWidth)));
}

export function fingerPose(points, measure) {
  let curled = 0;
  let extended = 0;
  for (const tip of fingerTips) {
    const base = points[tip - 3];
    const middle = points[tip - 2];
    const joint = points[tip - 1];
    const end = points[tip];
    const fingerLength = measure(base, middle) + measure(middle, joint) + measure(joint, end);
    const reach = measure(end, points[0]);
    const knuckleReach = measure(middle, points[0]);
    if (reach < knuckleReach * 1.04 || measure(base, end) < fingerLength * .7) curled++;
    if (reach >= knuckleReach * 1.12 && measure(base, end) >= fingerLength * .82) extended++;
  }
  return { curled: curled >= 3, open: extended >= 3 && curled <= 1 };
}

export class PalmBlastTracker {
  constructor() {
    this.reset();
  }

  reset() {
    this.candidate = null;
    this.fired = false;
    this.lastOpen = -Infinity;
  }

  sample(hands, ready, now) {
    const open = hands.find(hand => hand.open && this.candidate?.label === hand.label)
      ?? hands.find(hand => hand.open);
    // Brief occlusion or a single bad pose must not re-arm a held palm.
    if (this.fired) {
      if (!open && now - this.lastOpen < 280) return false;
      if (open && now - this.lastOpen < 280) {
        this.lastOpen = now;
        return false;
      }
      this.reset();
    }
    if (!open || !ready) {
      this.candidate = null;
      return false;
    }
    if (now - this.lastOpen > 130 || this.candidate?.label !== open.label) {
      this.candidate = { label: open.label, time: now, frames: 0 };
    }
    this.lastOpen = now;
    this.candidate.frames++;
    if (this.candidate.frames < 3 || now - this.candidate.time < 110) return false;
    this.fired = true;
    return open;
  }
}

export class RescueGesture {
  sample(hands, now) {
    if (this.label !== undefined) {
      const hand = hands.find(hand => hand.label === this.label);
      if (!hand && now - this.openedAt < 250) return false;
      if (now - this.openedAt < 2000 && hand && Math.abs(hand.x - this.x) < .2) {
        if (hand.curled && !hand.open) return true;
        if (hand.open) this.openedAt = now;
        return false;
      }
      this.label = undefined;
    }
    const hand = hands.find(hand => hand.open && Math.abs(hand.x - .5) < .24);
    if (hand) {
      this.label = hand.label;
      this.openedAt = now;
      this.x = hand.x;
    }
    return false;
  }
}

// Positions are measured in face widths so the same motion works at different distances.
const bound = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
export function validProfile(p) {
  return p?.version===1 && [p.center,p.high].every(v=>Number.isFinite(v) && Math.abs(v)<6) &&
    [p.up,p.down].every(v=>Number.isFinite(v) && v>=.22 && v<=.56);
}

export class VerticalCalibration {
  constructor(){
    this.samples=[];
    this.restart();
  }
  restart(note){
    this.note=note ?? (this.direction<0?"胸前握拳，保持不动":"举拳到脸旁，保持不动");
    this.anchor=null;
    this.peak=0;
    this.armed=false;
    this.count=0;
    this.movingAt=null;
  }
  get direction(){return this.samples.length<2 ? -1 : 1}
  get prompt(){
    return this.armed ? (this.direction<0?"↑ 现在向上挥拳":"↓ 现在向下挥拳") : this.note;
  }
  sample(hands,head,aspect,now){
    const hand=hands[0];
    if(!head || hands.length!==1 || (!hand.curled && !this.armed) || hand.open){
      if(this.armed && this.count>=2 && now-this.last>100)return this.accept();
      if(!this.last || now-this.last>220)this.restart(!head?"让脸留在画面内":undefined);
      return;
    }
    if(now-this.last>200)this.restart();
    this.last=now;
    const unit=Math.max(.095,head.span)*aspect;
    if(!this.anchor){
      if(this.direction>0 && hand.y>.59)return this.restart("举高一点，拳头停在脸旁");
      if(this.direction<0 && hand.y<.32)return this.restart("拳头放低一点，留出上挥空间");
      this.anchor={x:hand.x,y:hand.y,unit,center:(hand.y-head.y)/unit,time:now};
      this.note="保持握拳，等箭头出现";
      return;
    }
    const a=this.anchor;
    const dy=(hand.y-a.y)/a.unit*this.direction;
    const dx=Math.abs(hand.x-a.x)*aspect/a.unit;
    if(!this.armed){
      if(dx>.24 || Math.abs(dy)>.19)return this.restart();
      if(now-a.time>=420){this.armed=true;this.cue=now}
      return;
    }
    if(now-this.cue>5200 || dy<-.24 || dx>Math.max(.52,Math.abs(dy)*1.3))
      return this.restart();
    if(dy>.1 && !this.movingAt)this.movingAt=now;
    if(dy>.23 && dy>dx*.93 && dy<3.1){
      this.count++;
      if(dy>this.peak){this.peak=dy;this.peakAt=now}
    }
    if(this.count<2 || (dy>this.peak-.1 && now-this.peakAt<145))return;
    return this.accept();
  }
  accept(){
    this.samples.push({center:this.anchor.center,travel:this.peak,speed:this.peak*1000/Math.max(80,this.peakAt-this.movingAt)});
    this.restart();
    if(this.samples.length<4)return;
    const threshold=i=>bound((this.samples[i].travel+this.samples[i+1].travel)*.21,.22,.56);
    const origin=i=>(this.samples[i].center+this.samples[i+1].center)/2;
    const speed=i=>bound((this.samples[i].speed+this.samples[i+1].speed)/2,1,10);
    return {version:1,center:origin(0),high:origin(2),up:threshold(0),down:threshold(2),
      upSpeed:speed(0),downSpeed:speed(2)};
  }
}

// Arm at a steady height, then latch the first excursion until the fist
// settles again. The return path is never a fresh starting position.
function personalStroke(track,point,head,aspect,profile){
  const unit=Math.max(.095,head.span)*aspect;
  const path=track.path??=[];
  while(path.length && point.time-path[0].time>225)path.shift();
  path.push(point);
  const offset=(point.y-head.y)/unit;
  const stable=point.curled && point.time-path[0].time>=100 &&
    path.every(p=>Math.abs(p.y-point.y)<unit*.16 && Math.abs(p.x-point.x)<head.span*.23);
  if(stable){
    track.guard={...point,offset};
    track.outward=false;
    track.vertical=null;
  }
  if(track.outward)return "return";
  const a=track.guard;
  if(!a)return null;
  const dy=(point.y-a.y)/unit,dx=Math.abs(point.x-a.x)*aspect/unit;
  const travel=Math.abs(dy),sign=Math.sign(dy);
  if(point.time-a.time>570 || dx>Math.max(.32,travel*1.2)){
    track.guard=null;
    track.vertical=null;
    return null;
  }
  if(travel<.12 || travel<dx*.98)return null;
  const mid=(profile.center+profile.high)/2;
  const expected=sign<0 ? a.offset>=mid-.11 : a.offset<=mid+.11;
  if(!expected)return "pending";
  const threshold=bound((sign<0?profile.up:profile.down)*.72,.25,.35);
  if(!track.vertical || track.vertical.sign!==sign)track.vertical={sign,first:point.time};
  if(travel<threshold || travel/(point.time-a.time)<.00135 ||
      (point.time===track.vertical.first && travel<.5))return "pending";
  track.outward=true;
  track.guard=null;
  path.length=0;
  return sign<0?"uppercut":"downcut";
}

// Fit a short motion segment in face widths, keeping the launch even if
// the landmark model loses the fist at the fastest point of a swing.
function verticalMotion(track,point,head,aspect,profile){
  const unit=Math.max(.095,head.span)*aspect;
  const path=track.path??=[];
  while(path.length && point.time-path[0].time>310)path.shift();
  const last=path.at(-1);
  const dt=last ? point.time-last.time : 0;
  point.v=dt>0 ? (point.y-last.y)*1000/(dt*unit) : 0;
  path.push(point);
  const offset=(point.y-head.y)/unit;
  const steady=path.filter(p=>point.time-p.time<=165);
  const stable=point.curled && point.time-steady[0].time>=85 &&
    steady.every(p=>Math.abs(p.y-point.y)<unit*.115 && Math.abs(p.x-point.x)<head.span*.22);
  if(stable && Math.abs(point.v)<1.1 && !track.launch){
    track.guard={...point,offset};
    track.reason="起手已确认";
    track.outward=false;
  }
  if(track.outward)return "return";
  const a=track.guard;
  if(!a)return null;
  const dy=(point.y-a.y)/unit,dx=Math.abs(point.x-a.x)*aspect/unit;
  const travel=Math.abs(dy),sign=Math.sign(dy);
  if(point.time-a.time>490 || dx>Math.max(.35,travel*1.35)){
    track.guard=track.launch=null;
    return null;
  }
  const mid=(profile.center+profile.high)/2;
  const expected=sign<0 ? a.offset>=mid-.16 : a.offset<=mid+.16;
  if(travel<.1 || travel<dx*.96 || !expected){
    track.launch=null;
    return null;
  }
  const threshold=bound((sign<0?profile.up:profile.down)*.64,.225,.34);
  const speed=sign<0?profile.upSpeed:profile.downSpeed;
  const minimum=Math.max(sign>0?2.65:2,Number.isFinite(speed)?bound(speed*.45,1.65,2.8):0);
  const velocity=point.v*sign;
  track.reason=velocity<minimum?"起速不足":"等待连续位移";
  const accel=dt>0 ? (point.v-last.v)*sign*1000/dt : 0;
  if(!track.launch && point.time-a.time<=190 && point.curled && velocity>=minimum && accel>12 &&
      travel>=.125 && travel>dx*1.08 && point.size>a.size*.67){
    track.launch={sign,time:point.time,velocity,peak:travel};
    track.reason="加速中";
  }
  const l=track.launch;
  if(!l)return travel>.16 ? "pending" : null;
  if(l.sign!==sign || point.time-l.time>200 || travel<l.peak*.65){
    track.launch=null;
    return "pending";
  }
  l.peak=Math.max(l.peak,travel);
  if(travel<threshold || (point.time===l.time && travel<.5))return "pending";
  return finishVertical(track);
}

function finishVertical(track){
  const kind=track.launch.sign<0?"uppercut":"downcut";
  track.outward=true;
  track.guard=track.launch=null;
  return kind;
}

export class PunchTracker {
  constructor(profile=null,experimental=false) {
    this.experimental=experimental;
    this.profile=validProfile(profile)?profile:null;
    this.tracks = new Map();
    this.recovery = new Map();
    this.releaseUntil = 0;
    this.palmUntil = 0;
  }

  reset() {
    this.tracks.clear();
    this.recovery.clear();
    this.releaseUntil = 0;
    this.palmUntil = 0;
  }

  sample(hands, head, now, aspect = 1, releasing = false) {
    const punches = [];
    const aims = new Set();
    this.reason="等待握拳";
    if (releasing) {
      this.tracks.clear();
      this.releaseUntil = now + 280;
      this.palmUntil = now + 540;
    }
    if (now < this.releaseUntil) {this.reason="张掌保护";return { punches, aims: [] }}
    for (const [label, track] of this.tracks) {
      const gap=now-track.last;
      if (gap>210) {this.tracks.delete(label);continue}
      const launch=track.launch;
      if(launch && !hands.length && gap>=55 && gap<=165 && now-launch.time<=175 &&
         launch.velocity>=2.3 && launch.peak>=.145 && now>=this.palmUntil &&
         now>=(this.recovery.get(label)??0)){
        const kind=finishVertical(track);
        this.reason="快速挥动 · 短暂丢手补偿";
        punches.push({lane:track.lane,kind,intent:kind});
        this.recovery.set(label,now+480);
      }
    }
    // Handedness can flip for a frame when wrists cross. Prefer continuity
    // only if both assignments are known and the difference is unambiguous.
    if (hands.length === 2) {
      const [a,b] = hands;
      const left = this.tracks.get(a.label)?.position;
      const right = this.tracks.get(b.label)?.position;
      if (left && right && distance(a,right,aspect) + distance(b,left,aspect) + .12 <
          distance(a,left,aspect) + distance(b,right,aspect)) {
        hands = [{...a,label:b.label},{...b,label:a.label}];
      }
    }
    for (const hand of hands) {
      if (hand.size < .025) continue;
      if (hand.open) {
        this.reason="已张掌";
        this.palmUntil=now+450;
        this.tracks.delete(hand.label);
        this.recovery.set(hand.label, Math.max(this.recovery.get(hand.label) ?? 0, now + 230));
        continue;
      }
      const point = {
        // Compare motion in camera coordinates, not against intermittent face updates.
        x: hand.x,
        y: hand.y,
        size: hand.size,
        time: now,
        curled: hand.curled,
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
      if (track.position && (now - track.last > 125 || distance(hand,track.position,aspect) > .43)) {
        track.history = [];
        track.strike = track.pending = track.path = track.outward = track.guard = track.launch = track.vertical = null;
      }
      track.position = {x:hand.x,y:hand.y};
      track.trace??=[];
      track.trace.push(point);
      while(track.trace.length && now-track.trace[0].time>420)track.trace.shift();
      if (hand.curled) track.lastFist = now;
      track.last = now;
      const span = Math.max(.095, head.span);
      track.lane = laneAt((point.x - head.x) / span, track.lane);
      aims.add(track.lane);

      if (this.profile) {
        const kind = (this.experimental ? verticalMotion : personalStroke)(track,point,head,aspect,this.profile);
        this.reason=kind==="return"?"回收中":kind==="pending"?"等待连续位移":track.reason??(track.guard?"起手已确认":"握拳停稳");
        if (kind) {
          track.pending = track.strike = null;
          track.history = [];
          if (kind !== "pending" && kind !== "return" && (!this.experimental || now >= this.palmUntil) && now >= (this.recovery.get(hand.label) ?? 0)) {
            this.reason="起手与位移吻合";
            punches.push({lane:track.lane,kind,intent:kind});
            this.recovery.set(hand.label,now+420);
          }
          continue;
        }
      }

      // Wait through the beginning of finger extension. A changing palm can
      // otherwise look like rapid depth growth before the open pose is stable.
      if (track.pending) {
        const { start, peak, since, lane } = track.pending;
        if (!hand.curled || now - since > 165) {
          track.pending = null;
          track.history = [];
          continue;
        }
        const travel = p => Math.hypot(p.x - start.x, (p.y - start.y) / aspect);
        const end = point.size >= peak.size * .8 && travel(point) > travel(peak) ? point : peak;
        track.pending.peak = end;
        if (point.size > track.pending.deep.size) track.pending.deep = point;
        if (now - since < (this.profile && track.pending.approaching ? (this.experimental ? 125 : 105) : 60)) continue;
        const {deep, approaching} = track.pending;
        track.pending = null;
        const x = (end.x - start.x) / span;
        const y = (end.y - start.y) / (span * aspect);
        const growth = (deep.size - start.size) / span;
        let axis, kind;
        const forward = approaching && deep.size >= start.size * 1.21 &&
          travel(deep) < (deep.size - start.size) * 3.3;
        if (forward) {
          axis = "size";
          kind = "straight";
        } else if (Math.abs(x) >= .39 && Math.abs(x) > Math.abs(y) * 1.09) {
          axis = "x";
          kind = x < 0 ? "leftHook" : "rightHook";
        } else if (!this.profile && Math.abs(y) >= .30 && Math.abs(y) > Math.abs(x) * 1.09) {
          axis = "y";
          kind = y < 0 ? "uppercut" : "downcut";
        } else if (growth >= Math.max(.045, start.size / span * .115) &&
                   Math.max(Math.abs(x),Math.abs(y)) < .34 && point.size >= start.size * 1.04) {
          axis = "size";
          kind = "straight";
        } else {
          track.history = [point];
          continue;
        }
        if (this.experimental && this.profile && kind==="straight" && (now<this.palmUntil || deep.size<start.size*1.18)) {
          track.history=[point];
          continue;
        }
        this.reason="连续轨迹确认";
        punches.push({ lane, kind, intent: kind });
        track.strike = { start, end: {...(axis === "size" ? deep : end)}, axis };
        this.recovery.set(hand.label, now + 225);
      }

      if (track.strike) {
        const { start, end, axis } = track.strike;
        const travel = end[axis] - start[axis];
        if ((point[axis] - end[axis]) * Math.sign(travel) > 0) end[axis] = point[axis];
        const retreat = (end[axis] - point[axis]) * Math.sign(travel);
        const retracted = retreat >= Math.abs(end[axis] - start[axis]) * (axis === "size" ? .46 : .52);
        if (now - end.time >= 44 && retracted) {
          track.strike = null;
          track.history = [point];
        }
        continue;
      }

      // Do not turn the return swing into a second strike. Keep the other hand independent.
      if (now < (this.recovery.get(hand.label) ?? 0)) {
        track.history = [point];
        continue;
      }
      track.history = track.history.filter(previous => now - previous.time <= 210);
      const recent = track.history.find(previous => now - previous.time <= 90);
      for (const start of track.history) {
        const duration = now - start.time;
        if (duration < 32 || !start.curled || !hand.curled) continue;
        const mid = track.history.find(p => p.time > start.time && p.time < now);
        const quick = !mid || duration < 55;
        const growth = (point.size - start.size) / span;
        const dx = point.x - start.x;
        const dy = (point.y - start.y) / aspect;
        const sweep = axis => {
          const vertical = axis === "y";
          const basis = span * (vertical ? aspect : 1);
          const delta = (point[axis] - start[axis]) / basis;
          const threshold = vertical ? (quick ? .44 : .30) : (quick ? .59 : .40);
          if (!mid && duration < 70) return false;
          if (mid && !track.history.some(p => (p[axis] - start[axis]) * Math.sign(delta) >= .045 * basis)) return false;
          return Math.abs(delta) >= threshold && Math.abs(delta) / duration >= (vertical ? .0027 : .0036)
            && point.size >= start.size * (vertical ? .69 : .78)
            && (!recent || (point[axis] - recent[axis]) / basis * Math.sign(delta) >= Math.abs(delta) * .32);
        };
        // A real approach grows across frames. Reject a solitary size spike.
        const forward = mid && growth >= Math.max(.045, start.size / span * .115)
          && growth / duration >= .0004
          && track.history.some(p => p.time > start.time &&
            p.size >= start.size + .21 * (point.size - start.size) &&
            p.size <= point.size + .01 * span)
          && (!recent || (point.size - recent.size) / span >= growth * .20);
        const lateral = Math.abs(dx) > Math.abs(dy) * 1.09 && sweep("x");
        const vertical = !this.profile && Math.abs(dy) > Math.abs(dx) * 1.09 && sweep("y");
        if (!vertical && !lateral && !forward) continue;
        track.pending = { start, peak: point, deep: point, approaching: forward && !vertical && !lateral, lane: track.lane, since: now };
        track.history = [];
        break;
      }
      if (!track.pending) track.history.push(point);
    }
    return { punches, aims: [...aims] };
  }
}

// Electron may put a paired phone before the laptop webcam. Never ask for
// the default stream to discover labels: that would activate the phone.
export function desktopCameras(devices){
  const builtIn=/integrated|built[ -]?in|internal camera|内置|集成/i;
  const external=/\([a-f0-9]{4}:[a-f0-9]{4}\)|\busb\b|webcam/i;
  const excluded=/虚拟|手机|virtual|phone|android|droidcam|iriun|epoccam|camo studio|obs camera|\bir camera\b|红外/i;
  return devices.filter(({kind,label,deviceId})=>
    kind==="videoinput" && deviceId && deviceId!=="default" && !excluded.test(label) &&
    (builtIn.test(label) || external.test(label)))
    .sort((a,b)=>Number(builtIn.test(b.label))-Number(builtIn.test(a.label)));
}

export async function cameraConstraints(media,desktop,preferred=""){
  const video={width:{ideal:640},height:{ideal:480},frameRate:{ideal:60}};
  if(!desktop)return {audio:false,video:{...video,facingMode:"user"}};
  const cameras=desktopCameras(await media.enumerateDevices());
  const camera=preferred ? cameras.find(item=>item.deviceId===preferred) : cameras[0];
  if(preferred && !camera)throw new DOMException("所选摄像头已断开。请重新接入，或在设置中选择其他摄像头。","DesktopCameraError");
  if(!camera)throw new DOMException("未找到电脑内置或 USB 摄像头。请检查设备，或使用键盘模式。","DesktopCameraError");
  return {audio:false,video:{...video,deviceId:{exact:camera.deviceId}}};
}

export class GestureInput {
  static async open(video, guide, onStatus, preferred="") {
    if (!navigator.mediaDevices?.getUserMedia) throw Error("请从本机启动地址打开游戏。");
    const media=navigator.mediaDevices;
    const constraints=await cameraConstraints(media,location.protocol==="passenger:",preferred);
    const stream=await media.getUserMedia(constraints);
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
    let profile;
    try { profile=JSON.parse(localStorage.getItem("passenger-vertical")); } catch {}
    this.punchTracker = new PunchTracker(profile);
    this.lastHead = -Infinity;
    this.palmBlast = new PalmBlastTracker();
    this.guide.width = video.videoWidth;
    this.guide.height = video.videoHeight;
    this.frame = document.createElement("canvas");
    this.frame.width = video.videoWidth;
    this.frame.height = video.videoHeight;
    this.frameContext = this.frame.getContext("2d", { alpha: false });
    video.parentElement.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  }

  stop() {
    this.stream.getTracks().forEach(track => track.stop());
    this.video.srcObject = null;
    this.hand.close();
    this.face.close();
  }

  sample(now, ready, compositeHands = false) {
    if (this.video.currentTime === this.lastVideo || now - this.lastHand < 24) return null;
    if (now - this.lastHand > 250) {
      this.palmBlast.reset();
      this.punchTracker.reset();
    }
    this.lastVideo = this.video.currentTime;
    this.lastHand = now;
    const { width, height } = this.guide;
    const aspect = width / height;
    if (compositeHands) this.frameContext.drawImage(this.video, 0, 0, width, height);
    const source = compositeHands ? this.frame : this.video;
    if (now - this.lastFace >= 115) {
      this.lastFace = now;
      const faces = this.face.detectForVideo(source, now).detections;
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
    const result = this.hand.detectForVideo(source, now);
    const hands = result.landmarks.map((points, index) => {
      const wrist = points[0];
      const palm = points[9];
      const size = (distance(wrist, palm, aspect) * 2 + distance(points[5], points[17], aspect)) / 3;
      const world = result.worldLandmarks?.[index];
      const pose = world?.length === 21
        ? fingerPose(world, jointDistance)
        : fingerPose(points, (a, b) => distance(a, b, aspect));
      const label = result.handedness?.[index]?.[0]?.categoryName ?? String(index);
      return { x: 1 - palm.x, y: palm.y, size, ...pose, label, confidence:result.handedness?.[index]?.[0]?.score??0, landmarks: points };
    });
    if (hands.length === 2 && hands[0].label === hands[1].label) {
      // Keep the two hands distinct if the model briefly reports the same handedness.
      hands.sort((a, b) => a.x - b.x);
      hands[0].label = "Right";
      hands[1].label = "Left";
    }
    if (!this.head) {
      this.punchTracker.reset();
      this.palmBlast.reset();
    }
    const blastHand = this.head && this.palmBlast.sample(hands, ready, now);
    const blast = Boolean(blastHand);
    // A charged release owns the transition, even if handedness changes.
    const releasing = blast || (ready && !this.palmBlast.fired && !!this.palmBlast.candidate);
    const attack = this.head ? this.punchTracker.sample(hands, this.head, now, aspect, releasing) : { punches: [], aims: [] };
    if(this.diagnostics){
      if(attack.punches.length || blast){
        this.lastVerdict={at:now,reason:blast?"张掌释放":this.punchTracker.reason};
      }
      const strongest=hands.slice().sort((a,b)=>b.size-a.size)[0];
      const track=this.punchTracker.tracks.get(strongest?.label);
      const last=track?.trace?.at(-1),prev=track?.trace?.at(-2);
      const speed=prev && last.time>prev.time && this.head ?
        distance(last,prev,aspect)*1000/((last.time-prev.time)*this.head.span*aspect) : 0;
      const reason=!this.head?"未检测到脸":now-this.lastVerdict?.at<620?this.lastVerdict.reason:
        !strongest?"手离开画面":this.punchTracker.reason;
      this.diagnostics.textContent=reason+(strongest?" · 左右手置信度 "+Math.round(strongest.confidence*100)+"%":"")+
        (speed?" · "+speed.toFixed(1)+" 脸宽/秒":"");
    }
    this.draw(hands, ready);
    return { ...attack, blast, blastHand, hands, frame: compositeHands ? this.frame : null, faceSpan: this.head?.span,
      faceX: this.head?.x, handCount: hands.length, hasFace: Boolean(this.head) };
  }

  draw(hands, ready) {
    const ctx = this.guide.getContext("2d");
    const { width, height } = this.guide;
    ctx.clearRect(0, 0, width, height);
    if(this.diagnostics){
      for(const track of this.punchTracker.tracks.values()){
        if(!track.trace?.length)continue;
        ctx.beginPath();
        for(const p of track.trace)ctx.lineTo(p.x*width,p.y*height);
        ctx.lineWidth=4;
        ctx.strokeStyle=track.launch?"#ffd28c":"#8be5d8bb";
        ctx.stroke();
      }
    }
    for (const h of hands) {
      const profile=this.punchTracker.profile;
      const guard=this.punchTracker.tracks.get(h.label)?.guard;
      if(profile && guard && h.curled){
        const offset=guard.offset-(profile.center+profile.high)/2;
        ctx.fillStyle="#fff0cb";
        ctx.font="bold 28px sans-serif";
        ctx.textAlign="center";
        ctx.fillText(offset>.11?"↑":offset<-.11?"↓":"↕",h.x*width,h.y*height-19);
      }
      ctx.fillStyle = h.curled ? "#ffcc83" : "#87e7d5";
      ctx.beginPath();
      ctx.arc(h.x * width, h.y * height, 7, 0, Math.PI * 2);
      ctx.fill();
      if (ready && h.open) {
        ctx.strokeStyle = "#87e7d5";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(h.x * width, h.y * height, 18, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
}
