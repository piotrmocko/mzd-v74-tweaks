// Exercise the actual patched context from the shipped diff; no vehicle runtime.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const diff = fs.readFileSync(path.join(root, 'usb/tweaks/disclaimer/assets/systemApp.patch'), 'utf8');
let inHunk = false, before = '', after = '';
for (const line of diff.split('\n')) {
    if (line.startsWith('@@ ')) { inHunk = true; continue; }
    if (!inHunk) continue;
    if (line[0] === ' ' || line[0] === '-') before += line.slice(1) + '\n';
    if (line[0] === ' ' || line[0] === '+') after += line.slice(1) + '\n';
}
function contextBlock(text) {
    const start = text.search(/^\s*"Disclaimer"\s*:/m);
    const marker = '}, // end of Disclaimer';
    assert(start >= 0);
    const end = text.indexOf(marker, start);
    assert(end > start);
    return text.slice(start, end + 2);
}

// Models of the factory methods the context calls. The patch does not ship or change them.
const calls = [];
const timers = new Map();
let nextTimer = 1;
const send = (app, event) => { calls.push([app, event]); };
const app = {
    _disclaimerTime: {timeoutId: null},
    _disclaimerTimedout() {
        send('system', 'Timeout');
        this._disclaimerTime.timeoutId = sandbox.setTimeout(this._disclaimerTimedout.bind(this), 3500);
    },
    _noLongerDisplayedDisclaimer() {
        if (this._disclaimerTime.timeoutId) sandbox.clearTimeout(this._disclaimerTime.timeoutId);
        this._disclaimerTime.timeoutId = null;
    },
    _displayedDisclaimerOut() { send('system', 'NotifyDisclaimerEnd'); }
};
const sandbox = {
    app,
    framework: {sendEventToMmui: send},
    setTimeout(callback, delay) { timers.set(nextTimer, {callback, delay}); return nextTimer++; },
    clearTimeout(id) { timers.delete(id); }
};
function fireTimer() {
    assert.equal(timers.size, 1);
    const [id, timer] = [...timers][0];
    timers.delete(id);
    timer.callback();
}
function takeCalls() { return calls.splice(0); }

const context = vm.runInNewContext(
    '(function () { return {' + contextBlock(after) + '}; }).call(app)', sandbox).Disclaimer;
assert.equal(context.template, 'NoCtrlTmplt');
assert.equal(context.hideHomeBtn, true);
assert.equal(context.properties.statusBarVisible, false);
assert.equal(context.properties.customBgImage, 'common/images/FullTransparent.png');
assert.equal(context.properties.visibleSurfaces.join(','), 'TRANLOGO_SURFACE,TRANLOGOEND_SURFACE');
assert.equal(context.controlProperties, undefined, 'the stock dialog must not remain');

// The context can be shown again by a quick start, so every pass must behave the same.
for (let pass = 0; pass < 2; pass++) {
    context.readyFunction();
    assert.deepEqual(takeCalls(), [['common', 'Global.Yes']],
        'the answer must not stop the startup animation or report the end of the disclaimer');

    assert.equal(typeof context.displayedFunction, 'function', 'a lost answer needs a retry');
    context.displayedFunction();
    assert.deepEqual(takeCalls(), []);
    assert.equal([...timers.values()][0].delay, 3500);
    if (pass === 0) {
        fireTimer();
        fireTimer();
        assert.deepEqual(takeCalls(), [['system', 'Timeout'], ['system', 'Timeout']]);
    }

    context.noLongerDisplayedFunction();
    context.contextOutFunction();
    assert.deepEqual(takeCalls(), [['system', 'DisposeIntroVideo'], ['system', 'NotifyDisclaimerEnd']]);
    assert.equal(timers.size, 0, 'no retry may remain after the disclaimer has closed');
}

// The framework can handle a queued screen change first; displayedFunction is not called then.
context.readyFunction();
context.noLongerDisplayedFunction();
context.contextOutFunction();
assert.deepEqual(takeCalls(), [['common', 'Global.Yes'], ['system', 'DisposeIntroVideo'], ['system', 'NotifyDisclaimerEnd']]);
assert.equal(timers.size, 0);

// The diff replaces one context only, not the surrounding SystemWarning entry.
assert.match(before, /Dialog3Tmplt/);
assert.equal(diff.split('\n').filter(line => line.startsWith('@@ ')).length, 1);
assert(!diff.split('\n').some(line => /^[+-].*"SystemWarning"/.test(line)));
console.log('DISCLAIMER_BEHAVIOR_PASSED: immediate answer, retry, animation kept until the next screen, single-context scope.');
