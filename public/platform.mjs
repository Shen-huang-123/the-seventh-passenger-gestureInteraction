import * as T from "./three.mjs";
import {eventDirector,stationSound} from "./ambience.mjs";

const $ = id => document.getElementById(id);
const clamp = T.MathUtils.clamp;
const pillars = [8, 1, -6, -13, -20, -27, -34];
const benches = [-2.4, -16.4, -30.4];
const obstacles = [
  ...pillars.map(z => [-1.9, z, .7, .7]),
  ...benches.map(z => [-2.55, z, .79, 1.82]),
];
const ticket = [-2.3, .59, -2.4], door = [3.2, 1.45, -11];
const locker={x:-1.9,y:1.52,z:1.56},intercom={x:6.36,y:1.1,z:-11};

// Both objects are mounted flush to a wall. Only its front is accessible.
export function inspectTarget(player,yaw,pitch,stage,phase){
  const station=stage===0;
  if(!station && !(stage===3 && phase==="first"))return null;
  const target=station?locker:intercom;
  const dx=target.x-player.x,dz=target.z-player.z,dy=target.y-1.61;
  if(station ? dz>=0 : dx<=0)return null;
  const range=Math.hypot(dx,dz,dy);
  const aim=dy*Math.sin(pitch)-(dx*Math.sin(yaw)+dz*Math.cos(yaw))*Math.cos(pitch);
  if(range>2.35 || aim/range<.874)return null;
  return station?"locker":"intercom";
}
const cabinStops=[
  {x:5.96,z:-6.55,label:"座位上的手机",action:"接听电话",line:"听筒里传来我的声音：“别往前走。我刚从那扇门回来。”"},
  {x:3.87,z:-15.45,label:"遗落的点名册",action:"翻开点名册",line:"前六个名字都被划掉了。第七行，墨水还没干。是我的名字。"},
  {x:4.94,z:-19.82,label:"车厢尽头的门",action:"拉开隔门"},
  {x:5.956,z:-9,label:"红色空座",action:"拿起座位上的票根",intro:"他们换了座位。只有那张红椅子，谁也不肯坐。"},
  {x:6.34,z:-13,label:"有手印的车窗",intro:"玻璃外面有只手。它在等我看它。",line:"我没眨眼。可玻璃里的我，闭上了眼睛。"},
  {x:3.78,z:-9,label:"蒙眼乘客",action:"解下红布",intro:"他们都在看我。只有一个人的眼睛被蒙住了。",line:"红布还没完全解开，她的眼睛就已经盯住了我。"},
  {x:4.15,z:-15,label:"下垂的红吊环",action:"拉动吊环",intro:"车已经停了。怎么还有一只吊环在晃？",line:"广播响了：“下车一人。” 刚才坐在那里的乘客不见了。"}
];

// Build once per run. Retrying a threat never deals a different carriage.
export function carriageRoute(random=Math.random){
  const length=2+Math.floor(random()*3);
  const pool=[4,5,6],route=[3];
  while(route.length<length){
    const [id]=pool.splice(Math.floor(random()*pool.length),1);
    route.splice(Math.floor(random()*(route.length+1)),0,id);
  }
  return route;
}

const bays=[-11,-5];
export function shelterAt(z){
  return bays.find(center=>Math.abs(z-center)<=.69)??null;
}
export function chargeAfter(charge,lit,dt){
  return clamp(charge+dt*(lit ? -1/60 : 1/180),0,1);
}

// Along the aisle only, with clearance for the end doors.
export function canTarget(z,yaw){
  const target=clamp(z-6*Math.cos(yaw),-19.27,-2.74);
  return Math.abs(target-z)>=2 ? target : null;
}
export function staminaStep(state,dt,using){
  if(using && !state.tired){
    state.energy=Math.max(0,state.energy-dt/4);
    state.rest=.75;
    if(state.energy<1e-8){state.energy=0;state.tired=true}
  }else{
    state.rest=Math.max(0,state.rest-dt);
    if(!state.rest)state.energy=Math.min(1,state.energy+dt/7);
    if(state.energy>=.3 && !using)state.tired=false;
  }
}

export function searchCar(beast,player,hidden,lit,dt,running=false,holdingBreath=false){
  if(beast.lure!=null){
    const delta=beast.lure-beast.z;
    const step=clamp(delta,-3.5*dt,3.5*dt);
    if(Math.abs(delta)>.01)beast.turn=T.MathUtils.damp(beast.turn??0,delta<0?Math.PI:0,8,dt);
    beast.z+=step;
    beast.x=T.MathUtils.damp(beast.x,4.94,5,dt);
    beast.quiet=Math.abs(delta)<.08 ? beast.quiet+dt : 0;
    beast.attention=.28*Math.sin(beast.quiet*4);
    const range=Math.abs(player.z-beast.z);
    beast.exposure=lit && range<3 ? beast.exposure+dt : 0;
    if((!hidden && range<1.18) || beast.exposure>=.48)return "caught";
    if(beast.quiet>=1.65){
      if(range>2.4 || hidden)return "escape";
      beast.lure=null;
      beast.turn=0;
      beast.wait=0;
      beast.quiet=0;
    }
    return "search";
  }
  if(running && !hidden)beast.wait=Math.min(beast.wait,.48);
  beast.wait=Math.max(0,beast.wait-dt);
  if(beast.wait>0)return "search";
  const gap=player.z-beast.z;
  const probing=hidden && !holdingBreath && Math.abs(gap)<1.14;
  beast.quiet=probing ? beast.quiet+dt : 0;
  beast.x=T.MathUtils.damp(beast.x,hidden && Math.abs(gap)<2 ? 5.22 : 4.94,4,dt);
  beast.attention=T.MathUtils.damp(beast.attention,probing ? -.82 : .24*Math.sin(beast.z*1.6),5,dt);
  beast.z=Math.min(-3.54,beast.z+dt*(probing ? .88 : running ? 3.15 : 2.05));
  const range=Math.abs(player.z-beast.z);
  beast.exposure=hidden && lit && range<3 ? beast.exposure+dt : 0;
  if((!hidden && range<1.18) || beast.exposure>=.48)return "caught";
  return beast.z>=-3.54 ? "escape" : "search";
}

export function watchPane(focus,range,angle,pitch,dt){
  return range<2.5 && Math.cos(angle)>.92 && Math.abs(pitch)<.43 ?
    Math.min(1,focus+dt/1.25) : Math.max(0,focus-dt*1.5);
}

// The listener follows footsteps, never camera motion. It must reach the player
// before silence counts, so standing still cannot skip the encounter offscreen.
// Only the first sustained hit buys time. Looking around never counts as a step.
export function litFace(beast,player,yaw,pitch){
  const dx=beast.x-player.x,dz=beast.z-player.z,dy=-.58;
  const range=Math.hypot(dx,dy,dz);
  return range<7 && dy*Math.sin(pitch)-(dx*Math.sin(yaw)+dz*Math.cos(yaw))*Math.cos(pitch)>range*.968;
}

export function listen(beast,player,moved,dt,illuminated=false){
  if(beast.hidden>0){
    beast.hidden=Math.max(0,beast.hidden-dt);
    return "hunt";
  }
  if(!beast.adapted){
    beast.exposure=illuminated ? (beast.exposure??0)+dt : 0;
    if(beast.exposure>=.16){
      beast.adapted=true;
      beast.recoil=.62;
    }
  }
  beast.recoil=Math.max(0,(beast.recoil??0)-dt);
  const gap=player.z-beast.z;
  if(moved || beast.soundAngle===undefined){
    beast.soundAngle=Math.atan2(player.x-beast.x,Math.max(.25,gap));
    beast.sinceStep=0;
  }else beast.sinceStep+=dt;
  const aim=beast.soundAngle*(1-T.MathUtils.smoothstep(beast.sinceStep,.42,1.82));
  beast.attention=T.MathUtils.damp(beast.attention??0,aim,moved?13:5,dt);
  if(gap<=2.65)beast.alert=true;
  beast.quiet=beast.alert && !moved ? beast.quiet+dt : 0;
  const speed=!beast.alert ? 3.1 : moved ? 3.65 : clamp(gap-1.24,0,.32);
  beast.z+=dt*speed*(beast.recoil>0 ? .18 : 1);
  beast.x=T.MathUtils.damp(beast.x,clamp(player.x,4.72,5.16),4,dt);
  if(player.z-beast.z<.86)return "caught";
  return beast.quiet>=2.1?"clear":"hunt";
}

export function cabinGoal(player,found,yaw=0){
  if(found===3)return 2;
  if(found)return found===1?1:0;
  if(Math.abs(player.z+11)<.86)return Math.cos(yaw)<0?0:1;
  return distance(player,cabinStops[0])<distance(player,cabinStops[1])?0:1;
}

// Seat backs and divider poles line the aisle except in the three vestibules.
function cabinBounds(z){
  const vestibule=[-17,-11,-5].some(center=>Math.abs(z-center)<.72);
  return vestibule ? [3.74,6.16] : [4.42,5.46];
}

export function moveOnPlatform(player, dx, dz, open,boarded=false) {
  if(boarded){
    player.x=clamp(player.x+dx,...cabinBounds(player.z));
    const z=clamp(player.z+dz,-19.56,-2.44);
    const [min,max]=cabinBounds(z);
    if(player.x>=min && player.x<=max)player.z=z;
    return;
  }
  const blocked = (x,z) => obstacles.some(([cx,cz,w,d]) => Math.abs(x-cx)<w && Math.abs(z-cz)<d);
  const x = clamp(player.x + dx, -4.25, open && Math.abs(player.z + 11) < .71 ? 4.85 : 2.88);
  if (!blocked(x, player.z)) player.x = x;
  const z = clamp(player.z + dz, -34.4, 9.25);
  if (!blocked(player.x, z) && (player.x <= 2.88 || Math.abs(z + 11) < .71)) player.z = z;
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

const threshold={x:1.76,z:-11};
export function doorRush(hunter){
  return hunter.stun<=0 && !hunter.recoil && distance(hunter,threshold)<4.1 && clear(hunter,threshold);
}
export function doorBounce(age){
  if(age<0 || age>=.68)return 0;
  return Math.sin(age*Math.PI/.68)**2;
}

const windup=.64, gripLimit=3.25;
export function resist(progress,held,dt) {
  return clamp(progress+dt*(held ? 1/1.08 : -.16),0,1);
}

// Commit to a single route per approach. A glance interrupts even the rush.
function approach(h,player,range,dt,random){
  h.rest=Math.max(0,(h.rest??0)-dt);
  if(!h.move && !h.rest && range>3.6 && range<8.5){
    const roll=random();
    h.move=roll<.5?"feint":"circle";
    h.side=roll<.75?-1:1;
    h.clock=0;
  }
  const mode=h.move, start=h.clock===0 && !!mode;
  let speed=range<3.5?2.78:2.15,goal=player;
  if(mode){
    h.clock+=dt;
    if(mode==="feint"){
      speed=h.clock<.56 ? 0 : 4.35;
    }else if(range>2.6){
      const dx=(player.x-h.x)/range,dz=(player.z-h.z)/range;
      const offset={x:h.x+dx*1.9-h.side*dz*1.6,z:h.z+dz*1.9+h.side*dx*1.6};
      if(offset.x> -4.2 && offset.x<2.8 && offset.z> -34 && offset.z<9 && clear(h,offset)){
        goal=offset;speed=2.85;
      }
    }
    if(h.clock>=1.36 || range<2.6){h.move=null;h.rest=3.6}
  }
  return {goal,speed,warning:start && mode==="feint",bracing:speed===0};
}

const pushDuration=3.2, pushDistance=1.22;
export function balanceAt(age){
  const ease=T.MathUtils.smoothstep;
  const first=ease(age,.065,.31),second=ease(age,.29,.63);
  return {
    travel:pushDistance*(.56*first+.44*second),
    flinch:ease(age,.025,.16)*(1-ease(age,.19,.73)),
    crouch:ease(age,.23,.68)*(1-ease(age,.87,1.74)),
    recover:Math.sin(Math.PI*ease(age,.74,1.83))
  };
}

export function pursue(hunter,player,yaw,pitch,dt,random=Math.random,running=false) {
  if(hunter.recoil>0){
    const age=pushDuration-hunter.stun;
    const retreat=Math.min(balanceAt(age+dt).travel-balanceAt(age).travel,hunter.recoil);
    moveOnPlatform(hunter,retreat*hunter.rx,retreat*hunter.rz,false);
    hunter.recoil=age+dt>=.63?0:hunter.recoil-retreat;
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
  const gripping=hunter.grab>=windup;
  const chase=active && !watched && !grabbing;
  if(!chase || !visible){
    if(hunter.move)hunter.rest=2.4;
    hunter.move=null;
  }
  const plan=chase && visible ? approach(hunter,player,range,dt,random) : null;
  const heard=running && range<9 && !plan?.bracing;
  const step=chase ? Math.min(dt*(plan?.speed??2.15)*(heard?1.25:1),visible?range-1.2:Infinity) : 0;
  if(step){
    const to=waypoint(hunter,plan?.goal??player);
    const scale=Math.min(1,step/Math.max(.001,distance(hunter,to)));
    moveOnPlatform(hunter,(to.x-hunter.x)*scale,(to.z-hunter.z)*scale,false);
  }
  return {step,range,pan:Math.sin(angle),watched,gripping,warning:plan?.warning,bracing:plan?.bracing,
    canPush:active && watched && range<2.35 && !gripping,
    caught:hunter.grab>=windup+gripLimit};
}

// Positive Z faces forward. During stance the foot travels backwards at world
// speed. Solve the upper and lower limb angles from the ankle, in metres.
export function footPath(cycle,length,lift){
  const t=cycle-Math.floor(cycle);
  if(t<.5)return {z:length*(.5-t*2),y:0};
  const u=2*t-1;
  return {z:length*(u*u*(3-2*u)-.5),y:lift*Math.sin(Math.PI*u)**2};
}

export function legAngles(drop,z,upper,lower){
  const d=clamp(Math.hypot(drop,z),Math.abs(upper-lower)+.0001,upper+lower-.0001);
  const knee=Math.acos((d*d-upper*upper-lower*lower)/(2*upper*lower));
  const hip=-Math.atan2(z,drop)-Math.atan2(lower*Math.sin(knee),upper+lower*Math.cos(knee));
  return {hip,knee};
}

const stepLength=.71;

// Each joint has its own volume. Map the original portrait onto local front UVs.
function conductor(image,halo) {
  const root=new T.Group();
  const map=new T.Texture(image);
  map.colorSpace=T.SRGBColorSpace;
  if(image.naturalWidth)map.needsUpdate=true;
  else image.addEventListener("load",()=>{map.needsUpdate=true},{once:true});
  const cloth=new T.MeshStandardMaterial({map,roughness:.84,bumpMap:map,bumpScale:.003,
    emissiveMap:map,emissive:0x686868});
  const mask=cloth.clone(),hide=cloth.clone();
  mask.roughness=.43;mask.bumpScale=.002;mask.emissive.setHex(0x98938b);
  hide.roughness=.49;hide.metalness=.12;
  const bronze=new T.MeshStandardMaterial({color:0xb29059,roughness:.38,metalness:.52});
  const button=new T.SphereGeometry(1,12,8);
  function stud(parent,x,y,z,r){
    const m=new T.Mesh(button,bronze);
    m.position.set(x,y,z);m.scale.set(r,r,r*.52);parent.add(m);
  }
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
  const coat=part(spine,0,.39,0,.85,1.14,.53,539,523,473,642);
  // Keep the portrait's outstretched hand out of the right waist panel.
  const coatUV=coat.geometry.attributes.uv;
  for(let i=0;i<coatUV.count;i++){
    const u=coatUV.getX(i),v=coatUV.getY(i);
    const fold=T.MathUtils.smoothstep(u,.55,.625)*(1-T.MathUtils.smoothstep(v,.596,.655));
    coatUV.setX(i,T.MathUtils.lerp(u,1.035-u,fold));
  }
  part(spine,0,-.06,-.06,.76,.71,.48,557,814,410,427);
  const face=part(head,0,.135,.04,.34,.57,.35,510,276,188,334);
  face.material=mask;
  // Sculpt the eye sockets, nose bridge and open jaw under the painted detail.
  const vertices=face.geometry.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
    if(z<=0)continue;
    const socket=Math.exp(-((Math.abs(x)-.44)**2*24+(y-.59)**2*75));
    const nose=Math.exp(-(x*x*49+(y-.35)**2*56));
    const mouth=Math.exp(-(x*x*20+(y+.35)**2*5));
    vertices.setXYZ(i,x*(1-.19*Math.max(0,-y)),y,z*(1-.27*socket+.21*nose-.39*mouth));
  }
  face.geometry.computeVertexNormals();
  part(head,0,.414,.02,.49,.19,.43,504,67,280,116).material=hide;
  part(head,0,.354,.15,.46,.059,.33,514,123,220,34).material=hide;
  stud(head,0,.416,.234,.027);
  for(const y of [.17,.29,.41,.53])stud(spine,0,y,.265*Math.sqrt(1-((y-.39)/.57)**2),.018);
  const limbs=[-1,1].map(s=>{
    const arm=joint(spine,s*.397,.682,.025),leg=joint(root,s*.185,1.09,0);
    part(spine,s*.305,.654,0,.32,.31,.33,395,485,115,205);
    const skirt=joint(spine,s*.25,.15,-.059);
    const panel=part(skirt,s*.052,-.439,0,.31,1.03,.445,337,804,91,388);
    panel.rotation.z=s*.124;
    const strip=part(skirt,s*.172,-.526,.098,.042,.58,.018,261,790,24,217);
    strip.rotation.z=s*.15;
    part(arm,0,-.233,0,.277,.637,.29,394,554,82,236);
    part(arm,0,-.02,0,.285,.137,.282,703,248,123,72).material=hide;
    stud(arm,0,-.01,.14,.019);
    const elbow=joint(arm,0,-.49,0);
    part(elbow,0,-.232,0,.194,.594,.214,389,564,64,257);
    part(elbow,0,-.426,0,.2,.072,.22,520,88,152,28);
    part(elbow,0,-.529,0,.205,.257,.12,s<0?177:870,s<0?388:534,115,143);
    const fingers=[];
    for(let i=-2;i<=2;i++){
      const thumb=i===-2*s;
      const finger=part(elbow,i*.045,-.61+.011*i*i,.025,.045,thumb ? .104 : .153-.008*i*i,.051,142,299,44,110);
      finger.rotation.z=i*(thumb ? .48 : .143);
      const tip=part(finger,0,-1.37,.28,.81,1.55,.86,158,293,37,78);
      tip.rotation.x=-.41;
      fingers.push(finger);
    }
    part(leg,0,-.256,0,.324,.72,.336,393,810,172,345);
    const knee=joint(leg,0,-.51,0);
    part(knee,0,-.221,0,.184,.58,.21,391,1250,115,325);
    const ankle=joint(knee,0,-.46,0);
    part(ankle,0,0,.077,.232,.225,.417,406,1442,192,145).material=hide;
    return {s,leg,knee,ankle,arm,elbow,fingers,skirt};
  });
  root.traverse(m=>{if(m.isMesh)m.castShadow=m.receiveShadow=true});
  const shadow=new T.Mesh(new T.PlaneGeometry(1.65,1.22),new T.MeshBasicMaterial({
    map:halo,color:0,transparent:true,opacity:.94,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.018;root.add(shadow);
  let phase=0,pace=0,reach=0,brace=0,lean=0;
  root.userData.pose=(time,step,range,sincePush,grab,dt,bracing,turn)=>{
    const {flinch:stun,crouch,recover}=balanceAt(sincePush);
    brace=T.MathUtils.damp(brace,bracing?1:0,12,dt);
    phase+=step*Math.PI/stepLength;
    lean=T.MathUtils.damp(lean,clamp(turn,-.68,.68),10,dt);
    pace=T.MathUtils.damp(pace,step>0?1:0,10,dt);
    reach=T.MathUtils.damp(reach,clamp((2.65-range)*.75,0,1)*T.MathUtils.smoothstep(sincePush,.41,1.47),9,dt);
    const gait=Math.sin(phase)*pace;
    const gather=Math.sin(Math.PI*clamp(grab/.52,0,1));
    const lunge=T.MathUtils.smoothstep(grab,.42,windup+.06);
    const pull=lunge*Math.sin(time*10);
    spine.rotation.x=.155+reach*.29-stun*.56-gather*.3+lunge*.12+pull*.029+brace*.32+.36*crouch;
    spine.rotation.y=gait*.13+lean*.33-.25*stun+.12*recover;
    spine.rotation.z=.05*gait+.09*pull-.16*stun;
    const hips=1.04-.048*pace*Math.cos(phase*2)-.019*pace-gather*.087-brace*.14-.144*crouch-.048*stun;
    spine.position.y=hips+.008*Math.sin(time*4);
    spine.position.x=.043*gait+.084*stun-.064*crouch;
    head.rotation.y=lean*.8-spine.rotation.y*.41;
    head.rotation.z=-.24+.08*Math.sin(time*2)+stun*.47+.19*gather;
    head.rotation.x=.12-.34*lunge+.036*pull-brace*.5-.21*stun+.26*crouch-.33*recover;
    for(const {s,leg,knee,ankle,arm,elbow,fingers,skirt} of limbs){
      skirt.rotation.x=-spine.rotation.x+.07+pace*.14-s*Math.sin(phase-.55)*pace*.19;
      skirt.rotation.z=s*(.09+.035*Math.sin(time*3+s)+stun*.24);
      leg.position.y=hips;
      const foot=footPath(phase/(2*Math.PI)+(s>0 ? .5 : 0),stepLength,.142);
      const backstep=Math.sin(Math.PI*T.MathUtils.smoothstep(sincePush,s>0 ? .065 : .29,s>0 ? .31 : .63));
      const lift=foot.y*pace+.115*backstep;
      const angles=legAngles(hips-.115-lift,foot.z*pace+s*(.085*(1-pace)+.126*crouch)-.117*backstep,.51,.46);
      leg.rotation.x=angles.hip;
      knee.rotation.x=angles.knee;
      ankle.rotation.x=-angles.hip-angles.knee+.9*lift;
      arm.rotation.z=s*(.163+stun*.78+gather*.61-lunge*.49);
      arm.rotation.x=-.43+foot.z*pace*.96-reach*1.16+stun*.5+gather*.52-lunge*.43+s*pull*.09;
      elbow.rotation.x=-.58+.39*reach-.56*gather-.43*crouch+.12*s*recover;
      fingers.forEach((finger,i)=>{
        finger.rotation.x=-.3+.24*reach-.93*lunge+.09*Math.sin(time*4+i+s);
        finger.children[0].rotation.x=-.35+.26*reach-.76*lunge+.11*Math.sin(time*3.4-i);
      });
    }
  };
  root.visible=false;
  return root;
}

// Contact is measured from the latch, independent of the render frame rate.
export function gripMotion(age,side,lead,effort,still){
  const t=age-(side===lead ? 0 : .088);
  const close=T.MathUtils.smoothstep(t,0,.145);
  const impact=still ? 0 : close*(1-T.MathUtils.smoothstep(t,.145,.42));
  const pull=still ? 0 : close*Math.sin(t*9.5)*(.22+.78*effort);
  return {close,impact,pull};
}

// A separate depth pass keeps the player's sleeves clear of nearby walls.
function firstPerson(inspector){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(68,1,.015,3);
  scene.add(new T.HemisphereLight(0xbce0ec,0x52403a,1.15));
  const rim=new T.DirectionalLight(0xffc192,2.1);
  rim.position.set(2,2,-1);scene.add(rim);
  const material=(color,roughness=.8)=>new T.MeshStandardMaterial({color,roughness});
  const fabric=material(0x283638),leather=material(0x463933,.55),seam=material(0x806655);
  const rubber=material(0x141819),metal=material(0xb69c71,.36);
  const weave=paint(256,256,c=>{
    const pixels=c.createImageData(256,256);
    for(let i=0;i<pixels.data.length;i+=4){
      const tone=179+Math.random()*76-((i/4+Math.floor(i/1024))%4===0?44:0);
      pixels.data.set([tone,tone,tone,255],i);
    }
    c.putImageData(pixels,0,0);
  });
  for(const mat of [fabric,leather,rubber]){
    mat.map=weave;mat.bumpMap=weave;mat.bumpScale=.001;
  }
  const cloth=new T.CylinderGeometry(.055,.09,.52,40,78);
  const clothV=cloth.attributes.position;
  for(let j=0;j<clothV.count;j++){
    const x=clothV.getX(j),y=clothV.getY(j),z=clothV.getZ(j);
    const a=Math.atan2(x,z);
    const crease=Math.sin(y*108+1.7*Math.sin(a*2)+Math.cos(y*41+a));
    const gather=(.025+.055*T.MathUtils.smoothstep(y,-.19,.21))*crease;
    const r=1+gather+.028*Math.cos(a*5+y*14);
    clothV.setXYZ(j,x*r,y,z*r);
  }
  cloth.computeVertexNormals();
  const mitt=new T.SphereGeometry(1,36,24);
  const palmV=mitt.attributes.position;
  for(let j=0;j<palmV.count;j++){
    const x=palmV.getX(j),y=palmV.getY(j),z=palmV.getZ(j);
    const pad=1+.15*y+.08*Math.cos(12*x)*Math.max(y,0);
    const pleat=.038*Math.sin(25*y+Math.cos(4*x));
    palmV.setXYZ(j,x*pad,y,z*(1+pleat));
  }
  mitt.computeVertexNormals();
  const ball=new T.SphereGeometry(1,14,10);
  // The world hands are behind the view model. Render the wrapping digits in
  // wrist space, using the same skin patch as the conductor's fingers.
  const knuckleMap=new T.Texture(inspector);
  knuckleMap.colorSpace=T.SRGBColorSpace;
  knuckleMap.offset.set(.121,.765);
  knuckleMap.repeat.set(.052,.079);
  if(inspector.naturalWidth)knuckleMap.needsUpdate=true;
  else inspector.addEventListener("load",()=>{knuckleMap.needsUpdate=true},{once:true});
  const pale=material(0xc4b8a8,.57);
  pale.map=pale.bumpMap=knuckleMap;pale.bumpScale=.00065;
  const nail=material(0x5f5343,.48);
  function shape(parent,geo,mat,x,y,z,w,h,d){
    const m=new T.Mesh(geo,mat);
    m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m;
  }
  const hands=[-1,1].map(side=>{
    const wrist=new T.Group();scene.add(wrist);
    const sleeve=new T.Group();wrist.add(sleeve);
    sleeve.rotation.x=-.87;sleeve.rotation.z=side*.38;
    shape(sleeve,cloth,fabric,0,-.29,0,1,1,1);
    shape(sleeve,ball,rubber,0,-.045,0,.057,.028,.057);
    shape(sleeve,new T.CylinderGeometry(.051,.055,.037,20),rubber,0,-.02,0,1,1,1);
    shape(sleeve,new T.BoxGeometry(.036,.02,.005),metal,0,-.022,.052,1,1,1);
    shape(sleeve,new T.BoxGeometry(.027,.013,.005),rubber,0,-.022,.054,1,1,1);
    const grasp=new T.Group();sleeve.add(grasp);
    const hooks=[];
    shape(grasp,ball,pale,side*.073,-.059,-.008,.033,.066,.051);
    for(let i=0;i<4;i++){
      const base=new T.Group(),tip=new T.Group();
      base.position.set(side*.067,-.008-i*.029,.004);
      grasp.add(base);base.add(tip);
      tip.position.z=.057;
      shape(base,ball,pale,0,0,.028,.014,.014,.039);
      shape(tip,ball,pale,0,0,.028,.013,.013,.038-i*.001);
      shape(tip,ball,nail,side*.011,0,.047,.004,.009,.013);
      hooks.push({base,tip});
    }
    const palm=new T.Group();wrist.add(palm);
    shape(palm,mitt,leather,0,.044,0,.053,.077,.033);
    for(let i=0;i<4;i++)
      shape(palm,ball,leather,(i-1.5)*.022,.078,.019,.013,.019,.011);
    for(const k of [-1,1])
      shape(palm,ball,seam,k*.022,.043,.029,.0016,.026,.002);
    const thumb=shape(palm,ball,leather,-side*.049,.058,-.013,.019,.051,.019);
    thumb.rotation.z=side*.69;
    const fingers=[];
    for(let i=0;i<4;i++){
      const base=new T.Group(),tip=new T.Group();
      base.position.set(side*(i-1.5)*.023,.094-.005*Math.abs(i-1),0);
      palm.add(base);base.add(tip);
      const len=[.044,.048,.043,.034][i];
      tip.position.y=len;
      shape(base,ball,leather,0,len*.45,0,.013,len*.72,.014);
      const end=new T.Group();
      end.position.y=len*.59;tip.add(end);
      shape(tip,ball,leather,0,len*.27,0,.012,len*.45,.013);
      shape(end,ball,rubber,0,len*.18,0,.0105,len*.34,.0115);
      fingers.push({base,tip,end});
    }
    return {side,wrist,palm,fingers,thumb,hooks,grasp,clasp:0};
  });
  let guard=0;
  const cool=new T.Color(0xc6e9fb),warm=new T.Color(0xff5731);
  function animate(dt,aspect,time,stride,danger,grip,effort,thrust,still,red,brightness,age,lead,gait){
    rim.color.copy(cool).lerp(warm,red);
    rim.intensity=1.05+brightness*1.45+red*1.7;
    camera.aspect=aspect;camera.updateProjectionMatrix();
    guard=T.MathUtils.damp(guard,grip ? 1 : thrust>.01 ? .88 : danger ? .65 : 0,12,dt);
    for(const hand of hands){
      const {side,wrist,palm,fingers,thumb,hooks,grasp}=hand;
      const motion=gripMotion(age,side,lead,effort,still);
      const clasp=hand.clasp=grip ? motion.close : Math.max(0,hand.clasp-dt*7);
      const tug=motion.pull;
      const tremor=still ? 0 : .003*guard*Math.sin(time*16+side)*(.35+effort);
      grasp.visible=clasp>.025;
      if(grasp.visible){
        grasp.position.x=side*(1-clasp)*.31;
        grasp.position.z=-(1-clasp)*.21;
        grasp.position.y=-.019*effort+.009*motion.impact;
        grasp.rotation.z=side*(.05+tug*.08);
        hooks.forEach(({base,tip},i)=>{
          const curl=T.MathUtils.smoothstep(clasp,.07*i,1);
          base.rotation.y=-side*(.26*curl-.032*i);
          tip.rotation.y=-side*(1.39*curl-.43*effort*effort-.043*i);
          tip.rotation.x=.066*(i-1.5);
        });
      }
      const sway=still?0:Math.sin(stride*3.74+side*1.57)*.022*gait+.004*Math.sin(time*3);
      const extension=thrust*(1+side*.064)+effort*.35+tug*.125+.23*motion.impact;
      wrist.position.set(side*Math.min(.21+guard*.035-thrust*.048,.186*aspect),
        -.342+guard*.222+extension*.082+sway+side*tremor,-.41-extension*.23-guard*.035);
      wrist.rotation.z=side*(.17+.14*guard+.13*tug-.2*motion.impact);
      wrist.rotation.y=side*(.18*effort-.08*thrust);
      thumb.rotation.z=side*(.64+.28*thrust-.22*effort);
      palm.rotation.x=-.51+.32*guard+side*tremor*5+.21*thrust;
      palm.rotation.y=-side*.42;
      fingers.forEach(({base,tip,end},i)=>{
        const curl=clamp(.68-.45*guard+.34*effort-.55*thrust+.11*tug+.028*i,0,1);
        base.rotation.z=-side*(i-1.5)*(.06+.105*guard);
        base.rotation.x=-curl;
        tip.rotation.x=-.15-1.27*curl;
        end.rotation.x=-.11-.74*curl;
      });
    }
  }
  return {scene,camera,animate};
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

// The phantom only inhabits the empty carriage. A sustained look dispels it.
export function windowGaze(seconds,player,yaw,pitch,dt){
  const dx=7.02-player.x,dz=-7-player.z;
  const distance=Math.hypot(dx,dz);
  const facing=-(dx*Math.sin(yaw)+dz*Math.cos(yaw))*Math.cos(pitch)/distance;
  if(seconds>=1.6)return 1.6;
  return clamp(seconds+dt*(distance<3.9 && facing>.958 ? 1 : -1.8),0,1.6);
}

function nightPassengers(scene,weather,halo){
  const ball=new T.SphereGeometry(1,16,12);
  const coat=new T.MeshStandardMaterial({color:0x222a2b,roughness:.91});
  const bone=new T.MeshStandardMaterial({color:0xcac0ac,roughness:.54,emissive:0x130e0a});
  const black=new T.MeshStandardMaterial({color:0x0a0708,roughness:.46});
  const flesh=new T.MeshStandardMaterial({color:0x703f32,roughness:.36});
  weather(coat,"./assets/concrete-floor.jpg",.73);
  const atlas=new T.TextureLoader().load("./assets/night-faces.png",()=>{bone.map.needsUpdate=true});
  atlas.colorSpace=T.SRGBColorSpace;
  bone.map=atlas.clone();
  bone.map.repeat.set(.474,.474);bone.map.offset.set(.513,.013);
  weather(flesh,"./assets/rusted-metal.jpg",.7);
  for(const skin of [bone,flesh,coat]){
    skin.bumpMap=skin.map;skin.bumpScale=.003;
  }
  function oval(parent,mat,x,y,z,w,h,d){
    const piece=new T.Mesh(ball,mat);
    piece.position.set(x,y,z);piece.scale.set(w,h,d);
    parent.add(piece);return piece;
  }
  const silk=new T.MeshStandardMaterial({color:0x9b1011,emissive:0x5d0502,roughness:.74});
  const blindfold=new T.Mesh(new T.CylinderGeometry(.148,.14,.063,32),silk);
  blindfold.scale.z=1.29;blindfold.position.set(0,.114,.018);
  silk.bumpMap=coat.map;silk.bumpScale=.002;
  const hair=black.clone();
  hair.roughness=.68;
  const fibers=paint(256,256,c=>{
    for(let j=0;j<256;j++){
      const shade=87+Math.floor(Math.random()*165);
      c.fillStyle="rgb("+shade+","+shade+","+shade+")";c.fillRect(j,0,1,256);
    }
  });
  hair.map=hair.bumpMap=fibers;hair.bumpScale=.0008;
  hair.color.setHex(0x251c18);hair.side=T.DoubleSide;
  const skin=new T.MeshStandardMaterial({map:atlas,bumpMap:atlas,bumpScale:.0012,
    roughness:.76,emissiveMap:atlas,emissive:0x706e6b});
  const tailoring=new T.SphereGeometry(1,36,36);
  const clothV=tailoring.attributes.position;
  for(let n=0;n<clothV.count;n++){
    const x=clothV.getX(n),y=clothV.getY(n),z=clothV.getZ(n);
    const fold=Math.sin(y*33+Math.abs(x)*5)*.047*Math.exp(-((y+.33)**2)*9);
    const width=1+.34*Math.exp(-((y-.64)**2)*10)+.27*Math.max(0,-y);
    clothV.setXYZ(n,x*width,y,z*(1+fold+.16*Math.abs(y)));
  }
  tailoring.computeVertexNormals();
  function portrait(i){
    const geo=new T.SphereGeometry(1,64,48);
    const {position:v,uv}=geo.attributes;
    for(let n=0;n<v.count;n++){
      const x=v.getX(n),y=v.getY(n),z=v.getZ(n),ax=Math.abs(x);
      const bulge=(cx,cy,w,h)=>Math.exp(-(((ax-cx)/w)**2+((y-cy)/h)**2));
      const bridge=.19*bulge(0,.014,.122,.335)+.205*bulge(0,-.161,.148,.105);
      const eyes=.094*bulge(.45,.37,.34,.108)-.135*bulge(.46,.207,.287,.123);
      const cheek=.139*bulge(.52,-.045,.32,.24)-.067*bulge(.52,-.362,.22,.19);
      const mouth=.105*bulge(0,-.473,.41,.132)-.052*bulge(0,-.482,.285,.025);
      const chin=.173*bulge(0,-.75,.42,.18);
      v.setXYZ(n,x*(1-(.21-i*.026)*Math.max(0,-y)),y,z+Math.max(0,z)*(bridge+eyes+cheek+mouth+chin));
      const u=clamp(.5+x*(.49+.04*(1-z)),.015,.985);
      const t=clamp(.417-y*.786,.018,.983);
      uv.setXY(n,((i%2)+u)*.5,1-(Math.floor(i/2)+t)*.5);
    }
    geo.computeVertexNormals();
    return geo;
  }
  // Project the portrait onto the near surface of the pane from the eye
  // point, preserving depth parallax without a second scene render.
  const ghost=new T.Mesh(portrait(1),new T.ShaderMaterial({
    uniforms:{portraitMap:{value:atlas},strength:{value:0}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 tex;
      varying vec3 localPos;
      varying vec2 pane;
      void main(){
        tex=vec2(1.5-uv.x,uv.y);
        localPos=position;
        vec3 world=(modelMatrix*vec4(position,1.)).xyz;
        vec3 ray=world-cameraPosition;
        vec3 hit=cameraPosition+ray*((6.352-cameraPosition.x)/max(.01,ray.x));
        pane=hit.zy-vec2(-7.,1.77);
        gl_Position=projectionMatrix*viewMatrix*vec4(hit,1.);
      }`,
    fragmentShader:`
      uniform sampler2D portraitMap;
      uniform float strength;
      varying vec2 tex;
      varying vec3 localPos;
      varying vec2 pane;
      void main(){
        float edge=1.-smoothstep(.83,1.,max(abs(pane.x)/.91,abs(pane.y)/.57));
        float mask=smoothstep(.32,.84,localPos.z)*edge;
        vec3 face=texture2D(portraitMap,tex).rgb;
        gl_FragColor=vec4(face*vec3(.55,.79,.77),strength*mask);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  const silhouette=new T.Mesh(new T.PlaneGeometry(5,6),new T.ShaderMaterial({
    uniforms:ghost.material.uniforms,vertexShader:ghost.material.vertexShader,
    transparent:true,depthWrite:false,
    fragmentShader:`
      varying vec3 localPos;
      varying vec2 pane;
      uniform float strength;
      void main(){
        vec2 p=localPos.xy-vec2(0.,.98);
        float hair=length((p-vec2(.04,.13))*vec2(.97,.91));
        float neck=length((p+vec2(0.,1.))*vec2(1.77,1.34));
        float coat=length((p+vec2(.11,2.42))*vec2(.44,.91));
        float shadow=1.-smoothstep(.78,1.13,min(hair,min(neck,coat)));
        float edge=1.-smoothstep(.83,1.,max(abs(pane.x)/.91,abs(pane.y)/.57));
        gl_FragColor=vec4(.023,.036,.041,strength*edge*shadow*smoothstep(-3.,-1.5,p.y));
      }`
  }));
  silhouette.position.set(0,-.98,-.18);
  silhouette.frustumCulled=false;
  ghost.add(silhouette);
  ghost.renderOrder=1;
  ghost.position.set(7.02,1.62,-7);
  ghost.rotation.order="YXZ";
  ghost.scale.set(.148,.209,.149);
  ghost.frustumCulled=false;
  ghost.visible=false;
  scene.add(ghost);
  let stared=0;
  const riders=[-1,1,-1].map((side,i)=>{
    const body=new T.Group(),head=new T.Group();
    scene.add(body);body.add(head);
    body.visible=false;body.rotation.y=-side*Math.PI/2;
    body.position.set(4.94+side*1.19,.54,[-7.658,-9,-13][i]);
    const jacket=coat.clone();
    jacket.color.setHex([0x343b39,0x4e332c,0x243342][i]);
    const chest=oval(body,jacket,0,.33,0,.235,.417,.169);
    chest.geometry=tailoring;
    chest.rotation.x=.16;
    const shoulders=oval(body,jacket,0,.573,.046,.277,.116,.142);
    oval(body,black,0,.671,.057,.104,.103,.104);
    for(let k=0;k<3;k++)oval(body,black,0,.261+k*.081,.163+k*.012,.014,.014,.009);
    const hands=[];
    for(const s of [-1,1]){
      oval(body,coat,s*.113,.063,.19,.105,.096,.296);
      oval(body,black,s*.113,-.18,.397,.081,.27,.08);
      oval(body,black,s*.113,-.429,.45,.086,.065,.143);
      oval(body,black,s*.072,.54,.18,.038,.142,.019).rotation.z=-s*.42;
      oval(body,jacket,s*.215,.447,.066,.082,.215,.084).rotation.x=-.25;
      const forearm=new T.Group();
      forearm.position.set(s*.206,.335,.105);
      body.add(forearm);hands.push(forearm);
      oval(forearm,jacket,-s*.007,-.085,.109,.068,.185,.07).rotation.x=-1.02;
      oval(forearm,bone,-s*.045,-.174,.258,.046,.071,.031).rotation.x=-.91;
      oval(forearm,bone,-s*.086,-.187,.288,.017,.037,.018).rotation.z=-s*.58;
      for(let k=0;k<4;k++)
        oval(forearm,bone,s*(-.08+.02*k),-.22,.317,.009,.056-.004*k,.012).rotation.x=-.65;
    }
    head.position.set(0,.69,.067);
    // Shape the fringe and longer locks from a continuous cap instead of beads.
    const cap=new T.SphereGeometry(.15,112,32,0,Math.PI*2,0,Math.PI/2);
    const locks=cap.attributes.position;
    for(let k=0;k<locks.count;k++){
      const x=locks.getX(k),y=locks.getY(k),z=locks.getZ(k);
      const a=Math.atan2(x,z),edge=1-y/.15;
      const front=T.MathUtils.smoothstep(z,.049,.128);
      const cut=[.36,.167,.421][i]*(1-front)+front*(.035+.025*Math.sin(4*a+i));
      const strand=.002*Math.cos(23*a)+.002*Math.sin(11*a);
      locks.setXYZ(k,x*(1+strand*4),.232+y*.59-edge**2*(cut+strand*2),z*1.11+.014);
    }
    cap.computeVertexNormals();
    head.add(new T.Mesh(cap,hair));
    oval(head,hair,0,.111,-.018,.123,.17,.122);
    oval(body,jacket,0,.637,.056,.131,.086,.14);
    const face=oval(head,skin,0,.084,.042,.115,.157,.119);
    face.geometry=portrait(i);
    const baseUV=face.geometry.attributes.uv.array.slice();
    const eyes=[];
    const {position,uv}=face.geometry.attributes;
    for(let j=0;j<position.count;j++){
      const x=Math.abs(position.getX(j)),y=position.getY(j);
      if(position.getZ(j)>0 && Math.abs(x-.464)<.22 && Math.abs(y-.21)<.085)
        eyes.push([j,Math.exp(-(((x-.464)/.128)**2+((y-.21)/.049)**2))]);
    }
    uv.setUsage(T.DynamicDrawUsage);
    if(i===0)head.add(blindfold);
    head.scale.set(1-i*.032,1+.048*i,1);
    body.traverse(m=>{if(m.isMesh)m.castShadow=m.receiveShadow=true});
    return {body,head,side,chest,shoulders,hands,baseUV,eyes,uv,proximity:0,gaze:0,blinkAt:2+i*1.13,
      original:body.position.z,changed:[-13.658,-9.658,-9][i]};
  });
  const root=new T.Group(),jaw=new T.Group();
  root.visible=false;scene.add(root);root.add(jaw);
  const shadow=new T.Mesh(new T.PlaneGeometry(1.94,2.26),new T.MeshBasicMaterial({
    map:halo,color:0,transparent:true,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.055;root.add(shadow);
  oval(root,coat,0,.58,-.19,.299,.323,.64).rotation.x=.37;
  oval(root,flesh,0,.87,.127,.151,.337,.154).rotation.x=.38;
  jaw.position.set(0,1.03,.268);
  const skull=oval(jaw,bone,0,0,0,.219,.286,.197);
  skull.geometry=new T.SphereGeometry(1,36,32);
  const skullV=skull.geometry.attributes.position;
  for(let n=0;n<skullV.count;n++){
    const x=skullV.getX(n),y=skullV.getY(n),z=skullV.getZ(n);
    const fold=Math.abs(x)-.48+.27*y;
    const ridge=.096*Math.exp(-((fold/.11)**2))-.071*Math.exp(-(((fold+.14)/.081)**2));
    const flute=(.033*Math.cos(x*24+y*2)+ridge)*Math.max(0,y+.23);
    skullV.setXYZ(n,x*(1+.17*y),y,z*(1+flute));
  }
  skull.geometry.computeVertexNormals();
  const maw=new T.Group();jaw.add(maw);
  maw.position.y=-.081;
  oval(maw,flesh,0,0,.154,.152,.22,.087);
  oval(maw,black,0,0,.191,.128,.188,.066);
  const legs=[],ears=[];
  const fang=new T.ConeGeometry(1,2,7);
  const cartilage=new T.SphereGeometry(1,36,32);
  const earV=cartilage.attributes.position;
  for(let n=0;n<earV.count;n++){
    const x=earV.getX(n),y=earV.getY(n),z=earV.getZ(n);
    const rim=Math.exp(-((x*x+y*y-.74)**2)*41);
    earV.setXYZ(n,x*(1-.43*y-.17*y*y),y,z*(.6+.69*rim+.08*Math.sin(y*27+x*6)));
  }
  cartilage.computeVertexNormals();
  const sinew=flesh.clone();
  sinew.map=sinew.bumpMap=bone.map;
  sinew.roughness=.57;
  sinew.color.setHex(0x9d6954);
  const gum=flesh.clone();
  gum.color.setHex(0x74362b);
  gum.roughness=.27;
  const enamel=bone.clone();
  enamel.roughness=.32;
  enamel.color.setHex(0xc6ac83);
  for(const side of [-1,1]){
    const ear=new T.Group();jaw.add(ear);ears.push(ear);
    ear.position.set(side*.218,.054,0);
    oval(ear,bone,0,.03,0,.102,.259,.087).geometry=cartilage;
    oval(ear,flesh,0,.029,.046,.076,.189,.058).geometry=cartilage;
    oval(ear,black,0,.015,.076,.031,.087,.017);
    for(let j=0;j<4;j++)
      oval(root,bone,side*.218,.72-j*.053,.094-j*.16,.085,.143,.043).rotation.z=-side*.36;
    for(let n=-3;n<=3;n++){
      const depth=.251-.0033*n*n;
      const socket=side*(.142-.006*n*n);
      const irregular=Math.sin(n*5+side);
      oval(maw,gum,n*.029,socket,depth-.014,.023,.027,.021);
      const tooth=oval(maw,enamel,n*.029,socket-side*.017,depth,.012,.041+.013*irregular,.011);
      tooth.rotation.x=side*(.15+.16*irregular);
      tooth.geometry=fang;
      tooth.rotation.z=(side===1?Math.PI:0)+n*.12*side;
    }
    for(let i=0;i<3;i++){
      const hinge=new T.Group();root.add(hinge);
      hinge.position.set(side*.21,.61,-.52+i*.399);
      const upper=oval(hinge,sinew,0,0,0,.059,.226,.062);
      const joint=oval(hinge,sinew,0,0,0,.056,.079,.051);
      joint.rotation.z=-side*.64;
      const shin=oval(hinge,bone,0,0,0,.043,.365,.046);
      const toe=oval(hinge,black,0,0,0,.063,.038,.148);
      legs.push({side,upper,joint,shin,toe,offset:(i+(side>0?1:0))*.5});
    }
  }
  const vertical=new T.Vector3(0,1,0),axis=new T.Vector3();
  root.traverse(m=>{if(m.isMesh && m!==shadow)m.castShadow=m.receiveShadow=true});
  let stride=0,awake=0,lastZ=null,pace=0;
  function animate(player,phase,beast,time,dt,event,yaw,pitch,lit,still){
    ghost.visible=false;
    if(phase==="first" && stared<1.6){
      stared=windowGaze(stared,player,yaw,pitch,dt);
      const fade=1-T.MathUtils.smoothstep(stared,.82,1.6);
      const falloff=1-T.MathUtils.smoothstep(Math.abs(player.z+7),1.7,3.5);
      ghost.material.uniforms.strength.value=fade*falloff*(lit ? .23 : .51);
      ghost.rotation.y=-Math.PI/2+clamp(Math.atan2(player.z+7,7.02-player.x),-.68,.68);
      ghost.rotation.z=still ? -.12 : -.12+.08*Math.sin(time*.86);
      ghost.visible=fade*falloff>0;
    }
    const changed=phase!=="repeat";
    awake=changed?awake+dt:0;
    blindfold.visible=phase==="seat" && event===5;
    for(const [i,rider] of riders.entries()){
      const {body,head,side,chest,shoulders,hands,baseUV,eyes,uv,original,changed:seat}=rider;
      body.visible=phase!=="first" && phase!=="search" && phase!=="escape" && !beast?.patrol && !(phase==="clear" && event===6 && i===0);
      if(!body.visible)continue;
      body.position.z=changed?(event===5 && side<0?riders[2-i].changed:seat):original;
      const breath=Math.sin(time*(1.49+i*.21)+i*2);
      const lift=T.MathUtils.smoothstep(awake,.24+i*.21,1.01+i*.27);
      const range=distance(player,body.position);
      const near=lift*(1-T.MathUtils.smoothstep(range,1.13,3.45));
      rider.proximity=T.MathUtils.damp(rider.proximity,near,near>rider.proximity?3.4:1.65,dt);
      const response=rider.proximity;
      // Each passenger keeps a distinct posture: recoil, study, lean in.
      const bend=[-.087,.063,.185][i]*response;
      chest.scale.z=.169+.004*breath;
      chest.rotation.x=.16+bend;
      shoulders.position.z=.046+bend*.27;
      shoulders.position.y=.573+.005*breath+.018*response;
      hands[0].rotation.x=-response*(i===1 ? .36 : .105);
      hands[1].rotation.y=-response*(i===0 ? .31 : .096);
      head.position.y=.685+.006*breath+.021*lift-.025*response;
      head.position.z=.067+.086*(1-lift)+bend*.54;
      const incline=Math.atan2(.196,Math.max(.65,range));
      shoulders.rotation.y=.16*head.rotation.y;
      chest.rotation.y=.12*head.rotation.y;
      head.rotation.x=1.01*(1-lift)-incline*lift+.017*breath;
      head.rotation.z=.08+(i-1)*(.145*lift+.18*response)+.031*Math.sin(time*.87+i);
      const look=Math.atan2(player.x-body.position.x,player.z-body.position.z);
      const a=look+side*Math.PI/2;
      const turn=changed?clamp(Math.atan2(Math.sin(a),Math.cos(a)),-1.34,1.34):0;
      const attention=i===2?1:1-T.MathUtils.smoothstep(range,3.9,6.8);
      const target=lift*turn*attention;
      rider.gaze=T.MathUtils.damp(rider.gaze,target,21+i,dt);
      head.rotation.y=T.MathUtils.damp(head.rotation.y,rider.gaze*.88,3.7+i,dt);
      const glance=clamp(rider.gaze-head.rotation.y,-.38,.38)*.019;
      if(time>rider.blinkAt+.19)rider.blinkAt=time+2.65+Math.random()*3.8;
      const blink=Math.sin(Math.PI*clamp((time-rider.blinkAt)/.19,0,1))**2;
      for(const [j,weight] of eyes){
        uv.setXY(j,baseUV[j*2]-glance*weight*(1-blink),baseUV[j*2+1]+blink*weight*.028);
      }
      uv.needsUpdate=true;
    }
    root.visible=!!beast && (phase==="hunt" || phase==="search" || phase==="caught" || ((phase==="clear" || phase==="escape") && beast.fade<1.05));
    if(!root.visible){lastZ=null;pace=0;return}
    if(phase==="clear" || phase==="escape")beast.fade+=dt;
    const travel=lastZ===null?0:Math.abs(beast.z-lastZ);
    lastZ=beast.z;
    stride+=travel/1.22;
    pace=T.MathUtils.damp(pace,travel>dt?1:0,12,dt);
    const hiding=T.MathUtils.smoothstep(beast.hidden,0,.87);
    const flinch=Math.sin(Math.PI*beast.recoil/.62);
    const tuck=Math.max(hiding,T.MathUtils.smoothstep(beast.fade,0,.48));
    const scuttle=Math.max(hiding,T.MathUtils.smoothstep(beast.fade,.27,1.05));
    const benchZ=clamp(Math.round((beast.z+9)/2)*2-9,-19,-5);
    const targetZ=[-17,-11,-5].includes(benchZ)?benchZ-2:benchZ;
    root.scale.y=1-.77*tuck;
    root.position.set(T.MathUtils.lerp(beast.x,6.42,scuttle),.036*tuck,T.MathUtils.lerp(beast.z,targetZ,scuttle));
    const bearing=beast.attention??0;
    root.rotation.y=T.MathUtils.lerp((beast.turn??0)+bearing*.42,Math.PI/2,tuck);
    jaw.position.y=1.03+.043*pace*Math.sin(stride*4*Math.PI)+.21*Math.min(1,beast.quiet);
    const listening=T.MathUtils.smoothstep(beast.quiet,.1,.84);
    jaw.rotation.z=.09*Math.sin(time*2.3)+.33*listening-.35*bearing;
    jaw.rotation.y=.86*bearing+.27*Math.sin(beast.quiet*3.6)*listening;
    jaw.rotation.x=-.1-.17*listening+.54*flinch;
    if(beast.patrol){
      jaw.position.y-=.29*listening;
      jaw.rotation.x+=.49*listening;
    }
    jaw.rotation.y-=.67*flinch;
    jaw.position.y-=.14*flinch;
    maw.scale.y=.94+.063*Math.sin(time*5.7)+.14*pace-.21*listening;
    ears.forEach((ear,i)=>{
      const side=i?1:-1;
      ear.rotation.z=side*(-.32-.32*listening-.44*flinch+.053*Math.sin(7*time+i))+.37*bearing;
      ear.rotation.y=.38*bearing-side*(.26*listening+.11);
    });
    for(const {side,upper,joint,shin,toe,offset} of legs){
      const foot=footPath(stride+offset,.61,.162);
      const z=foot.z*pace,up=foot.y*pace;
      toe.position.set(.33*side,-.53+up,z);
      joint.position.set(side*(.389+.086*up),.105+.46*up,z*.46);
      upper.position.copy(joint.position).multiplyScalar(.5);
      upper.scale.y=joint.position.length()*.58;
      upper.quaternion.setFromUnitVectors(vertical,axis.copy(joint.position).normalize());
      shin.position.addVectors(joint.position,toe.position).multiplyScalar(.5);
      axis.subVectors(joint.position,toe.position);
      shin.scale.y=axis.length()*.548;
      shin.quaternion.setFromUnitVectors(vertical,axis.normalize());
    }
  }
  return animate;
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
  const brass=mat(0xc18b40,12), dark=0x171e20;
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
  plaster.bumpMap=plaster.map;
  plaster.bumpScale=.012;
  stone.specular.setHex(0x909eaa);
  stone.shininess=76;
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
  // Intersect the reflected eye ray with the tube and warning-light planes.
  // A single wet layer replaces the old fixed streaks, with no second camera.
  const wet=new T.Mesh(new T.PlaneGeometry(7.96,45.8),new T.ShaderMaterial({
    uniforms:{power:{value:new Float32Array(pillars.length)},clock:{value:0}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec3 point;
      void main(){
        point=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      varying vec3 point;
      uniform float power[7];
      uniform float clock;
      float hash(vec2 p){
        vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      float noise(vec2 p){
        vec2 a=floor(p),b=fract(p);
        b=b*b*(3.-2.*b);
        return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),
                   mix(hash(a+vec2(0,1)),hash(a+vec2(1,1)),b.x),b.y);
      }
      void main(){
        vec2 p=point.xz;
        vec2 ray=(p-cameraPosition.xz)/max(.5,cameraPosition.y);
        float grain=noise(p*vec2(15.,49.));
        float pools=noise(p*1.3)*.65+noise(p*4.7)*.25+grain*.1;
        float water=smoothstep(.47,.56,pools);
        float r=length(p-vec2(-.85,-4.8));
        float wave=fract(clock*.58);
        float crest=r-wave*.58;
        float ripple=sin(crest*101.)*exp(-abs(crest)*22.)*(1.-wave);
        vec2 rough=vec2(noise(p*26.)-.5,grain-.5)*(.43-.31*water)+ripple*.09;
        vec2 tube=p+(ray+rough)*3.46;
        int idx=int(clamp(floor((8.-tube.y)/7.+.5),0.,6.));
        vec2 d=abs(tube-vec2(.25,8.-float(idx)*7.));
        float glow=exp(-max(0.,d.x-.82)*3.-d.y*2.4)*power[idx];
        vec2 red=p+(ray+rough)*2.77-vec2(3.18,-11.);
        vec3 light=vec3(.55,.79,.84)*glow+vec3(1.,.14,.05)*exp(-length(red)*1.68);
        float edge=smoothstep(.05,2.,length(ray));
        gl_FragColor=vec4(light*(.13+.42*water)+vec3(.37,.57,.61)*abs(ripple),.2+.65*edge);
      }`
  }));
  wet.rotation.x=-Math.PI/2;wet.position.set(-.6,.006,-12.5);scene.add(wet);
  // Leaking joint, retaining bands and a drain next to the bench.
  for(const z of [-4.96,-4.64])box(-.85,3.78,z,.156,.19,.048,brass);
  box(-.85,3.675,-4.8,.048,.12,.05,metal);
  box(-1.32,.009,-4.8,.31,.015,.57,dark);
  for(let j=-4;j<=4;j++)box(-1.32,.02,-4.8+j*.06,.29,.02,.018,metal);
  const drop=new T.Mesh(new T.SphereGeometry(1,8,6),flat(0x96b9be));
  drop.scale.set(.006,.029,.006);scene.add(drop);
  const shaftMap=paint(192,256,(c,w,h)=>{
    for(let j=0;j<h;j++){
      const y=j/h,span=w*(.45-.26*y);
      const g=c.createLinearGradient(w/2-span,0,w/2+span,0);
      g.addColorStop(0,"#0000");g.addColorStop(.5,"#fff");g.addColorStop(1,"#0000");
      c.globalAlpha=y**1.25*(1-T.MathUtils.smoothstep(y,.93,1));
      c.fillStyle=g;c.fillRect(0,j,w,1);
    }
  });
  const particles=[];
  for (const [i,z] of pillars.entries()) {
    box(-1.9,1.95,z,.78,3.9,.78,plaster);
    shadow(-1.9,z,3.9,3.9);
    for (const [y,h] of [[.28,.56],[1.36,.2],[3.68,.42]]) box(-1.9,y,z,.83,h,.83,metal);
    sign("0"+(i+1),.47,.32,-1.9,2.2,z+.397);
    box(.25,3.55,z,2,.15,.37,dark);
    const tube=flat(0xcbf3f0);
    box(.25,3.46,z,1.8,.035,.22,tube);
    const haze=glow(.25,3.35,z,4,1.65,0xb2e3ee,.35);
    const shaft=new T.Mesh(new T.PlaneGeometry(6.2,3.5),new T.MeshBasicMaterial({
      map:shaftMap,color:0xb3dce2,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
    shaft.position.set(.25,1.75,z);scene.add(shaft);
    lights.push([lamp(.25,3.23,z,0xc6edff,17,8.2),haze,tube,shaft]);
    for(let j=0;j<92;j++)particles.push(.25+(Math.random()-.5)*2.1,.25+Math.random()*2.91,z+Math.random()-.5);
    for (const x of [-.51,1.01]) box(x,3.75,z,.027,.5,.027,metal);
    sign("七 号 线    ·    末 班 车",3.25,.55,-4.59,2.35,z-2.2,Math.PI/2);
  }
  const motes=new T.BufferGeometry();
  motes.setAttribute("position",new T.Float32BufferAttribute(particles,3));
  const dust=new T.Points(motes,new T.PointsMaterial({map:halo,size:.044,transparent:true,
    opacity:.5,blending:T.AdditiveBlending,depthWrite:false,color:0xb8d4de}));
  scene.add(dust);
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
    return plane;
  }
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
      if(z< -17 || z> -5)box(6,.38,mid,.75,.7,1.92,0x25403f);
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
      lamp(4.9,2.65,z,0xff7140,7,4.5);
      sign("还 差 一 个",1.98,.4,6.45,1.53,z,-Math.PI/2,"#ffcab1","#381611");
    }
  }
  // Car 07 shares the station coordinates, train shell and sliding door.
  const steel=mat(0x85908e,68),trim=mat(0x242929,15),vinyl=mat(0x215351,21);
  const lining=mat(0xa59d85),floor=mat(0x41494a,36),strip=flat(0xc6ded5);
  weather(lining,"./assets/concrete-floor.jpg",.38);
  weather(steel,"./assets/rusted-metal.jpg",.44);
  weather(vinyl,"./assets/concrete-floor.jpg",.36);
  const oddSeat=vinyl.clone(),cabinLights=[],windows=new Map();
  const pane=mat(0x122124,42);
  weather(pane,"./assets/concrete-floor.jpg",.44);
  const tunnel=paint(512,128,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w,0);
    for(const [stop,color] of [[0,"#000"],[.08,"#293334"],[.092,"#e1dccb"],[.102,"#758482"],[.27,"#000"],[1,"#000"]])
      g.addColorStop(stop,color);
    c.fillStyle=g;c.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=3){c.fillStyle="rgba(0,0,0,"+Math.random()*.5+")";c.fillRect(0,y,w,2)}
  });
  tunnel.wrapS=T.RepeatWrapping;tunnel.repeat.x=.105;
  pane.emissiveMap=tunnel;pane.emissive.setHex(0x8faaa5);pane.emissiveIntensity=0;
  const sweep=lamp(5.98,1.76,-20,0x9cbccf,0,3.65);
  const spillMap=paint(256,128,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w,0);
    g.addColorStop(0,"#fff0");g.addColorStop(.82,"#fff");g.addColorStop(1,"#fff0");
    c.fillStyle=g;
    for(let y=0;y<h;y++){
      c.globalAlpha=Math.min(1,Math.sin(Math.PI*y/h)*8)*Math.min(1,Math.abs(y-h*.5)*.19);
      c.fillRect(0,y,w,1);
    }
  });
  floor.map=tiles(false);
  floor.map.wrapS=floor.map.wrapT=T.RepeatWrapping;
  floor.map.repeat.set(1,6);
  box(4.94,.026,-11,3.1,.03,17.99,floor);
  box(4.94,2.91,-11,3.1,.22,17.99,lining);
  for(const side of [-1,1]){
    const x=4.94+side*1.49;
    box(4.94+side*.55,.043,-11,.025,.003,17.94,brass);
    box(x,2.61,-11,.15,.37,17.99,lining);
    box(x,2.45,-11,.16,.045,17.99,0x7a362a);
    box(4.94+side*.81,2.31,-11,.034,.034,17.89,steel);
    for(const z of [-17,-11,-5]){
      box(4.94+side*.66,2.782,z,.23,.032,5.6,trim);
      box(4.94+side*.66,2.758,z,.169,.024,5.45,strip);
      if(side>0 && z!==-11){
        for(const s of [-1,1]){
          box(x,.59,z+s*.49,.09,1.12,.96,steel);
          box(x,1.77,z+s*.49,.09,1.21,.96,glass);
        }
      }
      for(const offset of [-2,2]){
        const mid=z+offset;
        box(x,.54,mid,.11,1.08,1.99,lining);
        box(x,1.77,mid,.1,1.32,1.99,trim);
        if(!windows.has(mid)){
          const glassPanel=windows.size?pane.clone():pane;
          if(windows.size)glassPanel.emissiveMap=tunnel.clone();
          const spill=new T.Mesh(new T.PlaneGeometry(2.32,1.47),new T.MeshBasicMaterial({
            map:spillMap,color:0x8fbace,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending}));
          spill.rotation.set(-Math.PI/2,0,.21);
          spill.position.set(4.94,.05,mid);scene.add(spill);
          windows.set(mid,{glassPanel,spill});
        }
        box(x-side*.057,1.77,mid,.02,1.16,1.84,windows.get(mid).glassPanel);
        box(x-side*.079,1.18,mid,.075,.04,1.91,steel);
        box(x-side*.21,.23,mid,.38,.37,1.97,trim);
        for(let j=-1;j<=1;j++){
          const seat=side===1 && mid===-9 && j===0?oddSeat:vinyl;
          box(x-side*.308,.475,mid+j*.658,.61,.113,.641,seat);
          box(x-side*.116,.846,mid+j*.658,.12,.607,.64,seat,side*.095);
        }
        for(const edge of [-.948,.948]){
          box(x-side*.66,1.18,mid+edge,.042,2.26,.042,steel);
          box(x-side*.35,.81,mid+edge,.612,.047,.042,steel);
        }
      }
    }
  }
  const ring=new T.TorusGeometry(.078,.012,6,18);
  const straps=[-1,1].map(side=>{
    const rail=new T.Group();
    const loops=new T.InstancedMesh(ring,lining,18),belts=new T.InstancedMesh(cube,trim,18);
    for(let i=0;i<18;i++){
      const z=-19.36+i*.98;
      loops.setMatrixAt(i,new T.Matrix4().makeRotationY(side*.42).setPosition(0,-.238,z));
      belts.setMatrixAt(i,new T.Matrix4().makeScale(.044,.166,.018).setPosition(0,-.083,z));
    }
    rail.position.set(4.94+side*.81,2.31,0);
    rail.add(loops,belts);scene.add(rail);
    return rail;
  });
  const endSigns=[];
  for(const side of [-1,1]){
    const end=-11+side*8.95;
    box(4.94,1.43,end,3.16,2.86,.13,lining);
    box(4.94,1.2,end-side*.083,1.38,2.4,.07,trim);
    box(4.94,1.16,end-side*.125,1.25,2.3,.055,steel);
    box(4.94,1.62,end-side*.166,.86,.99,.06,glass);
    box(5.4,1.12,end-side*.22,.05,.39,.065,brass);
    endSigns.push(sign(side<0?"08   /   前方车厢":"06   /   禁止通行",1.6,.26,4.94,2.59,end-side*.12,
      side<0?0:Math.PI,side<0?"#f0ddac":"#ff7654"));
  }
  const ceilingEffects=[];
  for(const z of [-16,-6]){
    cabinLights.push(lamp(4.94,2.58,z,0xb0d9db,9.5,5.45));
    const shine=sheen(4.94,z,.96,5.2,0xbddfed,.22);
    shine.position.y=.048;
    ceilingEffects.push([glow(4.94,2.68,z,2.42,.49,0xb9efee,.28),shine]);
  }
  sign("← 点名处　　07　　失物座 →",2.08,.26,6.45,2.16,-11,-Math.PI/2);
  const [phone,book]=cabinStops;
  box(phone.x,.554,phone.z,.154,.036,.245,trim);
  const screen=sign("来电　自己",.134,.207,phone.x,.575,phone.z,0,"#e5fff4","#35757a");
  screen.rotation.set(-Math.PI/2,0,Math.PI/2);
  box(book.x,.557,book.z,.354,.046,.47,0x49251b);
  const page=sign("乘务点名册",.317,.414,book.x,.583,book.z,0,"#401f16","#dfc596");
  page.rotation.set(-Math.PI/2,0,-Math.PI/2);
  const markers=cabinStops.map(({x,z},i)=>glow(x,[.66,.66,2.31,.66,1.77,1.23,1.73][i],z+.04,.83,.68,
    [0x8af6fc,0xffc368,0xff6731,0xff6731,0xe1f5ff,0xff4226,0xff4822][i],.85));
  const signal=flat(0x74241c);
  box(4.94,2.32,-19.81,.42,.044,.053,signal);
  const stub=sign("07　已检",.277,.147,5.96,.544,-9,0,"#5e2118","#ffdea2");
  stub.rotation.set(-Math.PI/2,0,Math.PI/2);
  stub.visible=false;
  const cord=new T.Group();
  const handle=new T.Mesh(new T.TorusGeometry(.113,.018,8,24),red);
  handle.position.y=-.56;
  const tie=new T.Mesh(cube,red);
  tie.position.y=-.22;tie.scale.set(.03,.45,.026);
  cord.position.set(4.15,2.31,-15);cord.add(tie,handle);scene.add(cord);
  // Fractures sit just in front of the glass and stay until the next loop.
  const paths=[];
  for(let i=0;i<12;i++){
    const angle=(i+Math.random()*.7)*Math.PI/6;
    const length=.24+Math.random()*.25;
    let y=0,z=0;
    for(let j=1;j<=6;j++){
      const a=angle+(Math.random()-.5)*.16;
      const ny=Math.sin(a)*length*j/6,nz=Math.cos(a)*length*j/4;
      paths.push(0,y,z,0,ny,nz);
      if(j===3)paths.push(0,ny,nz,0,ny+.11*Math.sin(a+1),nz+.14*Math.cos(a+1));
      y=ny;z=nz;
    }
  }
  const fractureGeometry=new T.BufferGeometry();
  fractureGeometry.setAttribute("position",new T.Float32BufferAttribute(paths,3));
  const fracture=new T.LineSegments(fractureGeometry,new T.LineBasicMaterial({
    color:0xb6d6cf,transparent:true,opacity:.61,depthWrite:false}));
  fracture.visible=false;scene.add(fracture);
  const refuge=bays.map(z=>glow(3.93,.87,z,.86,1.57,0x5ccee5,1));
  const exitSigns=[-1,1].map(side=>sign(side<0?"08　紧急出口":"06　紧急出口",1.62,.27,
    4.94,2.59,-11+side*8.8,side<0?0:Math.PI,"#deffeb","#11604a"));
  const cabin={refuge,endSigns,exitSigns,ceilingEffects,fracture,markers,signal,straps,windows,sweep,stub,oddSeat,strip,cabinLights,cord,
    animate:nightPassengers(scene,weather,halo)};
  const pass=sign("07   23:47",.39,.19,...ticket,0,"#451e0d","#ffe2aa");
  pass.rotation.set(-Math.PI*.39,.06,.28);
  const glint=glow(-2.27,.64,-2.4,.84,.77,0xffcd85,.8);
  const amber=lamp(-2.18,1,-2.4,0xffb660,2,2.7);
  const stain=paint(256,384,c=>{
    c.filter="blur(5px)";
    c.fillStyle="#e0d8c4";
    const blot=(x,y,w,h,r)=>{
      c.beginPath();c.ellipse(x,y,w,h,r,0,Math.PI*2);c.fill();
    };
    blot(126,213,62,70,-.17);
    blot(58,199,18,53,-.73);
    for(let i=0;i<4;i++){
      blot(66+39*i,102+[9,0,13,34][i],14,62-i*3,(i-1.4)*.17);
      c.globalAlpha=.25;blot(82+31*i,266,9,66+i*8,-.04);c.globalAlpha=1;
    }
    c.filter="none";c.globalCompositeOperation="destination-out";
    for(let i=0;i<4200;i++)c.fillRect(Math.random()*256,Math.random()*384,2,5);
  });
  cabin.print=new T.Mesh(new T.PlaneGeometry(.45,.65),new T.MeshBasicMaterial({
    map:stain,transparent:true,depthWrite:false}));
  cabin.print.rotation.y=-Math.PI/2;
  cabin.print.position.set(6.34,1.74,-13);scene.add(cabin.print);
  const prints=[-.48,.43].map((offset,i)=>{
    const m=new T.Mesh(new T.PlaneGeometry(.29,.45),new T.MeshBasicMaterial({
      map:stain,transparent:true,depthWrite:false,opacity:0}));
    m.rotation.y=-Math.PI/2;m.rotation.z=offset*.5;
    m.scale.x=i?1:-1;m.position.set(3.225,1.84,-9+offset);scene.add(m);return m;
  });
  const figure=conductor(inspector,halo);
  scene.add(figure);
  // Closed cabinet and its sliding cover on the platform's second column.
  const {x:lx,y:ly,z:lz}=locker;
  box(lx,ly,lz-.087,.65,.72,.15,trim);
  for(const side of [-1,1])box(lx+side*.315,ly,lz,.038,.76,.071,steel);
  const cover=new T.Group();
  cover.position.set(lx,ly,lz+.046);scene.add(cover);
  const shutter=new T.Mesh(cube,body);
  shutter.scale.set(.6,.656,.043);shutter.castShadow=shutter.receiveShadow=true;cover.add(shutter);
  const badge=sign("失物暂存",.474,.122,0,.126,.024,0,"#dec8a5","#292522");
  cover.add(badge);
  const handleBar=new T.Mesh(cube,brass);
  handleBar.scale.set(.28,.04,.062);handleBar.position.set(0,-.21,.045);cover.add(handleBar);
  const note=sign("07    /    已领取",.443,.184,lx,ly+.043,lz+.005,0,"#382017","#d4b990");
  note.rotation.z=.063;
  const {x:ix,y:iy,z:iz}=intercom;
  box(ix+.044,iy,iz,.12,.384,.492,metal);
  box(ix-.026,iy,iz,.03,.343,.448,trim);
  for(let j=0;j<6;j++)box(ix-.05,iy-.094+j*.027,iz-.092,.021,.012,.174,steel);
  sign("对 讲",.167,.064,ix-.055,iy+.108,iz-.092,-Math.PI/2,"#e4d6bb","#252825");
  const led=flat(0xe17431);
  const switchCap=new T.Mesh(new T.CylinderGeometry(.067,.065,.036,24),led);
  switchCap.rotation.z=Math.PI/2;switchCap.position.set(ix-.066,iy,iz+.102);scene.add(switchCap);
  const radioGlow=glow(ix-.11,iy,iz+.102,.34,.34,0xff8e3b,.48);
  const can=new T.Group();
  const tin=new T.Mesh(new T.CylinderGeometry(.046,.046,.156,20),steel);
  const band=new T.Mesh(new T.CylinderGeometry(.047,.047,.095,20),flat(0xbe522d));
  const tab=new T.Mesh(new T.TorusGeometry(.012,.003,5,12),trim);
  tab.rotation.x=Math.PI/2;tab.position.y=.081;
  can.add(tin,band,tab);scene.add(can);
  const canGlow=glow(5.86,.67,-15.75,.59,.5,0xffaf52,.92);
  const props={can,canGlow,wet,drop,cover,led,radioGlow,note};
  // Follow the nearest overhead pool. Keep the flashlight's shadows independent.
  const key=new T.SpotLight(0xd6ecff,0,8,1.07,.77,1.65);
  key.castShadow=true;
  key.shadow.mapSize.set(512,512);
  key.shadow.bias=-.00048;
  key.shadow.normalBias=.018;
  key.shadow.camera.near=.2;
  scene.add(key,key.target);
  const beam=new T.SpotLight(0xffedcc,0,13,.39,.76,1.37);
  beam.castShadow=true;
  beam.shadow.mapSize.set(512,512);
  beam.shadow.camera.near=.09;
  beam.shadow.normalBias=.012;
  beam.shadow.bias=-.00032;
  beam.shadow.autoUpdate=false;
  scene.add(beam,beam.target);
  for (const [material,poses] of batches) {
    const mesh=new T.InstancedMesh(cube,material,poses.length);
    mesh.castShadow=[plaster,metal,steel,vinyl,oddSeat,trim,body,lining,palette.get(0x784934),palette.get(0x673b2b)].includes(material);
    mesh.receiveShadow=mesh.castShadow || material===stone || material===wall || material===floor;
    poses.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
    scene.add(mesh);
  }
  return {lights,sliders,pass,glint,amber,figure,prints,key,cabin,dust,beam,props};
}

export function enterPlatform({impact,reducedMotion,leave,inspector,mouse}) {
  const view=$("walk-view"), pad=$("walk-pad"), use=$("walk-use");
  const renderer=new T.WebGLRenderer({canvas:view,antialias:true,alpha:false});
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(68,1,.04,60);
  scene.background=new T.Color(0x0e171a);
  scene.fog=new T.FogExp2(0x142124,.065);
  const {lights,sliders,pass,glint,amber,figure,prints,key,cabin,dust,beam,props}=build(scene,inspector);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const arms=firstPerson(inspector);
  impact.prepareCombatSounds();
  renderer.autoClear=false;
  const player={x:0,z:5.6};
  const hunter={x:.12,z:-10,stun:1.6,grab:0};
  let threat=null,foot=0,caughtUntil=0;
  let lead=1,gait=0,chase=0,lastBeat=-10;
  let effort=0,holding=null,shoveAt=-10,beat=0,pickedAt=-10,knockAt=null,taps=0;
  const danger=$("platform").style;
  const keys=new Set(), controls=new AbortController();
  const on=(el,type,fn)=>el.addEventListener(type,fn,{signal:controls.signal});
  const ambience=stationSound(impact),direct=eventDirector();
  on(document,"visibilitychange",()=>{if(document.hidden)ambience?.mute()});
  const fogCold=new T.Color(0x142124),fogCar=new T.Color(0x0c1516),fogAlarm=new T.Color(0x2c1413);
  let yaw=0,pitch=-.05,drag=null,stick=null,sx=0,sz=0;
  let elapsed=0,stride=0,stage=0,opens=0,width=0,height=0,lineUntil=0;
  let found=0,boardedAt=0,nextRail=0,cabinMix=0;
  let rushing=false,slamAt=null,faultAt=-10,faultLamp=-1;
  let phase="first",transition=null,beast=null,nextScratch=0;
  const route=carriageRoute();
  const exitSide=Math.random()<.5 ? -1 : 1;
  const exitZ=-11+exitSide*8.78;
  let hiding=false,crouch=0;
  let round=-1,focus=0;
  const lastRound=()=>round===route.length-1;
  const caption=document.querySelector(".walk-caption b");
  const platformTitle=caption.textContent;
  const text=(id,value)=>{if($(id).textContent!==value) $(id).textContent=value};
  const lightButton=$("walk-light"),throwButton=$("walk-throw");
  let charge=1,carrying=false,flight=null;
  const nearCan=()=>phase==="search" && !carrying && !flight &&
    Math.hypot(player.x-5.96,player.z+15.75)<1.96;
  function toss(){
    if(transition || phase!=="search" || !carrying)return;
    const target=canTarget(player.z,yaw);
    if(target===null)return say("朝过道空旷的一头扔。");
    carrying=false;
    flight={x:player.x,y:hiding ? .8 : 1.34,z:player.z,target,start:elapsed,landed:false};
    say("离开它追声的路线，关掉手电。");
  }
  function updateCan(){
    props.canGlow.visible=phase==="search" && !carrying && !flight;
    throwButton.hidden=phase!=="search" || !carrying;
    if(!throwButton.hidden){
      const target=canTarget(player.z,yaw);
      const label=target===null?"对准过道":target<player.z?"投向 08 端":"投向 06 端";
      text("walk-throw",(mouse?"Q · ":"")+label);
    }
    const can=props.can;
    can.visible=props.canGlow.visible || (!!flight && (phase==="search" || phase==="escape"));
    if(!can.visible)return;
    if(!flight){
      can.position.set(5.96,.618,-15.75);
      can.rotation.x=0;
      return;
    }
    const t=clamp((elapsed-flight.start)/.68,0,1);
    can.position.set(T.MathUtils.lerp(flight.x,4.94,t),T.MathUtils.lerp(flight.y,.096,t)+2.7*t*(1-t),
      T.MathUtils.lerp(flight.z,flight.target,t));
    can.rotation.x=t*2.5*Math.PI;
    if(t===1 && !flight.landed && phase==="search"){
      flight.landed=true;
      beast.lure=flight.target;
      beast.wait=beast.quiet=0;
      const pan=Math.sin(Math.atan2(4.94-player.x,player.z-flight.target)+yaw);
      impact.knock("iron",1,pan);
      impact.crack(.17,.06,pan,1900);
    }
  }
  let lit=false,opened=false,readSlip=false,inspect=null,radioUntil=0;
  const direction=new T.Vector3(),lampOffset=new T.Vector3();
  function showCharge(){
    text("walk-light",(lit?"手电 · 开 ":"手电 · 关 ")+Math.floor(charge*100)+"%");
  }
  function setLight(value){
    lit=value;
    lightButton.setAttribute("aria-pressed",String(lit));
    showCharge();
    beam.shadow.autoUpdate=lit;
    beam.intensity=lit?12:0;
  }
  function toggleLight(){
    if(transition || caughtUntil)return;
    if(!lit && charge<.05)return say("手电正在回电，到 5% 就能开。");
    setLight(!lit);
    impact.button(lit?"confirm":"back");
  }
  setLight(false);
  function say(line) {
    text("walk-line",line);
    lineUntil=elapsed+4.2;
  }
  function darken(next){
    transition={next,start:elapsed,switched:false};
    impact.knock("iron",0,0);
    use.hidden=true;
  }
  function changeCabin(next){
    phase=next;
    if(next==="search"){
      hiding=false;carrying=false;flight=null;
      setLight(false);
      Object.assign(player,{x:4.94,z:-17.76});
      yaw=Math.PI;pitch=-.09;reset();
      beast={patrol:true,x:4.94,z:-19.25,wait:4.8,exposure:0,quiet:0,attention:0,hidden:0,recoil:0,fade:0};
      nextScratch=elapsed+1;
      say("身后有爪子刮地的声音。快躲进蓝灯下，别开手电。");
    }else if(next==="repeat"){
      cabin.fracture.visible=false;
      round++;
      focus=0;beast=null;
      cabin.oddSeat.color.setHex(0x215351);
      cabin.oddSeat.emissive.setHex(0);
      cabin.stub.visible=false;
      Object.assign(player,{x:4.94,z:-3.24});
      yaw=0;pitch=-.08;reset();
      caption.textContent="23:"+(47-round)+"　07 号车厢";
      say(["又是 07 号。刚才……这节车厢里有人吗？","车厢号没变。表又往回走了一分钟。","他们坐回去了。连低头的角度都没变。","这一次，门后还能是这里吗？"][round]);
    }else if(next==="seat"){
      if(beast){
        Object.assign(player,{x:4.94,z:-7.74});
        yaw=0;pitch=-.08;reset();beast=null;
        say("它听得见脚步。拿到票根后，停下，别动。");
      }else say(cabinStops[route[round]].intro);
      if(route[round]===3){
        cabin.oddSeat.color.setHex(0xad2018);
        cabin.oddSeat.emissive.setHex(0x581409);
        cabin.stub.visible=true;
      }
      impact.knock("glass",2,.66);
    }
  }
  function resolveAnomaly(id){
    phase="clear";
    say(cabinStops[id].line);
    impact.knock(id===4?"glass":id===5?"hand":"iron",2,0);
    use.hidden=true;
  }
  function push(){
    shoveAt=elapsed;
    effort=0;
    const dir=Math.atan2(hunter.x-player.x,hunter.z-player.z);
    Object.assign(hunter,{stun:pushDuration,grab:0,recoil:pushDistance,rx:Math.sin(dir),rz:Math.cos(dir)});
    threat=null;
    impact.knock("iron",2,0);
    impact.play(145,32,.2,.19,"sine",0);
    say("快，趁它还没站稳！");
    use.hidden=true;
  }
  function interact() {
    if(use.hidden || caughtUntil || threat?.gripping || transition) return;
    if(phase==="escape"){
      if(Math.hypot(player.x-4.94,player.z-exitZ)<1.84)return leave(true);
      return;
    }
    if(phase==="search"){
      if(nearCan()){
        carrying=true;
        impact.knock("iron",0,0);
        say("朝过道一端扔出空罐，往反方向走。");
        return;
      }
      const bay=shelterAt(player.z);
      if(bay===null)return;
      releaseFirst=pressing();
      hiding=!hiding;
      Object.assign(player,{x:hiding?3.95:4.94,z:bay});
      if(hiding){
        if(!reducedMotion.matches){yaw=-Math.PI/2;pitch=.06}
        say(lit?"手电还亮着，快关掉！":"别出声。等它走远，出口才会亮。");
      }else say("你离开了藏身处。");
      impact.knock("hand",0,0);
      return;
    }
    if(threat?.canPush && !(stage===1 && distance(player,{x:door[0],z:door[2]})<2.15)){
      return push();
    }
    if(inspect && inspect===inspectTarget(player,yaw,pitch,stage,phase)){
      if(inspect==="locker"){
        if(!opened){
          opened=true;
          impact.knock("iron",0,0);
          say(lit?"里面夹着一张签收单。":"里面有张纸。打开手电照一照。");
        }else if(!lit){
          toggleLight();
        }else{
          readSlip=true;
          impact.knock("hand",0,0);
          say("失物：手机。签收时间是明晚 23:47。落款是我的字。");
        }
      }else{
        radioUntil=elapsed+3.7;
        impact.crack(.21,.065,0,1450);
        impact.knock("glass",1,.23);
        say(readSlip?"“您明晚已经领走了手机。那现在，谁在接电话？”":"“失物招领。您的手机已经被领走了。来领的人……和您长得一样。”");
      }
      use.hidden=true;
      return;
    }
    if(stage===0){
      stage=1;
      pickedAt=elapsed;
      figure.rotation.y=Math.atan2(player.x-hunter.x,player.z-hunter.z);
      figure.visible=true;
      pass.visible=glint.visible=amber.visible=false;
      impact.knock("glass",0,.85);
      say("票背写着：盯住检票员，它就不会走近。");
    } else if(stage===1) {
      stage=2;
      impact.knock("iron",1,.72);
      say("广播里，是我自己的声音。『别让第七个人上车。』");
    } else if(stage===3){
      const id=phase==="seat"?route[round]:cabinGoal(player,found,yaw);
      if(distance(player,cabinStops[id])>1.84)return;
      if(id===2){
        if(phase==="clear" && lastRound())return darken("search");
        if(phase==="first" || phase==="clear")darken("repeat");
        return;
      }
      if(id===4)return;
      if(id===5 || id===6)return resolveAnomaly(id);
      if(id===3){
        phase="hunt";cabin.stub.visible=false;use.hidden=true;
        beast={x:4.94,z:-15,hidden:1.08,recoil:0,alert:false,quiet:0,fade:0};
        nextScratch=elapsed;
        say("票根背面写着：“它听得见。停下，别走。”");
        impact.play(178,31,.65,.15,"triangle",0);
        return;
      }
      found|=1<<id;
      say(cabinStops[id].line);
      impact.knock(id===0?"glass":"hand",1,0);
      if(found===3)impact.play(180,54,.82,.13,"triangle",0);
    }
    use.hidden=true;
  }
  const exert=$("walk-exert"),meter=$("walk-stamina");
  const stamina={energy:1,rest:0,tired:false};
  let exertPointer=null,releaseFirst=false,scoreHold=0;
  const pressing=()=>keys.has("ShiftLeft") || keys.has("ShiftRight") || exertPointer!==null;
  on(exert,"pointerdown",e=>{
    e.preventDefault();
    exertPointer=e.pointerId;
    exert.setPointerCapture(e.pointerId);
  });
  on(exert,"lostpointercapture",e=>{if(exertPointer===e.pointerId)exertPointer=null});
  const reset=()=>{
    exertPointer=null;releaseFirst=false;
    keys.clear();
    holding=null;
    stick=drag=null;
    sx=sz=0;
    pad.firstElementChild.style.transform="";
  };
  on(window,"blur",reset);
  on(document,"visibilitychange",reset);
  on(window,"keydown",e=>{
    if(e.code==="Escape") return document.pointerLockElement===view ? document.exitPointerLock() : leave();
    if(e.code==="KeyQ" && !e.repeat)toss();
    if(e.code==="KeyF" && !e.repeat)toggleLight();
    if(e.code==="KeyE" && !e.repeat) interact();
    if(e.code.startsWith("Arrow")) e.preventDefault();
    keys.add(e.code);
  });
  on(window,"keyup",e=>keys.delete(e.code));
  const release=e=>{if(holding===e.pointerId)holding=null};
  on(window,"pointerup",release);
  on(window,"pointercancel",release);
  on(use,"pointerdown",e=>{
    if(threat?.gripping){
      holding=e.pointerId;
      use.setPointerCapture(e.pointerId);
    }
  });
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
  action(lightButton,toggleLight);
  action(throwButton,toss);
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
      ? "WASD 移动　Shift 奔跑　移动鼠标　环顾　　F　手电　　E　互动　　Esc　释放鼠标"
      : "WASD 移动　Shift 奔跑　点击画面　锁定鼠标　　F　手电　　E　互动　　Esc　返回";
  });
  on(view,"mousemove",e=>{
    if(locked()) turn(e.movementX,e.movementY);
  });
  on(view,"pointerdown",e=>{
    if(e.pointerType==="mouse"){
      if(locked() && e.button===0 && threat?.gripping){holding=e.pointerId;return}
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
    charge=chargeAfter(charge,lit,dt);
    if(lit && charge===0){
      setLight(false);
      impact.button("back");
    }else showCharge();
    const axis=(positive,negative)=>Number(keys.has(positive))-Number(keys.has(negative));
    yaw+=axis("ArrowLeft","ArrowRight")*dt*1.8;
    pitch=clamp(pitch+axis("ArrowUp","ArrowDown")*dt*1.25,-1.27,1.27);
    const x=axis("KeyD","KeyA")+sx,z=axis("KeyS","KeyW")+sz;
    if(!pressing())releaseFirst=false;
    const held=pressing() && !releaseFirst && !transition && !caughtUntil && !threat?.gripping;
    const breath=held && hiding && !stamina.tired;
    const sprint=held && !hiding && !stamina.tired;
    const speed=hiding || caughtUntil || threat?.gripping || transition ? 0 :
      dt*(stage===3?2.42:3.15)*(sprint?1.53:1)/Math.max(1,Math.hypot(x,z));
    const prevX=player.x,prevZ=player.z;
    moveOnPlatform(player,(x*Math.cos(yaw)+z*Math.sin(yaw))*speed,
      (z*Math.cos(yaw)-x*Math.sin(yaw))*speed,opens===1,stage===3);
    if(stage===2 && opens===1 && player.x>=4.12){
      stage=3;boardedAt=elapsed;nextRail=elapsed+1.45;
      caption.textContent="23:48　07 号车厢";
      threat=null;
      rushing=doorRush(hunter);
      say(rushing?"门还没合上。它追来了！":"门外的脚步停了。车厢两头，各有一点光。");
      impact.play(77,24,1.25,.12,"sine",0);
    }
    // Keep the camera outside the lunging face even when walking into the attack.
    if(figure.visible && player.x<=2.88 && distance(player,hunter)<1.17 &&
        distance(player,hunter)<Math.hypot(prevX-hunter.x,prevZ-hunter.z)){
      player.x=prevX;player.z=prevZ;
    }
    const prevStep=Math.floor(stride/.84);
    const travel=Math.hypot(player.x-prevX,player.z-prevZ);
    const running=sprint && travel>dt*1.1;
    const exhausted=stamina.tired;
    staminaStep(stamina,dt,held && (hiding || travel>dt*1.1));
    if(!exhausted && stamina.tired)impact.inhale(0);
    text("walk-exert",hiding?"按住屏息":"按住奔跑");
    exert.hidden=!!transition || !!caughtUntil || !!threat?.gripping;
    exert.classList.toggle("active",breath || running);
    meter.hidden=!hiding && stamina.energy>=1 && !stamina.tired;
    meter.value=stamina.energy;
    meter.classList.toggle("spent",stamina.tired);
    stride+=travel;
    gait=T.MathUtils.damp(gait,travel>.001?1:0,13,dt);
    if(Math.floor(stride/.84)!==prevStep) {
      impact.play(96,38,.115,running ? .13 : .071,"sine",prevStep%2?.22:-.22);
      impact.crack(.085,running ? .068 : .033,0,560);
    }
    if(caughtUntil && elapsed>=caughtUntil){
      Object.assign(player,{x:-1.1,z:-2.4});
      Object.assign(hunter,{x:.12,z:-10,stun:2.5,grab:0,move:null,rest:0});
      stage=1;opens=0;pitch=-.05;yaw=0;caughtUntil=0;effort=0;threat=null;reset();
      for(const [panel,side] of sliders)panel.position.z=-11+side*.5;
      say("车票还在手里。盯住它，靠近时推开它。");
    }
    if(figure.visible && !caughtUntil && stage<3) {
      const wasHeld=threat?.gripping;
      const fromX=hunter.x,fromZ=hunter.z;
      threat=pursue(hunter,player,yaw,pitch,dt,Math.random,running);
      const {range,pan,caught}=threat;
      const step=threat.step?Math.hypot(hunter.x-fromX,hunter.z-fromZ):0;
      figure.position.set(hunter.x,0,hunter.z);
      const gaze=Math.atan2(player.x-hunter.x,player.z-hunter.z);
      const heading=step>0?Math.atan2(hunter.x-fromX,hunter.z-fromZ):gaze;
      const delta=heading-figure.rotation.y;
      figure.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*10));
      const turn=gaze-figure.rotation.y;
      const sincePush=elapsed-shoveAt;
      figure.userData.pose(elapsed,step,range,sincePush,hunter.grab,dt,threat.bracing,
        Math.atan2(Math.sin(turn),Math.cos(turn)));
      for(const landing of [.31,.63]){
        if(sincePush>=landing && sincePush-dt<landing){
          impact.play(108,36,.145,landing<.5 ? .14 : .09,"sine",pan);
          impact.crack(.087,.04,pan,530);
        }
      }
      if(threat.warning){
        impact.knock("iron",0,pan);
        impact.play(178,41,.5,.13,"triangle",pan);
        say("脚步停了……回头盯住它！");
        lineUntil=elapsed+1.3;
      }
      const volume=clamp(2.2/Math.max(1,range),.12,1);
      foot+=step;
      if(foot>=stepLength){
        foot-=stepLength;
        impact.play(127,29,.27,.18*volume,"sine",pan);
        impact.crack(.16,.09*volume,pan,790);
      }
      if(threat.gripping){
        if(!wasHeld){
          lead=pan<0?-1:1;
          impact.knock("hand",0,pan);
          beat=0;
        }
        if(!reducedMotion.matches){
          const angle=Math.atan2(player.x-hunter.x,player.z-hunter.z)-yaw;
          yaw+=Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-dt*9));
          pitch=T.MathUtils.damp(pitch,.16,8,dt);
        }
        beat-=dt;
        if(beat<=0){
          impact.play(85,33,.18,.16,"sine",0);
          lastBeat=elapsed;
          beat=.58-.24*(hunter.grab-windup)/gripLimit;
        }
        effort=resist(effort,keys.has("KeyE") || holding!==null,dt);
        text("walk-line","它扣住了你的手腕！");
        lineUntil=elapsed+.15;
        if(effort>=1 && !caught)push();
      }else if(hunter.grab>0){
        text("walk-line",threat.canPush?"推开它！":"身后有脚步，快躲开！");
        lineUntil=elapsed+.14;
      }
      if(caught){
        caughtUntil=elapsed+1.75;
        impact.knock("glass",2,pan);
        say("“这张票，已经检过一次了。”");
      }
    }
    updateCan();
    let cabinLevel=1,trainSpeed=0;
    if(stage===3){
      const age=elapsed-boardedAt;
      if(phase==="repeat" && player.z< -6.15 && !transition)darken("seat");
      if(phase==="search" && !transition){
        const outcome=searchCar(beast,player,hiding,lit,dt,running,breath);
        if(elapsed>=nextScratch){
          const pan=Math.sin(Math.atan2(beast.x-player.x,player.z-beast.z)+yaw);
          nextScratch=elapsed+(beast.wait ? .95 : beast.quiet ? .67 : .38);
          impact.crack(.19,.08,pan,beast.quiet?510:1080);
          if(beast.quiet)impact.inhale(pan);
          else impact.play(96,31,.19,.12,"sine",pan);
        }
        if(outcome==="caught"){
          phase="caught";
          say(beast.exposure>=.48?"它看见了手电的光。":"过道里没有地方躲。");
          impact.knock("hand",2,0);
          darken("search");
        }else if(outcome==="escape"){
          phase="escape";
          if(hiding){player.x=4.94;releaseFirst=pressing()}
          hiding=false;
          impact.knock("iron",1,0);
          say("锁舌弹开了。只有一扇门亮着绿灯。");
        }
      }
      if(phase==="hunt"){
        const moving=Math.hypot(player.x-prevX,player.z-prevZ)>.001;
        const adapted=beast.adapted;
        const outcome=listen(beast,player,moving,dt,lit && litFace(beast,player,yaw,pitch));
        if(!adapted && beast.adapted){
          impact.inhale(0);
          nextScratch=elapsed+.48;
        }
        if(elapsed>=nextScratch){
          nextScratch=elapsed+(beast.quiet ? .74 : .31);
          const pan=Math.sin(Math.atan2(beast.x-player.x,player.z-beast.z)+yaw);
          impact.crack(.21,.071,pan,beast.quiet?460:1180);
          impact.play(89,28,.19,.11,"sine",pan);
        }
        if(outcome==="caught"){
          phase="caught";impact.knock("hand",2,0);
          darken("seat");
        }else if(outcome==="clear"){
          phase="clear";
          impact.play(112,26,.66,.13,"triangle",0);
          say("它钻回了座位底下。隔门的锁响了一声。");
          impact.knock("iron",1,0);
        }
      }
      if(transition){
        const t=(elapsed-transition.start)/(reducedMotion.matches?1.7:1.25);
        const light=1-T.MathUtils.smoothstep(t,0,.38)+T.MathUtils.smoothstep(t,.56,1);
        view.style.opacity=String(light);
        cabinLevel=light;
        if(!transition.switched && t>=.46){
          changeCabin(transition.next);transition.switched=true;
        }
        if(t>=1){transition=null;view.style.removeProperty("opacity")}
      }
      if(beast?.patrol)cabinLevel*=phase==="escape" ? .4 : .075;
      const event=route[round];
      if(phase==="seat" && event===4 && !transition){
        const glass=cabinStops[4];
        const angle=Math.atan2(glass.x-player.x,player.z-glass.z)+yaw;
        focus=watchPane(focus,distance(player,glass),angle,pitch,dt);
        if(focus===1)resolveAnomaly(4);
      }
      cabin.animate(player,phase,beast,elapsed,dt,event,yaw,pitch,lit,reducedMotion.matches);
      if(rushing){
        const gap=distance(hunter,threshold);
        const step=Math.min(gap,dt*4.15);
        const f=gap>0 ? step/gap : 0;
        hunter.x+=(threshold.x-hunter.x)*f;
        hunter.z+=(threshold.z-hunter.z)*f;
        figure.position.set(hunter.x,0,hunter.z);
        const heading=Math.PI/2-figure.rotation.y;
        figure.rotation.y+=Math.atan2(Math.sin(heading),Math.cos(heading))*(1-Math.exp(-12*dt));
        figure.userData.pose(elapsed,step,1.5,10,Math.max(0,age-.64),dt,false,0);
        if(slamAt!==null && elapsed-slamAt>=.68){
          rushing=false;figure.visible=false;
          impact.knock("iron",1,-Math.cos(yaw));
          say("门锁住了。车厢两头，各有一点光。");
        }
      }
      if(opens>0 && age>.31){
        opens=Math.max(0,opens-dt*1.14);
        if(opens===0){
          if(rushing){
            slamAt=elapsed;
            impact.play(118,24,.42,.18,"sine",-Math.cos(yaw));
            impact.crack(.29,.09,-Math.cos(yaw),970);
          }else figure.visible=false;
          impact.knock("iron",2,-Math.cos(yaw));
        }
      }
      if(elapsed>=nextRail && !beast?.patrol && !rushing && !transition && phase!=="hunt" && !(event===6 && phase==="seat")){
        nextRail=elapsed+1.37;
        impact.crack(.17,.029,.28,480);
      }
      trainSpeed=beast?.patrol || (event===6 && phase==="seat") ? 0 : T.MathUtils.smoothstep(age,1.4,4.6);
      const rolling=reducedMotion.matches ? 0 : trainSpeed;
      cabin.straps.forEach((rail,i)=>rail.rotation.z=.148*rolling*Math.sin(age*2.3+i*.26));
      // A single tunnel fixture travels from the front of the train to the rear.
      const sweepZ=-23+((age*7.6)%26);
      cabin.sweep.position.z=sweepZ;
      let peak=0;
      for(const [z,{glassPanel,spill}] of cabin.windows){
        const delta=sweepZ-z;
        const light=rolling*Math.exp(-delta*delta*.75)*cabinLevel;
        glassPanel.emissiveMap.offset.x=.04+delta*.057;
        glassPanel.emissiveIntensity=light*.83;
        spill.material.opacity=light*.25;
        spill.visible=light>.004;
        peak=Math.max(peak,light);
      }
      cabin.sweep.intensity=peak*2.7;
    }
    cabin.print.visible=phase==="seat" && route[round]===4;
    cabin.print.material.opacity=1-.78*focus;
    cabin.cord.visible=phase==="seat" && route[round]===6;
    cabin.cord.rotation.z=reducedMotion.matches ? 0 : .42*Math.sin(elapsed*4);
    const unlocked=found===3 && (phase==="first" || phase==="clear");
    cabin.markers.forEach((m,i)=>{
      m.visible=stage===3 && (i>=3 ? phase==="seat" && i===route[round] : i===2 ? unlocked : !(found & (1<<i)));
      m.material.opacity=(reducedMotion.matches ? .8 : .76+.2*Math.sin(elapsed*3+i))*(i===4 ? .32 : 1);
    });
    cabin.refuge.forEach(m=>{m.visible=phase==="search" && !hiding});
    cabin.exitSigns.forEach((m,i)=>{
      m.visible=phase==="escape" && exitSide===i*2-1;
      cabin.endSigns[i].visible=!m.visible;
    });
    for(const [halo,shine] of cabin.ceilingEffects){
      halo.material.opacity=.28*cabinLevel;
      shine.material.opacity=.22*cabinLevel;
    }
    cabin.signal.color.setHex(unlocked?0xff8f49:0x74241c);
    if(stage>=2) {
      if(stage===2)opens=Math.min(1,opens+dt*.84);
      const rebound=rushing && slamAt!==null && !reducedMotion.matches ? doorBounce(elapsed-slamAt) : 0;
      for(const [panel,side] of sliders){
        panel.position.z=-11+side*(.5+opens*opens*(3-2*opens)+rebound*.174);
        panel.position.x=3.31+.041*rebound;
      }
    }
    const still=reducedMotion.matches;
    props.cover.position.y=T.MathUtils.damp(props.cover.position.y,locker.y-(opened ? .645 : 0),11,dt);
    props.note.material.color.setScalar(lit ? .91 : .04);
    const talking=radioUntil>elapsed;
    props.led.color.setHex(talking?0x79e2bc:0xe17431);
    props.radioGlow.material.color.copy(props.led.color);
    props.radioGlow.material.opacity=talking && !still ? .69+.14*Math.sin(14*elapsed) : .48;
    const inside=stage===3;
    const busy=!!beast?.patrol || rushing || !!transition || !!caughtUntil || stage===1 || stage===2 || phase==="hunt" ||
      phase==="seat" || phase==="repeat" || elapsed<lineUntil || (knockAt!==null && taps<3);
    const event=direct(dt,inside?"car":"platform",busy,still,inside && !cabin.fracture.visible && !opens);
    if(event && event.age===0){
      event.origin=player.z;
      event.angle=yaw;
      if(event.kind==="breath")impact.inhale(event.side*.87);
      if(event.kind==="surge")impact.crack(.2,.064,event.side*.49,1840);
      if(event.kind==="glass"){
        const z=[...cabin.windows.keys()].reduce((a,b)=>Math.abs(a-player.z)<Math.abs(b-player.z)?a:b);
        const x=4.94+event.side*1.415;
        const pan=Math.sin(Math.atan2(x-player.x,player.z-z)+yaw);
        cabin.fracture.position.set(x,1.77,z);
        cabin.fracture.visible=true;
        impact.knock("glass",2,pan);
        impact.crack(.31,.085,pan,2650);
      }
    }
    if(event?.kind==="steps" && event.index<5 && event.age>=event.index*.53){
      const pan=Math.sin(yaw-event.angle+event.side*(1.92-event.index*.94));
      impact.play(104,36,.2,.095, "sine",pan);
      impact.crack(.14,.063,pan,670);
      event.index++;
    }
    const wave=event?.kind==="surge" ? Math.sin(Math.PI*event.age/event.duration)**2 : 0;
    const pursuit=!!threat && !caughtUntil && (threat.gripping || (threat.step>0 && threat.range<7));
    const searching=phase==="search" && !hiding && !transition && !beast.wait && beast.lure==null;
    if(pursuit || rushing || searching || phase==="hunt")scoreHold=2.4;
    else scoreHold=Math.max(0,scoreHold-dt);
    if(hiding || phase==="escape" || caughtUntil || transition)scoreHold=0;
    ambience?.update(elapsed,yaw,inside,trainSpeed,busy,event);
    cabinMix=T.MathUtils.damp(cabinMix,inside?1:0,3.6,dt);
    scene.fog.color.copy(fogCold).lerp(fogCar,cabinMix).lerp(fogAlarm,.61*wave);
    scene.fog.density=.065-.015*cabinMix+.015*wave;
    dust.visible=!inside;
    let dustLight=0;
    if(!still){
      dust.position.x=.081*Math.sin(elapsed*.43);
      dust.position.y=.087*Math.cos(elapsed*.58);
    }
    cabin.strip.color.setHex(0xc6ded5).multiplyScalar(cabinLevel*(1-.8*wave));
    for(const lamp of cabin.cabinLights){
      const pass=still?0:trainSpeed*Math.pow(.5+.5*Math.cos((elapsed-boardedAt)*2.6+lamp.position.z*.28),14);
      lamp.color.setHex(0xb0d9db).lerp(fogAlarm,.48*wave);
      lamp.intensity=cabinLevel*(9.5+pass*4.2)*(1-.78*wave);
    }
    glint.material.opacity=still ? .83 : .83+.17*Math.sin(elapsed*2.8);
    props.wet.visible=!inside || opens>0 || rushing;
    props.wet.material.uniforms.clock.value=still ? 0 : elapsed;
    const fall=clamp(((elapsed*.58)%1-.5)*2,0,1);
    props.drop.visible=!inside && !still && fall>0;
    props.drop.position.set(-.85,3.61*(1-fall*fall),-4.8);
    let brightness=0,power=0,sourceZ=0;
    if(!still && stage===1 && threat?.step>0 && elapsed-pickedAt>3.6 && elapsed-faultAt>6){
      faultLamp=clamp(Math.round((8-hunter.z)/7),0,pillars.length-1);
      faultAt=elapsed;
      impact.crack(.17,.052,threat.pan,2130);
    }
    lights.forEach(([light,sprite,tube,shaft],i)=>{
        const z=light.position.z;
        const age=elapsed-pickedAt-(lights.length-1-i)*.29;
        const outage=T.MathUtils.smoothstep(age,0,.19)*(1-T.MathUtils.smoothstep(age,.97,1.82));
        const surge=wave && !inside ? wave*Math.exp(-.006*(z-event.origin-event.side*(event.age-1.6)*9)**2) : 0;
        const t=elapsed-faultAt;
        const fault=i===faultLamp ? T.MathUtils.smoothstep(t,0,.16)*(1-T.MathUtils.smoothstep(t,.89,1.83)) : 0;
        const dim=still ? 1 : caughtUntil ? .12 : (1-outage*.955)*(1-.88*surge)*(1-.94*fault);
        light.intensity=17*dim;
        sprite.material.opacity=.35*dim;
        tube.color.setHex(0xcbf3f0).multiplyScalar(dim);
        props.wet.material.uniforms.power.value[i]=dim;
        shaft.visible=!inside;
        shaft.rotation.y=Math.atan2(player.x-.25,player.z-z);
        shaft.material.opacity=.128*dim*T.MathUtils.smoothstep(Math.hypot(player.x-.25,player.z-z),.9,4.6);
        brightness+=dim*Math.exp(-.105*(z-player.z)**2);
        dustLight=Math.max(dustLight,dim*Math.exp(-.039*(z-player.z)**2));
        const weight=dim*Math.exp(-.12*(z-hunter.z)**2);
        power+=weight;sourceZ+=weight*z;
    });
    dust.material.opacity=.54*dustLight;
    key.visible=figure.visible;
    key.position.set(.25,3.4,sourceZ/Math.max(.00001,power));
    key.target.position.set(hunter.x,.7,hunter.z);
    key.intensity=power*12;
    if(stage && player.z<-5.7 && knockAt===null)knockAt=elapsed;
    if(knockAt!==null){
      const age=elapsed-knockAt;
      if(taps<3 && age>=[0,.34,1.03][taps]){
        const direction=Math.atan2(3.225-player.x,player.z+9)+yaw;
        impact.knock("glass",taps++,Math.sin(direction));
      }
      prints.forEach((m,i)=>{
        const t=age-i*.34;
        m.material.opacity=.83*T.MathUtils.smoothstep(t,0,.16)*(1-T.MathUtils.smoothstep(t,3,5));
        if(!still)m.position.y=1.89-.26*T.MathUtils.smoothstep(t,1,3);
      });
    }
    const id=phase==="seat" || phase==="repeat"?route[round]:cabinGoal(player,found,yaw);
    const stop=cabinStops[id];
    const search=phase==="search",escape=phase==="escape";
    const bay=player.z> -10.31 ? -5 : -11;
    const goal=search ? [3.95,0,bay] : escape ? [4.94,0,exitZ] : stage===3 ? [stop.x,0,stop.z] : stage===2 && Math.abs(player.z+11)<.71 ? [4.94,0,-11] : stage ? door : ticket;
    const dx=goal[0]-player.x,dz=goal[2]-player.z;
    const dist=Math.hypot(dx,dz);
    const relative=Math.atan2(dx,-dz)+yaw;
    const dir=Math.cos(relative)>.94 ? "↑" : Math.cos(relative)<-.91 ? "↶" : Math.sin(relative)>0 ? "→" : "←";
    const near=search ? !transition && (nearCan() || shelterAt(player.z)!==null) : escape ? dist<1.84 : stage===0 ? dist<1.95 && player.x>-2.9 :
      stage===1 ? dist<2.15 : stage===3 && dist<=1.84 && !transition &&
        (phase==="first" || phase==="seat" || phase==="clear");
    const cabinHint=search ? (beast.lure!=null?"远离罐子或躲藏":"躲进蓝灯门边") : escape ? (exitSide<0?"前往 08 号出口":"前往 06 号出口") : phase==="repeat"?"沿过道靠近乘客":phase==="seat"?
      (id===4?(focus>0?"继续注视手印":"靠近并注视车窗手印"):"调查"+stop.label):
      phase==="clear"?(lastRound()?"检查隔门":"再次穿过隔门"):(id===2?"前往":found?"调查 1/2 · ":"调查 0/2 · ")+stop.label;
    const hint=["找到长椅上的车票","去红灯下刷票",opens<1?"车门正在开启":"走进 07 号车厢",
      cabinHint][stage];
    const guidance=search && beast.lure!=null ? "" : near ? (phase==="seat"?"　"+dir:"") :
      stage===2 && opens<1 ? "" : "　"+dir+" "+Math.ceil(dist)+" m";
    const grip=!!threat?.gripping;
    text("walk-task",caughtUntil?"车票还在手里……":grip?(effort>.65?"快挣脱了，别松手":"挣脱检票员"):transition?"灯灭了……":hiding?(lit?"快关手电！":breath?"屏息中 · 松开换气":stamina.tired?"松开按键，恢复体力":mouse?"按住 Shift 屏息":"保持躲藏，等绿灯亮"):phase==="hunt"?
      (beast.hidden>0?"座位下有动静 · 停下":beast.recoil>0?"它在避光 · 别动":beast.quiet?"保持静止 · 等它离开":"听客正在靠近 · 停止移动"):hint+guidance);
    if(elapsed>=lineUntil) text("walk-line","");
    inspect=near || transition || grip || threat?.canPush ? null : inspectTarget(player,yaw,pitch,stage,phase);
    if(inspect==="intercom" && (talking || opens>0 || rushing))inspect=null;
    const inspectLabel=inspect==="intercom"?"接通对讲机":!opened?"打开失物柜":!lit?"打开手电":readSlip?"重读签收单":"查看签收单";
    use.hidden=!!caughtUntil || id===4 || (!inspect && !grip && !near && !threat?.canPush);
    if(!use.hidden)text("walk-use",search ? (nearCan()?"拾取空罐":hiding?"离开藏身处":"蹲下躲藏") : escape ? "推门逃生 · 进入剧情" : inspect ? inspectLabel : grip ? (locked()?"按住左键或 E 挣脱":"按住挣脱") : near ? ["拾取车票","刷票","",phase==="clear" && lastRound()?"试着拉开隔门":stop.action][stage] :
      locked() ? "左键 / E　推开检票员" : "推开检票员");
    use.classList.toggle("resist",grip);
    use.style.setProperty("--effort",effort.toFixed(3));
    const age=grip ? hunter.grab-windup : 0;
    const hit=gripMotion(age,lead,lead,effort,still).impact;
    const pulse=still || !grip ? 0 : Math.exp(-11*(elapsed-lastBeat));
    const pressure=grip ? .21+.46*clamp(age/gripLimit,0,1)+.14*pulse+.18*hit : 0;
    danger.setProperty("--pressure",String(caughtUntil ? .9 : pressure));
    danger.setProperty("--hit-x",(50-lead*hit*19)+"%");
    const thrust=elapsed-shoveAt;
    const force=T.MathUtils.smoothstep(thrust,0,.105)*(1-T.MathUtils.smoothstep(thrust,.14,.51));
    const chaseIntensity=threat?.step>0 ? 1-T.MathUtils.smoothstep(threat.range,1.5,7) : 0;
    chase=T.MathUtils.damp(chase,chaseIntensity,5,dt);
    const step=still ? 0 : gait*Math.sin(stride*7.48);
    const tilt=still ? 0 : .009*chase*gait*Math.sin(stride*3.74);
    const kick=still ? 0 : .041*hit-.033*force;
    crouch=still ? Number(hiding) : T.MathUtils.damp(crouch,Number(hiding),10,dt);
    camera.position.set(player.x,1.61-.79*crouch+step*(.016+.007*chase)-.032*hit-.005*pulse,player.z);
    camera.rotation.set(pitch+kick,yaw,tilt+.023*lead*hit,"YXZ");
    if(lit){
      direction.set(0,0,-1).applyQuaternion(camera.quaternion);
      lampOffset.set(.145,-.16,-.042).applyQuaternion(camera.quaternion);
      beam.position.copy(camera.position).add(lampOffset);
      beam.target.position.copy(camera.position).addScaledVector(direction,3.6);
      beam.intensity=grip?2.1:11.8;
    }
    const red=1-T.MathUtils.smoothstep(Math.hypot(player.x-2.52,player.z+11),.6,5);
    arms.animate(dt,camera.aspect,elapsed,stride,threat?.range<3,grip,effort,force,still,red,brightness,age,lead,gait);
    renderer.clear();
    renderer.render(scene,camera);
    renderer.clearDepth();
    renderer.render(arms.scene,arms.camera);
  }
  function dispose(){
    throwButton.hidden=true;
    ambience?.dispose();
    view.style.removeProperty("opacity");
    caption.textContent=platformTitle;
    controls.abort();reset();
    if(locked()) document.exitPointerLock();
    const resources=new Set();
    danger.removeProperty("--pressure");
    danger.removeProperty("--hit-x");
    for(const layer of [scene,arms.scene])layer.traverse(node=>{
      if(node.isInstancedMesh)node.dispose();
      for(const obj of [node.geometry,node.material,node.material?.map,node.material?.emissiveMap])if(obj)resources.add(obj);
    });
    for(const obj of resources)obj.dispose();
    key.shadow.dispose();
    beam.shadow.dispose();
    renderer.dispose();
  }
  try {update(0)} catch(error){dispose();throw error}
  if(mouse && matchMedia("(any-pointer: fine)").matches) captureMouse();
  return {update,dispose,get pursuit(){return scoreHold>0}};
}
