import * as T from "three";
import { GLTFExporter } from "./exporter.js";

const iron = 0x364349, black = 0x171e24, bone = 0xc3bca5, rust = 0x975139;
const materials = new Map();
const v = a => new T.Vector3(...a);
const sphere = new T.SphereGeometry(1, 12, 9);
const box = new T.BoxGeometry();
function mesh(parent, geo, color, pos, scale, glow = false) {
  const key = color + "/" + glow;
  if (!materials.has(key)) materials.set(key, new T.MeshStandardMaterial({
    color, flatShading: true, metalness: color === iron ? .65 : .24, roughness: .55,
    emissive: glow ? color : 0, emissiveIntensity: 2
  }));
  const obj = new T.Mesh(geo, materials.get(key));
  obj.position.set(...pos);
  obj.scale.set(...scale);
  parent.add(obj);
  return obj;
}
const oval = (p,c,a,s,g) => mesh(p,sphere,c,a,s,g);
const block = (p,c,a,s,g) => mesh(p,box,c,a,s,g);
function rod(p,c,a,b,r,t=r) {
  const dir = v(b).sub(v(a));
  const obj = mesh(p,new T.CylinderGeometry(t,r,dir.length(),8),c,
    v(a).lerp(v(b),.5).toArray(),[1,1,1]);
  obj.quaternion.setFromUnitVectors(v([0,1,0]),dir.normalize());
  return obj;
}
function group(p,name,xyz) {
  const o = new T.Group();
  o.name = name;
  o.position.set(...xyz);
  p.add(o);
  return o;
}
const sides = [-1,1];
function mask(p,x,y,z,light,angle) {
  const head = group(p,"Signal mask "+x,[x,y,z]);
  head.rotation.z = angle;
  oval(head,black,[0,0,0],[.235,.335,.235]);
  oval(head,bone,[0,.025,.115],[.21,.287,.17]);
  block(head,black,[0,.046,.26],[.37,.105,.055]);
  for (const d of sides) {
    block(head,light,[d*.085,.048,.292],[.105,.044,.014],true).rotation.z=d*.18;
    rod(head,iron,[d*.17,0,.19],[d*.09,-.254,.19],.045,.022);
    for(let j=0;j<2;j++) block(head,black,[d*(.024+j*.044),-.128,.262-j*.009],[.023,.148,.028]).rotation.x=.42;
  }
  block(head,rust,[0,.216,.242],[.042,.126,.014]).rotation.x=-.6;
}
function creature(type,phase) {
  const root = new T.Group();
  root.name = type;
  const heavy = type==="brute", low = type==="crawler";
  const lamp = heavy ? 0xff1810 : low ? 0xff790e : 0x62faff;
  const stride = Math.sin(phase), bob = Math.cos(phase*2);
  if (low) {
    const body = group(root,"Cable shell",[0,.56+.043*bob,0]);
    oval(body,black,[0,0,0],[.56,.39,.85]);
    for (let j=0;j<5;j++) {
      oval(body,j===0?rust:iron,[0,.1,-.6+j*.24],[.51,.34,.19]);
      block(body,lamp,[0,.434,-.6+j*.24],[.13,.02,.06],true);
    }
    mask(body,0,-.01,.78,lamp,.09*stride);
    for (const d of sides) {
      for(let j=0;j<3;j++) {
        const leg=group(body,"Cable "+d+" "+j,[d*.35,0,.48-j*.51]);
        const a=phase+j*Math.PI+d*Math.PI/2;
        const knee=[d*(.32+.33*j),.31+j*.14,.42-j*.41];
        const foot=[d*(.42+.41*j+.102*Math.sin(a)), -body.position.y+.22*Math.max(0,Math.cos(a)),.74-j*.65+.3*Math.sin(a)];
        rod(leg,iron,[0,0,0],knee,.105,.13);
        oval(leg,rust,knee,[.14,.14,.14]);
        rod(leg,bone,knee,foot,.109,.012);
        rod(leg,black,knee,v(knee).lerp(v(foot),.54).toArray(),.132,.075);
        oval(leg,lamp,[knee[0],knee[1],knee[2]+.126],[.063,.04,.036],true);
      }
      rod(body,bone,[.27*d,.02,.75],[.36*d,-.21,1.01],.09,.056);
      rod(body,bone,[.36*d,-.21,1.01],[.15*d,-.27,1.23],.056,.002);
    }
    return root;
  }
  const hip=1.29+.055*bob, breadth=heavy?.76:.39;
  const torso=group(root,"Carriage",[0,hip,0]);
  torso.rotation.y=.17*stride;
  torso.rotation.z=(heavy?.04:.09)*stride;
  oval(torso,black,[0,.19,0],[breadth*.66,.49,.27]);
  oval(torso,iron,[0,.78,0],[breadth,.58,heavy?.45:.28]);
  rod(torso,black,[0,.94,0],[0,1.34,.23],.19,.149);
  if (!heavy) mask(torso,0,1.35,.29,lamp,-.22+.08*stride);
  for (const d of sides) {
    if(heavy) mask(torso,d*.235,1.29,.38,lamp,d*-.23);
    const z=heavy?.42:.268;
    for(let j=0;j<5;j++) {
      const y=.98-j*.146;
      block(torso,j===0?rust:heavy?iron:bone,[d*breadth*(.47-.037*j),y,z-.026*j],
        [breadth*(.89-j*.08),heavy?.114:.067,.09]).rotation.z=d*.32;
    }
    const arm=group(torso,"Arm "+d,[d*breadth,.97,0]);
    const swing=stride*d;
    const elbow=[d*(heavy?.32:.24),-.61,-.1-.35*swing];
    const wrist=[d*(heavy?.39:.35),-1.4+.23*swing,.24-.65*swing];
    oval(arm,heavy?rust:iron,[0,0,0],heavy?[.39,.38,.39]:[.16,.2,.2]);
    if(heavy) {
      for(let j=0;j<3;j++) {
        block(arm,iron,[d*.055,j*.12,.08],[.75-j*.09,.17,.76-j*.1]).rotation.z=-d*.17;
        block(arm,lamp,[d*(j-1)*.132,.01,.47],[.062,.118,.03],true).rotation.z=.3;
      }
    }
    rod(arm,black,[0,0,0],elbow,heavy?.264:.115,heavy?.18:.066);
    oval(arm,rust,elbow,[.13,.13,.13]);
    rod(arm,iron,elbow,wrist,heavy?.214:.11,heavy?.332:.065);
    const hand=group(arm,"Claw "+d,wrist);
    oval(hand,black,[0,0,0],heavy?[.34,.32,.3]:[.112,.17,.1]);
    for(let j=-1;j<=2;j++){
      const x=(j-.5)*(heavy?.137:.054);
      rod(hand,bone,[x,-.05,heavy?.235:.055],[x*1.56,-.38,.145],heavy?.065:.031,.016);
      rod(hand,bone,[x*1.56,-.38,.145],[x*1.22,-.49,.22],.026,.001);
    }
    const leg=group(root,"Leg "+d,[d*(heavy?.34:.166),hip,0]);
    const knee=[d*.106,-.61,.27+.34*swing];
    const ankle=[d*(.12+.125*swing),-hip+.13+.34*Math.max(0,d*Math.cos(phase)),.57*swing];
    rod(leg,black,[0,0,0],knee,heavy?.266:.16,heavy?.19:.09);
    rod(leg,iron,knee,ankle,heavy?.19:.102,heavy?.123:.056);
    oval(leg,heavy?rust:iron,knee,heavy?[.212,.21,.21]:[.107,.119,.12]);
    oval(leg,black,[ankle[0],ankle[1],ankle[2]+.113],[heavy?.23:.12,.136,.265]);
  }
  oval(torso,black,[0,.73,heavy?.49:.34],[.127,.164,.075]);
  oval(torso,lamp,[0,.73,heavy?.555:.409],[.061,.105,.028],true);
  return root;
}

export async function render(type) {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1.8,1.8,1.8,-1.8,.01,30);
  const center = type==="crawler" ? 1.25 : 1.62;
  camera.position.set(0,center+1.56,10);
  camera.lookAt(0,center,0);
  const renderer = new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(512,512);
  scene.add(new T.HemisphereLight(0xd7ecff,0x786352,1.37));
  for(const [x,y,z,color,i] of [[-4,6,4,0xffe6cc,2.4],[3,3,-3,0x65dfff,5],[-4,1,-2,0xff8054,3]]) {
    const l=new T.DirectionalLight(color,i);
    l.position.set(x,y,z);
    scene.add(l);
  }
  const sheet=document.createElement("canvas");
  sheet.width=1536;
  sheet.height=768;
  const ctx=sheet.getContext("2d");
  ctx.imageSmoothingQuality="high";
  let model;
  for(let i=0;i<8;i++) {
    const root=creature(type,i*Math.PI/4);
    scene.add(root);
    renderer.render(scene,camera);
    ctx.drawImage(renderer.domElement,i%4*384,Math.floor(i/4)*384,384,384);
    if(!i) {
      const glb=await new GLTFExporter().parseAsync(root,{binary:true});
      model=await new Promise(resolve=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.readAsDataURL(new Blob([glb]));
      });
    }
    scene.remove(root);
    root.traverse(o=>{if(o.geometry?.type==="CylinderGeometry")o.geometry.dispose()});
  }
  renderer.dispose();
  return {model,image:sheet.toDataURL()};
}
