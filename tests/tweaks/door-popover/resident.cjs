/*
 * Open doors popover: the resident with a fake page, service and clock, the view
 * and the translations. No CMU. Run: node tests/tweaks/door-popover/resident.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const assets = path.resolve(__dirname, '../../../usb/tweaks/door-popover/assets');
const read = file => fs.readFileSync(path.join(assets, file), 'utf8');
const DOORS = ['front_left', 'front_right', 'rear_left', 'rear_right', 'trunk'];

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.className = ''; this.handlers = {}; this.parentNode = null; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  removeChild(child) { this.children.splice(this.children.indexOf(child), 1); child.parentNode = null; }
  addEventListener(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); }
  fire(type) {
    const event = { stopped: false, prevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } };
    for (let at = this; at && !event.stopped; at = at.parentNode) { (at.handlers[type] || []).forEach(fn => fn(event)); }
    return event;
  }
}

function boot() {
  const box = { time: 0, timers: [], serial: 0, requests: 0, logs: [], posts: [], answer: null, hold: null };
  const body = new Element('body');
  const add = (fn, ms, every) => { box.timers.push({ id: ++box.serial, at: box.time + ms, fn, every: every ? ms : 0 }); return box.serial; };
  const clear = id => { box.timers = box.timers.filter(timer => timer.id !== id); };
  let setup;
  const window = {
    document: { body, createElement: tag => new Element(tag) },
    setTimeout: (fn, ms) => add(fn, ms, false), setInterval: (fn, ms) => add(fn, ms, true), clearTimeout: clear, clearInterval: clear,
    MzdGuiResidents: { register(id, factory) { assert.equal(id, 'door-popover'); setup = factory; }, loadStylesheet(id, href) { box.css = href; } }
  };
  vm.runInNewContext(read('resident.js'), { window });
  const source = { postMessage: data => box.posts.push(data) };
  box.view = null;
  box.doors = (...open) => { box.answer = { known: true, starts: box.answer ? box.answer.starts : 0, doors: Object.fromEntries(DOORS.map(name => [name, open.includes(name)])) }; };
  box.doors();
  setup({
    service: { request(operation, args, callback) {
      assert.equal(operation, 'get'); box.requests += 1;
      if (box.hold) { box.hold.push(callback); return; }
      if (typeof box.answer === 'string') { callback(box.answer); } else { callback(null, JSON.parse(JSON.stringify(box.answer))); }
    } },
    view: () => box.view, log: text => box.logs.push(text),
    onMessage: fn => { box.message = fn; }, onServiceReady: fn => { box.ready = fn; }, onDispose: fn => { box.dispose = fn; }
  });
  box.run = ms => {
    const end = box.time + ms;
    for (;;) {
      const next = box.timers.filter(timer => timer.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) { break; }
      box.time = next.at;
      if (next.every) { next.at += next.every; } else { clear(next.id); }
      next.fn();
    }
    box.time = end;
  };
  box.body = body;
  box.root = body.children[0];
  box.close = box.root.children.find(child => child.tag === 'div');
  box.tap = () => box.close.children[0].fire('click');
  box.shown = () => (box.root.style.display === 'none' ? [] :
    DOORS.filter((name, index) => box.root.children[index + 1].className === 'mzd-door-shown'));
  box.openView = () => { box.view = { source, token: 'token' }; };
  box.send = (value, token) => box.message({ source, data: { type: 'mzd-module-door-popover', token: token || 'token', value } });
  return box;
}

{
  // Follows the doors, X hides them, another door brings all of them back.
  const box = boot();
  assert.deepEqual(box.shown(), []);
  box.doors('front_left'); box.run(1000);
  assert.deepEqual(box.shown(), ['front_left']);
  box.doors('front_left', 'trunk'); box.run(1000);
  assert.deepEqual(box.shown(), ['front_left', 'trunk']);
  const event = box.tap();
  assert(event.stopped && event.prevented, 'the page below does not get the touch');
  assert.deepEqual(box.shown(), []);
  box.run(60000); assert.deepEqual(box.shown(), []);
  box.doors('trunk'); box.run(1000); box.doors('trunk', 'front_left'); box.run(1000);
  assert.deepEqual(box.shown(), [], 'the same door again is not another door');
  box.doors('trunk', 'front_left', 'rear_right'); box.run(1000);
  assert.deepEqual(box.shown(), ['front_left', 'rear_right', 'trunk']);
  box.doors('trunk', 'front_left'); box.run(1000);
  assert.deepEqual(box.shown(), [], 'only hidden doors are left');
  // ACC on again.
  box.answer.starts = 1; box.run(1000);
  assert.deepEqual(box.shown(), ['front_left', 'trunk']);
  box.tap(); box.answer.starts = 0; box.run(1000);
  assert.deepEqual(box.shown(), [], 'a restarted service is not a new start');
  box.answer.starts = 1; box.run(1000);
  assert.deepEqual(box.shown(), ['front_left', 'trunk']);
  box.doors(); box.run(1000);
  assert.deepEqual(box.shown(), []);
}
{
  // Unknown doors: a short gap is bridged, then the popover goes and the polling slows down.
  const box = boot();
  box.doors('trunk'); box.run(1000);
  const good = box.answer;
  box.answer = { known: false, reason: 'No frame.', starts: 0 }; box.run(2000);
  assert.deepEqual(box.shown(), ['trunk']);
  box.run(1000); assert.deepEqual(box.shown(), []);
  const count = box.requests; box.run(60000);
  assert.equal(box.requests - count, 6);
  assert.deepEqual(box.logs, ['Doors are not known: No frame.']);
  box.answer = good; box.run(10000); assert.deepEqual(box.shown(), ['trunk']);
  box.answer = 'Module service timed out.'; box.run(3000);
  assert.deepEqual(box.shown(), []); assert.equal(box.logs.length, 1);
  box.answer = good; box.ready(); assert.deepEqual(box.shown(), ['trunk'], 'a ready service is asked at once');
  assert.equal(box.timers.length, 1);
}
{
  // One request at a time; nothing is left after dispose.
  const box = boot();
  box.hold = []; box.run(5000); box.ready();
  assert.equal(box.hold.length, 1);
  box.openView(); box.send('test');
  box.dispose();
  box.hold[0](null, box.answer);
  assert.equal(box.timers.length, 0); assert.equal(box.body.children.length, 0);
}
{
  // The test from the view.
  const box = boot();
  box.openView();
  box.send('test', 'other'); assert.deepEqual(box.shown(), []);
  box.send('test'); assert.deepEqual(box.shown(), ['front_left']);
  assert.equal(box.posts.at(-1).testing, true); assert.equal(box.posts.at(-1).known, true);
  box.view = null; box.run(3000); assert.deepEqual(box.shown(), ['front_left', 'trunk']);
  box.run(60000); assert.deepEqual(box.shown(), []);
  box.openView();
  box.send('test'); box.tap(); assert.deepEqual(box.shown(), []); assert.equal(box.posts.at(-1).testing, false);
  box.send('test'); box.send('stop'); assert.deepEqual(box.shown(), []);
  box.send('test'); box.doors('rear_left'); box.run(1000);
  assert.deepEqual(box.shown(), ['rear_left'], 'a real door ends the test');
  box.send('test'); assert.deepEqual(box.shown(), ['rear_left']);
  box.run(5000); assert.deepEqual(box.shown(), ['rear_left']);
}
{
  // View and translations.
  let catalog;
  vm.runInNewContext(read('i18n.js'), { window: { MzdGuiI18n: { register(id, value) { assert.equal(id, 'door-popover'); catalog = value; } } } });
  const keys = Object.keys(catalog.languages.en_US);
  for (const [language, texts] of Object.entries(catalog.languages)) {
    assert.deepEqual(Object.keys(texts), keys, language);
    for (const key of keys) { assert(texts[key].trim(), language + ' ' + key); }
  }
  const elements = {}, sent = [], on = {};
  const element = id => (elements[id] = elements[id] || new Element(id));
  const sdk = { t: (key, fallback) => { assert.equal(catalog.languages.en_US[key], fallback, key); return fallback; },
    send: (type, value) => sent.push(type + ':' + value), setLayout() {}, ready() { on.isReady = true; },
    onMessage: fn => { on.message = fn; }, onInput: fn => { on.input = fn; }, loadLanguage: fn => fn('ar_SA', 'rtl') };
  vm.runInNewContext(read('view.js'), { window: { MzdGuiModule: sdk }, document: { getElementById: element } });
  assert(on.isReady); assert.equal(elements.page.className, 'rtl'); assert.equal(elements.test.textContent, 'Start test');
  assert.equal(on.input('back', 'release'), false);
  on.input('select', 'press'); on.input('select', 'release');
  on.message({ type: 'mzd-module-door-popover-state', known: false, testing: true });
  assert.equal(elements.state.textContent, 'Door signal: not available'); assert.equal(elements.test.textContent, 'Stop test');
  elements.test.fire('click');
  assert.deepEqual(sent, ['door-popover:state', 'door-popover:test', 'door-popover:stop']);
}
console.log('DOOR_POPOVER_RESIDENT_PASSED');
