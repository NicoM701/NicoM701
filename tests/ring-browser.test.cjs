const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
function browser(source,opts={}){
 let top=0,frame;const events={},overlays=[];
 const width=opts.width??1200,height=opts.height??800,charWidth=opts.charWidth??8,text=opts.text??'test ring text';
 const context=()=>({draws:0,fonts:[],scales:[],_font:'',set font(v){this._font=v;},get font(){return this._font;},setTransform(){},clearRect(){},save(){},restore(){},translate(){},rotate(){},scale(x,y){this.scales.push([x,y]);},fillText(){this.draws++;this.fonts.push(this._font);},measureText(){return {width:charWidth};}});
 const makeCanvas=()=>{const ctx=context();return {ctx,hidden:false,dataset:{},style:{},getContext:()=>ctx,addEventListener(){},setAttribute(){},hasPointerCapture:()=>false};};
 const page={clientWidth:width,clientHeight:height,addEventListener(){},getBoundingClientRect:()=>({top,left:0})};
 const canvas=makeCanvas();canvas.parentElement=page;
 const hit={dataset:{},style:{}};
 const colors=[];
 const style={setProperty(name,value){if(name==='--mac-tint')colors.push(value);}};
 const document={hidden:false,documentElement:{style},body:{append:c=>overlays.push(c)},addEventListener(){},createElement:makeCanvas,
 querySelector:selector=>selector==='#softbody'?canvas:selector==='#ball-hit-target'?hit:{getBoundingClientRect:()=>({top:top+(selector==='#references'?height:height+90)})}};
 const env={document,window:{PORTFOLIO:{text}},innerHeight:height,innerWidth:width,devicePixelRatio:1,performance:{now:()=>0},matchMedia:()=>({matches:false}),ResizeObserver:class{observe(){}},requestAnimationFrame:cb=>{frame=cb;},addEventListener:(name,cb)=>{events[name]=cb;}};
 vm.runInNewContext(source,env);
 return {canvas,hit,overlays,colors,tick:time=>frame(time),scroll:y=>{top=-y;}};
}
const source=fs.readFileSync(path.join(__dirname,'../softbody.js'),'utf8');
test('scrolling past the hero keeps the ring bouncing and changing the Mac tint',()=>{
 const b=browser(source);
 b.tick(0);
 const before=b.canvas.textRing.getState();
 assert.equal(before.bottom,800,'the floor meets the starting viewport edge');
 b.scroll(45);
 b.tick(16);
 assert.equal(b.canvas.textRing.getState().bottom,845);
 b.scroll(1000);
 for(let time=32;time<=2400;time+=16)b.tick(time);
 const after=b.canvas.textRing.getState();
 assert.equal(after.top,before.top);
 assert.equal(after.bottom,890,'the floor stops at the first Mac');
 assert.notEqual(after.y,before.y);
 assert.equal(after.playable,false);
 assert.equal(b.canvas.dataset.state,'intact');
 assert.equal(b.overlays.length,0);
 assert.ok(b.colors.length>0);
 b.scroll(0);
 b.tick(2416);
 assert.equal(b.canvas.textRing.getState().bottom,800);
 assert.equal(b.canvas.textRing.getState().playable,true);
 assert.equal(b.canvas.dataset.state,'intact');
});

test('collage waits for both the slow image and the video poster before revealing',async()=>{
 let reveal=false, finishImage, finishPoster;
 const slowImage = new Promise(resolve=>{finishImage=resolve;});
 const slowPoster = new Promise(resolve=>{finishPoster=resolve;});
 const video={poster:'poster.webp'};
 const collage={
  querySelector:()=>video,
  querySelectorAll:selector=>selector==='img' ? [{decode:()=>Promise.resolve()},{decode:()=>slowImage}] : [video],
  classList:{add:name=>{if(name==='media-ready')reveal=true;}}
 };
 const document={
  querySelector:selector=>selector==='#moodboard'?collage:{},
  querySelectorAll:()=>[]
 };
 const env={document,Image:class{decode(){return slowPoster;}},window:{PORTFOLIO:{references:[]}},
  IntersectionObserver:class{observe(){}},ResizeObserver:class{observe(){}},addEventListener(){}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../portfolio.js'),'utf8'),env);
 await new Promise(setImmediate);
 assert.equal(reveal,false);
 finishImage();
 await new Promise(setImmediate);
 assert.equal(reveal,false);
 finishPoster();
 await new Promise(setImmediate);
 assert.equal(reveal,true);
});

test('first animation frame uses nominal step regardless of page-load timestamp',()=>{
 const b=browser(source);
 b.tick(900);
 const st=b.canvas.textRing.getState();
 assert.ok(st.y<st.radius+30,`expected ring near top after first frame, got y=${st.y}`);
});

test('hit target updates transform without writing layout-invalidating left/top',()=>{
 const b=browser(source);
 for(let t=0;t<=160;t+=16)b.tick(t);
 assert.equal(b.hit.style.left,undefined);
 assert.equal(b.hit.style.top,undefined);
 assert.match(b.hit.style.transform,/^translate3d\(/);
});

test('off-screen ring skips glyph drawing while continuing physics and tint updates',()=>{
 const b=browser(source);
 b.tick(0);
 const beforeDraws=b.canvas.ctx.draws;
 assert.ok(beforeDraws>0);
 b.scroll(1000);
 b.tick(16);
 const pausedDraws=b.canvas.ctx.draws;
 for(let time=32;time<=2400;time+=16)b.tick(time);
 assert.equal(b.canvas.ctx.draws,pausedDraws);
 assert.ok(b.colors.length>0);
 b.scroll(0);
 b.tick(2416);
 assert.ok(b.canvas.ctx.draws>pausedDraws);
});

test('narrow mobile viewport scales font size proportionally without horizontal squishing',()=>{
 const deText='Hi, das ist das Portfolio von NicoM701 mit ausgewählten Arbeiten und ein paar persönlichen Dingen, die ich nutze und mag';
 const b=browser(source,{width:412,height:820,text:deText,charWidth:12});
 b.tick(0);
 assert.ok(b.canvas.ctx.draws>0);
 assert.ok(b.canvas.ctx.scales.length>0);
 for(const [sx,sy] of b.canvas.ctx.scales){
  assert.equal(sx,sy,`expected uniform scale, got [${sx}, ${sy}]`);
 }
 const fontMatch=b.canvas.ctx.fonts[0].match(/400 ([\d.]+)px/);
 assert.ok(fontMatch);
 const fontSize=Number(fontMatch[1]);
 assert.ok(fontSize>=12&&fontSize<26,`expected reduced proportional fontSize, got ${fontSize}`);
});
