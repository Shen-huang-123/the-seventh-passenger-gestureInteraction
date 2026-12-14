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

// Visibility graph through the same clearances used for player collision.
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function clear(a,b) {
  return !obstacles.some(([x,z,w,d])=>{
    let lo=0,hi=1;
    for(const [start,delta,r] of [[a.x-x,b.x-a.x,w],[a.z-z,b.z-a.z,d]]) {
      if(!delta){if(Math.abs(start)>=r)return false;continue}
      const t=-start/delta,span=r/Math.abs(delta);
      lo=Math.max(lo,t-span);hi=Math.min(hi,t+span);
    }
    return lo<hi;
  });
}
const corners=obstacles.flatMap(([x,z,w,d])=>[-1,1].flatMap(i=>
  [-1,1].map(j=>({x:x+i*(w+.025),z:z+j*(d+.025)})))).filter(p=>p.z>=-34.4);
const paths=corners.map(a=>corners.map(b=>clear(a,b)?distance(a,b):Infinity));
for(let k=0;k<paths.length;k++)for(const row of paths)for(let j=0;j<row.length;j++)
  row[j]=Math.min(row[j],row[k]+paths[k][j]);

function waypoint(a,b) {
  if(clear(a,b))return b;
  const ends=corners.map(c=>clear(c,b)?distance(c,b):Infinity);
  let best=Infinity,next=a;
  corners.forEach((c,i)=>{
    const start=distance(a,c);
    if(start<.001 || !clear(a,c))return;
    const cost=start+Math.min(...paths[i].map((n,j)=>n+ends[j]));
    if(cost<best-.00001){best=cost;next=c}
  });
  return next;
}

export function pursue(hunter,player,yaw,pitch,dt) {
  if(hunter.recoil>0){
    const retreat=Math.min(dt*4.6,hunter.recoil);
    moveOnPlatform(hunter,retreat*hunter.rx,retreat*hunter.rz,false);
    hunter.recoil-=retreat;
  }
  const range=distance(hunter,player);
  const angle=Math.atan2(hunter.x-player.x,player.z-hunter.z)+yaw;
  const visible=clear(hunter,player);
  const watched=visible && Math.cos(angle)>.91 && Math.abs(pitch)<.62;
  const safe=player.x>2.88;
  hunter.stun=Math.max(0,hunter.stun-dt);
  const active=!safe && !hunter.stun;
  const grabbing=active && visible && range<1.32;
  hunter.grab=grabbing ? hunter.grab+dt : 0;
  const step=active && !watched && !grabbing ? dt*2.35 : 0;
  if(step){
    const to=waypoint(hunter,player);
    const scale=Math.min(1,step/Math.max(.001,distance(hunter,to)));
    moveOnPlatform(hunter,(to.x-hunter.x)*scale,(to.z-hunter.z)*scale,false);
  }
  return {step,range,pan:Math.sin(angle),watched,canPush:active && watched && range<2.35,
    caught:hunter.grab>1.65};
}

// Each joint has its own volume. Map the original portrait onto local front UVs.
function conductor(image,halo) {
  const root=new T.Group();
  const map=new T.Texture(image);
  map.colorSpace=T.SRGBColorSpace;
  if(image.naturalWidth)map.needsUpdate=true;
  else image.addEventListener("load",()=>{map.needsUpdate=true},{once:true});
  const cloth=new T.MeshStandardMaterial({map,roughness:.78,emissiveMap:map,emissive:0x999999});
  function joint(parent,x,y,z){
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;
  }
  function part(parent,x,y,z,w,h,d,u,v,du,dv){
    const geo=new T.SphereGeometry(1,28,20),{position,uv}=geo.attributes;
    for(let i=0;i<position.count;i++)
      uv.setXY(i,(u+du*.5*position.getX(i))/1024,1-(v-dv*.5*position.getY(i))/1536);
    const m=new T.Mesh(geo,cloth);
    m.position.set(x,y,z);m.scale.set(w/2,h/2,d/2);parent.add(m);return m;
  }
  const spine=joint(root,0,1.08,0),head=joint(spine,0,.79,.19);
  part(spine,0,.39,0,.85,1.14,.53,539,523,473,642);
  part(spine,0,-.06,-.06,.76,.71,.48,557,814,410,427);
  part(head,0,.135,.04,.34,.57,.35,510,276,188,334);
  part(head,0,.414,.02,.49,.19,.43,504,67,280,116);
  part(head,0,.354,.15,.46,.059,.33,514,123,220,34);
  const limbs=[-1,1].map(s=>{
    const arm=joint(spine,s*.397,.682,.025),leg=joint(root,s*.185,1.09,0);
    part(arm,0,-.233,0,.277,.637,.29,394,554,82,236);
    const elbow=joint(arm,0,-.49,0);
    part(elbow,0,-.232,0,.194,.594,.214,389,564,64,257);
    part(elbow,0,-.426,0,.2,.072,.22,520,88,152,28);
    part(elbow,0,-.529,0,.205,.257,.12,s<0?177:870,s<0?388:534,115,143);
    for(let i=-2;i<=2;i++){
      const finger=part(elbow,i*.059,-.695+.014*i*i,.025,.046,.224-.017*i*i,.055,142,299,44,110);
      finger.rotation.z=i*.175;
    }
    part(leg,0,-.256,0,.324,.72,.336,393,810,172,345);
    const knee=joint(leg,0,-.51,0);
    part(knee,0,-.221,0,.184,.58,.21,391,1250,115,325);
    part(knee,0,-.46,.077,.232,.225,.417,406,1442,192,145);
    return {s,leg,knee,arm,elbow};
  });
  const shadow=new T.Mesh(new T.PlaneGeometry(1.65,1.22),new T.MeshBasicMaterial({
    map:halo,color:0,transparent:true,opacity:.94,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.018;root.add(shadow);
  let phase=0;
  root.userData.pose=(time,step,reach,stun)=>{
    phase+=step*4.15;
    const gait=Math.sin(phase);
    spine.rotation.x=.155+reach*.36-stun*.56;
    spine.rotation.y=gait*.13;
    spine.position.y=1.08+.025*Math.cos(phase*2)+.008*Math.sin(time*4);
    head.rotation.z=-.24+.08*Math.sin(time*2)+stun*.47;
    head.rotation.x=.12+.18*reach;
    for(const {s,leg,knee,arm,elbow} of limbs){
      leg.rotation.x=-s*gait*.51;
      knee.rotation.x=.08+.61*Math.max(0,s*Math.cos(phase));
      arm.rotation.z=s*(.163+stun*.78);
      arm.rotation.x=-.43+s*gait*.36-reach*1.16+stun*.5;
      elbow.rotation.x=-.58+.39*reach;
    }
  };
  root.visible=false;
  return root;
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
  const figure=conductor(inspector,halo);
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
  const hunter={x:.12,z:-10,stun:1.6,grab:0};
  let threat=null,foot=0,caughtUntil=0;
  const keys=new Set(), controls=new AbortController();
  const on=(el,type,fn)=>el.addEventListener(type,fn,{signal:controls.signal});
  let yaw=0,pitch=-.05,drag=null,stick=null,sx=0,sz=0;
  let elapsed=0,stride=0,stage=0,opens=0,width=0,height=0,lineUntil=0;
  const text=(id,value)=>{if($(id).textContent!==value) $(id).textContent=value};
  function say(line) {
    text("walk-line",line);
    lineUntil=elapsed+4.2;
  }
  function push(){
    const dir=Math.atan2(hunter.x-player.x,hunter.z-player.z);
    Object.assign(hunter,{stun:3.2,grab:0,recoil:1.22,rx:Math.sin(dir),rz:Math.cos(dir)});
    threat=null;
    impact.knock("iron",2,0);
    impact.play(145,32,.2,.19,"sine",0);
    say("快，趁它还没站稳！");
    use.hidden=true;
  }
  function interact() {
    if(use.hidden || caughtUntil) return;
    if(threat?.canPush && !(stage===1 && distance(player,{x:door[0],z:door[2]})<2.15)){
      return push();
    }
    if(stage===0){
      stage=1;
      figure.visible=true;
      pass.visible=glint.visible=amber.visible=false;
      impact.knock("glass",0,.85);
      say("票背写着：盯住检票员，它就不会走近。");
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
    if(e.pointerType==="mouse"){
      if(locked() && e.button===0 && threat?.canPush && !caughtUntil)return push();
      return captureMouse();
    }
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
    const speed=caughtUntil ? 0 : dt*3.15/Math.max(1,Math.hypot(x,z));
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
    if(caughtUntil && elapsed>=caughtUntil){
      Object.assign(player,{x:-1.1,z:-2.4});
      Object.assign(hunter,{x:.12,z:-10,stun:2.5,grab:0});
      stage=1;opens=0;pitch=-.05;yaw=0;caughtUntil=0;reset();
      for(const [panel,side] of sliders)panel.position.z=-11+side*.5;
      say("车票还在手里。盯住它，靠近时推开它。");
    }
    if(figure.visible && !caughtUntil) {
      threat=pursue(hunter,player,yaw,pitch,dt);
      const {range,pan,step,caught}=threat;
      figure.position.set(hunter.x,0,hunter.z);
      figure.rotation.y=Math.atan2(player.x-hunter.x,player.z-hunter.z);
      figure.userData.pose(elapsed,step,clamp((2.65-range)*.75,0,1),clamp(hunter.stun-2,0,1));
      const volume=clamp(2.2/Math.max(1,range),.12,1);
      foot+=step;
      if(foot>.757){
        foot-=.757;
        impact.play(127,29,.27,.18*volume,"sine",pan);
        impact.crack(.16,.09*volume,pan,790);
      }
      if(hunter.grab>0){
        text("walk-line",threat.canPush?"推开它！":"它抓住你了！转身面对它！");
        lineUntil=elapsed+.14;
      }
      if(caught){
        caughtUntil=elapsed+1.75;
        impact.knock("glass",2,pan);
        say("“这张票，已经检过一次了。”");
      }
    }
    if(stage===2) {
      opens=Math.min(1,opens+dt*.84);
      for(const [panel,side] of sliders)panel.position.z=-11+side*(.5+opens*opens*(3-2*opens));
    }
    if(!reducedMotion.matches) {
      const pulse=.83+.17*Math.sin(elapsed*2.8);
      glint.material.opacity=pulse;
      const [light,sprite]=lights[2];
      const dim=caughtUntil ? .06 : 1-.67*Math.pow(.5+.5*Math.sin(elapsed*1.6),12);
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
    use.hidden=!!caughtUntil || (!near && !threat?.canPush);
    if(!use.hidden)text("walk-use",near ? ["拾取车票","刷票","登车 · 进入剧情"][stage] :
      locked() ? "左键 / E　推开检票员" : "推开检票员");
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
