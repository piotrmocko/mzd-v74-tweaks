// Exercise the shipped _hideButtonsUntilInput() with a fake template; no vehicle runtime.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const diff = fs.readFileSync(path.join(root, 'usb/tweaks/reverse-camera/assets/backupparkingApp.patch'), 'utf8');
const lines = diff.split('\n').filter(line => !/^(---|\+\+\+) /.test(line));

// The patch only adds lines: one method and its three calls. The 360 view screens (TVM*) get no call.
assert(!lines.some(line => line[0] === '-'));
// CMU BusyBox patch rejects the method's hunk when an added line equals the blank context line above it.
assert(!lines.includes('+'));
const hunks = lines.join('\n').split(/^@@ .*\n/m).slice(1);
const calls = hunks.filter(hunk => /^\+\s+this\._hideButtonsUntilInput\(\);$/m.test(hunk));
assert.equal(calls.length, 3);
assert.equal(hunks.length, 4);
const method = hunks[3].split('\n').filter(line => line[0] === '+').map(line => line.slice(1)).join('\n');

function page() {
    const listeners = {}, received = [], timers = new Map();
    let nextTimer = 1;
    const buttons = {style: {}};
    const template = {
        screenSettings2Ctrl: {divElt: buttons},
        divElt: {addEventListener(type, handler, capture) { assert.equal(capture, true); listeners[type] = handler; }},
        handleControllerEvent(eventId) { assert.equal(this, template); received.push(eventId); return 'stock'; }
    };
    const sandbox = {
        backupparkingApp: function () {},
        setTimeout(callback, delay) { assert.equal(delay, 5000); timers.set(nextTimer, callback); return nextTimer++; },
        clearTimeout(id) { timers.delete(id); }
    };
    vm.runInNewContext(method, sandbox);
    const app = new sandbox.backupparkingApp();
    app._currentContextTemplate = template;
    app._hideButtonsUntilInput();
    return {
        received, timers,
        send: eventId => template.handleControllerEvent(eventId),
        // Returns whether the touch reaches the button under it.
        touch(type) { let stopped = false; listeners[type]({stopPropagation() { stopped = true; }}); return !stopped; },
        visible: () => { assert(['0', '1'].includes(buttons.style.opacity)); return buttons.style.opacity === '1'; },
        idle() { assert.equal(timers.size, 1); const [callback] = timers.values(); timers.clear(); callback(); }
    };
}

// Focus and mode changes sent by the framework are not input.
let p = page();
assert.equal(p.visible(), false);
for (const id of ['acceptFocusInit', 'controllerActive', 'touchActive', 'lostFocus']) {
    assert.equal(p.send(id), 'stock');
}
assert.equal(p.visible(), false);
assert.equal(p.timers.size, 0);

// Press, tilt and rotate: the first one only shows the buttons, including its release.
for (const id of ['select', 'left', 'right', 'up', 'down']) {
    p = page();
    assert.equal(p.send(id + 'Start'), 'consumed');
    assert.equal(p.visible(), true);
    assert.equal(p.send(id), 'consumed');
    assert.deepEqual(p.received, []);
    assert.equal(p.send(id + 'Start'), 'stock');
    assert.equal(p.send(id), 'stock');
    assert.deepEqual(p.received, [id + 'Start', id]);
}
for (const id of ['cw', 'ccw']) {
    p = page();
    assert.equal(p.send(id), 'consumed');
    assert.equal(p.visible(), true);
    assert.equal(p.send(id), 'stock');
}

// A lost release must not swallow a later press.
p = page();
p.send('selectStart');
p.send('leftStart'); p.send('left');
p.send('selectStart'); p.send('select');
assert.deepEqual(p.received, ['leftStart', 'left', 'selectStart', 'select']);

// The buttons hide after 5 seconds without input, but never while something is pressed.
p = page();
p.send('cw'); p.idle();
assert.equal(p.visible(), false);
p.send('cw'); p.send('selectStart');
assert.equal(p.timers.size, 0);
assert.equal(p.send('select'), 'stock');
p.idle();
assert.equal(p.visible(), false);

// Touch works the same way.
p = page();
assert.equal(p.touch('mousedown'), false);
assert.equal(p.visible(), true);
assert.equal(p.timers.size, 0);
p.touch('mouseup');
assert.equal(p.touch('mousedown'), true);
p.touch('mouseup'); p.idle();
assert.equal(p.visible(), false);
assert.equal(p.touch('mousedown'), false);
console.log('REVERSE_CAMERA_BUTTONS_PASSED: first input only shows the buttons, 5 s idle hide, held input, touch, additive patch.');
