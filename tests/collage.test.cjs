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
