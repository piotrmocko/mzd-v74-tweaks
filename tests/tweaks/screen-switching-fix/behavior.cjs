// Run the lines of the shipped diff, before and after the change, inside a small model of the 74.00.324 handler.
// The queue model is synthetic (no firmware file is shipped); see development/tweaks/screen-switching-fix.md for its rules.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const diff = fs.readFileSync(path.join(root, 'usb/tweaks/screen-switching-fix/assets/Websockets.patch'), 'utf8');

let inHunk = false, before = '', after = '';
for (const line of diff.split('\n')) {
    if (line.startsWith('@@ ')) { inHunk = true; continue; }
    if (!inHunk) continue;
    if (line[0] === ' ' || line[0] === '-') before += line.slice(1) + '\n';
    if (line[0] === ' ' || line[0] === '+') after += line.slice(1) + '\n';
}
assert.equal(diff.split('\n').filter(line => line.startsWith('@@ ')).length, 1);

// The hunk ends at the condition of the ctxtChg branch, so the model continues with that branch.
const handler = (hunk) => `(function (data) {
    var target = this._isTargetMsg(data);
    var jsonStr = target ? data.substring(0, data.length - 1) : data;
    var seq = target ? data.charCodeAt(data.length - 1) : -1;
    this.received++;
    if (this.received === 50) {
        this.received = 0;
        this.queue.forEach(function (entry) { this._doRouteMmuiMsg(entry); }, this);
        this.queue = [];
    }
${hunk}
            {
                if (this.queue.length === 0) { this.expected = seq; this._doRouteMmuiMsg(jsonStr); }
                else if (this.expected === seq) this._doRouteMmuiMsg(jsonStr);
                else this.queue.push(jsonStr);
            }
            else
            {
                var focus = /focusStack/.test(jsonStr);
                if (this.expected === seq && (focus || this.focused === seq)) {
                    this._doRouteMmuiMsg(jsonStr);
                    if (focus) this.focused = seq;
                } else {
                    if (this.queue.length === 0) this.received = 0;
                    this.queue.push([jsonStr, seq]);
                    this.expected = seq;
                }
            }
        }
        else
        {
            this._doRouteMmuiMsg(jsonStr);
        }
})`;

const TYPES = {c: 'ctxtChg', f: 'focusStack', t: 'transition', m: 'msg'};
// Sends one message per letter, numbered like the 74.00.324 sender: only ctxtChg raises the number.
function deliver(hunk, letters, seq = 0) {
    const routed = [], sent = [];
    const socket = {
        queue: [], expected: 0, focused: 0, received: 0,
        _isTargetMsg: (text) => /ctxtChg|focusStack|transition/.test(text),
        _isCtxtChg: (text) => /ctxtChg/.test(text),
        _doRouteMmuiMsg(text) { try { routed.push(JSON.parse(text).id); } catch (e) { /* the stock code drops it too */ } }
    };
    const onmessage = vm.runInNewContext(handler(hunk));
    [...letters].forEach((letter, i) => {
        if (letter === 'c') seq = (seq + 1) & 127;
        const text = JSON.stringify({msgType: TYPES[letter], id: letter + i});
        sent.push(letter + i);
        onmessage.call(socket, letter === 'm' ? text : text + String.fromCharCode(seq));
    });
    return {sent, routed};
}

const normal = 'cft'.repeat(20);
// Sequences the stock handler gets right stay right.
for (const letters of [normal, 'cftftcft', 'tcft'.repeat(3), 'mcmftm', 'cft'.repeat(130)]) {
    for (const hunk of [before, after]) {
        const {sent, routed} = deliver(hunk, letters);
        assert.deepEqual(routed, sent, letters);
    }
}
// Sequences where the stock handler loses or delays messages.
for (const [name, letters, start] of [
    ['transition between ctxtChg and focusStack', 'cftctftcft', 0],
    ['transition without focusStack', 'cftct' + normal, 0],
    ['GUI connects while MMUI is running', 'ft' + normal, 57]
]) {
    const stock = deliver(before, letters, start), fixed = deliver(after, letters, start);
    assert(stock.routed.length < stock.sent.length, name + ': the stock model must lose messages');
    assert.deepEqual(fixed.routed, fixed.sent, name);
}
console.log('SCREEN_SWITCHING_FIX_BEHAVIOR_PASSED: every message delivered once, in order, without its sequence byte.');
