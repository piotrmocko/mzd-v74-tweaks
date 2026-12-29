/* G Monitor view of the Vehicle Monitor: the forces, their highest values and the drawing. Knows nothing about the page
 * around it; resident.js shows it over the fuel screen:
 *   var monitor = MzdGMonitor.create(node, {request: fn(operation, args, callback), t: fn(key, fallback), comma: bool, layout: {}, rings: [..]});
 *   monitor.start(); monitor.reset(); monitor.stop();   (reset: the highest forces; the button belongs to the page)
 * request: sample {after} (forces and engine speed), values (temperatures), keep {state}, kept.
 * layout: places that differ from LAYOUT / WIDE_LAYOUT (buttons on the right).
 * rings: what the six places of WIDE_LAYOUT show, as in RINGS (null: the place stays empty); without it RINGS.
 * The look is in css/g-monitor.css (also for body.widescreen and the MZD Tweaks themes); the page has to load it.
 * Screen directions in g: x to the right, y down; accelerating is up, braking down, a left turn to the left. */
(function (global) {
    'use strict';
    var SMALL = 0.5, LARGE = 1;          // full circle in g; the large one stays until the highest forces are reset
    var POLL = 100, FRAME = 40, SAVE = 500, VALUES = 5000, SPEED = 300;   // ms; VALUES: temperatures, SPEED: engine speed
    // Zero point, in samples of 0.1 s: SPAN for the change of speed, then the weights of the running means.
    var SPAN = 5, SLOPE = 50, SIDE = 300, STRAIGHT = 0.05, MOST = 0.3, GRAVITY = 9.80665;
    // Standing still, less than this is the sensor's noise (car log of 12. 27., engine off: at most 0.0074 g; idling, 95 %: 0.007 g).
    var STILL = 0.015;
    // The first 62 px belong to the button column, as on the Vehicle Monitor screens. Table (from the panel's corner):
    // title, since, row: baselines, pitch: between two rows, value: end of the number, unit: its g. Rings: centres from the
    // same corner. The font sizes are in the stylesheet.
    var LAYOUT = {
        x: 540, y: 240, radius: 150, ring: 188, side: 11, below: 38, panel: 76, top: 18, waiting: 468, waitingEnd: 0,
        title: 18, since: 41, row: 78, pitch: 34, value: 196, unit: 202,
        small: 37, rings: [[52, 244], [160, 244], [52, 366], [160, 366]], number: 8, numberAbove: 5, unitBelow: 21, label: 18,
        most: { title: 212, row: 140, ring: 100, arc: 82 }     // greatest text widths in screen px
    };
    // Widescreen tweak (body.widescreen): the display stretches the 800 px picture to about 1.49 times its width. Places
    // are in the units of the stretched picture (1194 x 480, a circle is a circle): rings beside the buttons, circle, table on the other side.
    // The drawing is made narrower by WIDE, texts are not, they have a narrow font.
    var WIDE = 0.67, WIDE_LAYOUT = {
        x: 626, y: 240, radius: 165, ring: 204, side: 13, below: 43, panel: 899, top: 110, waiting: 464, waitingEnd: 1171,
        title: 24, since: 53, row: 104, pitch: 46, value: 252, unit: 260,
        small: 48, rings: [[-737, -35], [-737, 117], [-737, 269], [-607, -35], [-607, 117], [-607, 269]], number: 10, numberAbove: 6, unitBelow: 26, label: 24,
        most: { title: 188, row: 112, ring: 81, arc: 62 }
    };
    // Rings of the normal display, as on the Vehicle Monitor: range, unit (below: under the number, four digits and the unit do not fit in one
    // line). Oil values come from bt-obd.
    var RINGS = [
        { key: 'rpm', text: 'Engine speed', max: 8000, unit: 'rpm', below: true },
        { key: 'coolant', text: 'Coolant', max: 130, unit: '°C' },
        { key: 'oil', text: 'Engine oil', max: 150, unit: '°C' },
        { key: 'atf', text: 'Trans. oil', max: 150, unit: '°C' }
    ];
    function wide() { return /(^|\s)widescreen(\s|$)/.test(String(document.body && document.body.className)); }

    // Convex outline of the points; points inside it are dropped.
    function hull(points) {
        var sorted = points.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
        function half(list) {
            var out = [], i, a, b, c;
            for (i = 0; i < list.length; i += 1) {
                c = list[i];
                while (out.length > 1) {
                    a = out[out.length - 2]; b = out[out.length - 1];
                    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) { break; }
                    out.pop();
                }
                out.push(c);
            }
            out.pop();
            return out;
        }
        return sorted.length < 3 ? sorted : half(sorted).concat(half(sorted.slice().reverse()));
    }

    function createModel() {
        var zero = { forward: 0, left: 0 }, count = { forward: 0, left: 0 }, recent = [], group = [], self;
        function follow(side, value, longest) {
            count[side] = Math.min(longest, count[side] + 1);
            zero[side] = Math.max(-MOST, Math.min(MOST, zero[side] + (value - zero[side]) / count[side]));
        }
        // No leveling by hand. Forward: the sensor also feels the slope of the road, the change of the speed does not; the
        // slow mean of their difference is the slope. Sideways: the mean at a standstill and while driving straight on.
        // (Drive of 12. 09.: forward offset -0.004 g, 0.038 g on a slope; sideways a steady 0.02 g.)
        function learn(sample) {
            var first, middle;
            if (!(sample[5] >= 0)) { recent = []; return true; }
            recent.push(sample); if (recent.length > SPAN + 1) { recent.shift(); }
            if (recent.length <= SPAN) { return false; }
            first = recent[0]; middle = recent[3];
            follow('forward', middle[1] - (sample[5] - first[5]) / ((sample[0] - first[0]) * 0.1) / GRAVITY, SLOPE);
            if (sample[5] === 0 || (sample[5] > 8 && Math.abs(sample[2] - zero.left) < STRAIGHT)) { follow('left', sample[2], SIDE); }
            return true;
        }
        function clear() { self.points = [[0, 0]]; self.limit = SMALL; group = []; self.changed = true; }
        self = {
            x: 0, y: 0, gas: 0, brake: false, numbers: [0, 0],
            // sample: [sequence, forward g, left g, gas 0..1, brake 0/1, speed m/s or -1]; false while the zero point is not known yet
            feed: function (sample) {
                var point;
                if (!learn(sample)) { return false; }
                self.x = zero.left - sample[2]; self.y = zero.forward - sample[1];
                if (sample[5] === 0 && self.x * self.x + self.y * self.y < STILL * STILL) { self.x = self.y = 0; }
                self.gas = sample[3]; self.brake = sample[4] === 1;
                point = [self.x, self.y];
                // the middle is always inside the kept forces: nothing to add, nothing to save
                if (self.x || self.y) {
                    self.points = hull(self.points.concat([point]));
                    if (self.points.indexOf(point) >= 0) { self.changed = true; }
                }
                if (Math.sqrt(self.x * self.x + self.y * self.y) > SMALL) { self.limit = LARGE; }
                // The numbers show the mean of three samples (about 0.3 s), so they stay readable.
                group.push(point);
                if (group.length >= 3) {
                    self.numbers = [(group[0][0] + group[1][0] + group[2][0]) / 3, (group[0][1] + group[1][1] + group[2][1]) / 3];
                    group = [];
                }
                return true;
            },
            clear: clear,
            // after a pause the car may stand on another slope
            gap: function () { recent = []; group = []; count.forward = 0; },
            peaks: function () {
                var out = { up: 0, down: 0, left: 0, right: 0 }, i, p;
                for (i = 0; i < self.points.length; i += 1) {
                    p = self.points[i];
                    out.up = Math.max(out.up, -p[1]); out.down = Math.max(out.down, p[1]);
                    out.left = Math.max(out.left, -p[0]); out.right = Math.max(out.right, p[0]);
                }
                return out;
            },
            state: function () { return { points: self.points, limit: self.limit, left: zero.left, count: count.left }; },
            restore: function (state) {
                if (!state || !state.points || !state.points.length) { return; }
                self.points = hull(self.points.concat(state.points));
                if (state.count > count.left) { zero.left = state.left; count.left = state.count; }
                self.limit = Math.max(self.limit, state.limit === LARGE ? LARGE : SMALL); self.changed = true;
            }
        };
        clear();
        return self;
    }

    // Builds the SVG once; afterwards only attributes and texts that changed are written (the CMU is slow).
    function createScreen(node, options) {
        var L = {}, key, t = options.t, last = {}, serial = 0, fits = [], across = wide() ? WIDE : 1, base = wide() ? WIDE_LAYOUT : LAYOUT;
        for (key in base) { if (base.hasOwnProperty(key)) { L[key] = options.layout && options.layout[key] !== undefined ? options.layout[key] : base[key]; } }
        function element(parent, name, look, attributes) {
            var item = document.createElementNS('http://www.w3.org/2000/svg', name), k;
            if (look) { item.setAttribute('class', look); }
            for (k in attributes) { if (attributes.hasOwnProperty(k)) { item.setAttribute(k, attributes[k]); } }
            item.gId = ++serial;
            if (parent) { parent.appendChild(item); }
            return item;
        }
        function set(item, name, value) {
            var id = item.gId + name;
            if (last[id] === value) { return; }
            last[id] = value;
            if (name === 'text') { item.textContent = value; } else { item.setAttribute(name, value); }
        }
        function text(x, y, look, value) {
            var item = element(texts, 'text', 'GMonitorText ' + look, { x: Math.round(x * across * 10) / 10, y: y });
            set(item, 'text', value);
            return item;
        }
        // A translation that is too long gets a smaller font, once the text can be measured (the page may be built out of sight).
        function limited(item, most) { fits.push([item, most]); return item; }
        function fitTexts() {
            var i, width, size;
            if (!fits.length || typeof fits[0][0].getComputedTextLength !== 'function' || !(fits[0][0].getComputedTextLength() > 0)) { return; }
            for (i = 0; i < fits.length; i += 1) {
                width = fits[i][0].getComputedTextLength(); size = parseFloat(global.getComputedStyle(fits[i][0], null).fontSize);
                if (width > fits[i][1] && size > 0) { fits[i][0].style.fontSize = Math.max(11, Math.floor(size * fits[i][1] / width * 2) / 2) + 'px'; }
            }
            fits = [];
        }
        function number(value) { value = Math.max(0, value).toFixed(2); return options.comma ? value.replace('.', ',') : value; }
        function on(degrees, radius) {
            var a = degrees * Math.PI / 180;
            return (L.x + radius * Math.cos(a)).toFixed(1) + ' ' + (L.y + radius * Math.sin(a)).toFixed(1);
        }
        function arc(from, to) { return 'M' + on(from, L.ring) + 'A' + L.ring + ' ' + L.ring + ' 0 0 ' + (to > from ? 1 : 0) + ' ' + on(to, L.ring); }

        var svg = element(null, 'svg', 'GMonitor', { viewBox: '0 0 800 480', width: 800, height: 480 });
        var narrow = across === 1 ? {} : { transform: 'scale(' + across + ' 1)' };
        var shapes = element(svg, 'g', '', narrow), texts = element(svg, 'g', ''), front = element(svg, 'g', '', narrow);
        var R = L.radius, P = L.panel, Q = L.top, diagonal = Math.SQRT1_2;
        element(shapes, 'circle', 'GMonitorDisc', { cx: L.x, cy: L.y, r: R });
        element(shapes, 'circle', 'GMonitorGrid', { cx: L.x, cy: L.y, r: R / 2 });
        element(shapes, 'line', 'GMonitorGrid', { x1: L.x - R, y1: L.y, x2: L.x + R, y2: L.y });
        element(shapes, 'line', 'GMonitorGrid', { x1: L.x, y1: L.y - R, x2: L.x, y2: L.y + R });
        var outline = element(shapes, 'polygon', 'GMonitorOutline', { points: '' });
        // kind: '', 'Brake' or 'Gas', the end of the class names
        function gauge(from, to, kind, x, y, anchor, label) {
            var look = 'GMonitorArcLabel' + anchor;
            element(shapes, 'path', 'GMonitorArc GMonitorArcGround', { d: arc(from, to) });
            return {
                from: from, to: to, bar: element(shapes, 'path', 'GMonitorArc' + (kind ? ' GMonitorArc' + kind : ''), { d: '' }),
                label: limited(text(x, y, look, label), L.most.arc), dim: 'GMonitorText ' + look, lit: 'GMonitorText ' + look + ' GMonitorLit' + kind
            };
        }
        var gauges = {
            left: gauge(205, 245, '', L.x - R - 10, L.y - R + 16, ' GMonitorEnd', t('left', 'LEFT')),
            right: gauge(335, 295, '', L.x + R + 10, L.y - R + 16, '', t('right', 'RIGHT')),
            brake: gauge(155, 115, 'Brake', L.x - R - 10, L.y + R - 2, ' GMonitorEnd', t('brake', 'BRAKE')),
            gas: gauge(25, 65, 'Gas', L.x + R + 10, L.y + R - 2, '', t('gas', 'THROTTLE'))
        };
        limited(text(P, Q + L.title, 'GMonitorTitle', t('highest', 'Highest G-force')), L.most.title);
        limited(text(P, Q + L.since, 'GMonitorSince', t('since', 'since the last reset')), L.most.title);
        function row(index, label) {
            var y = Q + L.row + index * L.pitch;
            limited(text(P, y, 'GMonitorRow', label), L.most.row); text(P + L.unit, y, 'GMonitorRowUnit', 'g');
            return text(P + L.value, y, 'GMonitorPeak GMonitorEnd', '');
        }
        var peaks = {
            up: row(0, t('accelerating', 'Accelerating')), down: row(1, t('braking', 'Braking')),
            left: row(2, t('leftTurn', 'Left turn')), right: row(3, t('rightTurn', 'Right turn'))
        };
        // Three quarters of a circle, open at the bottom; share: 0..1 of it.
        function ringPath(index, share) {
            var x = P + L.rings[index][0], y = Q + L.rings[index][1], r = L.small;
            function at(part) {
                var a = Math.PI * (0.75 + 1.5 * part);
                return (x + r * Math.cos(a)).toFixed(1) + ' ' + (y + r * Math.sin(a)).toFixed(1);
            }
            return 'M' + at(0) + 'A' + r + ' ' + r + ' 0 ' + (share * 1.5 > 1 ? 1 : 0) + ' 1 ' + at(share);
        }
        var kinds = options.rings || RINGS;
        var rings = kinds.map(function (ring, index) {
            if (!ring) { return null; }
            var x = P + L.rings[index][0], y = Q + L.rings[index][1], item = {}, line;
            element(shapes, 'path', 'GMonitorRingGround', { d: ringPath(index, 1) });
            item.bar = element(shapes, 'path', 'GMonitorRing', { d: '' });
            line = text(x, y + (ring.below ? L.numberAbove : L.number), 'GMonitorRingNumber GMonitorMiddle', '');
            item.number = element(line, 'tspan'); item.unit = element(line, 'tspan', 'GMonitorRingUnit');
            if (ring.below) { text(x, y + L.unitBelow, 'GMonitorRingUnitBelow GMonitorMiddle', ring.unit); }
            limited(text(x, y + L.small + L.label, 'GMonitorRingLabel GMonitorMiddle', t(ring.key, ring.text)), L.most.ring);
            return item;
        });
        function showRing(index, value) {
            var ring = kinds[index], item = rings[index], ok = typeof value === 'number' && isFinite(value);
            var share = ok ? Math.round(Math.max(0, Math.min(1, value / ring.max)) * 100) / 100 : 0;
            set(item.bar, 'd', share > 0 ? ringPath(index, share) : '');
            set(item.number, 'text', ok ? String(ring.below ? Math.round(value / 10) * 10 : Math.round(value)) : '– –');
            set(item.unit, 'text', ok && !ring.below ? ' ' + ring.unit : '');
        }
        // waitingEnd: it ends at the table's edge, where the long translations have no room to its right
        var waiting = text(L.waitingEnd || P, L.waiting, 'GMonitorWaiting' + (L.waitingEnd ? ' GMonitorEnd' : ''), t('waiting', "Waiting for the car's data"));
        var halfX = L.x - R / 2 * diagonal, halfY = L.y + R / 2 * diagonal;
        var halfScale = text(halfX + 5, halfY - 3, 'GMonitorScale', ''), fullScale = text(L.x - R * diagonal + 6, L.y + R * diagonal - 4, 'GMonitorScale', '');
        function force(x, y, anchor) {
            var look = 'GMonitorForce' + anchor;
            return { text: text(x, y, look, ''), on: 'GMonitorText ' + look, off: 'GMonitorText ' + look + ' GMonitorOff' };
        }
        var numbers = {
            up: force(L.x, L.y - R - 14, ' GMonitorMiddle'), down: force(L.x, L.y + R + L.below, ' GMonitorMiddle'),
            left: force(L.x - R - 18, L.y + L.side, ' GMonitorEnd'), right: force(L.x + R + 18, L.y + L.side, '')
        };
        var glow = element(front, 'circle', 'GMonitorGlow', { r: 17 }), dot = element(front, 'circle', 'GMonitorDot', { r: 10 });
        node.appendChild(svg);

        function showGauge(item, value, lit) {
            value = Math.max(0, Math.min(1, value));
            set(item.bar, 'd', value > 0.02 ? arc(item.from, item.from + (item.to - item.from) * Math.round(value * 100) / 100) : '');
            set(item.label, 'class', lit ? item.lit : item.dim);
        }
        function showNumber(item, value, live) {
            set(item.text, 'text', live ? number(value) : '–');
            set(item.text, 'class', live && value >= 0.005 ? item.on : item.off);
        }
        return {
            node: svg,
            values: function (values) { for (var i = 0; i < kinds.length; i += 1) { if (kinds[i]) { showRing(i, values[kinds[i].key]); } } },
            draw: function (model, live) {
                fitTexts();
                set(waiting, 'visibility', live ? 'hidden' : 'inherit');
                var high = model.peaks(), n = model.numbers, limit = model.limit, side;
                for (side in high) { if (high.hasOwnProperty(side)) { set(peaks[side], 'text', number(high[side])); } }
                showNumber(numbers.up, -n[1], live); showNumber(numbers.down, n[1], live);
                showNumber(numbers.left, -n[0], live); showNumber(numbers.right, n[0], live);
                showGauge(gauges.left, live ? -model.x / limit : 0, live && -model.x / limit > 0.08);
                showGauge(gauges.right, live ? model.x / limit : 0, live && model.x / limit > 0.08);
                // only with the pedal down: a bump, a change of the slope or lifting off is no braking (drive of 12. 09.: 89 flashes
                // of up to 0.6 s while speeding up); the dot and the numbers still show every force
                showGauge(gauges.brake, live && model.brake ? model.y / limit : 0, live && model.brake);
                showGauge(gauges.gas, live ? model.gas : 0, live && model.gas > 0.02);
                set(halfScale, 'text', limit === LARGE ? (options.comma ? '0,5' : '0.5') : number(0.25));
                set(fullScale, 'text', limit === LARGE ? '1 g' : (options.comma ? '0,5 g' : '0.5 g'));
                if (model.changed) {
                    model.changed = false;
                    set(outline, 'points', model.points.map(function (p) {
                        var over = Math.max(1, Math.sqrt(p[0] * p[0] + p[1] * p[1]) / limit);
                        return (L.x + p[0] / over / limit * R).toFixed(1) + ',' + (L.y + p[1] / over / limit * R).toFixed(1);
                    }).join(' '));
                }
                set(dot, 'visibility', live ? 'inherit' : 'hidden'); set(glow, 'visibility', live ? 'inherit' : 'hidden');
            },
            // x, y in g; beyond the scale the dot stays on the rim
            dot: function (x, y, limit) {
                var over = Math.max(1, Math.sqrt(x * x + y * y) / limit);
                x = (L.x + x / over / limit * R).toFixed(1); y = (L.y + y / over / limit * R).toFixed(1);
                set(dot, 'cx', x); set(dot, 'cy', y); set(glow, 'cx', x); set(glow, 'cy', y);
            }
        };
    }

    function create(node, options) {
        var t = options.t || function (key, fallback) { return fallback; };
        var model = createModel(), screen = createScreen(node, { t: t, comma: options.comma, layout: options.layout, rings: options.rings });
        var active = false, generation = 0, pollTimer = null, frameTimer = null, saveTimer = null;
        var ready = false, live = false, after = null, failures = 0, shown = { x: 0, y: 0 };
        var values = {}, valuesAt = 0, speedAt = 0;

        // The dot glides to the newest sample instead of jumping ten times a second.
        function frame() {
            var dx = model.x - shown.x, dy = model.y - shown.y;
            frameTimer = null;
            if (!active || !live) { return; }
            if (Math.abs(dx) + Math.abs(dy) < 0.002) { shown.x = model.x; shown.y = model.y;
            } else { shown.x += dx * 0.4; shown.y += dy * 0.4; frameTimer = global.setTimeout(frame, FRAME); }
            screen.dot(shown.x, shown.y, model.limit);
        }
        function keep() {
            global.clearTimeout(saveTimer); saveTimer = null;
            options.request('keep', { state: model.state() }, function () {});
        }
        function draw() {
            if (model.changed && ready && saveTimer === null) { saveTimer = global.setTimeout(keep, SAVE); }
            screen.draw(model, live);
            if (frameTimer === null) { frame(); }
        }
        function missing() {
            if (live) { live = false; model.gap(); draw(); }
            values.rpm = values.pedal = null; screen.values(values);
        }
        function received(result) {
            var list = result.samples || [], time = new Date().getTime(), i;
            after = result.sequence;
            if (!result.live) { missing(); return; }
            // Live only with a usable sample of this screen, never with the zeros of an empty model.
            for (i = 0; i < list.length; i += 1) { if (model.feed(list[i])) { live = true; } }
            if (list.length) { draw(); }
            // three times a second is enough for a readable number
            if (time < speedAt || time - speedAt >= SPEED) {
                speedAt = time; values.rpm = result.rpm;
                // the pedal of the newest sample (0..1); under 2 % reads 0, as on the control screen (engine.lua)
                if (list.length) { values.pedal = list[list.length - 1][3] < 0.02 ? 0 : list[list.length - 1][3] * 100; }
                screen.values(values);
            }
        }
        // only the values of the rings on the screen (engine speed and pedal come with the samples)
        var asked = (options.rings || RINGS).filter(function (ring) { return ring && ring.key !== 'rpm' && ring.key !== 'pedal'; }).map(function (ring) { return ring.key; });
        // The temperatures change slowly; without an answer the rings show dashes.
        function askValues() {
            var mine = generation, time = new Date().getTime();
            if (!asked.length) { return; }
            if (time >= valuesAt && time - valuesAt < VALUES) { return; }
            valuesAt = time;
            options.request('values', { want: asked }, function (error, result) {
                var got = !error && result && result.values || {};
                if (mine !== generation) { return; }
                values.coolant = got.coolant; values.intake = got.intake; values.oil = got.oil; values.atf = got.atf;
                screen.values(values);
            });
        }
        // One request at a time; mine is outdated after stop().
        function ask(operation, args, handler) {
            var mine = generation, began = new Date().getTime();
            options.request(operation, args, function (error, result) {
                var wait = POLL;
                if (mine !== generation) { return; }
                if (error || !result) {
                    failures += 1; wait = Math.min(2000, 250 * failures);
                    if (failures >= 3) { missing(); }
                } else { failures = 0; handler(result); }
                pollTimer = global.setTimeout(poll, Math.max(20, wait - (new Date().getTime() - began)));
            });
        }
        // The kept forces and side zero point come first.
        function poll() {
            if (ready) { askValues(); ask('sample', after === null ? {} : { after: after }, received); return; }
            ask('kept', {}, function (result) { model.restore(result.state); ready = true; draw(); });
        }
        draw(); screen.values(values);
        return {
            start: function () {
                if (active) { return; }
                active = true; generation += 1; failures = 0; after = null; valuesAt = 0; values = {}; screen.values(values); draw(); poll();
            },
            stop: function () {
                if (!active) { return; }
                active = false; generation += 1; live = false; model.gap();
                global.clearTimeout(pollTimer); global.clearTimeout(frameTimer);
                frameTimer = null;
                if (ready) { keep(); }
            },
            reset: function () { model.clear(); draw(); }
        };
    }
    global.MzdGMonitor = { create: create, createModel: createModel, hull: hull };
}(window));
