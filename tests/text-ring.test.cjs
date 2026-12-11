const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Ring, typeset} = require('../softbody.js');

test('glyph placement follows measured widths, including narrow letters', () => {
  const layout = typeset('wiwi', c => c === 'w' ? 20 : 4, 10, 26);
  assert.ok(layout[0].scale < 1);
  const widthW = layout[0].angle - 26 * .75 / 20;
  assert.ok(Number.isFinite(widthW));
  const a = typeset('wii', c => c === 'w' ? 20 : 4, 50, 26);
  assert.ok(a[1].angle - a[0].angle > a[2].angle - a[1].angle);
  assert.ok(a.at(-1).angle < Math.PI * 2);
});

test('free holding does not charge or pop; sustained wall pressure does', () => {
  const ring = new Ring(1200, 800, 180);
  ring.drag = {x:600,y:400,offsetX:0,offsetY:0,vx:0,vy:0};
  for(let i=0;i<120;i++) ring.step(16.667);
  assert.equal(ring.pop,false);assert.equal(ring.charge,0);
  ring.drag.x = 101;
  for(let i=0;i<53;i++) ring.step(16.667);
  assert.equal(ring.pop,false);
  for(let i=0;i<2;i++) ring.step(16.667);
  assert.equal(ring.pop,true);
});

test('relieving wall pressure resets the pop timer', () => {
  const ring = new Ring(1200,800,180);
  ring.drag={x:101,y:400,offsetX:0,offsetY:0,vx:0,vy:0};
  for(let i=0;i<45;i++)ring.step(16.667);
  ring.drag.x=600;ring.step(16.667);assert.equal(ring.charge,0);
  ring.drag.x=101;for(let i=0;i<45;i++)ring.step(16.667);
  assert.equal(ring.pop,false);
});

test('gravity and floor restitution include the reference per-frame damping', () => {
  const ring=new Ring(1200,800,180);ring.y=600;ring.vy=.8;
  const before=ring.vy;ring.step(16.667);assert.ok(ring.vy<0);
  assert.ok(Math.abs(ring.vy+(before+.00065*16.667)*.94*.99)<.0001);
});

test('impact waves settle without changing average radius or separating letters', () => {
  const ring=new Ring(1200,800,180);ring.impulse(Math.PI/2,2);
  for(let i=0;i<1000;i++)ring.step(16.667,[],false);
  assert.ok([...ring.displacement].every(Number.isFinite));
  assert.ok(Math.max(...ring.displacement.map(Math.abs))<.001);
  const p=ring.point(0),q=ring.point(Math.PI*2);
  assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<.001);
});

test('objects reflect an approaching circle', () => {
  const ring=new Ring(1200,800,100);ring.x=600;ring.y=190;ring.vy=.5;
  ring.step(16.667,[{x:400,y:300,w:400,h:200}]);
  assert.ok(ring.vy<0);assert.ok(ring.y<=187.001);
});

test('switching to a different wall starts a fresh pressure hold', () => {
  const ring=new Ring(1200,800,180);
  ring.drag={x:101,y:400,offsetX:0,offsetY:0,vx:0,vy:0};
  for(let i=0;i<45;i++)ring.step(16.667);
  ring.drag.x=1099;
  for(let i=0;i<20;i++)ring.step(16.667);
  assert.equal(ring.pop,false);
  assert.ok(ring.charge<350);
});

test('30fps and 60fps simulate the same elapsed falling time', () => {
  const a=new Ring(1200,3000,100),b=new Ring(1200,3000,100);
  for(let i=0;i<60;i++)a.step(1000/60);
  for(let i=0;i<30;i++)b.step(1000/30);
  assert.ok(Math.abs(a.y-b.y)<3, `fall differs by ${Math.abs(a.y-b.y)}px`);
});

test('release retains the latest throw even before another animation frame', () => {
  const ring=new Ring(1200,800,180);
  ring.drag={x:600,y:400,offsetX:0,offsetY:0,vx:1.2,vy:-.8,time:1000};
  ring.release(1030,false);
  assert.equal(ring.vx,1.2);assert.equal(ring.vy,-.8);assert.equal(ring.drag,null);
});

test('holding a resting ring in empty space leaves its contour circular', () => {
  const ring=new Ring(1200,800,180);
  ring.drag={x:600,y:400,offsetX:0,offsetY:0,vx:0,vy:0};
  for(let i=0;i<120;i++)ring.step(16.667);
  for(let i=0;i<64;i++){
    const p=ring.point(i/64*Math.PI*2);
    assert.ok(Math.abs(Math.hypot(p.x-ring.x,p.y-ring.y)-180)<.01);
  }
});

test('the hero keeps the interactive collage before the introduction and projects', () => {
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const board=html.indexOf('id="moodboard"'), intro=html.indexOf('<h1'), projects=html.indexOf('id="projects"');
  assert.ok(board>0 && board<intro && intro<projects);
  const collage=html.slice(board,intro);
  assert.equal(collage.match(/class="collage-item"/g).length,29);
  assert.deepEqual([...collage.matchAll(/<a [^>]*href="([^"]+)"/g)].map(m=>m[1]).sort(), [
    'https://discord.com/users/321668335311781889',
    'https://github.com/NicoM701',
    'https://nicov99.vercel.app/'
  ]);
  assert.doesNotMatch(html, /id="ball-hit-target"|softbody\.js|id="references"/);
});

test('slow rendering still advances a full second of physics', () => {
  const a=new Ring(1200,3000,100),b=new Ring(1200,3000,100);
  for(let i=0;i<60;i++)a.step(1000/60);
  for(let i=0;i<5;i++)b.step(200);
  assert.ok(Math.abs(a.y-b.y)<3);
});

test('corner pressure preserves area and never folds the contour', () => {
  const ring=new Ring(1200,800,180);
  ring.drag={x:-40,y:840,offsetX:0,offsetY:0,vx:0,vy:0};
  for(let i=0;i<40;i++)ring.step(16.667);
  const points=Array.from({length:128},(_,i)=>ring.point(i/128*Math.PI*2));
  let area=0;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%128],c=points[(i+2)%128];
    assert.ok((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)>=-.001,'corner contour folded');
    assert.ok(Math.hypot(b.x-a.x,b.y-a.y)>.5,'corner contour collapsed');
    area+=a.x*b.y-b.x*a.y;
  }
  const ratio=Math.abs(area)/2/(Math.PI*180*180);
  assert.ok(ratio>.94&&ratio<1.06,`area ratio ${ratio}`);
});

test('refresh and motionless release from the spawn position have identical physics', () => {
  for(const [width,height,radius,dt] of [[1200,800,180,1000/60],[1440,900,210,1000/30],[390,844,118,1000/60]]){
    const fresh=new Ring(width,height,radius),released=new Ring(width,height,radius);
    released.drag={x:fresh.x,y:fresh.y,offsetX:0,offsetY:0,vx:0,vy:0,time:1000};
    released.step(dt,[],false);released.release(1020,false);
    for(let i=0;i<Math.ceil(8000/dt);i++){
      fresh.step(dt);released.step(dt);
      for(const key of ['x','y','vx','vy','rotation'])assert.ok(Math.abs(fresh[key]-released[key])<1e-8,`${key} differs at frame ${i}`);
      assert.deepEqual(fresh.displacement,released.displacement);
    }
  }
});

test('random theme selection never repeats the current color', () => {
  const {nextTheme}=require('../softbody.js');
  for(let current=0;current<8;current++)for(const random of [0,.15,.4,.75,.99999])assert.notEqual(nextTheme(current,8,()=>random),current);
  assert.ok(new Set([.1,.3,.6,.9].map(n=>nextTheme(0,8,()=>n))).size>2);
});

test('corner text follows arc length without collapsing onto one wall point', () => {
  const {sampleContour,contourPose}=require('../softbody.js');
  const ring=new Ring(1200,800,180);ring.drag={x:-40,y:840,offsetX:0,offsetY:0,vx:0,vy:0};
  for(let i=0;i<40;i++)ring.step(16.667);
  const path=sampleContour(a=>ring.point(a));
  const points=Array.from({length:100},(_,i)=>contourPose(path,i/100));
  for(let i=0;i<100;i++){
    const p=points[i],q=points[(i+1)%100];
    assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>path.total/100*.9);
    assert.ok(Number.isFinite(p.rotation));
  }
});

test('wall pressure makes a local flat contact instead of a whole-ring squircle', () => {
  const ring=new Ring(1200,800,180);ring.drag={x:100,y:400,offsetX:0,offsetY:0,vx:0,vy:0};
  for(let i=0;i<35;i++)ring.step(16.667);
  const points=Array.from({length:256},(_,i)=>ring.point(i/256*Math.PI*2));
  const contact=points.filter(p=>p.x<16.6);
  assert.ok(contact.length>12,'no extended wall contact');
  assert.ok(Math.max(...contact.map(p=>p.y))-Math.min(...contact.map(p=>p.y))>120,'contact is too small');
  assert.ok(points.every(p=>p.x>=15.99),'letters cross the wall');
});

test('visible wall compression releases spring energy away from every wall', () => {
  for(const [x,y,nx,ny] of [[90,400,1,0],[1110,400,-1,0],[600,90,0,1],[600,710,0,-1]]){
    const ring=new Ring(1200,800,180);
    ring.drag={x,y,offsetX:0,offsetY:0,vx:-nx*.8,vy:-ny*.8,time:1000};
    for(let i=0;i<30;i++)ring.step(1000/60);
    ring.release(1020,false);
    const away=ring.vx*nx+ring.vy*ny;
    assert.ok(away>.25,`compressed ring did not spring away: ${away}`);
    ring.step(1000/60);
    assert.ok(ring.vx*nx+ring.vy*ny>.24);
  }
});

test('deeper compression stores more energy and corners do not double the kick', () => {
  const launch=(x,y,cancelled=false)=>{
    const ring=new Ring(1200,800,180);
    ring.drag={x,y,offsetX:0,offsetY:0,vx:0,vy:0,time:1000};
    for(let i=0;i<30;i++)ring.step(1000/60);
    ring.release(1020,cancelled);return ring;
  };
  const light=launch(160,400),deep=launch(40,400),corner=launch(40,760),cancel=launch(40,400,true);
  assert.ok(deep.vx>light.vx*2);
  assert.ok(corner.vx>0&&corner.vy<0);
  assert.ok(Math.hypot(corner.vx,corner.vy)<=deep.vx*1.42);
  assert.equal(cancel.vx,0);assert.equal(cancel.vy,0);
});

test('the fall settles without a tail of tiny bounces or color-triggering impacts', () => {
  const ring=new Ring(1200,800,180),impacts=[];
  ring.onImpact=velocity=>impacts.push(Math.abs(velocity));
  for(let i=0;i<1200;i++)ring.step(1000/60);
  assert.ok(impacts.length>1&&impacts.length<=7,`too many impacts: ${impacts.length}`);
  assert.ok(impacts.every(v=>v>=.04),'resting contacts still trigger effects');
  for(let i=0;i<120;i++){
    ring.step(1000/60);
    assert.equal(ring.vy,0,'resting ring keeps hopping');
  }
});

test('free movement loses energy continuously instead of cutting off the last bounce', () => {
  const ring=new Ring(1200,3000,180);ring.y=1000;ring.vx=.4;ring.vy=-.2;
  ring.step(1000/60);
  assert.ok(Math.abs(ring.vx-.4*.99)<1e-9);
  assert.ok(Math.abs(ring.vy-(-.2+.00065*1000/60)*.99)<1e-9);
  ring.y=ring.height-ring.radius-13;ring.vy=.1;
  ring.step(1000/60);assert.ok(ring.vy<-.035,'small visible rebound was cut off');
});

test('quick contacts on separate edges each notify audio and theme once', () => {
  const ring=new Ring(1200,800,180);let sound=0,color=0;
  ring.onCollision=()=>sound++;ring.onImpact=()=>color++;
  ring.drag={x:100,y:400,offsetX:0,offsetY:0,vx:-1,vy:0,time:1000};
  ring.step(1000/60);assert.equal(sound,1);assert.equal(color,1);
  ring.drag.y=100;ring.drag.vy=-1;ring.step(1000/60);
  assert.equal(sound,2);assert.equal(color,2);
  ring.step(1000/60);assert.equal(sound,2,'holding contact repeatedly triggers sounds');
  ring.drag.x=600;ring.step(1000/60);ring.drag.x=100;ring.step(1000/60);
  assert.equal(sound,3);assert.equal(color,3);
});

test('a shallow corner squeeze nudges while a deep squeeze launches away', () => {
  const launch=depth=>{
    const ring=new Ring(1200,800,180),bound=ring.radius+13;
    ring.drag={x:bound-depth,y:800-bound+depth,offsetX:0,offsetY:0,vx:0,vy:0,time:1000};
    for(let i=0;i<30;i++)ring.step(1000/60);
    ring.release(1020,false);return ring;
  };
  const shallow=launch(20),deep=launch(100);
  assert.ok(shallow.vx<deep.vx*.02);
  assert.ok(deep.vx>1&&deep.vy<-.5);
  assert.ok(Math.abs(deep.vx)>Math.abs(deep.vy),'corner launch ignores available travel distance');
});

test('fall feels heavier and throws retain momentum until a wall impact', () => {
  const ring=new Ring(1280,800,187.159375),times=[];let time=0;
  ring.onCollision=()=>times.push(time);
  for(let i=0;i<120;i++){time+=1000/60;ring.step(1000/60);}
  assert.ok(times[0]>1000&&times[0]<1600,`slow initial fall: ${times[0]}`);
  const thrown=new Ring(1200,800,180);thrown.x=400;thrown.y=400;thrown.vx=1.5;
  for(let i=0;i<12;i++)thrown.step(1000/60);
  assert.ok(thrown.vx>1.3,'air drag drains the throw before impact');
  thrown.x=1008;thrown.step(1000/60);
  assert.ok(thrown.vx< -1.2,'wall rebound lost too much momentum');
});

test('resting ring keeps a slow idle rotation without generating impacts', () => {
  const ring=new Ring(1200,800,180);ring.y=607;ring.vy=.02;
  const before=ring.rotation;ring.step(1000/60);
  const first=ring.rotation-before;assert.ok(first>0);
  const next=ring.rotation;ring.step(1000/60);
  assert.ok(ring.rotation-next>0&&ring.rotation-next<first);
  for(let i=0;i<180;i++)ring.step(1000/60);
  assert.ok(Math.abs(ring.spinRate-Math.PI*2/360000)<1e-6);
  let impacts=0;ring.onCollision=()=>impacts++;
  const angle=ring.rotation;
  for(let i=0;i<120;i++)ring.step(1000/60);
  assert.ok(ring.rotation>angle+.02);assert.equal(impacts,0);assert.equal(ring.vy,0);
});

test('portfolio text uses German for German locales and English otherwise', () => {
  const vm=require('node:vm'),source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../portfolio-config.js'),'utf8');
  for(const language of ['de','de-DE','de-AT','en-US','fr-FR','']){
    const context={window:{},navigator:{language}};
    vm.runInNewContext(source,context);
    assert.ok(context.window.PORTFOLIO.text.startsWith(language.startsWith('de')?'Hi, das ist':'Hi, this is NicoM701'));
    assert.ok(!context.window.PORTFOLIO.text.includes('finale text'));
  }
});

test('bounce sound is a short bass tone with a hard low peak and silent edges', () => {
  const {bounceSound}=require('../softbody.js');
  for(const velocity of [.23,.7,3,100]){
    const envelope=[],frequencies=[],param=events=>({setValueAtTime:(v,t)=>events.push([v,t]),linearRampToValueAtTime:(v,t)=>events.push([v,t]),exponentialRampToValueAtTime:(v,t)=>events.push([v,t])});
    let stopped;
    const oscillator={frequency:param(frequencies),connect(){},disconnect(){},start(){},stop(t){stopped=t;}};
    const gain={gain:param(envelope),connect(){},disconnect(){}};
    bounceSound({state:'running',currentTime:10,destination:{},createOscillator:()=>oscillator,createGain:()=>gain},velocity);
    assert.equal(oscillator.type,'sine');
    assert.ok(Math.max(...envelope.map(([value])=>value))<=.008);
    assert.equal(envelope[0][0],0);assert.equal(envelope.at(-1)[0],0);
    assert.ok(stopped-10<.15);
    assert.ok(frequencies.every(([hz])=>hz>=50&&hz<=110));
    oscillator.onended();
  }
  bounceSound(null,1);
  bounceSound({state:'suspended',createOscillator(){throw Error('audio must remain silent');}},1);
});

test('rapid bounce sounds stay bounded while every contact gets a voice', () => {
  const {bounceSound}=require('../softbody.js');let active=0,started=0;
  const param={setValueAtTime(){},linearRampToValueAtTime(v){assert.ok(v<=.002);},exponentialRampToValueAtTime(){}};
  const audio={state:'running',currentTime:0,destination:{},createOscillator:()=>({frequency:param,connect(){},disconnect(){active--;},start(){active++;started++;},stop(){}}),createGain:()=>({gain:param,connect(){},disconnect(){}})};
  for(let i=0;i<20;i++){bounceSound(audio,3);assert.ok(active<=4);}
  assert.equal(started,20);assert.equal(active,4);
});

test('scrolled visible top and Mac edge constrain flight and held pressure', () => {
  const ring=new Ring(1200,1000,180);
  ring.boundsTop=190;ring.boundsBottom=890;
  ring.y=384;ring.vy=-1;ring.step(1000/60);
  assert.ok(ring.vy>0);assert.ok(ring.y>=383);
  ring.y=696;ring.vy=1;ring.step(1000/60);
  assert.ok(ring.vy<0);assert.ok(ring.y<=697);
  ring.drag={x:600,y:100,offsetX:0,offsetY:0,vx:0,vy:-1,time:1000};
  for(let i=0;i<30;i++)ring.step(1000/60);
  assert.equal(ring.y,383);assert.ok(ring.pressure[2]>0);
  const points=Array.from({length:128},(_,i)=>ring.point(i/128*Math.PI*2));
  assert.ok(points.every(p=>p.y>=206-1e-6));
});

test('scroll compression stays visible and pops after the normal sustained pressure hold', () => {
  const ring=new Ring(1200,1000,180);ring.boundsTop=580;ring.boundsBottom=800;
  for(let i=0;i<30;i++)ring.step(1000/60);
  assert.equal(ring.pop,false);assert.equal(ring.y,690);
  for(let i=0;i<128;i++){
    const p=ring.point(i/128*Math.PI*2);
    assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
    assert.ok(p.y>=596&&p.y<=784);
  }
  ring.boundsTop=598;
  for(let i=0;i<53;i++)ring.step(1000/60);
  assert.equal(ring.pop,false);
  for(let i=0;i<2;i++)ring.step(1000/60);
  assert.equal(ring.pop,true);
});

test('relieving scroll compression resets the charge and preserves free-flight rules', () => {
  const ring=new Ring(1200,1000,180);ring.boundsTop=598;ring.boundsBottom=800;
  for(let i=0;i<40;i++)ring.step(1000/60);
  ring.boundsTop=0;ring.step(1000/60);
  assert.equal(ring.charge,0);assert.equal(ring.pop,false);
  ring.boundsTop=598;
  for(let i=0;i<40;i++)ring.step(1000/60);
  assert.equal(ring.pop,false);
});

test('deeper compression pops sooner without charging below the threshold', () => {
  const timeToPop=depth=>{
    const ring=new Ring(1200,1000,180);ring.boundsBottom=900;ring.boundsTop=900-(386-2*depth);
    let time=0;
    while(!ring.pop&&time<1200){ring.step(10);time+=10;}
    return time;
  };
  assert.equal(timeToPop(80),1200);
  const shallow=timeToPop(92),medium=timeToPop(125),deep=timeToPop(180);
  assert.ok(shallow>=850&&shallow<=910);
  assert.ok(medium<shallow/2);assert.ok(deep<medium/2);
});

test('deep held corner compression leaves time to release and fling', () => {
  const ring=new Ring(1200,800,180);
  ring.drag={x:0,y:800,offsetX:0,offsetY:0,vx:0,vy:0,time:1000};
  for(let i=0;i<80;i++)ring.step(10);
  assert.equal(ring.pop,false);assert.equal(ring.charge,800);
  ring.release(1020,false);
  assert.ok(ring.vx>1&&ring.vy< -1);assert.equal(ring.pop,false);
  const held=new Ring(1200,800,180);
  held.drag={x:0,y:800,offsetX:0,offsetY:0,vx:0,vy:0,time:1000};
  for(let i=0;i<90;i++)held.step(10);
  assert.equal(held.pop,true);
});

test('held wall contact flattens as deeply as the reference squish curve without changing bounce', () => {
  const R = 160, r = R + 13;
  const widthAt = depth => {
    const ring = new Ring(1200, 700, R);
    ring.x = 600; ring.y = 350;
    ring.drag = {x: r - depth * R, y: 350, offsetX: 0, offsetY: 0, vx: 0, vy: 0, time: 0};
    for (let i = 0; i < 60; i++) ring.step(1000 / 60);
    const xs = Array.from({length: 128}, (_, i) => ring.point(i / 128 * Math.PI * 2).x);
    return Math.max(...xs) - Math.min(...xs);
  };
  // Reference: 1.4R * tanh(1.25p / 1.4R) * .9 squeezes the ring clearly more than the old .72R curve.
  assert.ok(widthAt(.51) < 265, 'ring is not squishy enough at the pop depth');
  assert.ok(widthAt(.51) < widthAt(.25) && widthAt(.25) < widthAt(.1));
  // Free-flight bounce is untouched.
  const ring = new Ring(1200, 800, 180);
  ring.y = 800 - 193; ring.vy = .5; ring.step(1000 / 60);
  assert.ok(Math.abs(ring.vy + .5 * .94 * Math.pow(.99, 1)) < .05);
});
