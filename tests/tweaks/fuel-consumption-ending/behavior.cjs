// Run the ending timer from the shipped diff with mocked timers; no vehicle runtime.
// The time is 7 s, or the one from the Fuel Consumption settings (window.mzdFuelScreen.ending_delay,
// whole seconds 3-30).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const diff = fs.readFileSync(path.join(root, 'usb/tweaks/fuel-consumption-ending/assets/change.patch'), 'utf8');
const lines = diff.split('\n');
const removed = lines.filter(line => line[0] === '-' && !line.startsWith('---')).map(line => line.slice(1));
assert.deepEqual(removed, ['    this.endingTimer = setTimeout(this._stopEndingTimer.bind(this), 5000);'], 'only the 5 s timer line is replaced');

// New side of the timer function: context and added lines from its definition to the closing brace.
const newSide = lines.filter(line => (line[0] === ' ' || line[0] === '+') && !line.startsWith('+++')).map(line => line.slice(1));
const start = newSide.findIndex(line => line.startsWith('ecoenergyApp.prototype._startEndingTimer = function()'));
const end = newSide.findIndex((line, i) => i > start && line === '};');
assert(start >= 0 && end > start, 'timer function found in the diff');
const source = newSide.slice(start, end + 1).join('\n');

function run(screen) {
    const timers = [];
    const sandbox = {
        setTimeout(fn, ms) { timers.push(ms); return timers.length; },
        Math
    };
    // Older MZD Tweaks versions still set their own time: it has no effect.
    sandbox.window = { mzdTweaks: { fuel_ending_delay: 12 } };
    if (screen) { sandbox.window.mzdFuelScreen = screen; }
    sandbox.ecoenergyApp = function () {};
    sandbox.ecoenergyApp.prototype._stopEndingTimer = function () {};
    vm.runInNewContext(source, sandbox);
    const app = new sandbox.ecoenergyApp();
    app._startEndingTimer();
    assert.equal(timers.length, 1, 'one timer');
    return timers[0];
}

assert.equal(run(undefined), 7000, 'no Fuel Consumption Values: 7 s');
assert.equal(run({}), 7000, 'no time set: 7 s');
assert.equal(run({ ending_delay: 3 }), 3000, 'lowest value');
assert.equal(run({ ending_delay: 10 }), 10000, 'chosen value');
assert.equal(run({ ending_delay: 30 }), 30000, 'highest value');
for (const bad of [2, 31, 0, -7, 7.5, NaN, Infinity, '10', null, true]) {
    assert.equal(run({ ending_delay: bad }), 7000, 'invalid value ' + String(bad) + ' keeps 7 s');
}
// The value is read when the ending screen starts, so a change applies without a reboot.
const screen = { ending_delay: 5 };
assert.equal(run(screen), 5000);
screen.ending_delay = 15;
assert.equal(run(screen), 15000);
// ES5 only: the Opera browser of the CMU has no let/const/arrow functions.
assert(!/\b(let|const)\b|=>/.test(source), 'ES5 syntax');
console.log('FUEL_ENDING_BEHAVIOR_PASSED: 7 s default, Fuel Consumption setting from 3 to 30 s, MZD Tweaks time ignored, invalid values ignored, read at every start, ES5.');
