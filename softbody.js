(function () {
  const TAU = Math.PI * 2;
  const GRAVITY = .00065, RESTITUTION = .94, FRICTION = .99;
  const SQUEEZE_GRAVITY = .0004;
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const compressionDepth = (pressure, radius) => { const limit = radius * 1.4; return limit * Math.tanh(pressure * 1.25 / limit) * .9; };

  function typeset(text, measure, radius, fontSize) {
    const letters = Array.from(text);
    const gap = fontSize * .75;
    const available = TAU * radius - gap;
    const widths = letters.map(measure);
    const total = widths.reduce((a, b) => a + b, 0);
    const scale = Math.min(1, available / Math.max(1, total));
    const tracking = Math.max(0, (available - total * scale) / Math.max(1, letters.length));
    let distance = gap / 2;
    return letters.map((letter, i) => {
      const advance = widths[i] * scale;
      const glyph = { letter, angle: (distance + advance / 2) / radius, scale };
      distance += advance + tracking;
      return glyph;
    });
  }

  function nextTheme(current, count, random = Math.random) {
    return (current + 1 + Math.floor(random() * (count - 1))) % count;
  }
  const audioVoices=new WeakMap();
  function bounceSound(audio, velocity) {
    if(!audio || audio.state!=='running')return;
    const now=audio.currentTime,oscillator=audio.createOscillator(),gain=audio.createGain();
    const voices=audioVoices.get(audio)||[];
    if(voices.length===4){const oldest=voices[0];oldest.oscillator.stop(now);oldest.finish();}
    const voice={oscillator,finish:()=>{const index=voices.indexOf(voice);if(index<0)return;voices.splice(index,1);oscillator.disconnect();gain.disconnect();}};
    voices.push(voice);audioVoices.set(audio,voices);
    oscillator.type='sine';
    oscillator.frequency.setValueAtTime(108,now);
    oscillator.frequency.exponentialRampToValueAtTime(54,now+.12);
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(.002*clamp(Math.abs(velocity),.25,1),now+.006);
    gain.gain.exponentialRampToValueAtTime(.00001,now+.12);
    gain.gain.linearRampToValueAtTime(0,now+.13);
    oscillator.connect(gain);gain.connect(audio.destination);
    oscillator.onended=voice.finish;
    oscillator.start(now);oscillator.stop(now+.14);
  }
  function shapePoint(a, b, n, angle) {
    const c = Math.cos(angle), t = Math.sin(angle);
    return {x:a*Math.sign(c)*Math.abs(c)**(2/n), y:b*Math.sign(t)*Math.abs(t)**(2/n)};
  }
  function sampleContour(pointAt) {
    const points=Array.from({length:257},(_,i)=>pointAt(i/256*TAU)),lengths=[0];
    for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));
    return {points,lengths,total:lengths.at(-1)};
  }
  function contourPoint(path, distance) {
      const d=(distance%path.total+path.total)%path.total;
      let low=0,high=path.lengths.length-1;
      while(high-low>1){const mid=(low+high)>>1;if(path.lengths[mid]<d)low=mid;else high=mid;}
      const a=path.points[low],b=path.points[high],mix=(d-path.lengths[low])/Math.max(.001,path.lengths[high]-path.lengths[low]);
      return {x:a.x+(b.x-a.x)*mix,y:a.y+(b.y-a.y)*mix};
  }
  function contourPose(path, fraction) {
    const distance=fraction*path.total,p=contourPoint(path,distance),a=contourPoint(path,distance-2),b=contourPoint(path,distance+2);
    return {...p,rotation:Math.atan2(b.y-a.y,b.x-a.x)};
  }

  const unitCircle=Array.from({length:128},(_,i)=>({x:Math.cos(i/128*TAU),y:Math.sin(i/128*TAU)}));
  const contactWeights=Array.from({length:17},(_,i)=>Math.exp(-((i-8)**2)/32));
  const contactWeightSum=contactWeights.reduce((a,b)=>a+b,0);
  function clipPolygon(points,axis,boundary,greater) {
    const result=[];
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      const insideA=greater?a[axis]>=boundary:a[axis]<=boundary;
      const insideB=greater?b[axis]>=boundary:b[axis]<=boundary;
      if(insideA)result.push(a);
      if(insideA!==insideB){const t=(boundary-a[axis])/(b[axis]-a[axis]);result.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});}
    }
    return result;
  }
  function polygonArea(points) {
    return Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p.x*q.y-q.x*p.y;},0))/2;
  }
  function roundContact(points) {
    const closed=[...points,points[0]],lengths=[0];
    for(let i=1;i<closed.length;i++)lengths.push(lengths[i-1]+Math.hypot(closed[i].x-closed[i-1].x,closed[i].y-closed[i-1].y));
    const path={points:closed,lengths,total:lengths.at(-1)};
    const samples=Array.from({length:128},(_,i)=>contourPoint(path,i/128*path.total));
    return samples.map((_,i)=>{
      let x=0,y=0;
      for(let j=0;j<17;j++){const p=samples[(i+j+120)&127],weight=contactWeights[j];x+=p.x*weight;y+=p.y*weight;}
      return {x:x/contactWeightSum,y:y/contactWeightSum};
    });
  }
  function contactContour(x,y,radius,pressure,width,height,top=0,bottom=height) {
    const depth=p=>compressionDepth(p,radius);
    const cx=x-depth(pressure[0])+depth(pressure[1]),cy=y-depth(pressure[2])+depth(pressure[3]);
    const shape=r=>{
      let points=unitCircle.map(p=>({x:cx+p.x*r,y:cy+p.y*r}));
      const inset=Math.min(16,Math.max(0,bottom-top)*.2);
      for(const [axis,boundary,greater] of [['x',16,true],['x',width-16,false],['y',top+inset,true],['y',bottom-inset,false]])points=clipPolygon(points,axis,boundary,greater);
      return roundContact(points);
    };
    let low=radius,high=radius*3;
    for(let i=0;i<14;i++){
      const mid=(low+high)/2;
      if(polygonArea(shape(mid))<Math.PI*radius*radius)low=mid;else high=mid;
    }
    const raw=shape((low+high)/2);
    const points=raw.filter((p,i)=>{const before=raw[(i+raw.length-1)%raw.length];return Math.hypot(p.x-before.x,p.y-before.y)>.001;});
    points.push(points[0]);const lengths=[0];
    for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));
    return {points,lengths,total:lengths.at(-1)};
  }

  class Ring {
    constructor(width, height, radius) {
      this.width = width; this.height = height; this.radius = radius;
      this.x = width / 2; this.y = radius + 20;
      this.vx = 0; this.vy = 0; this.rotation = Math.PI;
      this.spinVelocity = 0; this.spinRate = TAU / 60000;
      this.shape = {a:radius,b:radius,n:2};
      this.displacement = new Float64Array(64);
      this.speed = new Float64Array(64);
      this.nextSpeed = new Float64Array(64);
      this.pressure = [0, 0, 0, 0]; this.contactPressure = [0, 0, 0, 0];
      this.drag = null; this.charge = 0; this.chargeSide = -1; this.pop = false;
      this.onImpact = () => {};
      this.onCollision = () => {};
      this.contacts = [false,false,false,false];
      this.version=0;
    }
    get top(){return this.boundsTop??0;}
    get bottom(){return this.boundsBottom??this.height;}
    collision(velocity) {
      if(Math.abs(velocity)<.04)return;
      this.onCollision(velocity);
      this.onImpact(velocity);
    }
    impulse(angle, velocity) {
      const depth = Math.min(this.radius * .24, Math.max(0,Math.abs(velocity)-.025) * this.radius * .075) * .9;
      for (let i = 0; i < 64; i++) {
        const distance = Math.abs(wrap(i / 64 * TAU - angle));
        this.speed[i] += depth * (-.34 * Math.exp(-distance * distance / .22) + .075 * Math.exp(-((distance - Math.PI / 2) ** 2) / .42));
      }
      this.collision(velocity);
    }
    release(time, cancelled) {
      if (!this.drag) return;
      const fresh = !cancelled && time - this.drag.time <= 120;
      this.vx = fresh ? this.drag.vx : 0;
      this.vy = fresh ? this.drag.vy : 0;
      if(!cancelled){
        const rebound=(velocity,pressure,distance)=>{
          if(Math.abs(pressure)<=.5)return velocity;
          const strength=clamp(Math.abs(pressure)/Math.max(30,this.radius*.51),0,1);
          const launch=(.7875+distance*.00525+Math.sqrt(2*SQUEEZE_GRAVITY*distance)*1.75)*strength**4;
          return Math.sign(pressure)*launch;
        };
        const px=this.pressure[0]-this.pressure[1],py=this.pressure[2]-this.pressure[3];
        this.vx=rebound(this.vx,px,this.width-2*(this.radius+13));
        this.vy=rebound(this.vy,py,this.bottom-this.top-2*(this.radius+13));
        if(Math.abs(px)>.5)this.x+=Math.sign(px)*.5;
        if(Math.abs(py)>.5)this.y+=Math.sign(py)*.5;
        if(Math.max(...this.pressure)>.5)this.collision(Math.hypot(this.vx,this.vy));
        this.spinVelocity=clamp(((this.drag.offsetX||0)*this.vy-(this.drag.offsetY||0)*this.vx)/this.radius**2*.9,-.008,.008);
      }
      this.drag = null; this.charge = 0; this.chargeSide = -1;
      this.contacts.fill(false);
    }
    step(ms, obstacles = [], motion = true) {
      let remaining = Math.min(ms, 1000);
      while (remaining > .00001) {
        const dt = Math.min(remaining, 1000 / 60);
        this.integrate(dt, obstacles, motion);
        remaining -= dt;
      }
    }
    integrate(ms, obstacles, motion) {
      this.version++;
      const dt = ms, f = dt / (1000 / 60), r = this.radius + 13;
      this.pressure.fill(0);
      const trapped=this.bottom-this.top<2*r;
      if(trapped){
        this.y=(this.top+this.bottom)/2;this.vy=0;
        this.pressure[2]=this.pressure[3]=(2*r-(this.bottom-this.top))/2;
      } else if (this.drag) {
        const targetX = this.drag.x - this.drag.offsetX, targetY = this.drag.y - this.drag.offsetY;
        this.pressure = [Math.max(0, r - targetX), Math.max(0, targetX + r - this.width), Math.max(0, this.top+r - targetY), Math.max(0, targetY + r - this.bottom)];
        this.x = clamp(targetX, r, this.width - r); this.y = clamp(targetY, this.top+r, this.bottom-r);
        this.vx = this.drag.vx; this.vy = this.drag.vy;
        this.pressure.forEach((depth,side)=>{
          const touching=depth>.5;
          if(touching&&!this.contacts[side])this.impulse([Math.PI,0,-Math.PI/2,Math.PI/2][side],side<2?this.vx:this.vy);
          this.contacts[side]=touching;
        });
      } else if (motion) {
        this.charge = 0;
        this.vy += GRAVITY * dt;
        this.x += this.vx * dt; this.y += this.vy * dt;
        const walls = [this.x <= r && this.vx<0, this.x >= this.width - r && this.vx>0, this.y <= this.top+r && this.vy < 0, this.y >= this.bottom-r && this.vy>0];
        walls.forEach((hit, side) => {
          if (!hit) return;
          const horizontal = side < 2, velocity = horizontal ? this.vx : this.vy;
          if(Math.abs(velocity)>=.04)this.impulse([Math.PI, 0, -Math.PI / 2, Math.PI / 2][side], velocity);
          const restitution = side===3 ? RESTITUTION*clamp(Math.abs(velocity)/.22,.35,1) : RESTITUTION;
          if (horizontal) { this.x = clamp(this.x, r, this.width - r); this.vx = -velocity * restitution; }
          else { this.y = clamp(this.y, this.top+r, this.bottom-r); this.vy = side===3 && Math.abs(velocity) < .04 ? 0 : -velocity * restitution; }
        });
        const damping=Math.pow(FRICTION,f);
        this.vx*=damping;this.vy*=damping;
        const resting=this.y>=this.bottom-r-.75&&Math.abs(this.vx)<.03&&Math.abs(this.vy)<.03;
        this.spinRate+=((resting?TAU/360000:TAU/60000)-this.spinRate)*(1-Math.exp(-dt/500));
        this.rotation+=(this.spinRate+this.spinVelocity)*dt;
        this.spinVelocity*=Math.pow(resting?.88:.991,f);
      }
      if(this.drag||trapped){
        const pressure=Math.max(...this.pressure),side=this.pressure.indexOf(pressure);
        if(pressure<Math.max(30,this.radius*.51)){this.charge=0;this.chargeSide=-1;}
        else {const rate=trapped&&!this.drag?clamp((pressure/Math.max(30,this.radius*.51))**4,1,18):1;this.charge=this.chargeSide===side?this.charge+dt*rate:dt*rate;this.chargeSide=side;}
        if(this.charge>=900)this.pop=true;
      }
      for (const box of obstacles) {
        const nearestX = clamp(this.x, box.x, box.x + box.w), nearestY = clamp(this.y, box.y, box.y + box.h);
        let dx = this.x - nearestX, dy = this.y - nearestY, distance = Math.hypot(dx, dy);
        if (distance >= r || distance < .001) continue;
        dx /= distance; dy /= distance;
        const impact = this.vx * dx + this.vy * dy;
        if (this.drag) {
          const side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 1) : (dy > 0 ? 2 : 3);
          this.pressure[side] = Math.max(this.pressure[side], r - distance);
        } else {
          this.x += dx * (r - distance); this.y += dy * (r - distance);
          if (impact < 0) { this.vx -= (1+RESTITUTION) * impact * dx; this.vy -= (1+RESTITUTION) * impact * dy; this.impulse(Math.atan2(-dy, -dx), impact); }
        }
      }
      const blend=1-Math.exp(-dt/(this.drag?65:45));
      for(let i=0;i<4;i++)this.contactPressure[i]+=(this.pressure[i]-this.contactPressure[i])*blend;
      this.shape.a=this.shape.b=this.radius;this.shape.n=2;
      this.x=clamp(this.x,r,this.width-r);this.y=trapped?(this.top+this.bottom)/2:clamp(this.y,this.top+r,this.bottom-r);
      const next = this.nextSpeed;
      for (let i = 0; i < 64; i++) {
        const value = this.displacement[i], a = i / 64 * TAU;
        let target = 0;
        const spring = (target - value) * (this.drag ? .19 : .095);
        const wave = (this.displacement[(i + 63) % 64] + this.displacement[(i + 1) % 64] - 2 * value) * .22;
        next[i] = (this.speed[i] + (spring + wave) * f) * Math.pow(.82, f);
      }
      let mean = 0;
      for (let i = 0; i < 64; i++) {
        this.speed[i] = next[i]; this.displacement[i] = clamp(this.displacement[i] + next[i] * f, -this.radius * .65, this.radius * .5); mean += this.displacement[i];
      }
      for (let i = 0; i < 64; i++) this.displacement[i] -= mean / 64;
    }
    point(angle) {
      if(Math.max(...this.contactPressure)>.03){
        if(this.contactVersion!==this.version){
          this.contactVersion=this.version;
          const key=[this.x,this.y,this.radius,this.width,this.height,this.top,this.bottom,...this.contactPressure].map(n=>n.toFixed(2)).join(',');
          if(key!==this.contactKey){this.contactKey=key;this.contactPath=contactContour(this.x,this.y,this.radius,this.contactPressure,this.width,this.height,this.top,this.bottom);}
        }
        const point=contourPose(this.contactPath,angle/TAU);return {x:point.x,y:point.y};
      }
      const index = ((angle / TAU % 1 + 1) % 1) * 64, i = Math.floor(index), mix = index - i;
      const offset=this.drag?0:this.displacement[i]*(1-mix)+this.displacement[(i+1)%64]*mix;
      const p=shapePoint(this.shape.a+offset,this.shape.b+offset,this.shape.n,angle);
      return {x:this.x+p.x,y:this.y+p.y};
    }
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { Ring, typeset, nextTheme, sampleContour, contourPose, bounceSound }; return; }

  const canvas = document.querySelector('#softbody'), ctx = canvas.getContext('2d');
  const hitTarget = document.querySelector('#ball-hit-target');
  const page = canvas.parentElement, reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let width, height, heroFloor, ring, glyphs, last = null, burst = null, theme = 0;
  let burstCanvas,burstContext,canvasW=0,canvasH=0,canvasDpr=1,glyphRadius=-1,hitSize=-1,hitX=NaN,hitY=NaN,dirtyRect=null;
  const glyphSprites=new Map(),useSprites=typeof ctx.drawImage==='function';
  let audio;
  const unlockAudio=()=>{
    const Audio=window.AudioContext || window.webkitAudioContext;
    if(!Audio)return;
    try{audio ||= new Audio();audio.resume().catch(()=>{});}catch{}
  };
  document.addEventListener('pointerdown',unlockAudio,{once:true,capture:true,passive:true});
  document.addEventListener('keydown',unlockAudio,{once:true,capture:true});
  document.addEventListener('visibilitychange',()=>{
    last=null;
    if(!audio)return;
    (document.hidden?audio.suspend():audio.resume()).catch(()=>{});
  });
  const themes = [['#000000','#ffffff'],['#163cff','#ffffff'],['#ff3b30','#ffffff'],['#d7ff00','#111111'],['#7c3aed','#ffffff'],['#00d9ff','#001018'],['#ff6a00','#ffffff'],['#ff4fa3','#19000c']];
  const fontFamily = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  const makeFont = size => `400 ${size}px ${fontFamily}`;
  const baseFont = makeFont(26);
  let ringFont = baseFont, ringFontSize = 26;
  const clearMain = () => {
    if (!dirtyRect) return;
    ctx.clearRect(dirtyRect.x, dirtyRect.y, dirtyRect.w, dirtyRect.h);
    dirtyRect = null;
  };
  const resize = () => {
    width = page.clientWidth;
    const heroHeight = page.clientHeight;
    heroFloor = Math.min(heroHeight, innerHeight);
    const mac = document.querySelector('.reference-page:first-child .reference:first-child .device.desktop');
    const pageTop = page.getBoundingClientRect().top;
    height = mac ? Math.max(heroFloor, mac.getBoundingClientRect().top - pageTop) : heroFloor;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const nextW = Math.ceil(width * dpr), nextH = Math.ceil(height * dpr);
    if (nextW !== canvasW || nextH !== canvasH || dpr !== canvasDpr) {
      canvasW = nextW; canvasH = nextH; canvasDpr = dpr;
      canvas.width = nextW; canvas.height = nextH; ctx.setTransform(dpr,0,0,dpr,0,0);
      canvas.style.height=`${height}px`;
      ctx.font = ringFont;
      dirtyRect = null;
      glyphSprites.clear();
    }
    const diameter = Math.min(width - 12, heroHeight * .550469);
    const radius = width <= 700
      ? Math.min((width - 36) * .41, diameter * .385)
      : diameter * .425;
    if (!ring) ring = new Ring(width, height, radius);
    else { ring.width = width; ring.height = height; ring.radius = radius; ring.x = clamp(ring.x, radius + 16, width - radius - 16); ring.y = clamp(ring.y, radius + 16, height - radius - 16); }
    if (!glyphs || Math.abs(radius - glyphRadius) > .01) {
      glyphRadius = radius;
      ctx.font = baseFont;
      const text = window.PORTFOLIO.text;
      const baseTotal = Array.from(text).reduce((sum, ch) => sum + ctx.measureText(ch).width, 0);
      const rawSize = clamp(26 * Math.min(1, (TAU * radius - 20) / Math.max(1, baseTotal)), 12, 26);
      ringFontSize = Math.floor(rawSize * 2) / 2;
      ringFont = makeFont(ringFontSize);
      ctx.font = ringFont;
      glyphs = typeset(text, c => ctx.measureText(c).width, radius, ringFontSize);
      glyphSprites.clear();
    }
    ring.onCollision=velocity=>{if(!document.hidden)bounceSound(audio,velocity);};
    ring.onImpact = () => {
      if (reduced.matches) return;
      theme = nextTheme(theme, themes.length);
      document.documentElement.style.setProperty('--bg', themes[theme][0]);
      document.documentElement.style.setProperty('--mac-tint', theme === 0 ? '#777a82' : themes[theme][0]);
      document.documentElement.style.setProperty('--ink', themes[theme][1]);
    };
  };
  const local = e => { const b = canvas.getBoundingClientRect(); return { x:e.clientX-b.left, y:e.clientY-b.top }; };
  const release = e => {
    if (!ring.drag || ring.drag.id !== e.pointerId) return;
    ring.release(performance.now(), e.type === 'pointercancel');
    delete hitTarget.dataset.dragging;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };
  page.addEventListener('pointerdown', e => {
    if (burst || hitTarget.hidden || e.button !== 0 || e.target.closest('.scroll-cue')) return;
    const p = local(e);
    if (Math.hypot(p.x - ring.x, p.y - ring.y) > ring.radius + 18) return;
    e.preventDefault(); e.stopImmediatePropagation();
    ring.drag = {id:e.pointerId, ...p, offsetX:p.x-ring.x, offsetY:p.y-ring.y, time:performance.now(), vx:0, vy:0};
    ring.spinVelocity=0;ring.contacts.fill(false);
    canvas.setPointerCapture(e.pointerId); canvas.dataset.dragging = 'true'; hitTarget.dataset.dragging = 'true';
  }, true);
  canvas.addEventListener('pointermove', e => {
    const d = ring.drag; if (!d || d.id !== e.pointerId) return;
    const p = local(e), now = performance.now(), dt = Math.max(8, now - d.time);
    if (p.x !== d.x || p.y !== d.y) { d.vx = clamp((p.x-d.x)/dt, -3, 3); d.vy = clamp((p.y-d.y)/dt, -3, 3); }
    Object.assign(d, p, {time:now});
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(type => canvas.addEventListener(type, e => { release(e); delete canvas.dataset.dragging; }));
  canvas.addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); ring = null; burst = null; if (burstCanvas) burstCanvas.hidden = true; ctx.clearRect(0,0,width,height); dirtyRect = null; resize(); canvas.dataset.state = 'intact'; } });
  let contour;
  const pose = angle => contourPose(contour || sampleContour(a=>ring.point(a)),angle/TAU);
  const explode = now => {
    if(!burstCanvas){burstCanvas=document.createElement('canvas');burstCanvas.className='text-burst';burstCanvas.setAttribute('aria-hidden','true');document.body.append(burstCanvas);burstContext=burstCanvas.getContext('2d');}
    const dpr=Math.min(devicePixelRatio||1,2);
    burstCanvas.width=innerWidth*dpr;burstCanvas.height=innerHeight*dpr;burstContext.setTransform(dpr,0,0,dpr,0,0);burstCanvas.hidden=false;
    ctx.clearRect(0,0,width,height); dirtyRect = null;
    const origin=page.getBoundingClientRect();
    contour=sampleContour(a=>ring.point(a));
    canvas.dataset.state = "fragments";
    burst = {time:now, pieces:[]};
    let word = [];
    const flush = () => { if (!word.length) return; const middle=word[Math.floor(word.length/2)], at=pose(middle.angle+ring.rotation); burst.pieces.push({word, x:at.x+origin.left, y:clamp(at.y+origin.top,20,innerHeight-20), rotation:at.rotation, vx:(at.x-ring.x)*.009, vy:(at.y-ring.y)*.009-.5, spin:(Math.random()-.5)*.004}); word=[]; };
    glyphs.forEach(g=>{if(/\s/.test(g.letter)) flush(); else word.push(g);});flush();
    if(ring.drag && canvas.hasPointerCapture(ring.drag.id)) canvas.releasePointerCapture(ring.drag.id);
    ring.drag=null;delete canvas.dataset.dragging;delete hitTarget.dataset.dragging;
  };
  const getSprite = (g, color, dpr) => {
    const key = `${color}\0${ringFontSize}\0${g.letter}\0${g.scale.toFixed(4)}`;
    let sprite = glyphSprites.get(key);
    if (sprite) return sprite;
    ctx.font = ringFont;
    const sw = Math.ceil(Math.max(4, ctx.measureText(g.letter).width * g.scale)) + 12, sh = Math.ceil(ringFontSize * 1.65) + 6;
    const sc = document.createElement('canvas');
    sc.width = Math.ceil(sw * dpr); sc.height = Math.ceil(sh * dpr);
    const sctx = sc.getContext('2d');
    sctx.setTransform(dpr,0,0,dpr,0,0); sctx.font = ringFont; sctx.textAlign = 'center'; sctx.textBaseline = 'middle'; sctx.fillStyle = color;
    sctx.translate(sw / 2, sh / 2); sctx.scale(g.scale, g.scale); sctx.fillText(g.letter, 0, 0);
    sprite = {canvas: sc, sw, sh};
    glyphSprites.set(key, sprite);
    return sprite;
  };
  const drawGlyph = (g, x, y, rotation,context=ctx) => {
    if (/\s/.test(g.letter)) return;
    if (useSprites && typeof context.drawImage === 'function') {
      const sprite = getSprite(g, themes[theme][1], canvasDpr);
      context.save(); context.translate(x,y); context.rotate(rotation);
      context.drawImage(sprite.canvas, -sprite.sw/2, -sprite.sh/2, sprite.sw, sprite.sh);
      context.restore();
      return;
    }
    context.save();context.translate(x,y);context.rotate(rotation);context.scale(g.scale,g.scale);context.fillText(g.letter,0,0);context.restore();
  };
  const animate = now => {
    const elapsed = last === null ? 16.667 : clamp(now - last, 0, 1000); last = now;
    const pageTop = page.getBoundingClientRect().top;
    ring.boundsBottom = Math.min(height, heroFloor + Math.max(0, -pageTop));
    if(ring.pop&&!burst)explode(now);
    if (!document.hidden) {
      if (burst) {
        const age=now-burst.time;
        burstContext.clearRect(0,0,innerWidth,innerHeight);burstContext.font=ringFont;burstContext.textAlign='center';burstContext.textBaseline='middle';burstContext.fillStyle=themes[theme][1];
        burstContext.globalAlpha=clamp(1-(age-1300)/600,0,1);
        burst.pieces.forEach(p=>{
          p.vy+=.00145*elapsed;p.x+=p.vx*elapsed;p.y+=p.vy*elapsed;p.rotation+=p.spin*elapsed;
          const mid=p.word[Math.floor(p.word.length/2)].angle;
          p.word.forEach(g=>{const advance=(g.angle-mid)*ring.radius;drawGlyph(g,p.x+Math.cos(p.rotation)*advance,p.y+Math.sin(p.rotation)*advance,p.rotation,burstContext);});
        });burstContext.globalAlpha=1;
        if(age>2000){burstCanvas.hidden=true;ctx.clearRect(0,0,width,height);dirtyRect=null;ring=null;burst=null;resize();canvas.dataset.state="intact";}
      } else {
        ring.step(elapsed,[],!reduced.matches);
        if(ring.pop) explode(now);
        else {
          clearMain();
          const onScreen = ring.y + pageTop + ring.radius + 48 > 0 && ring.y + pageTop - ring.radius - 48 < innerHeight;
          if (onScreen) {
            ctx.font=ringFont;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=themes[theme][1];
            contour=sampleContour(a=>ring.point(a));
            let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
            for(let i=0;i<contour.points.length;i++){const pt=contour.points[i];if(pt.x<minX)minX=pt.x;if(pt.x>maxX)maxX=pt.x;if(pt.y<minY)minY=pt.y;if(pt.y>maxY)maxY=pt.y;}
            const clearPad=Math.max(24,Math.ceil(ringFontSize*1.3));
            const x0=Math.max(0,Math.floor(minX-clearPad)),y0=Math.max(0,Math.floor(minY-clearPad)),x1=Math.min(width,Math.ceil(maxX+clearPad)),y1=Math.min(height,Math.ceil(maxY+clearPad));
            if(x1>x0&&y1>y0)dirtyRect={x:x0,y:y0,w:x1-x0,h:y1-y0};
            glyphs.forEach(g=>{const p=pose(g.angle+ring.rotation);drawGlyph(g,p.x,p.y,p.rotation);});
          }
        }
      }
    }
    const hidden = !!burst || ring.y + pageTop + ring.radius + 18 <= 0;
    if (hitTarget.hidden !== hidden) hitTarget.hidden = hidden;
    if (!hidden) {
      const pad = ring.radius + 18, size = Math.round(2 * pad);
      if (size !== hitSize) { hitSize = size; hitTarget.style.width = `${size}px`; hitTarget.style.height = `${size}px`; }
      const hx = Math.round((ring.x - pad) * 2) / 2, hy = Math.round((ring.y - pad) * 2) / 2;
      if (hx !== hitX || hy !== hitY) { hitX = hx; hitY = hy; hitTarget.style.transform = `translate3d(${hx}px,${hy}px,0)`; }
    }
    requestAnimationFrame(animate);
  };
  canvas.textRing = { getState: () => ({x:ring.x,y:ring.y,vx:ring.vx,vy:ring.vy,radius:ring.radius,held:!!ring.drag,deformation:Math.max(...ring.displacement.map(Math.abs)),shape:{...ring.shape},pressure:[...ring.contactPressure],width,height,top:ring.top,bottom:ring.bottom,playable:!hitTarget.hidden}) };
  canvas.dataset.state = "intact";
  addEventListener('resize',resize);
  addEventListener('portfolio-ready',resize);
  resize();new ResizeObserver(resize).observe(page);requestAnimationFrame(animate);
})();
