const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const collage = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(match => match[1]).find(script => script.includes('fitStage()'));

test('collage initializes, resizes and registers drag handlers with blocked storage', () => {
  const events = {};
  const root = {style: {setProperty() {}}, classList: new Set()};
  const board = {
    parentElement: {clientHeight: 955},
    style: {},
    addEventListener(name, handler) { events[name] = handler; }
  };
  const item = {
    dataset: {id: 'madeira-photo'},
    style: {setProperty() {}}
  };
  const window = {
    innerWidth: 1216, innerHeight: 955,
    addEventListener(name, handler) { events[name] = handler; }
  };
  const env = {
    get localStorage() { throw new DOMException('Storage blocked', 'SecurityError'); },
    window,
    document: {
      documentElement: root,
      querySelector: () => board,
      querySelectorAll: () => [item]
    },
    getComputedStyle: () => ({left:'26px', top:'21px', width:'100px', zIndex:'7', getPropertyValue: () => '0deg'})
  };

  vm.runInNewContext(collage, env);
  assert.ok(root.classList.has('stage-ready'));
  assert.equal(item.style.left, '26px');
  for (const name of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
    assert.equal(typeof events[name], 'function');
  }
  window.innerWidth = 390;
  events.resize();
  assert.equal(item.style.left, '138px');
  assert.equal(item.style.top, '112px');
  window.innerWidth = 1216;
  events.resize();
  assert.equal(item.style.left, '26px');
});

test('the dither poster keeps its original pixels and is embedded losslessly in index.html', () => {
  const {createHash} = require('node:crypto');
  const poster = 'assets/collage/optimized/inspo-quote-collage-hero-v1.webp';
  const expectedSha = '2b478a05c1b5f584e78def6de9ba1648d45f3791bcbe123f874db118ab995b7a';
  const bytes = fs.readFileSync(path.join(__dirname, '..', poster));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedSha);
  const quoteMatch = html.match(/data-id="quote-poster"[\s\S]*?<img[^>]*data-h="([^"]+)"/);
  assert.ok(quoteMatch, 'quote-poster image should reference an embedded hero chunk');
  const chunkMatch = html.match(new RegExp(`__H\\("${quoteMatch[1]}","([A-Za-z0-9+/=]+)"\\)`));
  assert.ok(chunkMatch, 'quote-poster embedded base64 chunk should exist');
  const embeddedBytes = Buffer.from(chunkMatch[1], 'base64');
  assert.equal(createHash('sha256').update(embeddedBytes).digest('hex'), expectedSha);
});

test('cold start requires a single HTTP request with zero render-blocking external assets', () => {
  const zlib = require('node:zlib');
  assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"/i);
  assert.doesNotMatch(html, /<script[^>]+src=/i);
  assert.doesNotMatch(html, /<img[^>]+(?<![a-z-])src="assets\//i);
  assert.doesNotMatch(html, /<video[^>]+(?<![a-z-])poster="assets\//i);
  assert.doesNotMatch(html, /<link[^>]+(?<![a-z-])href="assets\//i);
  const embeddedChunks = [...html.matchAll(/__H\("(\d+)","[A-Za-z0-9+/=]+"\)/g)];
  assert.equal(embeddedChunks.length, 29, 'all 29 unique hero collage assets should be embedded');
  const split = html.indexOf('@font-face');
  assert.ok(split > 0);
  const firstChunkGzip = zlib.gzipSync(html.slice(0, split)).length;
  assert.ok(firstChunkGzip < 20000, `expected first streaming chunk < 20KB gzip, got ${firstChunkGzip}B`);
});

test('motion defers until after window load when document is still loading', async () => {
  let observed = false, onLoad;
  const video = {poster: 'data:image/webp;base64,AA==', dataset: {src: 'clip.mp4'}, play: async () => {}, pause() {}};
  const board = {
    querySelector: () => video,
    querySelectorAll: () => [],
    classList: {add() {}}
  };
  const env = {
    window: {},
    document: {readyState: 'interactive', querySelector: () => board},
    addEventListener(name, fn) { if (name === 'load') onLoad = fn; },
    setTimeout(fn) { fn(); },
    Image: class { decode() { return Promise.resolve(); } },
    IntersectionObserver: class { observe() { observed = true; } }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../portfolio.js'), 'utf8'), env);
  await new Promise(setImmediate);
  assert.equal(observed, false, 'motion observer must not attach before window load');
  assert.equal(typeof onLoad, 'function');
  onLoad();
  assert.equal(observed, true, 'motion observer should attach after window load');
});

test('motion starts after reveal and a failed loop leaves its still in place', async () => {
  let onVisibility, visible = false, finish;
  const motion = new Promise(resolve => { finish = resolve; });
  const replacements = [];
  const stills = ['slow.webp', 'unavailable.webp'].map(src => ({
    dataset: {motion: src},
    decode: async () => {},
    replaceWith(loop) { replacements.push(loop.src); }
  }));
  const video = {poster: 'poster.webp', dataset: {src:'clip.mp4'}, play: async () => {}, pause() {}};
  const board = {
    querySelector: () => video,
    querySelectorAll: () => stills,
    classList: {add(name) { visible = name === 'media-ready'; }}
  };
  const env = {
    document: {querySelector: () => board},
    Image: class {
      decode() {
        if (this.src === 'poster.webp') return Promise.resolve();
        return this.src === 'slow.webp' ? motion : Promise.reject(new Error('offline'));
      }
    },
    IntersectionObserver: class {
      constructor(fn) { onVisibility = fn; }
      observe() { assert.ok(visible); }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../portfolio.js'), 'utf8'), env);
  await new Promise(setImmediate);
  assert.ok(visible);
  assert.equal(video.src, undefined);
  onVisibility([{isIntersecting:true}]);
  await new Promise(setImmediate);
  assert.equal(video.src, 'clip.mp4');
  assert.deepEqual(replacements, []);
  finish();
  await new Promise(setImmediate);
  assert.deepEqual(replacements, ['slow.webp']);
});
