'use strict';
const assert = require('assert'), fs = require('fs'), vm = require('vm');
const window = { setTimeout, clearTimeout };
vm.runInNewContext(fs.readFileSync('usb/tweaks/fuel-consumption-values/assets/g-monitor.js', 'utf8'), { window, Math, Date });
const near = (a, b) => assert(Math.abs(a - b) < 1e-9, a + ' != ' + b);
const m = window.MzdGMonitor.createModel();
m.feed([1, 0.2, 0.1, 0.5, 0]); near(m.x, -0.1); near(m.y, -0.2);      // accelerating is up, a left turn to the left
m.feed([2, -0.4, 0, 0, 1]); assert(m.brake); assert.strictEqual(m.limit, 0.5);
let p = m.peaks(); near(p.up, 0.2); near(p.down, 0.4); near(p.left, 0.1); near(p.right, 0);
m.changed = false; m.feed([3, -0.1, 0.01, 0, 0]); assert.strictEqual(m.changed, false, 'a point inside the outline changes nothing');
near(m.numbers[1], 0.1);
m.feed([4, -0.7, 0, 0, 0]); m.feed([5, 0, 0, 0, 0]); assert.strictEqual(m.limit, 1);
const kept = JSON.parse(JSON.stringify(m.state()));
m.clear(); assert.strictEqual(m.limit, 0.5); near(m.peaks().down, 0);
m.restore(kept); assert.strictEqual(m.limit, 1); near(m.peaks().down, 0.7); m.restore(null); m.restore({});
// Zero point: a 0.04 g slope and a 0.02 g side offset disappear by themselves, real forces stay.
const create = window.MzdGMonitor.createModel; let c = create(), n = 0;
const run = (model, count, forward, left, speed) => { let used = 0; for (let i = 0; i < count; i++) { if (model.feed([++n, forward, left, 0, 0, speed(i)])) { used++; } } return used; };
const small = (a, b, limit) => assert(Math.abs(a - b) < limit, a + ' != ' + b);
assert.strictEqual(run(c, 10, 0.04, 0.02, () => 0), 5, 'the first half second only learns');
near(c.x, 0); near(c.y, 0); near(c.peaks().up, 0);
run(c, 30, 0.04 + 0.2, 0.02, (i) => (i + 1) * 0.2 * 0.980665); small(c.y, -0.2, 0.01);       // 3 s of 0.2 g uphill
run(c, 30, 0.04, 0.02 + 0.3, () => 5.9); small(c.x, -0.3, 0.001);                            // a curve is not learned
c = create(); run(c, 300, 0, 0.02, () => 25); small(c.x, 0, 0.001);                          // opened while driving
const side = JSON.parse(JSON.stringify(c.state())); c = create(); c.restore(side); run(c, 6, 0, 0.32, () => 25); small(c.x, -0.3, 0.001);
c = create(); run(c, 60, 0.04, 0.02, () => 0); run(c, 1, 0.047, 0.013, () => 0);
assert.deepStrictEqual([c.x, c.y, c.points.length], [0, 0, 1], 'standing: the noise of the sensor does not move the dot');
run(c, 1, 0.09, 0.02, () => 0); assert(c.y < -0.03, 'setting off shows at once');
c = create(); run(c, 60, 0, 0.02, () => 25); run(c, 1, 0, 0.03, () => 25); assert(c.x < -0.005, 'driving: every force shows');
c.gap(); assert.strictEqual(run(c, 5, 0.1, 0.02, () => 0), 0); run(c, 1, 0.1, 0.02, () => 0); small(c.y, 0, 1e-9);   // another slope after a pause
m.clear();
for (let i = 0; i < 500; i++) { m.feed([40 + i, 0.3 * Math.sin(i), 0.3 * Math.cos(i), 0, 0]); }
assert(m.points.length < 510 && m.points.length > 20);
// Every text of the view is in every language; every class of the drawing is in the stylesheet.
let texts; vm.runInNewContext(fs.readFileSync('usb/tweaks/fuel-consumption-values/assets/i18n.js', 'utf8'), { window: { MzdGuiI18n: { register: (id, v) => { texts = v.languages; } } } });
const drawing = fs.readFileSync('usb/tweaks/fuel-consumption-values/assets/g-monitor.js', 'utf8');
const keys = drawing.match(/\bt\('\w+'/g).map((x) => 'g_' + x.slice(3, -1)).concat('page_g', 'rpm', 'coolant', 'engine_oil', 'trans_oil', 'accel_pedal', 'intake_air');
assert.strictEqual(keys.length, 18); assert.strictEqual(Object.keys(texts).length, 41);
Object.keys(texts).forEach((name) => keys.forEach((key) => assert(texts[name][key], name + ' ' + key)));
const css = fs.readFileSync('usb/tweaks/fuel-consumption-values/assets/css/g-monitor.css', 'utf8');
drawing.match(/\bGMonitor[A-Z]\w*/g).filter((name) => name !== 'GMonitorLit').forEach((name) => assert(new RegExp('\\.' + name + '[ ,]').test(css), name));
// The places for buttons on the right: the drawing takes over only the names its own layouts have.
const resident = fs.readFileSync('usb/tweaks/fuel-consumption-values/assets/resident.js', 'utf8');
const right = resident.match(/FORCES_RIGHT(_WIDE)? = \{[^}]*\}/g); assert.strictEqual(right.length, 2);
const layouts = drawing.match(/LAYOUT = \{[\s\S]*?\n {4}\};/g); assert.strictEqual(layouts.length, 2);
right.forEach((places) => { assert(/waitingEnd: \d+/.test(places)); places.match(/\w+(?=:)/g).forEach((name) => layouts.forEach((own) => assert(new RegExp('\\b' + name + ': ').test(own), name))); });
// The brake arc belongs to the pedal: a slight pull back without it (a bump, another slope, lifting off) draws none.
{
    const made = [], item = (name) => { const n = { name, attributes: {}, style: {}, setAttribute(k, v) { n.attributes[k] = String(v); }, appendChild() {} }; made.push(n); return n; };
    const box = { setTimeout, clearTimeout }, document = { body: { className: '' }, createElementNS: (ns, name) => item(name) };
    vm.runInNewContext(drawing.replace('function createScreen(', 'window.testScreen = createScreen; function createScreen('), { window: box, document, Math, Date });
    const screen = box.testScreen(item('div'), { t: (key, fallback) => fallback }), model = box.MzdGMonitor.createModel();
    const bar = made.find((n) => /GMonitorArcBrake/.test(n.attributes.class)), show = (pull, brake) => { model.x = 0; model.y = pull; model.brake = brake; screen.draw(model, true); return bar.attributes.d; };
    assert.strictEqual(show(0.1, false), '', 'no pedal, no arc'); assert(/^M/.test(show(0.1, true)), 'the pedal draws it'); assert.strictEqual(show(0.1, false), '', 'released: gone at once');
}
console.log('g-monitor model: ok');
