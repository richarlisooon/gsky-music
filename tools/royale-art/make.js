import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const pi=Math.PI,sin=Math.sin,cos=Math.cos;
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
const scene=new T.Scene();
const geo=new Map(),paint=new Map();
let root;
function group(p,x=0,y=0,z=0){
 const o=new T.Group();p.add(o);o.position.set(x,y,z);return o;
}
function mesh(p,k,make,col,x,y,z){
 if(!geo.has(k))geo.set(k,make());
 if(!paint.has(col))paint.set(col,new T.MeshPhongMaterial({color:col,shininess:30,specular:0x282134,flatShading:false}));
 const o=new T.Mesh(geo.get(k),paint.get(col));o.position.set(x,y,z);p.add(o);o.castShadow=o.receiveShadow=true;return o;
}
const box=(p,c,x,y,z,w,h,d,r=.055)=>mesh(p,[w,h,d,r].join(),()=>new RoundedBoxGeometry(w,h,d,1,r),c,x,y,z);
function ball(p,c,x,y,z,w,h=w,d=w){
 const o=mesh(p,'ball',()=>new T.SphereGeometry(1,24,16),c,x,y,z);o.scale.set(w,h,d);return o;
}
function tube(p,c,x,y,z,a,b,h,n=24){
 return mesh(p,'t'+[a,b,h,n].join(),()=>new T.CylinderGeometry(a,b,h,n),c,x,y,z);
}
function ring(p,c,x,y,z,r,d){
 return mesh(p,'r'+[r,d].join(),()=>new T.TorusGeometry(r,d,8,32),c,x,y,z);
}
function gem(p,c,x,y,z,s){
 const o=mesh(p,'gem',()=>new T.OctahedronGeometry(1),c,x,y,z);o.scale.set(s,s*1.35,s);return o;
}
function light(width,angle){
 scene.clear();root=group(scene);
 const sun=new T.DirectionalLight(0xffead1,2.1);
 sun.position.set(-5,9,6).multiplyScalar(width);
 sun.castShadow=true;sun.shadow.mapSize.set(width>10?2048:512,width>10?2048:512);
 const r=width*.84;
 Object.assign(sun.shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:0.01,far:width*20});
 sun.shadow.bias=-.00015;sun.shadow.normalBias=width*.001;
 const rim=new T.DirectionalLight(0x9deaff,2.6);rim.position.set(3,3,-4);
 scene.add(sun,rim,new T.HemisphereLight(0xf6f5ff,0xa295e0,1.42));
 const cam=new T.OrthographicCamera(-width/2,width/2,width/2,-width/2,.01,20*width);
 cam.position.set(0,sin(angle)*width*3,cos(angle)*width*3);cam.lookAt(0,0,0);
 return cam;
}
const gold='#f5ae3d',lemon='#ffe495',iron='#7885a1',milk='#dceaff',deep='#161535',black='#08091b',leather='#663124',copper='#b8582c',white='#ffffff';
let team,trim,shade;
function palette(red){
 team=red?'#ef2547':'#087bff';trim=red?'#ff7850':'#14efff';shade=red?'#841042':'#152b94';
}
function figure(type,phase,hit){
 const bow=type===1,big=type===3;
 const body=group(root,0,-.02+Math.abs(phase)*.07,0);
 body.rotation.x=hit*.18;
 for(const s of [-1,1]){
  const foot=group(body,s*.235,-.61,phase*s*.22);
  box(foot,leather,0,-.17,.03,.35,.37,.45);
  box(foot,big?gold:iron,0,-.31,.1,.41,.19,.56);
  tube(foot,gold,0,-.11,0,.215,.21,.08);
 }
 const cape=group(body,0,-.18,-.34);
 cape.rotation.x=.32+phase*.14;
 tube(cape,team,0,-.18,0,.35,.61,.8,8).scale.z=.45;
 tube(cape,gold,0,-.56,0,.605,.61,.055,8).scale.z=.45;
 ball(body,big?leather:team,0,-.21,0,.54,.56,.4);
 tube(body,deep,0,-.52,0,.51,.49,.15).scale.z=.8;
 box(body,gold,0,-.51,.39,.2,.17,.08);
 ball(body,big?gold:milk,0,-.14,.21,.47,.35,.23);
 gem(body,shade,0,-.19,.45,.16);gem(body,trim,0,-.19,.5,.1);
 const head=group(body,0,.48,0);
 head.rotation.y=.12+phase*.09;
 if(bow){
  ball(head,shade,0,.03,-.05,.64,.65,.59);
  ball(head,team,0,.085,0,.61,.61,.58);
  ball(head,deep,0,0,.32,.54,.51,.32);
  ball(head,'#e99861',0,-.03,.39,.48,.43,.29);
  for(const s of [-1,1]){
   ball(head,'#59252d',s*.4,.04,.48,.11,.39,.11).rotation.z=s*.16;
   ball(head,black,s*.19,.01,.66,.067,.11,.04);
   ball(head,white,s*.18,.05,.704,.024);
   box(head,leather,s*.19,.15,.65,.19,.043,.05).rotation.z=s*.26;
   ball(head,team,s*.49,-.13,.22,.13,.43,.28);
  }
  ball(head,team,0,-.27,.55,.44,.2,.21);
  box(head,gold,0,.36,.53,.73,.067,.15);
  gem(head,trim,0,.37,.62,.135);
  for(let i=0;i<3;i++) ball(head,copper,-.38-i*.065,.42+i*.14,-.2-i*.09,.22-i*.04,.17,.18);
 } else if(big){
  ball(head,'#cd693e',0,0,.04,.58,.55,.51);
  ball(head,'#8e2921',0,-.26,.3,.57,.41,.38);
  for(let i=-2;i<=2;i++)tube(head,'#ed5c1f',i*.16,-.4+Math.abs(i)*.055,.565,.132,0,.5,7);
  for(const s of [-1,1]){
   ball(head,white,s*.194,.04,.49,.13,.09,.07);
   ball(head,black,s*.175,.04,.55,.05,.065,.028);
   box(head,leather,s*.2,.14,.56,.34,.08,.08).rotation.z=s*.28;
   ball(head,'#ff8530',s*.18,-.18,.66,.24,.093,.09).rotation.z=-s*.32;
   const horn=group(head,s*.5,.34,0);
   horn.rotation.z=-s*.89;tube(horn,lemon,0,.17,0,.14,.2,.38);
   tube(horn,lemon,-s*.09,.45,0,0,.15,.38).rotation.z=s*.62;
  }
  ball(head,'#f49359',0,-.055,.62,.15,.13,.145);
  ball(head,team,0,.33,0,.61,.41,.55);
  tube(head,gold,0,.256,0,.62,.61,.135).scale.z=.94;
  gem(head,trim,0,.27,.59,.16);
 } else {
  ball(head,iron,0,0,0,.62,.61,.59);
  ball(head,milk,0,.13,0,.615,.54,.586);
  ball(head,black,0,-.014,.235,.565,.325,.425);
  for(const s of [-1,1]){
   ball(head,trim,s*.223,.048,.629,.12,.045,.02).rotation.z=s*.26;
   box(head,iron,s*.32,-.24,.43,.385,.34,.26).rotation.y=s*.52;
   for(let j=0;j<3;j++)box(head,deep,s*(.17+.083*j),-.236,.672-.047*j,.037,.167,.043);
   ball(head,gold,s*.565,.04,.07,.104,.167,.17);
  }
  tube(head,team,0,.241,0,.633,.648,.145);
  tube(head,gold,0,.18,0,.655,.655,.051);
  box(head,gold,0,.04,.653,.103,.51,.105);
  gem(head,trim,0,.24,.71,.12);
  for(let j=0;j<7;j++)ball(head,j<4?team:shade,0,.62+sin(j*.51)*.265,.22-j*.16,.115,.213,.19);
 }
 for(const s of [-1,1]){
  const arm=group(body,s*(big?.67:.51),-.09,0);
  arm.rotation.x=phase*.28*s+(big?hit*1.1:0);
  ball(arm,big?iron:gold,0,.05,0,big?.34:.24,.23,.3);
  ball(arm,team,0,.111,0,big?.32:.227,.2,.276);
  if(big){
   box(arm,deep,s*.06,-.25,.25,.59,.58,.69,.14);
   box(arm,gold,s*.06,-.19,.34,.6,.51,.62,.12);
   for(let j=-1;j<2;j++)box(arm,copper,s*.06+j*.173,-.22,.65,.154,.32,.11);
   gem(arm,trim,s*.06,.047,.39,.127);
  } else ball(arm,leather,0,-.25,.32,.18);
 }
 if(big)return;
 if(bow){
  const arc=group(body,.62,-.09,.54+hit*.17);
  arc.rotation.z=-.31;
  for(let j=-6;j<=6;j++){
   const a=j*.2;box(arc,j%3===0?lemon:copper,-.56+.72*cos(a),.8*sin(a),0,.085,.2,.097).rotation.z=a;
  }
  box(arc,white,-.32,0,0,.019,1.58,.018);
  tube(arc,gold,0,0,.03,.027,.027,1.08).rotation.z=pi/2;
  gem(arc,milk,.55,0,.03,.135).rotation.z=pi/2;
 }else{
  const sword=group(body,.62,-.34,.44);
  sword.rotation.z=-.26-hit*.57;sword.rotation.x=hit*1.03;
  box(sword,gold,0,.16,0,.54,.105,.15);
  gem(sword,trim,0,.155,.09,.089);
  tube(sword,milk,0,.69,0,.111,.166,1.01,4);
  tube(sword,milk,0,1.305,0,0,.111,.225,4);
  const shield=group(body,-.54,-.22,.56);shield.rotation.y=-.32;
  for(const [z,r,c] of [[0,.492,gold],[.05,.42,shade],[.09,.355,team]]){
   tube(shield,c,0,0,z,r,r,.1,8).rotation.x=pi/2;
  }
  gem(shield,gold,0,0,.16,.23);gem(shield,trim,0,0,.25,.123);
 }
}

function building(type,hit){
 if(type===2){
  box(root,leather,0,-.55,0,1.53,.39,1.28);
  for(const s of [-1,1]){
   const w=group(root,s*.77,-.44,0);w.rotation.z=pi/2;
   tube(w,deep,0,0,0,.53,.53,.39,12);
   tube(w,copper,0,0,0,.55,.55,.196,12);
   tube(w,gold,0,-s*.205,0,.415,.415,.04,12);
   tube(w,team,0,-s*.25,0,.29,.29,.12,8);
   ball(w,iron,0,-s*.29,0,.166);
  }
  const gun=group(root,0,.04,-hit*.24);gun.rotation.x=1.09-hit*.26;
  ball(gun,iron,0,-.49,0,.63);
  tube(gun,deep,0,.18,0,.464,.604,1.34);
  for(const [y,r,c] of [[-.36,.638,gold],[0,.59,team],[.55,.53,iron],[.79,.596,gold],[.91,.558,iron],[.99,.445,black]]){
   tube(gun,c,0,y,0,r,r,.14);
  }
  tube(gun,hit>.3?lemon:shade,0,1.064,0,.311,.311,.018);
  tube(gun,hit>.3?white:trim,0,1.079,0,.157,.157,.018);return;
 }
 const royal=type===5;
 for(const [y,r,h,c] of [[-.95,1.14,.28,deep],[-.81,1.1,.17,gold],[-.64,1,.28,iron],[-.2,.89,.86,milk],[.21,1,.145,team],[.35,1.08,.16,gold],[.47,1.07,.15,deep]]){
  tube(root,c,0,y,0,r,r,h,8).rotation.y=pi/8;
 }
 for(let i=0;i<8;i++){
  const g=group(root);g.rotation.y=i*pi/4;
  box(g,shade,0,-.25,.84,.293,.59,.056);
  box(g,trim,0,-.227,.88,.107,.36,.025);
  box(g,iron,.32,-.24,.8,.125,.81,.14);
  box(g,team,0,.61,.848,.48,.33,.32);
  box(g,royal?gold:milk,0,.795,.846,.51,.096,.337);
  if(royal)gem(g,lemon,0,.973,.83,.15);
  if(i%2===1){
   tube(g,iron,0,-.32,1,.16,.276,1.22,8);
   tube(g,team,0,.336,1,.01,.28,.46,8);
   ball(g,gold,0,.58,1,.081);
  }
 }
 if(royal){
  tube(root,team,0,.71,0,.45,.63,.54,8);
  tube(root,gold,0,1.01,0,.61,.45,.26,8);
  gem(root,trim,0,1.29,0,.34);
  gem(root,white,0,1.36,.19,.157);
 }else{
  tube(root,iron,0,.8,0,.41,.42,.71,8);
  tube(root,team,0,1.24,0,.02,.71,.754,8);
  ball(root,lemon,0,1.66,0,.101);
  box(root,gold,0,1.65,0,.062,.64,.062);
  box(root,team,.295,1.857,0,.565,.266,.055);
 }
}
function canvas(w,h){
 const el=document.createElement('canvas');el.width=w;el.height=h;return el;
}
async function atlas(){
 const size=160, sheet=canvas(size*12,size*12), c=sheet.getContext('2d');
 renderer.setSize(size,size);
 for(let row=0;row<12;row++){
  const type=row%6;palette(row>=6);
  const cam=light([3.38,3.21,3.42,3.53,4.14,4.01][type],type>=4?.54:.315);
  for(let f=0;f<(type>=4?1:12);f++){
   if(type===2&&f>0&&f<8)continue;
   root.clear();
   const walk=f<8?sin(f*pi/4):0,hit=f<8?0:[.45,1,.66,.23][f-8];
   root.rotation.y=type>=4?-.24:type===2?.55:.33+walk*.085;
   root.position.y=type===4?-.28:type===5?-.14:type===2?0:-.13;
   if(type===2||type>=4)building(type,hit);else figure(type,walk,hit);
   renderer.render(scene,cam);
   c.drawImage(renderer.domElement,f*size,row*size);
  }
  await new Promise(r=>setTimeout(r,0));
 }
 return sheet.toDataURL('image/webp',.94);
}
window.atlas=atlas;

async function arena(){
 const tilt=1.026, z=y=>(y-250)/sin(tilt),camera=light(500,tilt);
 camera.left=-200;camera.right=200;camera.updateProjectionMatrix();renderer.setSize(1200,1500);
 let seed=9421;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 function place(x,y){
  return group(root,x-200,0,z(y));
 }
 const lake=place(200,250);
 box(lake,'#164b79',0,-16,0,490,7,210);
 for(let i=0;i<620;i++){
  const g=place(rnd()*410,200+rnd()*99);
  box(g,['#285497','#207daa','#123673','#428fc0'][i%4],0,-12.34,0,1+rnd()*17,.19,.3+rnd()*1.7);
 }
 for(let i=0;i<52;i++){
  ball(place(400*rnd(),228+rnd()*52),'#a2f6ff',0,-11,0,1.15,.42,.67);
 }
 for(let side=0;side<2;side++){
  palette(!side);
  const pos=(x,dist)=>place(x,side?250+dist:250-dist);
  const base=pos(200,153);
  box(base,'#1d1b3d',0,-10,0,445,16,302,1);
  for(let i=0;i<=17;i++){
   const g=pos(i*24-4,29);
   box(g,'#575076',0,-8,0,23,15,12,1.8);
   box(g,'#9991ab',0,-1,0,23.5,4,13,1.4);
  }
  for(let j=0;j<12;j++)for(let i=0;i<18;i++){
   const x=(i-1)*25+12.5;
   const lane=Math.abs(Math.abs(x-200)-100)<27;
   let col=side?['#406282','#436789','#426485']:['#765076','#714d71','#795576'];
   if(lane)col=side?['#557da0','#577fa3']:['#895d7d','#915e7e'];
   const g=pos(x,41+j*25);
   box(g,col[Math.floor(rnd()*col.length)],0,-1,0,25.02,3,29.3,.51);
   if(rnd()<.16){
    box(g,side?'#6c8caa':'#966688',0,.52,0,4,.1,4).rotation.y=pi/4;
   }
  }
  for(const x of [99,301]){
   for(const dx of [-28,28]){
    const g=pos(x+dx,75);
    box(g,side?'#84b4c8':'#c28692',0,.56,0,.8,.2,104);
    for(const dy of [39,63,87])box(pos(x+dx,dy),gold,0,.69,0,3,.3,3).rotation.y=pi/4;
   }
  }
  for(const [x,d,r] of [[99,132,34],[301,132,34],[200,186,38]]){
   const g=pos(x,d);
   for(const [h,s,col] of [[1,1.06,shade],[1.6,1,gold],[2.1,.96,'#393c68'],[2.4,.84,team],[2.7,.805,'#313657']]){
    tube(g,col,0,h,0,r*s,r*s,.58,16);
   }
   for(let i=0;i<8;i++){
    const a=pi*i/4;
    gem(g,trim,cos(a)*r*.93,3,sin(a)*r*.93,2.4);
   }
  }
  for(let i=0;i<9;i++){
   ring(pos(200,121),'#9584a4',0,.61,0,40+i%2*4,.31).rotation.x=pi/2;
   if(i<8)box(pos(200+42*cos(i*pi/4),121+36*sin(i*pi/4)),gold,0,.68,0,3,.22,3).rotation.y=pi/4;
  }
  for(const edge of [0,400]){
   const sign=edge?-1:1;
   for(let i=0;i<20;i++){
    const dist=i*13+31, x=edge+sign*(rnd()*17-3);
    const g=pos(x,dist);
    tube(g,i%2?'#38385c':'#242744',0,1,0,11+rnd()*9,20,8+rnd()*12,6);
    if(i%4===0){
     for(let j=0;j<3;j++){
      const crystal=group(g,sign*(6+j*5),9,rnd()*12-6);
      crystal.rotation.z=sign*(.39-j*.4);
      const h=12+19*rnd();
      tube(crystal,j===1?trim:team,0,h/2,0,4,5,h,5);
      tube(crystal,j===1?white:trim,0,h+4,0,0,4,8,5);
     }
    }else{
     for(let j=0;j<3;j++)tube(g,['#122343','#18416a','#287590'][j],0,15+j*6,0,0,14-j*2.7,21,7).rotation.y=j*.6;
    }
   }
  }
  for(const x of [41,359]){
   const g=pos(x,152);
   tube(g,copper,0,17,0,1.5,2,34);gem(g,lemon,0,36,0,4);
   box(g,gold,0,30,0,23,2,2);
   box(g,team,0,18,1,18,22,1);
   box(g,lemon,0,19,2,9,9,1).rotation.z=pi/4;
   box(g,trim,0,19,3,6,6,1).rotation.z=pi/4;
  }
 }
 for(const x of [99,301]){
  const g=place(x,250);
  box(g,leather,0,-1,0,55,5,85);
  for(let j=-5;j<=5;j++){
   box(g,j%2?'#c88044':'#e09851',0,2,7.6*j,54,3,7.52,.62);
   for(const dx of [-21,21])tube(g,iron,dx,3.8,7.6*j,1.22,1.3,1,8);
  }
  for(const dx of [-28,28]){
   box(g,copper,dx,6,0,4,5,86,.74);
   box(g,gold,dx,9,0,3,1,86);
   for(const dz of [-39,0,39]){
    tube(g,leather,dx,4,dz,4,5,17,8);
    tube(g,gold,dx,12,dz,5,5,3,8);
    gem(g,dz<0?'#ff6461':dz>0?'#23ffff':lemon,dx,16,dz,3.9);
   }
  }
 }
 renderer.render(scene,camera);
 const out=canvas(1200,1500),c=out.getContext('2d');c.drawImage(renderer.domElement,0,0);
 const shadeEdge=c.createRadialGradient(600,730,235,600,730,940);
 shadeEdge.addColorStop(0,'#09042230');shadeEdge.addColorStop(.65,'#100d274d');shadeEdge.addColorStop(1,'#0a0528bc');
 c.fillStyle=shadeEdge;c.fillRect(0,0,1200,1500);
 return out.toDataURL('image/webp',.925);
}
window.arena=arena;
