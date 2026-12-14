import * as T from "./three.mjs";

const $ = id => document.getElementById(id);
const clamp = T.MathUtils.clamp;
const pillars = [8, 1, -6, -13, -20, -27, -34];
const benches = [-2.4, -16.4, -30.4];
const obstacles = [
  ...pillars.map(z => [-1.9, z, .7, .7]),
  ...benches.map(z => [-2.55, z, .79, 1.82]),
];
const ticket = [-2.3, .59, -2.4], door = [3.2, 1.45, -11];

export function moveOnPlatform(player, dx, dz, open) {
  const blocked = (x,z) => obstacles.some(([cx,cz,w,d]) => Math.abs(x-cx)<w && Math.abs(z-cz)<d);
  const x = clamp(player.x + dx, -4.25, open && Math.abs(player.z + 11) < .74 ? 4.85 : 2.88);
  if (!blocked(x, player.z)) player.x = x;
  const z = clamp(player.z + dz, -34.4, 9.25);
  if (!blocked(player.x, z) && (player.x <= 2.88 || Math.abs(z + 11) < .74)) player.z = z;
}

function paint(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d"), w, h);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// One repeating section of wet masonry, with mortar, chipped edges and drain stains.
function tiles(wall) {
  return paint(512, 512, c => {
    c.fillStyle = "#161b1b";
    c.fillRect(0,0,512,512);
    const dy = wall ? 64 : 128;
    for (let j=0; j<512; j+=dy) for (let i=0; i<512; i+=128) {
      const n = Math.floor((wall ? 143 : 91) + Math.random()*16);
      c.fillStyle = `rgb(${n},${n+6},${n+4})`;
      c.fillRect(i+1,j+1,126,dy-2);
      c.fillStyle = "#ffffff29";
      c.fillRect(i+1,j+1,126,1);
    }
    for (let i=0;i<21000;i++) {
      c.fillStyle = i%3 ? "#10141024" : "#ffffff15";
      c.fillRect(Math.random()*512, Math.random()*512, Math.random()*4, Math.random()*2);
    }
    for (let i=0;i<160;i++) {
      c.fillStyle = "#21150c13";
      c.fillRect(Math.random()*512,Math.random()*512,1+Math.random()*7,Math.random()*158);
    }
  });
}

function build(scene, inspector) {
  const cube = new T.BoxGeometry();
  const batches = new Map(), palette = new Map();
  const mat = (color, shiny=0) => new T.MeshPhongMaterial({color,shininess:shiny || 2,specular:shiny ? 0x696c69 : 0x030303});
  function box(x,y,z,w,h,d,style,angle=0) {
    if (typeof style === "number") {
      if (!palette.has(style)) palette.set(style, mat(style));
      style = palette.get(style);
    }
    if (!batches.has(style)) batches.set(style,[]);
    const pose = new T.Matrix4().makeRotationZ(angle);
    pose.scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
    batches.get(style).push(pose);
  }
  const flat = color => new T.MeshBasicMaterial({ color });
  function sign(text, w,h,x,y,z,rot=0,ink="#e2e4d7",bg="#0b1518") {
    const map = paint(768,Math.round(768*h/w),(c,a,b)=>{
      c.fillStyle=bg;
      c.fillRect(0,0,a,b);
      c.fillStyle=ink;
      c.textAlign="center";
      c.textBaseline="middle";
      c.font=`bold ${Math.floor(b*.59)}px "Microsoft YaHei",sans-serif`;
      c.fillText(text,a/2,b*.52,a*.91);
      c.fillRect(0,b-4,a,4);
    });
    const plane = new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
    plane.position.set(x,y,z);
    plane.rotation.y=rot;
    scene.add(plane);
    return plane;
  }
  const stone=mat(0xaaa29c,42), wall=mat(0xb3ae9f), metal=mat(0x454b47,42);
  const glass=mat(0x081113,56), body=mat(0x77837c,23), red=flat(0xf54930);
  const plaster=mat(0x9b9f93,9);
  const tube=flat(0xcbf3f0), brass=mat(0xc18b40,12), dark=0x171e20;
  stone.map=tiles(false);
  wall.map=tiles(true);
  function weather(material, url, opacity) {
    const map=material.map ?? paint(512,512,c=>{
      c.fillStyle="#dadbd6";c.fillRect(0,0,512,512);
    });
    material.map=map;
    const image=new Image();
    image.onload=()=>{
      const c=map.image.getContext("2d");
      c.globalAlpha=opacity;
      c.globalCompositeOperation="multiply";
      c.drawImage(image,0,0,512,512);
      c.globalAlpha=1;
      c.globalCompositeOperation="source-over";
      map.needsUpdate=true;
    };
    image.src=url;
  }
  weather(body,"./assets/rusted-metal.jpg",.74);
  weather(plaster,"./assets/concrete-floor.jpg",.86);
  weather(wall,"./assets/concrete-floor.jpg",.48);
  weather(stone,"./assets/concrete-floor.jpg",.78);
  stone.bumpMap=stone.map;
  stone.bumpScale=.004;
  body.bumpMap=body.map;
  body.bumpScale=.008;
  for (const [map,u,v] of [[stone.map,3,15],[wall.map,15,1.5]]) {
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.repeat.set(u,v);
  }
  const halo = paint(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,"#fff");g.addColorStop(.23,"#ffffff60");g.addColorStop(1,"#ffffff00");
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  function glow(x,y,z,w,h,color,opacity) {
    const s=new T.Sprite(new T.SpriteMaterial({color,map:halo,opacity,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
    s.position.set(x,y,z);s.scale.set(w,h,1);scene.add(s);
    return s;
  }
  function lamp(x,y,z,color,power,range) {
    const light=new T.PointLight(color,power,range,1.65);
    light.position.set(x,y,z);scene.add(light);return light;
  }
  scene.add(new T.HemisphereLight(0xa9cad6,0x51493b,.43));
  const shade=new T.MeshBasicMaterial({map:halo,color:0x000000,transparent:true,opacity:.93,depthWrite:false});
  function shadow(x,z,w,d) {
    const mesh=new T.Mesh(new T.PlaneGeometry(w,d),shade);
    mesh.rotation.x=-Math.PI/2;mesh.position.set(x,.014,z);scene.add(mesh);
  }
  box(-.6,-.1,-12.5,8,.2,46,stone);
  box(-4.72,2,-12.5,.22,4,46,wall);
  box(0,4.21,-12.5,12,.4,46,0x313735);
  for (const z of [9.85,-35]) box(0,2,z,12,4,.2,wall);
  for (const z of [9.72,-34.87]) sign("禁止通行",1.75,.43,0,1.6,z,z>0?Math.PI:0,"#ffb795","#451710");
  for (const x of [-4.5,-3.8,-3.5,-.85,1.65,2.08]) box(x,3.78,-12.5,.11,.14,46,metal);
  box(-4.58,1.36,-12.5,.08,.24,46,0x204846);
  box(-4.55,.18,-12.5,.13,.36,46,metal);
  box(2.4,.01,-12.5,.26,.018,46,brass);
  for (let i=0;i<255;i++) box(2.4,.027,10-i*.18,.21,.014,.032,0x846137);
  for (let i=0;i<23;i++) box(-.5,3.92,9-i*2,8.2,.22,.16,dark);
  const lights=[];
  // Broken streaks of emergency and ceiling light across the wet tile seams.
  const reflection=paint(256,512,(c,w,h)=>{
    for(let j=0;j<h;j++){
      const fade=Math.sin(j*Math.PI/h)**3;
      c.globalAlpha=fade*(.11+.58*Math.random()**4);
      const x=w*.5+(Math.random()-.5)*26;
      const length=28+Math.random()*84;
      const g=c.createLinearGradient(x-length,0,x+length,0);
      g.addColorStop(0,"#fff0");g.addColorStop(.5,"#fff");g.addColorStop(1,"#fff0");
      c.fillStyle=g;c.fillRect(0,j,w,1);
    }
  });
  function sheen(x,z,w,d,color,opacity){
    const plane=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({
      map:reflection,color,transparent:true,opacity,blending:T.AdditiveBlending,depthWrite:false,
    }));
    plane.position.set(x,.012,z);plane.rotation.x=-Math.PI/2;scene.add(plane);
  }
  sheen(2.07,-10,2.1,8,0xff4524,.78);
  for (const [i,z] of pillars.entries()) {
    sheen(.25,z+.85,2.4,7.5,0xbddfed,.44);
    box(-1.9,1.95,z,.78,3.9,.78,plaster);
    shadow(-1.9,z,3.9,3.9);
    for (const [y,h] of [[.28,.56],[1.36,.2],[3.68,.42]]) box(-1.9,y,z,.83,h,.83,metal);
    sign("0"+(i+1),.47,.32,-1.9,2.2,z+.397);
    box(.25,3.55,z,2,.15,.37,dark);
    box(.25,3.46,z,1.8,.035,.22,tube);
    const haze=glow(.25,3.35,z,4,1.65,0xb2e3ee,.35);
    lights.push([lamp(.25,3.23,z,0xc6edff,17,8.2),haze]);
    for (const x of [-.51,1.01]) box(x,3.75,z,.027,.5,.027,metal);
    sign("七 号 线    ·    末 班 车",3.25,.55,-4.59,2.35,z-2.2,Math.PI/2);
  }
  for (const z of benches) {
    shadow(-2.6,z,3.6,6.4);
    for (const k of [-1,1]) box(-2.55,.24,z+k,.54,.48,.08,metal);
    for (let j=0;j<5;j++) box(-2.85+j*.15,.51,z,.134,.08,3,0x784934);
    for (let j=0;j<3;j++) box(-2.92,.73+.14*j,z,.08,.12,3,0x673b2b);
  }
  const paper=mat(0xb6a88c);
  for(let i=0;i<38;i++) {
    const scrap=new T.Mesh(new T.PlaneGeometry(.16,.23),paper);
    scrap.position.set(Math.sin(i*61)*2,.016+i*.0001,7-i*1.07);
    scrap.rotation.set(-1.57,0,i*5.4);
    scene.add(scrap);
  }
  sign("↓   末班车   /   23:47",3.18,.51,.15,2.94,-3.9);
  for (const x of [-1,1.3]) box(x,3.53,-3.9,.03,1,.03,metal);
  sign("07    失物招领    ←",2.7,.48,-.1,2.96,-18);
  const sliders=[];
  for (let z=7;z>=-33;z-=6) {
    box(4.95,3.26,z,3.28,.32,5.96,body);
    box(4.96,-.08,z,3.4,.18,5.96,metal);
    box(6.54,1.55,z,.1,3.1,6,0x9c9987);
    box(3.33,2.79,z,.12,.67,5.98,body);
    box(3.25,2.55,z,.08,.105,5.98,0x93291c);
    for(let j=0;j<11;j++) box(3.25,2.98,z+1.34+j*.122,.046,.17,.054,dark);
    for (const side of [-1,1]) {
      const mid=z+side*2;
      for(const y of [.37,.43,.49]) box(3.235,y,mid,.042,.032,1.98,metal);
      box(3.33,.56,mid,.14,1.12,1.99,body);
      box(3.33,1.8,mid,.11,1.36,1.99,glass);
      for (const end of [-.93,.93]) box(3.31,1.8,mid+end,.2,1.4,.13,body);
      for (const y of [1.13,2.38]) box(3.22,y,mid,.12,.09,1.88,metal);
      box(3.21,1.77,mid,.035,1.17,.045,metal);
      box(3.24,.23,mid,.07,.23,1.98,dark);
      box(6,.38,mid,.75,.7,1.92,0x25403f);
      const panel=new T.Group();
      panel.position.set(3.31,0,z+side*.5);
      for(const [y,h,material] of [[.56,1.1,body],[1.66,1.1,glass],[2.34,.26,body]]) {
        const piece=new T.Mesh(cube,material);
        piece.scale.set(.105,h,.988);piece.position.y=y;panel.add(piece);
      }
      for (const offset of [-.44,.44]) {
        const strip=new T.Mesh(cube,metal);
        strip.scale.set(.14,2.46,.09);strip.position.set(0,1.23,offset);panel.add(strip);
      }
      scene.add(panel);
      if (z===-11) sliders.push([panel,side]);
    }
    box(3.18,2.77,z,.12,.063,.62,z===-11?red:metal);
    if(z===-11) {
      sign("07  /  终点不明",1.55,.26,3.23,2.98,z,-Math.PI/2,"#ff9a70");
      glow(3.02,2.75,z,2.7,2,0xff3115,.88);
      lamp(2.52,2.43,z,0xff2910,16,6);
      lamp(4.9,2.65,z,0xff7140,10,5);
      sign("还 差 一 个",1.98,.4,6.45,1.53,z,-Math.PI/2,"#ffcab1","#381611");
    }
  }
  const pass=sign("07   23:47",.39,.19,...ticket,0,"#451e0d","#ffe2aa");
  pass.rotation.set(-Math.PI*.39,.06,.28);
  const glint=glow(-2.27,.64,-2.4,.84,.77,0xffcd85,.8);
  const amber=lamp(-2.18,1,-2.4,0xffb660,2,2.7);
  const figure=new T.Mesh(new T.PlaneGeometry(1.57,2.35),new T.MeshBasicMaterial({
    map:new T.Texture(inspector),color:0x77736b,transparent:true,depthWrite:false,side:T.DoubleSide,
  }));
  figure.material.map.colorSpace=T.SRGBColorSpace;
  figure.material.map.needsUpdate=true;
  figure.position.set(.24,1.16,-13);
  figure.visible=false;
  scene.add(figure);
  for (const [material,poses] of batches) {
    const mesh=new T.InstancedMesh(cube,material,poses.length);
    poses.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
    scene.add(mesh);
  }
  return {lights,sliders,pass,glint,amber,figure};
}

export function enterPlatform({impact,reducedMotion,leave,inspector,mouse}) {
  const view=$("walk-view"), pad=$("walk-pad"), use=$("walk-use");
  const renderer=new T.WebGLRenderer({canvas:view,antialias:true,alpha:false});
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(68,1,.04,60);
  scene.background=new T.Color(0x0e171a);
  scene.fog=new T.FogExp2(0x142124,.065);
  const {lights,sliders,pass,glint,amber,figure}=build(scene,inspector);
  const player={x:0,z:5.6};
  let vanished=false;
  const keys=new Set(), controls=new AbortController();
  const on=(el,type,fn)=>el.addEventListener(type,fn,{signal:controls.signal});
  let yaw=0,pitch=-.05,drag=null,stick=null,sx=0,sz=0;
  let elapsed=0,stride=0,stage=0,opens=0,width=0,height=0,lineUntil=0;
  const text=(id,value)=>{if($(id).textContent!==value) $(id).textContent=value};
  function say(line) {
    text("walk-line",line);
    lineUntil=elapsed+4.2;
  }
  function interact() {
    if(use.hidden) return;
    if(stage===0){
      stage=1;
      figure.visible=inspector.naturalWidth>0;
      pass.visible=glint.visible=amber.visible=false;
      impact.knock("glass",0,.85);
      say("票上写着我的名字。检票时间是明晚。");
    } else if(stage===1) {
      stage=2;
      impact.knock("iron",1,.72);
      say("广播里，是我自己的声音。『别让第七个人上车。』");
    } else if(opens===1) leave(true);
    use.hidden=true;
  }
  const reset=()=>{
    keys.clear();
    stick=drag=null;
    sx=sz=0;
    pad.firstElementChild.style.transform="";
  };
  on(window,"blur",reset);
  on(document,"visibilitychange",reset);
  on(window,"keydown",e=>{
    if(e.code==="Escape") return document.pointerLockElement===view ? document.exitPointerLock() : leave();
    if(e.code==="KeyE" && !e.repeat) interact();
    if(e.code.startsWith("Arrow")) e.preventDefault();
    keys.add(e.code);
  });
  on(window,"keyup",e=>keys.delete(e.code));
  function action(button,fn) {
    on(button,"click",fn);
    // Some touch browsers suppress the next synthetic click after dragging.
    button.addEventListener("touchend",e=>{
      e.preventDefault();
      const t=e.changedTouches[0];
      if(document.elementFromPoint(t.clientX,t.clientY)===button) button.click();
    },{passive:false,signal:controls.signal});
  }
  action($("walk-exit"),()=>leave());
  action(use,interact);
  const locked=()=>document.pointerLockElement===view;
  let released=false;
  const captureMouse=()=>{
    if(!locked()) view.requestPointerLock?.()?.catch(()=>{ /* Hover still works. */ });
  };
  const turn=(dx,dy)=>{
    yaw-=dx*.0028;
    pitch=clamp(pitch-dy*.0028,-1.27,1.27);
  };
  on(document,"pointerlockchange",()=>{
    reset();
    released=!locked();
    document.querySelector(".walk-help").textContent=locked()
      ? "W A S D　移动　　移动鼠标　环顾　　E　互动　　Esc　释放鼠标"
      : "W A S D　移动　　点击画面　锁定鼠标　　E　互动　　Esc　返回";
  });
  on(view,"mousemove",e=>{
    if(locked()) turn(e.movementX,e.movementY);
  });
  on(view,"pointerdown",e=>{
    if(e.pointerType==="mouse") return captureMouse();
    view.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
  });
  on(view,"pointermove",e=>{
    if(e.pointerType==="mouse" && !locked() && !released && document.hasFocus())
      return turn(e.movementX,e.movementY);
    if(e.pointerId!==drag?.id)return;
    yaw-=(e.clientX-drag.x)*.005;
    pitch=clamp(pitch-(e.clientY-drag.y)*.004,-1.27,1.27);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  on(view,"lostpointercapture",()=>{drag=null});
  function steer(e) {
    if(stick!==e.pointerId)return;
    const r=pad.getBoundingClientRect();
    sx=clamp((e.clientX-r.left-r.width/2)/34,-1,1);
    sz=clamp((e.clientY-r.top-r.height/2)/34,-1,1);
    pad.firstElementChild.style.transform=`translate(${sx*28}px,${sz*28}px)`;
  }
  on(pad,"pointerdown",e=>{pad.setPointerCapture(e.pointerId);stick=e.pointerId;steer(e)});
  on(pad,"pointermove",steer);
  on(pad,"lostpointercapture",()=>{stick=null;sx=sz=0;pad.firstElementChild.style.transform=""});
  on(view,"webglcontextlost",e=>{e.preventDefault();leave(false,"3D 画面中断，请重新进入站台。")});
  function update(dt) {
    if (width!==view.clientWidth || height!==view.clientHeight) {
      width=view.clientWidth;height=view.clientHeight;
      if(!width||!height){width=0;height=0;return}
      renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,1500/Math.max(width,height)));
      renderer.setSize(width,height,false);
      camera.aspect=width/height;camera.updateProjectionMatrix();
    }
    elapsed+=dt;
    const axis=(positive,negative)=>Number(keys.has(positive))-Number(keys.has(negative));
    yaw+=axis("ArrowLeft","ArrowRight")*dt*1.8;
    pitch=clamp(pitch+axis("ArrowUp","ArrowDown")*dt*1.25,-1.27,1.27);
    const x=axis("KeyD","KeyA")+sx,z=axis("KeyS","KeyW")+sz;
    const speed=dt*3.15/Math.max(1,Math.hypot(x,z));
    const prevX=player.x,prevZ=player.z;
    moveOnPlatform(player,(x*Math.cos(yaw)+z*Math.sin(yaw))*speed,
      (z*Math.cos(yaw)-x*Math.sin(yaw))*speed,opens===1);
    const prevStep=Math.floor(stride/.84);
    stride+=Math.hypot(player.x-prevX,player.z-prevZ);
    if(Math.floor(stride/.84)!==prevStep) {
      impact.play(96,38,.115,.071,"sine",prevStep%2?.22:-.22);
      impact.crack(.085,.033,0,560);
    }
    camera.position.set(player.x,1.61+(reducedMotion.matches?0:.019*Math.sin(stride*7.48)),player.z);
    camera.rotation.set(pitch,yaw,0,"YXZ");
    if(figure.visible && (player.z < -7.6 || stage===2)) {
      figure.visible=false;
      vanished=true;
      impact.knock("glass",2,-.86);
      say("刚才站在灯下的那个人，去哪儿了？");
    }
    if(stage===2) {
      opens=Math.min(1,opens+dt*.84);
      for(const [panel,side] of sliders)panel.position.z=-11+side*(.5+opens*opens*(3-2*opens));
    }
    if(!reducedMotion.matches) {
      const pulse=.83+.17*Math.sin(elapsed*2.8);
      glint.material.opacity=pulse;
      const [light,sprite]=lights[2];
      const dim=vanished ? .06 : 1-.67*Math.pow(.5+.5*Math.sin(elapsed*1.6),12);
      light.intensity=16*dim;
      sprite.material.opacity=.31*dim;
    }
    const goal=stage ? door : ticket;
    const dx=goal[0]-player.x,dz=goal[2]-player.z;
    const dist=Math.hypot(dx,dz);
    const relative=Math.atan2(dx,-dz)+yaw;
    const dir=Math.cos(relative)>.94 ? "↑" : Math.cos(relative)<-.91 ? "↶" : Math.sin(relative)>0 ? "→" : "←";
    const near=stage===0 ? dist<1.95 && player.x>-2.9 :
      stage===1 ? dist<2.15 : opens===1 && player.x>3.5;
    const hint=["找到长椅上的车票","去红灯下刷票",opens<1?"车门正在开启":"走进 07 号车厢"][stage];
    text("walk-task",hint+(near || (stage===2 && opens<1) ? "" : "　"+dir+" "+Math.ceil(dist)+" m"));
    if(elapsed>=lineUntil) text("walk-line","");
    use.hidden=!near;
    if(near)text("walk-use",["拾取车票","刷票","登车 · 进入剧情"][stage]);
    renderer.render(scene,camera);
  }
  function dispose(){
    controls.abort();reset();
    if(locked()) document.exitPointerLock();
    const resources=new Set();
    scene.traverse(node=>{
      if(node.isInstancedMesh)node.dispose();
      for(const obj of [node.geometry,node.material,node.material?.map])if(obj)resources.add(obj);
    });
    for(const obj of resources)obj.dispose();
    renderer.dispose();
  }
  try {update(0)} catch(error){dispose();throw error}
  if(mouse && matchMedia("(any-pointer: fine)").matches) captureMouse();
  return {update,dispose};
}
