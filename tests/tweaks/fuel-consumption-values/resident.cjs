// Resident without a browser page: registration, trip requests, settings, the control screen and the stock fallback.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assets = path.resolve(__dirname, '../../../usb/tweaks/fuel-consumption-values/assets');
const source = fs.readFileSync(path.join(assets, 'resident.js'), 'utf8');
const LOCALES = 'ar_SA bg_BG cn_HK cs_CS da_DK de_DE el_GR en_AU en_UK en_US es_ES es_MX et_EE fi_FI fr_CN fr_FR he_IL hr_HR hu_HU id_ID it_IT ja_JP lt_LT lv_LV mn_TW ms_MY nl_NL no_NO pl_PL pt_BR pt_PT ro_RO ru_RU sk_SK sr_RS sv_SE th_TH tr_TR uk_UA zh_CN zh_TW'.split(' ');

// A canvas context that accepts every drawing call.
const context = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
// setProperty and removeProperty of a style; priority: the properties set with !important
const style = () => Object.defineProperties({}, {
    priority: { value: {} },
    setProperty: { value(k, v, important) { this[k.replace(/-(.)/g, (m, c) => c.toUpperCase())] = v; this.priority[k] = important || ''; } },
    removeProperty: { value(k) { delete this[k.replace(/-(.)/g, (m, c) => c.toUpperCase())]; delete this.priority[k]; } } });
function node(tag) {
    return { tagName: tag, style: style(), children: [], className: '', offsetWidth: 10, offsetHeight: 10, offsetLeft: 0, offsetTop: 0, offsetParent: null, parentNode: null,
        appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
        insertBefore(c) { return this.appendChild(c); },
        removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; },
        get firstChild() { return this.children[0]; }, get lastChild() { return this.children[this.children.length - 1]; },
        get childNodes() { return this.children; },
        addEventListener(t, f) { this.on = this.on || {}; (this.on[t] = this.on[t] || []).push(f); }, getContext: context, toDataURL: () => 'data:image/png;base64,',
        getBoundingClientRect: () => ({ left: 0, top: 64, width: 10, height: 10 }),
        querySelector: () => null, getElementsByTagName: () => [],
        text() { return this.data !== undefined ? this.data : this.children.map(c => c.text()).join('|'); } };
}
function page({ broken = false, loaded = false, build = false, runtime = null } = {}) {
    const p = { logs: [], requests: [], engine: [], want: [], refresh: [], ctxt: 'FuelConsumption', timers: new Map(), registered: 0, sent: [], routed: [] };
    let serial = 0, host, dispose;
    const add = f => { p.timers.set(++serial, f); return serial; }, drop = id => p.timers.delete(id);
    function FuelConsumptionCtrl(extra) {
        this.uiaId = 'ecoenergy';
        this.properties = { mode: 'normal', cumulativeFuelConfig: { yAxisLabelId: 'lkm', yAxisLimitValue: 15 }, fuelEfficiencyData: { fuelEfficiency: '9.9' } };
        Object.assign(this.properties, extra || {});
        this.parentDiv = node(); this.divElt = node(); this.umpPanelDiv = node(); this._createStructure();
    }
    for (const n of ['_createStructure', 'cleanUp', 'initializeCurrentDriveFuelGraph', 'initializeCurrentDriveFuelGraphRight', 'insertCurrentDriveFuelGraph', 'insertCurrentDriveFuelGraphRight',
        'initializeCumulativeFuelGraph', 'insertCurrentCumulativeFuelGraph', 'updateCurrentCumulativeFuelGraph', 'setFuelEfficiency', 'setUnitInformation', 'handleControllerEvent']) { FuelConsumptionCtrl.prototype[n] = () => 'stock'; }
    FuelConsumptionCtrl.prototype.toggleUmpPanel = () => 'stock panel';
    // The control screen: stock i-stop icons as elements with the stock class names.
    function EcoStatusCtrl(style, standby) {
        this.properties = { ctrlStyle: style, fuelEfficiencyData: { fuelEfficiency: '7.8', fuelEfficiencyUnit: 'L100KM' }, subMap: {} };
        this.divElt = node(); this.controlDiv = node(); this._iStopMode = 'Status';
        ['Engine', 'Battery', 'AC'].forEach((k, i) => { const e = node(); e.className = 'EcoStatusCtrl_iStop_Status_' + k + (standby[i] ? '_Glow' : ''); this['iStopStatus' + k] = e; });
        this._createStructure();
    }
    for (const n of ['_createStructure', 'cleanUp', 'setFuelEfficiency', 'setIStopStatus', 'setIStopMode', 'setIStopError', 'setIStopTime', 'setIEloopData', 'setCylinderStatus', 'handleControllerEvent']) { EcoStatusCtrl.prototype[n] = () => 'stock'; }
    EcoStatusCtrl.prototype.toggleUmpPanel = () => 'stock panel';
    EcoStatusCtrl.prototype._translateString = (a) => a === 'L100KM' ? 'L/100km' : a;
    function GuiFramework() {}
    // build: like the stock framework when this control is the last file of a template, the first instance is made inside the call.
    GuiFramework.prototype.registerCtrlLoaded = name => { p.registered++; if (build && name === 'FuelConsumptionCtrl') { p.first = new FuelConsumptionCtrl(); } return 'registered'; };
    GuiFramework.prototype.registerAppLoaded = () => 'app';
    function ecoenergyApp() {}
    Object.assign(ecoenergyApp.prototype, { _populateSettingList() {}, _ecoSettingsReady() {}, _ecoResetConfirmReady() {}, _listItemClickCallback() { return 'stock'; } });
    const list = { dataList: null, updates: 0, setDataList(d) { this.dataList = d; }, updateItems() { this.updates++; }, setTitle(t) { this.title = t.text1; }, _manageFocus(f) { this.focus = f; } };
    p.list = list;
    const app = Object.assign(new ecoenergyApp(), { _globalUnit: 'L100KM', _cachedResetToggleStatus: 0, _umpButtonConfigFuel: {}, _umpButtonConfigEcoStatus: {}, _umpDefaultSelectCallback: (c, id) => p.sent.push(id), _currentContextTemplate: { list2Ctrl: list } });
    p.app = app;
    const sys = { _masterApplicationDataList: { items: [{ appData: { appName: 'mzd-gui-module-mzd-tweaks', isVisible: true } }, { appData: { appName: 'mzd-gui-module-fuel-consumption-values', isVisible: true } }] } };
    p.appsRow = n => sys._masterApplicationDataList.items[n].appData.isVisible;
    // The stock i-stop pictures load as images: one that never finishes loading is enough here.
    function Image() { this.complete = false; this.width = 0; this.addEventListener = () => {}; }
    const win = { GuiFramework, Image, setInterval: add, clearInterval: drop, setTimeout: f => { const id = add(() => { drop(id); f(); }); return id; }, clearTimeout: drop, isFinite, parseFloat, Math, JSON,
        framework: { getAppInstance: id => (id === 'ecoenergy' ? app : id === 'system' ? sys : null), getCurrentApp: () => 'ecoenergy', getCurrCtxtId: () => p.ctxt,
            sendEventToMmui: (uia, id) => p.sent.push(id), routeMmuiMsg: m => { p.routed.push(m.ctxtId || m.msgType); return 'routed'; }, _setStatusBar: (uia, id) => { p.title = [uia, id, p.icon && p.icon.style.visibility]; },
            localize: { getCurrentLanguage: () => { if (broken) { throw new Error('injected'); } return 'en_UK'; }, getLocStr: (a, id) => ({ lkm: 'L/100km', Km: 'km', Average: 'Average' }[id] || id) } },
        document: { createElement: node, createTextNode: data => Object.assign(node(), { data }), querySelector: () => null, getElementsByTagName: () => [node()], head: p.head = node() },
        MzdGuiResidents: { loadStylesheet: (id, href) => { p.css = p.css || href; }, register: (id, factory) => { assert.equal(id, 'fuel-consumption-values'); factory({ log: m => p.logs.push(m), onDispose: f => { dispose = f; },
            service: { request: (op, args, cb) => { if (op === 'engine') { p.engine.push(cb); p.want.push(args && args.want); return; } if (op === 'refresh') { p.refresh.push(cb); return; } assert.equal(op, 'trip'); p.requests.push(cb); } } }); } },
        MzdSettingsHost: { create: (ctx, options) => { host = options; return { save: (k, v) => p.sent.push(k + '=' + v) }; } } };
    win.window = win; if (runtime) { win.MzdGuiRuntime = runtime; }
    if (loaded) { win.FuelConsumptionCtrl = FuelConsumptionCtrl; win.EcoStatusCtrl = EcoStatusCtrl; }
    vm.runInNewContext(source, win);
    win.FuelConsumptionCtrl = FuelConsumptionCtrl; win.EcoStatusCtrl = EcoStatusCtrl;
    p.win = win;
    p.load = name => new GuiFramework().registerCtrlLoaded(name || 'FuelConsumptionCtrl');
    p.open = extra => new FuelConsumptionCtrl(extra);
    p.control = (style, standby) => new EcoStatusCtrl(style, standby || [true, true, false]);
    p.run = () => { for (const [id, f] of [...p.timers]) { if (!/result/.test(String(f))) { f(); } } };
    p.set = s => host.onState(s); p.dispose = () => dispose(); p.sync = host.syncOnStart;
    return p;
}

// Trip values, the empty list written as an object, refresh while open and no timer left after closing.
let p = page(), c, text;
assert.equal(p.sync, true); assert.equal(p.load(), 'registered'); p.load(); assert.equal(p.registered, 2);
c = p.open(); assert.equal(c.divElt.style.display, 'none'); assert.equal(p.requests.length, 1);
text = () => c._screen.body.text();
assert(text().includes('9.9') && text().includes('--.-'), 'Stock average and no litres before the first answer');
p.requests[0]('', { trip: { litres: 1.2726, km: 18.299, minutes: {} } }); p.run();
assert(text().includes('7.0') && text().includes('1.27') && text().includes('18.3') && !text().includes('9.9'), text());
[...p.timers.values()].find(f => /result/.test(String(f)))(); assert.equal(p.requests.length, 2);
p.requests[1]('Service is unavailable.'); p.run(); assert(text().includes('1.27'), 'A failed refresh keeps the last trip');
assert.equal(c.cleanUp(), 'stock'); assert.equal([...p.timers.values()].filter(f => !/later|retry/.test(String(f))).length <= 1, true); p.requests[1]('', { trip: null });

// A service that stops answering: one missed request keeps the trip, then the dashes come; a new answer brings it back.
for (const silent of [false, true]) {
    p = page(); let clock = 1e6; p.win.Date = function () { this.getTime = () => clock; }; p.load(); c = p.open();
    const tick = () => { clock += 10000; [...p.timers.values()].find(f => /result/.test(String(f)))(); if (!silent) { p.requests[p.requests.length - 1]('Service is unavailable.'); } p.run(); };
    p.requests[0]('', { trip: { litres: 1.2726, km: 18.299, minutes: [] } }); p.run(); assert(text().includes('1.27'));
    tick(); assert(text().includes('1.27'), 'one missed answer'); tick(); assert(!text().includes('1.27') && text().includes('--.-'), text());
    p.requests[p.requests.length - 1]('', { trip: { litres: 1.5, km: 20, minutes: [] } }); p.run(); assert(text().includes('1.50'), text()); c.cleanUp();
    clock += 3600000; c = p.open(); assert(text().includes('1.50'), 'opened again: no dashes before the first answer'); c.cleanUp();
}

// Fourth value: driving time as h:mm, whole minutes (none from an older service).
p = page(); p.load(); c = p.open(); assert(text().includes('Driving time') && text().includes('-:--'), text());
p.requests[0]('', { trip: { litres: 1.2726, km: 18.299, seconds: 3959, minutes: [] } }); p.run();
assert(text().includes('1:05') && text().includes('h:min'), text()); c.cleanUp();

// The first screen after start-up: the stock framework builds it inside registerCtrlLoaded, so the patch must be in place before that.
p = page({ build: true }); p.load(); assert(p.first && p.first._screen, 'the first fuel screen is the new one'); assert.equal(p.first.divElt.style.display, 'none');

// No counter: never zero litres.
p = page(); p.load(); c = p.open(); p.requests[0]('', { trip: null }); p.run(); assert(text().includes('9.9') && !text().includes('0.00'));

// The stock panel never opens over the screen; the controller belongs to the four buttons.
assert.equal(c.toggleUmpPanel('showPanel'), false); assert.equal(c.toggleUmpPanel('hidePanel'), 'stock panel');
const before = c._screen.buttons.focus; c.handleControllerEvent('cw'); assert.notEqual(c._screen.buttons.focus, before, 'cw moves the focus');
c.cleanUp(); assert.equal(c.toggleUmpPanel('showPanel'), 'stock panel', 'stock again after closing');

// Navigation side and the ending time for Fuel Consumption Ending Screen; an old animation setting is ignored.
p = page({ loaded: true }); p.set({ button_side: 'right', ending_delay: 10 }); c = p.open(); assert.equal(c._screen.cl, -153, 'buttons on the right: the charts at the left edge');
assert.equal(p.win.mzdFuelScreen.ending_delay, 10); c.cleanUp();
p.set({ button_side: 'left', ending_delay: 8 }); c = p.open(); assert.equal(c._screen.cl, 59); assert.equal(p.win.mzdFuelScreen.ending_delay, 7, 'invalid time: default');
p.run(); assert.equal(p.appsRow(1), false, 'Applications row hidden'); assert.equal(p.appsRow(0), true, 'Other rows stay');
p.dispose(); c = p.open(); assert.equal(c._screen, undefined); assert.notEqual(c.divElt.style.display, 'none');
assert.equal(p.appsRow(1), true, 'Applications row back after dispose');

// Cars whose configuration hides the stock Fuel Economy Monitor row (North America): the row stays, it is the only way in.
{
    const rowPage = isVisible => {
        const q = page({ loaded: true }), items = q.win.framework.getAppInstance('system')._masterApplicationDataList.items;
        const row = { appData: { appName: 'ecoenergy', isVisible } }; items.push(row);
        const msg = (appName, state) => ({ msgType: 'msg', uiaId: 'system', msgId: 'StatusMenuVisible', params: { payload: { appName, state } } });
        return { q, shown: () => row.appData.isVisible, route: (appName, state) => { const m = msg(appName, state); q.win.framework.routeMmuiMsg(m); q.win.framework.routeMmuiMsg(m); return m.params.payload.state; } };
    };
    let r = rowPage(false); r.q.run(); assert.equal(r.shown(), true, 'hidden before the start: shown');
    r.q.dispose(); assert.equal(r.shown(), false, 'hidden again after dispose');
    r = rowPage(true); r.q.run(); assert.equal(r.route('ecoenergy', 'Hidden'), 'Visible', 'hidden later: shown');
    assert.equal(r.route('idm', 'Hidden'), 'Hidden', 'other apps keep their state');
    r.q.dispose(); assert.equal(r.shown(), false, 'a queued message does not lose the stock state');
    assert.equal(r.route('ecoenergy', 'Hidden'), 'Hidden', 'stock after dispose');
    r = rowPage(true); r.q.run(); r.route('ecoenergy', 'Hidden'); r.route('ecoenergy', 'Visible'); r.q.dispose();
    assert.equal(r.shown(), true, 'a car that has the screen keeps the row');
}

// Control screen: tyre values only in demo mode, the battery percentage only from the car, i-stop icons from the stock state.
p = page({ loaded: true }); p.set({ tyre_data: 'off' }); p.load('EcoStatusCtrl');
c = p.control('iEloopiStop'); assert(c._screen, 'styled'); text = () => c._screen.layer.text();
assert(!/bar/.test(text()) && /Battery/.test(text()) && /Engine/.test(text()) && !/7\.8/.test(text()), text());
c.cleanUp(); p.set({ tyre_data: 'demo' }); c = p.control('iStopOnly');
assert(/2\.3\|  ?bar|2\.3/.test(text()) && !/Battery:/.test(text()), text());
c.cleanUp(); c = p.control('iEloopOnly'); assert(!/Engine/.test(text()), 'no i-stop row without i-stop');
// Cylinder deactivation layout and the i-stop time/error modes: the stock average and boxes stay hidden, the icons keep the last state.
c.cleanUp(); c = p.control('iEloopiStop');
const stockAvg = node(), stockCyl = node(); stockAvg.className = 'EcoStatusCtrl_WithCylinder_Value'; stockCyl.className = 'EcoStatusCtrl_WithCylinder_CylinderImage_2on4';
c.controlDiv.getElementsByTagName = () => [stockAvg, stockCyl]; c.iStopTimeFrame = node(); c.iStopErrorText = node();
c._iStopMode = 'Time'; c.setIStopMode(); p.run();
assert.equal(stockAvg.style.visibility, 'hidden', 'stock cylinder-layout average hidden'); assert.notEqual(stockCyl.style.visibility, 'hidden', 'cylinder image stays');
assert.equal(c.iStopTimeFrame.style.visibility, 'hidden'); assert.equal(c.iStopErrorText.style.visibility, 'hidden');
assert(/Engine/.test(text()) && !/7\.8/.test(text()) && !/Average/.test(text()), 'icons kept, no average on the control screen: ' + text());
// Cylinder deactivation: the stock picture as a fourth item of the icon row, the stock text and picture hidden, redrawn on a state change.
c.cleanUp(); c = p.control('iEloopiStop'); c.CylinderDeactText = node(); c.OutsideCylinderImage = node();
const cylPic = () => c._screen.layer.children.map(e => e.className || '').join(' ').match(/FuelCylinder(\d)/);
assert.equal(cylPic(), null, 'no cylinder item without the state');
c.properties.CylinderStatus = 'Cylinder_Act_2i_4'; c.setCylinderStatus(); p.run();
assert.equal(cylPic()[1], '2'); assert(/Cylinder Deactivation/.test(text()) && /Engine/.test(text()), text());
assert.equal(c.CylinderDeactText.style.visibility, 'hidden'); assert.equal(c.OutsideCylinderImage.style.visibility, 'hidden');
c.properties.CylinderStatus = 'Cylinder_Act_0_4'; c.setCylinderStatus(); p.run(); assert.equal(cylPic()[1], '0');
// Without the i-stop row (i-ELOOP only, or neither): the "i-ELOOP" logo and/or the cylinder item in the bottom outer corner (outer ink 15 px from the edge).
const corner = half => Math.round(Math.round(800 - 15 - half) - half);
const bg = re => c._screen.layer.children.find(e => re.test(e.className || ''));
c.cleanUp(); c = p.control('iEloopOnly'); c.CylinderDeactText = node(); c.OutsideCylinderImage = node(); c.InsideCylinderImage = node();
assert.equal(cylPic(), null); assert.equal(bg(/FuelIeloopLogo/).style.cssText.match(/left:(-?\d+)px/)[1], String(corner(159 / 2)), 'logo alone in the corner');
c.properties.CylinderStatus = 'Cylinder_Act_2i_4'; c.setCylinderStatus(); p.run();
assert.equal(cylPic()[1], '2'); assert(!/Engine/.test(text()) && /Cylinder Deactivation/.test(text()), text());
['CylinderDeactText', 'OutsideCylinderImage', 'InsideCylinderImage'].forEach(k => assert.equal(c[k].style.visibility, 'hidden', k + ' hidden'));
const pairW = 159 + 34 + 137 * 0.44;
assert.equal(bg(/FuelIeloopLogo/).style.cssText.match(/left:(-?\d+)px/)[1], String(corner(pairW / 2)), 'logo and cylinder item as a pair in the corner');
assert(parseInt(bg(/FuelCylinder2/).style.cssText.match(/left:(-?\d+)px/)[1], 10) > corner(pairW / 2) + 159, 'cylinder item right of the logo');
c.cleanUp(); c = p.control('NONE'); c.CylinderDeactText = node(); c.InsideCylinderImage = node();
assert(c._screen, 'neither i-stop nor i-ELOOP: own layout'); assert(!bg(/FuelIeloopLogo/) && !/Engine/.test(text()) && !/7\.8/.test(text()) && cylPic() === null, text());
c.properties.CylinderStatus = 'Cylinder_Act_4_4'; c.setCylinderStatus(); p.run();
assert.equal(cylPic()[1], '4'); assert.equal(c.InsideCylinderImage.style.visibility, 'hidden'); assert(!bg(/FuelIeloopLogo/));
assert.equal(bg(/FuelCylinder4/).style.cssText.match(/left:(-?\d+)px/)[1], String(Math.round(Math.round(785 - 137 * 0.44 / 2) - 92.5 * 0.44)), 'cylinder item alone in the corner');
c.cleanUp(); c = p.control('mHybridstyle'); assert.equal(c._screen, undefined, 'hybrid stays stock');
// No average on the control screen.
c = p.control('iEloopiStop'); assert(!c._screen.layer.children.some(e => e.text() === 'Average'), 'no average');
// Engine gauges: asked for on opening, dashes before the first answer (the car keeps its place), a missing value as dashes,
// an answer without values keeps the last ones, the poll stops with the screen.
assert(p.engine.length >= 1 && /Coolant/.test(text()) && !/88/.test(text()) && /– –/.test(text()), 'dashes before an answer: ' + text());
p.engine[p.engine.length - 1]('', { engine: { coolant: 88, pedal: 35 } }); p.run();
assert(/Coolant/.test(text()) && /88/.test(text()) && /Accelerator/.test(text()) && /35/.test(text()) && /Intake air\b/.test(text()) && /– –/.test(text()), text());
assert(!/Battery:/.test(text()), 'no battery reading: the plain title');
p.engine[p.engine.length - 1]('', { engine: { coolant: 88, pedal: 35, battery: 63.5 } }); p.run();
assert(/Battery: 64 %/.test(text()), 'the battery charge from the car next to its title: ' + text());
p.engine[p.engine.length - 1]('', { engine: {} }); p.run(); assert(/88/.test(text()) && /Battery: 64 %/.test(text()), 'a missed read keeps the last values');
// a new pedal value alone moves its ring without a rebuild (the pedal comes twice a second)
const drawn = c._screen.drawn, layerKids = c._screen.layer.children.slice();
c._screen.layer.offsetWidth = 0;                       // out of view: the value at once, no slide
p.engine[p.engine.length - 1]('', { engine: { coolant: 88, pedal: 72, battery: 63.5 } }); p.run(); c._screen.layer.offsetWidth = 10;
assert(/72/.test(text()) && !/35/.test(text()), 'the new pedal value: ' + text());
assert.equal(c._screen.drawn, drawn, 'same key: no rebuild'); assert(layerKids.every(e => c._screen.layer.children.includes(e)), 'no element made anew');
// Gauge places from the settings: engine speed in place 2 (rounded to 10 rpm), place 3 off; only rpm is asked for fast
assert.equal(JSON.stringify(p.want[p.want.length - 1]), '["coolant","pedal","intake","battery"]', 'default gauges: these and the battery');
p.set({ gauge_2: 'rpm', gauge_3: 'off' }); p.engine[p.engine.length - 1]('', { engine: { coolant: 88, pedal: 72, rpm: 2154, battery: 63.5 } }); p.run();
assert(/Engine speed/.test(text()) && /2150/.test(text()) && /rpm/.test(text()) && !/Accelerator/.test(text()) && !/Intake air\b/.test(text()), 'chosen gauges: ' + text());
p.set({ gauge_1: 'off', gauge_2: 'off', gauge_3: 'off' }); p.engine[p.engine.length - 1]('', { engine: { coolant: 89, pedal: 72, rpm: 2154, battery: 63.5 } }); p.run();
assert(!/Coolant/.test(text()) && !/Engine speed/.test(text()) && /Battery: 64 %/.test(text()), 'all places off: no gauges, the charge stays: ' + text());
// a screen opened with engine speed and no pedal asks only for the engine speed fast
p = page({ loaded: true }); p.set({ gauge_2: 'rpm' }); p.load('EcoStatusCtrl'); c = p.control('iEloopiStop');
assert.equal(JSON.stringify(p.want[p.want.length - 1]), '["coolant","rpm","intake","battery"]', 'the pedal is not on the screen: not read; no tyre sensors by default: the tyres are not read');
c.cleanUp(); p.set({ gauge_2: 'rpm', tyre_data: 'obd' }); c = p.control('iEloopiStop');
assert.equal(JSON.stringify(p.want[p.want.length - 1]), '["coolant","rpm","intake","battery","tyres"]', 'with tyre sensors the tyres are read too');
// Tyres from bt-obd: sensors on the wheels by tyre_map (FL FR RL RR), orange when more than 0.3 bar off the target (below or above)
let age = 1;
const tyreEngine = extra => { p.engine[p.engine.length - 1]('', { engine: Object.assign({ coolant: 88, rpm: 900, obd_age: age++ }, extra) }); p.run(); };
// wheel of a tyre value: front/rear from its height, the front view's left half shows the right wheels
const tyres = () => { const out = {}; c._screen.layer.children.filter(e => / bar/.test(e.text())).forEach(d => {
    const w = (parseInt(d.style.cssText.match(/top:(-?\d+)/)[1], 10) > 100 ? 'F' : 'R') + (parseFloat(d.style.left) < c._screen.carX ? 'R' : 'L');
    out[w] = d.text().replace(/\| ?bar/, '') + (/FuelTyreWarn/.test(d.children[0].className) ? ' !' : ''); }); return out; };
const fourTyres = { p1: 1.99, t1: 9, p2: 2.6, t2: 9, p3: 2.5, t3: 10.4, p4: 2.26, t4: 10 };
tyreEngine(fourTyres);
assert.deepEqual(tyres(), { FL: '2.5|10 °C', FR: '2.3|10 °C', RL: '2.0|9 °C !', RR: '2.6|9 °C' }, 'default map 3412, target 2.3: 0.31 off is orange, 0.30 is not');
p.set({ gauge_2: 'rpm', tyre_data: 'obd', tyre_map: '1234', tyre_target: 20 }); tyreEngine(fourTyres);
assert.deepEqual(tyres(), { FL: '2.0|9 °C', FR: '2.6|9 °C !', RL: '2.5|10 °C !', RR: '2.3|10 °C' }, 'map 1234 and target 2.0');
tyreEngine({ p1: 2.0, p2: 2.0, p3: 2.0 });
assert.deepEqual(tyres(), { FL: '2.0', FR: '2.0', RL: '2.0', RR: '– –' }, 'no temperatures: pressure only; a sensor missing: dashes');
tyreEngine({ p1: 2.0, t1: 8, p2: 2.0, p3: 2.0 }); assert.equal(tyres().FR, '2.0|– – °C', 'a temperature missing: dashes');
tyreEngine({ oil: 90 }); assert.deepEqual(tyres(), {}, 'no pressure at all: no tyre values');
p.set({ gauge_2: 'rpm', tyre_data: 'off' }); tyreEngine(fourTyres); assert.deepEqual(tyres(), {}, 'off: none');
c.cleanUp(); c = p.control('iEloopiStop'); assert.equal(JSON.stringify(p.want[p.want.length - 1]), '["coolant","rpm","intake","battery"]', 'off: the tyres are not asked for');
p.set({ gauge_2: 'rpm', tyre_data: 'obd', tyre_map: '1123', tyre_target: 40 }); tyreEngine(fourTyres);
assert.deepEqual(tyres(), { FL: '2.5|10 °C', FR: '2.3|10 °C', RL: '2.0|9 °C !', RR: '2.6|9 °C' }, 'a bad map or target: the defaults');
// Double tap on the tyre values asks bt-obd for an early reading; dimmed until a newer one (smaller obd_age)
const tap = (x, y) => ['mousedown', 'mouseup'].forEach(t => (c.controlDiv.on[t] || []).forEach(f => f({ clientX: x, clientY: y })));
const dimmed = () => c._screen.tyreDivs.length === 4 && c._screen.tyreDivs.every(t => / FuelTyreBusy$/.test(t.div.className) && t.ring && t.div.children.includes(t.ring));
tap(500, 300); tap(500, 300); assert.equal(p.refresh.length, 0, 'double tap away from the tyres: nothing');
tap(5, 70); assert.equal(p.refresh.length, 0, 'one tap: nothing'); tap(5, 70); assert.equal(p.refresh.length, 1, 'double tap on a tyre value asks');
p.refresh[0]('', { asked: true }); assert(dimmed(), 'dimmed while asked');
tap(5, 70); tap(5, 70); assert.equal(p.refresh.length, 1, 'not asked again while waiting');
const poll = () => [...p.timers.values()].find(f => /wantedFast/.test(String(f)))();
poll(); assert.equal(JSON.stringify(p.want[p.want.length - 1]), '["coolant","rpm","intake","battery","tyres"]', 'while dimmed every request reads the file');
tyreEngine(fourTyres); assert(dimmed(), 'an older reading keeps it dimmed');
age = 0; tyreEngine(fourTyres); assert(!dimmed() && !c._screen.refreshing, 'a new reading ends it');
tap(5, 70); tap(5, 70); p.refresh[1]('', { asked: false }); assert(!dimmed(), 'without bt-obd nothing is dimmed');
assert(c._screen.tyreDivs.every(t => !t.ring), 'no ring left');
// Opened before bt-obd's first reading: the ring at every wheel, for a limited time, only with bt-obd there
{
    const q = page({ loaded: true }); q.set({ gauge_2: 'rpm', tyre_data: 'obd' }); q.load('EcoStatusCtrl');
    const answer = e => { q.engine[q.engine.length - 1]('', { engine: Object.assign({ coolant: 88, rpm: 900 }, e) }); q.run(); };
    let s = q.control('iEloopiStop'); answer({}); assert.equal(s._screen.tyreDivs.length, 0, 'no bt-obd: nothing'); s.cleanUp();
    q.win.mzdGuiRegistry = { modules: [{ id: 'bt-obd' }] };
    s = q.control('iEloopiStop'); answer({ rpm: 1000 }); assert(s._screen.tyreDivs.length === 4 && s._screen.tyreDivs.every(t => t.ring), 'loading');
    s._screen.loadUntil = 0; answer({ rpm: 1000 }); assert.equal(s._screen.tyreDivs.length, 0, 'not for ever');
    s.cleanUp(); s = q.control('iEloopiStop'); answer({ p1: 2.3, p2: 2.3, p3: 2.3, p4: 2.3, obd_age: 1 });
    assert(s._screen.tyreDivs.length === 4 && s._screen.tyreDivs.every(t => !t.ring), 'the first reading ends it'); s.cleanUp();
}
// bt-obd's file only every 5 s (the first request at once): the requests between ask the fast values alone and keep
// the last tyres and oils
const lastTyres = tyres();
poll(); assert.equal(JSON.stringify(p.want[p.want.length - 1]), '["coolant","rpm","intake","battery"]', 'within 5 s: the file is not read');
c._screen.layer.offsetWidth = 0; p.engine[p.engine.length - 1]('', { engine: { coolant: 90, rpm: 1500 } }); p.run(); c._screen.layer.offsetWidth = 10;
assert.deepEqual(tyres(), lastTyres, 'an answer between keeps the last tyres'); assert(/1500/.test(text()), 'the new engine speed: ' + text());
c._screen.obdAt -= 5000; poll(); assert.equal(JSON.stringify(p.want[p.want.length - 1]), '["coolant","rpm","intake","battery","tyres"]', '5 s later the file again');
p.engine[p.engine.length - 1]('', { engine: { coolant: 90, rpm: 1500 } }); p.run(); assert.deepEqual(tyres(), {}, 'a read without tyres: none');
p.set({ gauge_1: 'oil', gauge_2: 'rpm', tyre_data: 'off' }); c.cleanUp(); c = p.control('iEloopiStop');
assert.equal(JSON.stringify(p.want[p.want.length - 1]), '["oil","rpm","intake","battery"]', 'a new screen reads the file at once');
p.engine[p.engine.length - 1]('', { engine: { rpm: 900 } }); poll(); assert.equal(JSON.stringify(p.want[p.want.length - 1]), '["rpm","intake","battery"]', 'the oil gauge: not within 5 s either');

// The values must not freeze: without an answer (none, an empty one or an error) the car's own values give way to dashes after
// 5 s, bt-obd's when its reading is older than 100 s; the gauges and the car keep their places. One request at a time.
{
    const all4 = { coolant: 88, rpm: 1500, battery: 64, oil: 97, p1: 2.3, p2: 2.3, p3: 2.3, p4: 2.3, obd_age: 10 };
    const start = () => {
        const q = page({ loaded: true }); q.clock = 1e6; q.win.Date = function () { this.getTime = () => q.clock; };
        q.set({ gauge_2: 'rpm', gauge_3: 'oil', tyre_data: 'obd' }); q.load('EcoStatusCtrl'); q.c = q.control('iEloopiStop');
        q.tick = ms => { q.clock += ms; [...q.timers.values()].find(f => /wantedFast/.test(String(f)))(); };
        q.say = (e, error) => q.engine[q.engine.length - 1](error || '', error ? null : { engine: e });
        q.text = () => q.c._screen.layer.text(); q.tyres = () => (q.text().match(/2\.3/g) || []).length;
        q.asksTyres = () => q.want[q.want.length - 1].includes('tyres');
        return q;
    };
    const shown = q => [/88/, /1500/, /Battery: 64 %/].map(r => r.test(q.text()));
    const answers = { none: () => {}, empty: q => q.say({}), error: q => q.say(null, 'failed') };
    for (const kind of Object.keys(answers)) {
        const q = start(); q.say(all4); assert.deepEqual(shown(q), [true, true, true], q.text()); const x = q.c._screen.carX;
        for (let i = 0; i < 9; i++) { q.tick(500); answers[kind](q); }
        assert.deepEqual(shown(q), [true, true, true], kind + ': kept for 4.5 s');
        for (let i = 0; i < 3; i++) { q.tick(500); answers[kind](q); }
        assert.deepEqual(shown(q), [false, false, false], kind + ': no old values after 6 s: ' + q.text());
        assert(/Coolant/.test(q.text()) && /Engine speed/.test(q.text()) && /– –/.test(q.text()), kind + ': the gauges stay, with dashes');
        assert(/97/.test(q.text()) && q.tyres() === 4, kind + ': bt-obd\'s values stay: ' + q.text()); assert.equal(q.c._screen.carX, x, 'the car does not move');
        while (q.clock < 1e6 + 89000) { q.tick(500); answers[kind](q); }
        assert(/97/.test(q.text()) && q.tyres() === 4, kind + ': bt-obd\'s reading is 99 s old');
        while (q.clock < 1e6 + 91000) { q.tick(500); answers[kind](q); }
        assert(!/97/.test(q.text()) && q.tyres() === 0, kind + ': older than 100 s: ' + q.text()); assert(/Coolant/.test(q.text()));
        q.tick(15000); q.say(all4); assert.deepEqual(shown(q), [true, true, true], kind + ': a new answer brings them back'); assert.equal(q.tyres(), 4);
        q.c.cleanUp(); q.clock += 6e5; q.c = q.control('iEloopiStop');
        assert.deepEqual(shown(q), [false, false, false], kind + ': opened again later: not the old values'); assert.equal(q.tyres(), 0); q.c.cleanUp();
    }
    // the car answers, only the requests with bt-obd's values fail: these still get too old
    let q = start(); q.say(all4);
    while (q.clock < 1e6 + 91000) { q.tick(500); if (q.asksTyres()) { q.say(null, 'failed'); } else { q.say({ coolant: 88, rpm: 1500, battery: 64 }); } }
    assert.deepEqual(shown(q), [true, true, true]); assert(!/97/.test(q.text()) && q.tyres() === 0, 'bt-obd\'s values alone too old: ' + q.text());
    // the clock is set back: no value stays for hours
    q = start(); q.say(all4); q.tick(-3600000); assert.deepEqual(shown(q), [false, false, false], 'clock set back'); assert.equal(q.tyres(), 0);
    // slow answers: no pile of requests; a lost answer does not stop them for ever, and coming late it changes nothing
    q = start(); assert.equal(q.engine.length, 1);
    for (let i = 0; i < 20; i++) { q.tick(500); } assert.equal(q.engine.length, 1, 'one request at a time');
    q.tick(5500); assert.equal(q.engine.length, 2, 'asked again after 15 s'); assert(q.asksTyres(), 'a skipped turn does not count as a read of the file');
    q.engine[0]('', { engine: all4 }); assert(!/88/.test(q.text()), 'the late answer is not shown'); q.tick(500); assert.equal(q.engine.length, 2, 'and does not free the next');
    q.say(all4); q.say(all4); assert(/88/.test(q.text())); q.tick(500); assert.equal(q.engine.length, 3, 'answered: the next one'); assert(!q.asksTyres());
    q.say(null, 'failed'); q.tick(500); assert.equal(q.engine.length, 4, 'an error frees the next one too');
    q.tick(-3600000); assert.equal(q.engine.length, 5, 'clock set back: not blocked');
}

// Leaving for another app or the settings: the header is stock again when the stock title changes (at the start of the
// transition), not only when our screen closes; between our own screens and under the Reset dialog it stays ours.
p = page({ loaded: true }); p.load(); p.icon = node();
p.win.document.querySelector = s => (s === '.StatusBarCtrlDomainIcon' ? p.icon : null);
c = p.open(); assert.equal(p.icon.style.visibility, 'hidden', 'our header has no app icon');
p.win.framework._setStatusBar('ecoenergy', 'ControlStatus', {}); p.win.framework._setStatusBar('ecoenergy', 'ResetConfirm', {});
assert.equal(p.icon.style.visibility, 'hidden', 'still our screens');
p.win.framework._setStatusBar('system', 'Applications', {});
assert.deepEqual(p.title, ['system', 'Applications', ''], 'the app icon is back before the stock title is set');

// The next screen is built while the previous one is still in view: the header and the dark ground change when that one
// has faded out, at the latest when it closes.
{
    const q = page({ loaded: true }), bg = node(), name = node(), polls = () => q.run(); q.load(); q.load('EcoStatusCtrl');
    q.win.document.querySelector = s => ({ '.CommonBgImg': bg, '.StatusBarCtrlAppName': name }[s] || null);
    q.win.getComputedStyle = e => ({ zIndex: '70', opacity: e.fade === undefined ? '1' : String(e.fade) });
    const fuel = () => bg.children.length === 1 && name.style.visibility === 'hidden', other = () => bg.children.length === 0 && !name.style.visibility;
    let a = q.open(); a._screen.root.nodeType = 1; assert(fuel());
    let b = q.control('iEloopiStop'); polls(); assert(fuel(), 'the fuel screen is still in view');
    a._screen.root.fade = 0.02; polls(); assert(other(), 'faded out: the next header'); a.cleanUp(); assert(other(), 'closing changes nothing any more');
    // back, with the end of the fade not seen: at closing
    b._screen.div.nodeType = 1; a = q.open(); polls(); assert(other()); b.cleanUp(); assert(fuel());
    // under the G Monitor the trip values are not asked for; back on the fuel screen at once
    const asked = q.requests.length; a._screen.forces = true; q.timers.forEach(f => { if (/result/.test(String(f))) { f(); } }); assert.equal(q.requests.length, asked);
    a._screen.showForces(false); assert.equal(q.requests.length, asked + 1);
    // on to another app before the change: the stock header, for good
    b = q.control('iEloopiStop'); assert(fuel()); q.win.framework._setStatusBar('system', 'Applications'); polls(); assert(other()); a.cleanUp(); b.cleanUp(); polls(); assert(other());
}

// Reset over the fuel screen: the screen's picture stays under the dialog, so the dialog keeps its header (the home button
// does not jump, no stock title on the cards) although the screen itself closes; over the control screen as before.
for (const side of ['left', 'right']) {
    p = page({ loaded: true }); p.load(); p.set({ button_side: side }); p.icon = node(); const home = node();
    p.win.document.querySelector = s => (s === '.StatusBarCtrlDomainIcon' ? p.icon : s === '.StatusBarCtrlHomeBtn' ? home : null);
    const ask = () => { const d = { divElt: node() }; d.divElt.parentNode = node(); p.app._currentContextTemplate = { dialog3Ctrl: d }; p.app._ecoResetConfirmReady(); assert(d._fuelPanel, p.logs.join()); return d._fuelPanel; };
    const tops = r => r.children.filter(e => /FuelResetTop/.test(e.className)), place = side === 'right' ? '741px' : undefined;
    c = p.open(); assert.equal(home.style.left, place); let r = ask(); c.cleanUp();
    assert.equal(p.icon.style.visibility, 'hidden', 'the fuel header stays under the dialog'); assert.equal(home.style.left, place, 'home does not jump');
    assert.equal(tops(r.root).length, 1); assert.match(tops(r.root)[0].style.cssText, side === 'right' ? /left:0px/ : /left:63px/, 'the button column is not covered');
    const next = p.open(); r.close(); assert.equal(p.icon.style.visibility, 'hidden', 'Back: the new screen has the header'); next.cleanUp();
    assert.equal(p.icon.style.visibility, '', 'then the stock header'); assert(!home.style.left);
    c = p.open(); r = ask(); c.cleanUp(); r.close(); assert.equal(p.icon.style.visibility, '', 'closed without a new screen: the stock header'); assert(!home.style.left);
    c = p.control('iEloopiStop'); r = ask(); assert.equal(tops(r.root).length, 0); c.cleanUp(); r.close();
}

// Settings: the tyre lists (target, wheels by hand, the inflating guide)
p = page({ loaded: true }); p.load(); p.ctxt = 'Settings';
const list = p.list, click = (a, d) => p.app._listItemClickCallback(null, a, { additionalData: d });
const rows = () => Array.from(list.dataList.items, r => r.text1 + (r.label1 ? '=' + r.label1 : '') + (r.checked ? ' ✓' : ''));
// the Tyre pressure row only after the sensor switch is turned on (off by default)
p.app._ecoenergySettingList = { items: [{ text1: 'stock 1' }, { text1: 'stock 2' }] }; p.app._populateSettingList();
const own = () => p.app._ecoenergySettingList.items.map(r => r.appData).filter(a => a && a !== 'fuel:hint');
// OBD Adapter comes first, once, however often the list is filled; the stock rows follow in their own order
p.app._populateSettingList();
assert.deepEqual(p.app._ecoenergySettingList.items.slice(0, 3).map(r => r.text1), ['OBD Adapter', 'stock 1', 'stock 2']);
assert.equal(p.app._ecoenergySettingList.items[0].text2, 'Install OBD Tweak', 'what to do on the second line');
assert.equal(p.app._ecoenergySettingList.items[0].disabled, true, 'grey without the OBD tweak');
assert.equal(own().filter(a => a === 'fuel:obd').length, 1, 'one OBD row');
assert.deepEqual(own().slice(-2), ['fuel:sub:gauges', 'fuel:tyre_sensor'], 'no sensors: no Tyre pressure row');
assert.equal(p.app._ecoenergySettingList.items[7].value, 2, 'the switch is off');
// without the OBD tweak: the switch is grey, the hint under the rows says what it needs; one left on can be switched off
const needs = 'TPMS requires the Bluetooth OBD tweak and a Bluetooth OBD adapter.', settingRows = () => { p.app._populateSettingList(); return p.app._ecoenergySettingList.items; };
const switchRow = () => settingRows().find(r => r.appData === 'fuel:tyre_sensor');
assert.equal(switchRow().disabled, true, 'grey without the OBD tweak'); assert.equal(settingRows()[8].text1, needs, 'the hint is the last one'); assert.equal(settingRows()[8].styleMod, 'hint');
assert.equal(settingRows()[8].disabled, false, 'the knob reaches the hint'); { const sent = p.sent.length; click('fuel:hint'); assert.equal(p.sent.length, sent, 'pressing it does nothing'); }
p.set({ tyre_data: 'obd' }); assert.equal(switchRow().disabled, false, 'on without the tweak: can be switched off'); assert.equal(settingRows()[9].text1, needs); p.set({});
p.win.mzdGuiRegistry = { modules: [{ id: 'bt-obd', menuPath: 'Vehicle' }] };
assert.equal(switchRow().disabled, false, 'with the OBD tweak it works'); assert(!settingRows().some(r => r.text1 === needs), 'and there is no hint');
delete p.win.mzdGuiRegistry;
click('fuel:tyre_sensor', 1); assert(p.sent.includes('tyre_data=obd')); assert.equal(own()[own().length - 1], 'fuel:sub:tyres', 'switched on: the row comes');
assert.equal(list.focus, 7, 'the switch keeps the focus'); assert.equal(rows()[8], 'Tyre pressure settings');
click('fuel:tyre_sensor', 2); assert(p.sent.includes('tyre_data=off')); assert.equal(own()[own().length - 1], 'fuel:tyre_sensor', 'switched off: the row goes');
click('fuel:tyre_sensor', 1);
// the list of the gauge places: as many as the display has
click('fuel:sub:gauges'); assert.equal(rows().length, 3, 'three places on the normal display');
const bodyBefore = p.win.document.body; p.win.document.body = Object.assign(node(), { className: 'widescreen' });
click('fuel:sub:gauges'); assert.equal(rows().length, 6, 'six places on the widescreen display');
click('fuel:sub:gauge_6'); click('fuel:gauge:gauge_6:off'); assert.equal(p.sent[p.sent.length - 1], 'gauge_6=off');
p.win.document.body = bodyBefore;
click('fuel:sub:pages'); assert.equal(list.title, 'Screens to display'); assert.equal(rows().length, 4, 'the four screens, no hint');
click('fuel:sub:tyres'); assert.equal(list.title, 'Tyre pressure settings'); assert.equal(rows()[0], 'Target pressure=2.3 bar');
assert(!rows().some(r => /Show on the control screen/.test(r)), 'the switch is in the settings list, not here');
click('fuel:sub:tyre_target'); assert.equal(list.focus, 3); assert.equal(rows()[0], '2.0 bar'); assert.equal(rows()[3], '2.3 bar (default) ✓'); assert.equal(rows().length, 16);
click('fuel:target:25'); assert(p.sent.includes('tyre_target=25')); assert.equal(list.focus, 0); assert.equal(rows()[0], 'Target pressure=2.5 bar');
click('fuel:sub:tyre_wheels'); assert.deepEqual(rows(), ['Front left=Sensor 3', 'Front right=Sensor 4', 'Rear left=Sensor 1', 'Rear right=Sensor 2']);
click('fuel:sub:wheel_FL'); assert.equal(list.title, 'Front left'); assert.equal(list.focus, 2);
p.engine[p.engine.length - 1]('', { engine: { p1: 2.1, p2: 2.2, p3: 2.3, p4: 2.4, obd_age: 3 } });
assert.deepEqual(rows(), ['Sensor 1 – 2.1 bar', 'Sensor 2 – 2.2 bar', 'Sensor 3 – 2.3 bar ✓', 'Sensor 4 – 2.4 bar'], 'live values in place');
click('fuel:wheel:FL:1'); assert(p.sent.includes('tyre_map=1432'), 'the wheel that had sensor 1 gets sensor 3');
assert.equal(list.focus, 0); assert.deepEqual(rows(), ['Front left=Sensor 1', 'Front right=Sensor 4', 'Rear left=Sensor 3', 'Rear right=Sensor 2']);
const refreshes = p.refresh.length;
// The guide: a window over an empty list from its opening to Done, Exit or Back.
const listHost = node(), guideWindow = () => listHost.children.find(e => /FuelGuide\b/.test(e.className)), knob = id => list.handleControllerEvent(id);
listHost.appendChild(list.divElt = node()); list.stockKeys = []; list.handleControllerEvent = function (id) { this.stockKeys.push(id); return 'stock'; };
const parts = (e, cls) => e.children.flatMap(c => (new RegExp(cls + '\\b').test(c.className || '') ? [c] : []).concat(parts(c, cls)));
const lines = () => parts(guideWindow(), 'FuelGuide(Line|Number)').map(e => (/Number/.test(e.className) ? '#' : '') + e.text()), badge = w => parts(guideWindow(), 'FuelGuideBadge').find(e => e.className.includes('FuelGuide' + w));
const bars = () => parts(guideWindow(), 'FuelGuideBarValue').map(e => e.text()), task = () => parts(guideWindow(), 'FuelGuideStep').length === 1;
const mapsSent = () => p.sent.filter(e => /^tyre_map=/.test(e)).length, saves = mapsSent(), button = n => parts(guideWindow(), 'FuelGuideButton')[n], on = n => /FuelGuideOn/.test(button(n).className);
const see = v => p.engine[p.engine.length - 1]('', { engine: Object.assign({ p1: 2.3, p2: 2.3, p3: 2.3, p4: 2.3, obd_age: 1 }, v) });
const tick = () => [...p.timers.values()].find(f => f.name === 'liveTick')();
const guideStart = () => { click('fuel:sub:tyre_learn'); see({}); assert(task(), 'the task first'); assert.deepEqual(lines(), ['Front left']); };
guideStart(); assert.equal(p.refresh.length, refreshes + 1, 'the guide asks for a reading'); assert.equal(rows().length, 1); assert.equal(rows()[0].trim(), '', 'no list behind the window');
assert(/Next/.test(badge('FL').className)); assert.deepEqual(bars(), ['2.3 bar', '2.3 bar', '2.3 bar', '2.3 bar']);
see({ p2: 2.4 }); assert(task(), 'less than 0.2 bar: no change'); assert.equal(bars()[1], '2.4 bar', 'live values');
knob('select'); assert(task(), 'nothing is selected: a press does nothing');
see({ p2: 2.6 }); assert.deepEqual(lines(), ['Front left', '#2', 'Next:', 'Rear left']);
assert(/Found/.test(badge('FL').className) && badge('FL').text() === '2'); assert(/Next/.test(badge('RL').className) && badge('RL').text() === ''); assert(!/Found|Next/.test(badge('RR').className + badge('FR').className));
for (let i = 0; i < 20; i++) { tick(); see({ p2: 2.6 }); p.run(); } assert(!task(), 'it does not close by itself');
assert(on(1) && !on(0), 'OK is selected'); knob('ccw'); assert(on(0)); knob('cw'); assert(on(1)); assert.deepEqual(list.stockKeys, [], 'the knob is the window\'s');
knob('select'); assert(task(), 'OK: the next task'); assert.deepEqual(lines(), ['Rear left']); knob('select'); assert(task(), 'a second press does not leave');
see({ p2: 2.9, p4: 2.0 }); assert.deepEqual(lines(), ['Rear left', '#4', 'Next:', 'Rear right'], 'sensor 2 is found already'); assert.equal(listHost.children.length, 2);
see({ p2: 2.9, p4: 2.0, p1: 2.6 }); assert.equal(listHost.children.length, 2, 'the next wheel updates the open window');
assert.deepEqual(lines(), ['Rear right', '#1', 'Front right', '#3']); assert.equal(parts(guideWindow(), 'FuelGuideFound').length, 8, 'four tyres and numbers green');
assert.equal(button(1).children[0].text(), 'Done'); knob('ccw'); assert(on(1), 'only Done at the end'); assert.equal(mapsSent(), saves, 'nothing is saved before Done');
knob('select'); assert.equal(p.sent[p.sent.length - 1], 'tyre_map=2341'); assert(!guideWindow()); assert.equal(mapsSent(), saves + 1);
assert.equal(list.title, 'Tyre pressure settings', 'back to the tyre list'); assert.equal(list.focus, 2); assert.equal(knob('cw'), 'stock', 'the list has its knob back');
// Exit (knob and touch, in the task and after a wheel) and Back leave the guide, also at the last wheel; the old assignment stays
const back = () => p.win.framework.sendEventToMmui('common', 'Global.GoBack');
const touch = n => button(n).on.click.forEach(f => f());
for (const found of [false, true]) {
    for (const leave of [() => { knob('ccw'); knob('select'); }, () => touch(0), back]) {
        guideStart(); if (found) { see({ p1: 2.6 }); assert(!task()); } leave(); assert(!guideWindow()); assert.equal(list.title, 'Tyre pressure settings'); assert.equal(list.focus, 2);
    }
}
guideStart(); see({ p1: 2.6 }); see({ p1: 2.6, p2: 2.6 }); see({ p1: 2.6, p2: 2.6, p3: 2.6 }); assert.equal(button(1).children[0].text(), 'Done'); back(); assert(!guideWindow());
assert.equal(mapsSent(), saves + 1, 'the old assignment stays'); click('fuel:sub:tyre_wheels'); assert.equal(rows()[0], 'Front left=Sensor 2');
guideStart(); see({ p1: 2.6 }); touch(1); assert(task() && lines()[0] === 'Rear left', 'OK by touch');
p.ctxt = 'FuelConsumption'; tick(); assert(!guideWindow(), 'another screen: the window goes'); p.ctxt = 'Settings';
// The stock app fills the list again while a sub-list is open (Global.AtSpeed / NoSpeed): the sub-list stays, with its selected row.
{
    const q = page({ loaded: true }); q.load(); q.ctxt = 'Settings'; q.set({ tyre_data: 'obd' });
    const l = q.list, tap = a => q.app._listItemClickCallback(null, a, {}), names = () => Array.from(l.dataList.items, r => r.text1);
    const goBack = () => q.win.framework.sendEventToMmui('common', 'Global.GoBack');
    q.app._ecoenergySettingList = { items: [{ text1: 'stock 1' }, { text1: 'stock 2' }] }; q.app._populateSettingList(); const main = names();
    tap('fuel:sub:side'); assert.deepEqual(names(), ["Driver's side (default)", 'Left', 'Right'], 'no hint under the sides');
    tap('fuel:sub:gauges'); const gauges = names(); l.properties = { focussedItem: 2 };
    for (let i = 0; i < 2; i++) { q.app._populateSettingList(); assert.equal(l.title, 'Gauges'); assert.deepEqual(names(), gauges); assert.equal(l.focus, 2, 'the selected row stays'); }
    goBack(); assert.deepEqual(names(), main, 'one BACK: the main list'); assert.equal(l.title, 'Settings');
    // the guide window keeps its step
    const host = node(); host.appendChild(l.divElt = node()); l.handleControllerEvent = () => 'stock';
    const win = () => host.children.filter(e => /FuelGuide\b/.test(e.className)), answer = v => q.engine[q.engine.length - 1]('', { engine: Object.assign({ p1: 2.3, p2: 2.3, p3: 2.3, p4: 2.3, obd_age: 1 }, v) });
    tap('fuel:sub:tyre_learn'); answer({}); answer({ p2: 2.6 }); const shown = win()[0].text(), asked = q.refresh.length;
    q.app._populateSettingList(); assert.equal(win().length, 1); assert.equal(win()[0].text(), shown, 'the step stays'); assert.equal(q.refresh.length, asked, 'no extra reading');
    // the settings opened anew start with the main list, which the stock code fills itself
    const P = Object.getPrototypeOf(q.app); q.app._ecoSettingsReady(); q.app._populateSettingList(); assert.equal(win().length, 0); assert.deepEqual(names(), main);
    assert(P._ecoSettingsReady._fuelWrapped);
    // a fault in our rows leaves the stock call working
    q.app._ecoenergySettingList = null; q.app._populateSettingList(); assert(q.logs.length > 0);
}

// OBD Adapter row: opens the OBD tweak's menu over Applications and comes back to the settings on Back. A small MMUI
// moves the screens; at = where it is, holdHome keeps it from arriving.
function obdPage(frameRoot, registry, runtime) {
    const q = page({ loaded: true, runtime }); q.load(); q.ctxt = 'Settings';
    q.at = ['ecoenergy', 'Settings']; q.frames = []; q.events = [];
    const fw = q.win.framework, obd = { id: 'bt-obd', menuPath: 'Vehicle' };
    q.obd = obd; q.win.mzdGuiRegistry = { modules: registry || [{ id: 'fuel-consumption-values', menuPath: 'Vehicle' }, obd] };
    fw.getCurrentApp = () => q.at[0]; fw.getCurrCtxtId = () => q.at[1];
    q.win.document.getElementsByTagName = tag => (tag === 'iframe' ? q.frames : [node()]);
    q.sent = { push(id) {
        q.events.push(id);
        if (id === 'Global.IntentHome' && !q.holdHome) { q.at = ['system', 'HomeScreen']; }
        if (id === 'SelectApplications') { q.at = ['system', 'Applications']; }
        if (id === 'SelectEcoEnergy') { q.at = ['ecoenergy', 'FuelConsumption']; }
        if (id === 'SelectSettings') { q.at = ['ecoenergy', 'Settings']; }
        // the shared runtime: only a module without a menu path opens, only over Applications
        if (id === 'MzdGui.Open.module.bt-obd' && obd.menuPath === '' && q.at[1] === 'Applications' && !q.refuse) { q.frames = [{ src: 'http://localhost' + frameRoot + 'bt-obd/assets/view.html#mzdgui=1' }]; }
    } };
    q.steps = n => { while (n-- > 0) { q.run(); } };
    q.click = () => q.app._listItemClickCallback(null, 'fuel:obd', {});
    return q;
}
const WAY = ['Global.IntentHome', 'SelectApplications', 'MzdGui.Open.module.bt-obd'], RETURN = ['SelectEcoEnergy', 'SelectSettings'];
// where the runtime keeps the modules: GUI API 5, GUI API 6
for (const root of ['/data/integration/mzd-gui-modules/', '/data_persist/mzd-tweaks/gui/modules/']) {
    p = obdPage(root); p.click(); p.steps(5);
    assert.deepEqual(p.events, WAY, 'the way to the OBD menu ' + root); assert.equal(p.obd.menuPath, 'Vehicle', 'the menu path is put back');
    p.steps(5); assert.deepEqual(p.events, WAY, 'open: it waits');
    p.frames = []; p.steps(5); assert.deepEqual(p.events, WAY.concat(RETURN), 'Back: the settings again ' + root);
    p.steps(5); assert.equal(p.events.length, 5, 'only once');
}
// Any other way out: no return, also not when Applications is opened later
p = obdPage('/data/integration/mzd-gui-modules/'); p.click(); p.steps(5); p.at = ['system', 'HomeScreen']; p.frames = []; p.steps(3);
p.at = ['system', 'Applications']; p.steps(3); assert.deepEqual(p.events, WAY, 'Home by the car');
p = obdPage('/data/integration/mzd-gui-modules/'); p.click(); p.steps(5); p.win.framework.sendEventToMmui('common', 'Global.IntentHome', null);
p.frames = []; p.at = ['system', 'Applications']; p.steps(5); assert.deepEqual(p.events, WAY.concat('Global.IntentHome'), 'Home by an event');
// The menu does not open: no return; the MMUI does not follow: it gives up; the tweak is stopped: nothing more
p = obdPage('/data/integration/mzd-gui-modules/'); p.refuse = true; p.click(); p.steps(8); assert.deepEqual(p.events, WAY, 'not opened: stays in Applications');
p = obdPage('/data/integration/mzd-gui-modules/'); p.holdHome = true; p.click(); p.steps(105); p.at = ['system', 'HomeScreen']; p.steps(5);
assert.deepEqual(p.events, WAY.slice(0, 1), 'gives up after 100 tries');
p = obdPage('/data/integration/mzd-gui-modules/'); p.click(); p.steps(5); p.dispose(); p.frames = []; p.steps(5); assert.deepEqual(p.events, WAY, 'stopped: no return');
// A still copy of the settings covers the way there and back; another app (camera) or a timeout removes it
{
    const start = () => {
        const q = obdPage('/data_persist/mzd-tweaks/gui/modules/'), body = q.win.document.body = node(), tmpl = node();
        let clock = 1e6; q.win.Date = function () { this.getTime = () => clock; }; q.pass = (ms, n) => { clock += ms; q.steps(n || 1); };
        tmpl.cloneNode = () => { const c = node(); c.id = c.className = 'x Transitions_fadeIn_200_200'; c.removeAttribute = k => { delete c[k]; }; q.copy = c; return c; };
        q.app._currentContextTemplate.divElt = tmpl; q.win.document.querySelectorAll = () => [];
        q.covered = () => body.children.some(e => /FuelCover/.test(e.className)); return q;
    };
const drawn = q => { q.frames[0].style = { display: 'none' }; };
    let q = start(); q.click(); assert(q.covered(), q.logs.join()); assert.equal(q.copy.id, undefined); assert.equal(q.copy.className, 'x ', 'no transition again');
    q.steps(5); assert(q.covered(), 'until the OBD menu is drawn'); drawn(q); q.pass(100); q.pass(200); assert(!q.covered(), 'the OBD menu');
    q.frames = []; q.run(); assert(q.covered(), 'the way back'); q.steps(5); q.pass(200); assert(!q.covered(), 'the settings are back');
    q = start(); q.click(); q.at = ['backupparking', 'BackupCameraDisplay']; q.run(); assert(!q.covered(), 'nothing over the camera');
    q = start(); q.holdHome = true; q.click(); q.pass(5100); assert(!q.covered(), 'timeout');
    q = start(); q.click(); q.steps(5); q.pass(1900); assert(q.covered()); q.pass(200); q.pass(200); assert(!q.covered(), 'only a message on the OBD page: shown after 2 s');
    q = start(); q.refuse = true; q.click(); q.steps(5); assert(!q.covered(), 'the menu did not open');
    q = start(); q.click(); q.dispose(); assert(!q.covered(), 'stopped');
}
// The row: open with the OBD tweak, grey while driving; without the tweak a click does nothing
p = obdPage('/data/integration/mzd-gui-modules/'); p.app._ecoenergySettingList = { items: [{ text1: 'stock 1' }, { text1: 'stock 2' }] };
const obdRow = () => { p.app._populateSettingList(); const r = p.app._ecoenergySettingList.items[0]; return [r.text1, r.disabled, r.hasCaret]; };
assert.deepEqual(obdRow(), ['OBD Adapter', false, true]); p.app._atSpeedVal = true; assert.deepEqual(obdRow(), ['OBD Adapter', true, true], 'grey while driving');
p.win.mzdGuiRegistry = undefined; p.click(); p.steps(3); assert.deepEqual(p.events, [], 'no OBD tweak: nothing opens');
// Applications > Vehicle: hidden while only these two tweaks are in it; the runtime numbers its menus by the registry
const vehicle = (modules, menu) => {
    const q = obdPage('/', modules), items = q.win.framework.getAppInstance('system')._masterApplicationDataList.items;
    items.push({ appData: { appName: 'mzd-gui-menu-' + menu, isVisible: true } }); q.run();
    const hidden = !items[2].appData.isVisible; q.dispose(); assert.equal(items[2].appData.isVisible, true, 'shown again when stopped');
    return hidden;
};
const own2 = [{ id: 'fuel-consumption-values', menuPath: 'Vehicle' }, { id: 'bt-obd', menuPath: 'Vehicle' }];
assert.equal(vehicle(own2, 0), true, 'both: hidden'); assert.equal(vehicle(own2.slice(0, 1), 0), true, 'this tweak alone: hidden');
assert.equal(vehicle([{ id: 'x', menuPath: '' }, { id: 'y', menuPath: 'Tools/More' }].concat(own2), 2), true, 'after another menu and its submenu: number 2');
assert.equal(vehicle([{ id: 'y', menuPath: 'Tools/More' }].concat(own2), 0), false, 'the other menu stays');
assert.equal(vehicle(own2.concat({ id: 'z', menuPath: 'Vehicle' }), 0), false, 'another tweak in it: it stays');
assert.equal(vehicle(own2.concat({ id: 'z', menuPath: 'Vehicle/Sub' }), 0), false, 'another tweak below it: it stays');
// All of the above is the way with the runtimes of 2.1.0 and 2.1.1. A runtime with hide() and open() does both itself.
{
    const hidden = [], opened = [];
    const runtime = { api: 1, hide: id => { hidden.push(id); return () => hidden.splice(hidden.indexOf(id), 1); },
        open: id => { opened.push(id); q.frames = [{ src: 'http://localhost/data_persist/mzd-tweaks/gui/modules/bt-obd/assets/view.html#mzdgui=1' }]; return true; } };
    const q = obdPage('/', null, runtime);
    assert.deepEqual(hidden, ['fuel-consumption-values', 'bt-obd'], 'both rows are hidden by the runtime');
    q.steps(3); assert.equal(q.appsRow(1), true, 'the stock flag is left to the runtime');
    q.click(); q.steps(5); assert.deepEqual(q.events, WAY.slice(0, 2), 'no open event'); assert.deepEqual(opened, ['bt-obd']); assert.equal(q.obd.menuPath, 'Vehicle');
    q.frames = []; q.steps(5); assert.deepEqual(q.events, WAY.slice(0, 2).concat(RETURN), 'Back: the settings again');
    q.dispose(); assert.deepEqual(hidden, [], 'both rows are back when stopped');
}

// a car that gives no values at all: no gauges, no charge
p = page({ loaded: true }); p.set({ tyre_data: 'off' }); p.load('EcoStatusCtrl'); c = p.control('iEloopiStop');
assert(/Coolant/.test(text()), 'dashes first'); p.engine[p.engine.length - 1]('', { engine: {} }); p.run();
assert(!/Coolant/.test(text()) && !/Battery:/.test(text()), 'no values: no gauges, no charge: ' + text());
// The car and the tyre values move out until the gauges have gauge.gap (30) to the inner tyre values; the far ones stay on the screen.
// (car ink from baseX 400 - carHalf 180 = 220)
const s = c._screen, inner = { edge: -145.5, l: 160, r: 220, div: node() }, far = { edge: 149.5, l: 560, r: 620, div: node() };
s.out = 0; s.place({ l: 100, r: 200 }, [inner, far]);
assert.equal(s.out, 70); assert.equal(s.carX, s.baseX + 70); assert.equal(inner.div.style.left, '230px'); assert.equal(far.div.style.left, '630px');
s.out = 0; s.place({ l: 100, r: 250 }, []); assert.equal(s.out, 60, 'without tyre values the car ink keeps the gap');
s.out = 0; s.place({ l: 100, r: 200 }, [Object.assign(inner, { l: 100 }), Object.assign(far, { r: 760 })]); assert.equal(s.out, 25, 'far tyre values stay 15 px inside');
s.place(null, []); assert.equal(s.out, 25, 'the distance does not shrink while open');
const polls = [...p.timers.values()].length; c.cleanUp(); assert([...p.timers.values()].length < polls, 'poll stopped');
// Fuel screen of a car with neither i-stop, i-ELOOP nor cylinder deactivation: the stock screen has no Switch View, neither have we.
c = p.open({ umpButtonConfig: { ApplicationsMenu: {}, Reset: {}, SelectSettings: {} } }); assert.equal(c._screen.buttons.disabled('next'), true, 'no switch');
c.cleanUp(); c = p.open({ umpButtonConfig: { SwitchView: {}, ApplicationsMenu: {} } }); assert.equal(c._screen.buttons.disabled('next'), false, 'switch'); c.cleanUp();

// The rotary redraws the buttons in place: the CMU's Opera shows a newly inserted canvas empty, so a new canvas per step
// left the selection where it was.
p = page({ loaded: true }); p.load(); c = p.open();
const btns = c._screen.buttons, kept = [...btns.root.children], was = btns.focus;
c.handleControllerEvent('cw');
assert(btns.root.children.length === kept.length && btns.root.children.every((n, i) => n === kept[i]), 'the buttons are redrawn in place');
assert(/glow/.test(btns.shown[btns.focus]) && !/glow/.test(btns.shown[was]), 'the selection moved: ' + btns.shown.join(','));
c.cleanUp();
// The knob's ends: it stops there, with "List menu loop" of MZD Tweaks it goes round.
p = page({ loaded: true }); p.load(); c = p.open(); const knobTo = id => { c.handleControllerEvent(id); return c._screen.buttons.focus; };
for (const loop of [false, true]) {
    p.win.mzdTweaks = { list_loop: loop }; c._screen.buttons.focus = 3;
    assert.equal(knobTo('cw'), loop ? 0 : 3); c._screen.buttons.focus = 0; assert.equal(knobTo('ccw'), loop ? 3 : 0);
}
c.cleanUp();
// The knob tilted: right is Next; left is the previous screen, the MMUI goes round and the screens on the way are not shown.
for (const [from, way, set, style] of [['ControlStatus', ['Effectiveness', 'FuelConsumption'], {}], ['Effectiveness', ['FuelConsumption', 'ControlStatus'], {}],
    ['FuelConsumption', ['ControlStatus', 'Effectiveness'], {}], ['FuelConsumption', ['ControlStatus'], { page_effect: false }], ['FuelConsumption', ['ControlStatus'], {}, 'iEloopOnly']]) {
    const q = page({ loaded: true }), w = q.win.framework, hint = JSON.stringify([from, way, set, style]); q.load(); q.set(set); q.app._equippedCtrlStyle = style;
    q.app._umpDefaultSelectCallback = () => w.sendEventToMmui('ecoenergy', 'SelectSwitchView');
    let now = 'FuelConsumption', n = 0; w.getCurrCtxtId = () => now; const o = q.open(), s = o._screen; now = from;
    const nexts = () => q.sent.filter(x => x === 'SelectSwitchView').length, say = ctxtId => { w.routeMmuiMsg({ msgType: 'ctxtChg', uiaId: 'ecoenergy', ctxtId, contextSeq: ++n, params: {} }); };
    s.buttons.previous(); assert.equal(nexts(), 1, hint); s.buttons.previous(); s.buttons.run('next'); assert.equal(nexts(), 1, 'nothing more on the way: ' + hint);
    say(from); q.routed.length = 0; way.forEach(say); say(way[0]);
    assert.deepEqual([...new Set(q.routed)], [way[way.length - 1]], hint);
    now = way[way.length - 1]; s.buttons.run('next'); assert(nexts() >= 2, 'free again: ' + hint); s.stop();
}
// A screen turned off is skipped once, when the framework shows it: the stock framework queues a context change while it
// is busy and later routes the same message again through routeMmuiMsg (else the screens page on by themselves).
p = page({ loaded: true }); p.load(); p.set({ page_effect: false, page_fuel: false, page_g: false });
const fw = p.win.framework, skipped = () => p.sent.filter(x => x === 'SelectSwitchView').length;
fw._FWK_STATE_IDLE = 'idle'; fw._frameworkState = 'busy';
const toEffect = { msgType: 'ctxtChg', uiaId: 'ecoenergy', ctxtId: 'Effectiveness', params: {} };
fw.routeMmuiMsg(toEffect); p.run(); assert.equal(skipped(), 0, 'a queued context change does not page yet');
fw._frameworkState = 'idle'; fw.routeMmuiMsg(toEffect); p.run(); assert.equal(skipped(), 1, 'paged on once it is shown');
fw.routeMmuiMsg(toEffect); p.run(); assert.equal(skipped(), 1, 'the same message never pages twice');
// the skipped screen is not drawn (no flash of its content)
fw.routeMmuiMsg({ msgType: 'ctxtChg', uiaId: 'ecoenergy', ctxtId: 'FuelConsumption', params: {} }); c = p.open();
assert.equal(c._screen.root.style.visibility, 'hidden', 'skipped screen hidden'); p.run(); assert.equal(skipped(), 2); c.cleanUp();
// On Switch View the MMUI sets the current screen again before it changes, as a message with its own contextSeq (else
// one press on Next pages past the Fuel screen, back to the control screen): one visit to a turned-off screen pages on once.
p = page({ loaded: true }); p.load(); p.set({ page_effect: false });
let seq = 0; const goes = ctxtId => { p.win.framework.routeMmuiMsg({ msgType: 'ctxtChg', uiaId: 'ecoenergy', ctxtId, contextSeq: ++seq, params: {} }); p.run(); };
const paged = () => p.sent.filter(x => x === 'SelectSwitchView').length;
goes('ControlStatus'); goes('ControlStatus'); assert.equal(paged(), 0);
goes('Effectiveness'); goes('Effectiveness'); assert.equal(paged(), 1, 'the repeated context change does not page again');
goes('FuelConsumption'); goes('FuelConsumption'); assert.equal(paged(), 1, 'the Fuel screen stays');
const press = () => { p.win.framework.sendEventToMmui('ecoenergy', 'SelectSwitchView', null); p.sent.pop(); };
press(); goes('ControlStatus'); press(); goes('Effectiveness'); goes('Effectiveness'); assert.equal(paged(), 2, 'the next press pages on again');
// the repeat comes after the next screen's first message
press(); goes('Effectiveness'); goes('FuelConsumption'); goes('Effectiveness'); goes('FuelConsumption'); assert.equal(paged(), 3, 'a late repeat does not page either');
// Between our screens a turned-off one never reaches the framework (the previous screen stays); it is shown after all only
// when the MMUI does not page on. Opened from elsewhere it is built as before (hidden).
p = page({ loaded: true }); const routed = p.routed; let at = 'ControlStatus';
p.win.framework.getCurrCtxtId = () => at;
p.load(); p.set({ page_effect: false });
const change = ctxtId => p.win.framework.routeMmuiMsg({ msgType: 'ctxtChg', uiaId: 'ecoenergy', ctxtId, contextSeq: ++seq, params: {} });
change('Effectiveness'); change('Effectiveness'); assert.deepEqual(routed, [], 'held back'); change('FuelConsumption'); change('Effectiveness'); change('FuelConsumption');
p.run(); assert.deepEqual(routed, ['FuelConsumption', 'FuelConsumption'], 'only the next screen');
press(); routed.length = 0; change('Effectiveness'); p.run(); assert.deepEqual(routed, ['transition', 'Effectiveness', 'transition'], 'shown when nothing follows');
press(); routed.length = 0; at = 'Loading'; change('Effectiveness'); assert.deepEqual(routed, ['Effectiveness'], 'built when opened from elsewhere'); p.run();
// The i-stop titles stay readable at night brightness: always white, never faint.
p = page({ loaded: true }); p.set({ tyre_data: 'off' }); p.load('EcoStatusCtrl');
for (const glow of [true, false]) {
    c = p.control('iEloopiStop', [glow, glow, glow]);
    p.engine[p.engine.length - 1]('', { engine: { battery: 82 } }); p.run();
    const title = c._screen.layer.children.find(e => /^Battery: 82 %$/.test(e.text()));
    assert.match(title.className, /FuelItemLabel/); assert(!title.style.opacity, 'not faint');
    c.cleanUp();
}
// The car stands at the same place with and without tyre values.
const carAt = tyre_data => { const q = page({ loaded: true }); q.set({ tyre_data }); q.load('EcoStatusCtrl'); const e = q.control('iEloopiStop'); q.engine.forEach(cb => cb(null, { engine: { coolant: 88, pedal: 10, intake: 12 } })); return [e._screen.carX, e._screen.out]; };
assert.deepEqual(carAt('off'), carAt('demo'), 'the car does not depend on the tyre values'); assert(carAt('off')[1] > 0);
p = page({ loaded: true }); p.set({ tyre_data: 'off' }); p.load('EcoStatusCtrl'); c = p.control('iEloopiStop');
const layer = node(); layer.offsetWidth = 400; c._screen.div.querySelector = q => (/CarTopLayer/.test(q) ? layer : null);
c._screen.shift(); c._screen.update(); const stands = c._screen.out; assert(stands > 0); c._screen.shift(); c._screen.update();
assert.equal(c._screen.out, stands, 'measuring again leaves the car where it stands'); c.cleanUp();
// Fuel screen without Switch View: the selection starts on the first button that works.
c = p.open({ umpButtonConfig: { ApplicationsMenu: {}, Reset: {}, SelectSettings: {} } }); assert.equal(c._screen.buttons.focus, 0, 'first working button'); c.cleanUp();

// Widescreen tweak: the fuel screen follows its content area (x 35), the round things are narrower; without it nothing changes.
for (const wide of [false, true]) {
    p = page({ loaded: true }); if (wide) { p.win.document.body = Object.assign(node(), { className: 'mzd-coins-glow widescreen' }); } p.load(); c = p.open();
    assert.equal(c._screen.root.style.cssText, '', 'the place of the screen comes from the stylesheet');
    for (const pic of c._screen.buttons.pics) { assert.equal(pic.className, 'FuelCanvas FuelIcon'); }
    c.cleanUp();
}

// A fault while drawing gives the stock screen back.
// Two columns with the Widescreen tweak: six gauges and the values 2 x 2; the normal display keeps three and one column
const px = (e, k) => parseFloat(e.style[k] !== undefined ? e.style[k] : e.style.cssText.match(new RegExp('(?:^|;)' + k + ':(-?[\\d.]+)px'))[1]);
const all = (e, name, out = []) => { if (String(e.className || '').split(' ').includes(name)) { out.push(e); } (e.children || []).forEach(k => all(k, name, out)); return out; };
const wideBody = q => { q.win.document.body = Object.assign(node(), { className: 'widescreen' }); };
const sixth = { engine: { coolant: 88, pedal: 26, intake: 12, rpm: 1850, oil: 92, atf: 84 } };
for (const side of ['left', 'right']) {
    for (const wide of [false, true]) {
        const q = page({ loaded: true }); if (wide) { wideBody(q); }
        q.set({ button_side: side }); q.load('EcoStatusCtrl'); q.load();
        let s = q.control('iEloopiStop'); q.engine.forEach(cb => cb(null, sixth)); q.run();
        const labels = all(s._screen.layer, 'FuelGaugeLabel'), centres = labels.map(e => px(e, 'left') + 5), rows = labels.map(e => px(e, 'top'));
        const at = x => side === 'right' ? 800 - x : x;
        assert.deepEqual(centres, (wide ? [106, 106, 106, 194, 194, 194] : [141, 141, 141]).map(at), side + wide);
        if (wide) { assert.deepEqual(rows.slice(3), rows.slice(0, 3), 'the columns share their rows'); }
        s.cleanUp();
        s = q.open(); const values = all(s._screen.root, 'FuelLabel'), xs = new Set(values.map(e => px(e, 'left'))), ys = new Set(values.map(e => px(e, 'top')));
        assert.equal(values.length, 4); assert.deepEqual([xs.size, ys.size], wide ? [2, 2] : [1, 4]); s.cleanUp();
    }
}
// A second column that is all off leaves the first one in its usual place; settings of an older version have no places 4-6
p = page({ loaded: true }); wideBody(p); p.set({ button_side: 'left', gauge_4: 'off', gauge_5: 'off', gauge_6: 'off' }); p.load('EcoStatusCtrl');
c = p.control('iEloopiStop'); p.engine.forEach(cb => cb(null, sixth)); p.run();
assert.deepEqual(all(c._screen.layer, 'FuelGaugeLabel').map(e => px(e, 'left') + 5), [141, 141, 141]); c.cleanUp();
p.set({ gauge_1: 'oil' }); c = p.control('iEloopiStop'); p.engine.forEach(cb => cb(null, sixth)); p.run();
assert.equal(all(c._screen.layer, 'FuelGaugeLabel').length, 6); c.cleanUp();
const oilMessage = (q, Level) => { q.win.framework.routeMmuiMsg({ msgType: 'msg', uiaId: 'vsm', msgId: 'FluidlevelGauge', params: { payload: { Level } } }); };
// The i-stop items: one row at the bottom in equal steps, on fixed places, the oil level the fifth in the same steps
const ROW = { left: { false: [256, 372, 488, 604, 720], true: [288, 400, 511, 623, 735] }, right: { false: [60, 174, 288, 401, 515], true: [512, 65, 177, 289, 400] } };
for (const side of ['left', 'right']) {
    for (const wide of [false, true]) {
        const sorted = ROW[side][wide].slice().sort((a, b) => a - b), steps = sorted.slice(1).map((x, i) => x - sorted[i]);
        assert(Math.max(...steps) - Math.min(...steps) <= 1, 'equal steps: ' + steps);
        for (const cylinder of [false, true]) {
            for (const gauges of [true, false]) {
                for (const oil of [false, true]) {
                    const q = page({ loaded: true }); if (wide) { wideBody(q); }
                    q.set(Object.assign({ button_side: side, tyre_data: 'off' }, gauges ? {} : { gauge_1: 'off', gauge_2: 'off', gauge_3: 'off', gauge_4: 'off', gauge_5: 'off', gauge_6: 'off' })); q.load('EcoStatusCtrl');
                    const s = q.control('iEloopiStop'); if (cylinder) { s.properties.CylinderStatus = 'Cylinder_Act_2i_4'; s.setCylinderStatus(); q.run(); }
                    if (oil) { oilMessage(q, 'Normal_Level_half'); s.setIEloopData(); q.run(); }
                    const items = all(s._screen.layer, 'FuelItemLabel').map(e => ({ t: e.text(), x: px(e, 'left') + 5, y: px(e, 'top') + s._screen.top }));
                    const names = ['Engine', 'Battery', 'A/C'].concat(cylinder ? ['Cylinder Deactivation'] : []), hint = [side, wide, cylinder, gauges, oil, JSON.stringify(items)].join(' ');
                    assert.deepEqual(items.map(i => i.t), names, hint);
                    items.forEach((i, n) => { assert(Math.abs(i.x - ROW[side][wide][n + 1]) <= 1, hint); assert.equal(i.y, 456, hint); });
                    assert.deepEqual(all(s._screen.layer, 'FuelOil').map(e => px(e, 'left')), oil ? [ROW[side][wide][0]] : [], hint);
                    s.cleanUp();
                }
            }
        }
    }
}
// Long titles on the normal display: one smaller size for the whole row, never into each other, the gauges or the screen's edge
for (const side of ['left', 'right']) {
    for (const [w, least] of [[[53, 102, 28, 133], 17], [[53, 102, 28, 160], 15], [[70, 150, 28, 160], 13], [[90, 190, 28, 230], 13]]) {
        const q = page({ loaded: true }); q.set({ button_side: side, tyre_data: 'off' }); q.load('EcoStatusCtrl');
        const s = q.control('iEloopiStop'), doc = q.win.document, make = doc.createElement; let n = 0;
        doc.createElement = tag => {
            const e = make.call(doc, tag); let width;
            Object.defineProperty(e, 'offsetWidth', { get() { if (!/FuelItemLabel/.test(e.className)) { return 10; } if (width === undefined) { width = w[n++ % 4]; } return width * parseFloat(e.style.fontSize || 17) / 17; }, set() { return; } });
            return e;
        };
        s.properties.CylinderStatus = 'Cylinder_Act_2i_4'; s.setCylinderStatus(); q.run(); doc.createElement = make;
        const boxes = all(s._screen.layer, 'FuelItemLabel').map(e => [px(e, 'left'), px(e, 'left') + e.offsetWidth, parseFloat(e.style.fontSize)]), hint = side + JSON.stringify([w, boxes]);
        assert.equal(boxes.length, 4, hint); assert(boxes.every(b => b[2] === boxes[0][2] && b[2] >= least), 'one size: ' + hint);
        boxes.forEach((b, i) => { assert(b[0] >= (i ? boxes[i - 1][1] + 11 : 3), 'apart: ' + hint); });
        assert(boxes[3][1] <= (side === 'left' ? 797 : 800 - 141 - 45 - 11), 'clear of the edge and the gauges: ' + hint);
        if (least > 13) { boxes.forEach((b, i) => { assert(Math.abs((b[0] + b[1]) / 2 - ROW[side].false[i + 1]) <= 1, 'under its picture: ' + hint); }); }
        s.cleanUp();
    }
}
// A warning too long beside the engine: without the name, under the yellow dipstick
for (const [wide, text] of [[60, 'Oil level: |low'], [400, '|low']]) {
    const q = page({ loaded: true }); q.set({ button_side: 'left', tyre_data: 'off' }); q.load('EcoStatusCtrl');
    const s = q.control('iEloopiStop'), doc = q.win.document, make = doc.createElement;
    doc.createElement = tag => { const e = make.call(doc, tag); Object.defineProperty(e, 'offsetWidth', { get() { return /FuelOilLabel/.test(e.className) && /Oil level/.test(e.text()) ? wide : 10; }, set() { return; } }); return e; };
    oilMessage(q, 'LowLevel'); s.setIEloopData(); q.run(); doc.createElement = make;
    assert.equal(all(s._screen.layer, 'FuelOilLabel')[0].text(), text); s.cleanUp();
}
// Engine oil level: the dipstick with the car's signal, on its fixed place; no signal or no valid level: nothing of it
for (const side of ['left', 'right']) {
    for (const wide of [false, true]) {
        const q = page({ loaded: true }); if (wide) { wideBody(q); }
        q.set({ button_side: side, tyre_data: 'off' }); q.load('EcoStatusCtrl');
        let s = q.control('iEloopiStop'); q.engine.forEach(cb => cb(null, sixth)); q.run();
        const one = name => all(s._screen.layer, name)[0], hint = side + wide;
        const send = level => { oilMessage(q, level); s.setIEloopData(); q.run(); };
        assert(!one('FuelOil') && !one('FuelOilLabel'), 'no signal yet: ' + hint);
        send('Normal_Level_half');
        assert.equal(one('FuelOilLabel').text(), 'Oil level', hint); assert(!/FuelOilOff/.test(one('FuelOil').className), hint);
        const place = px(one('FuelOil'), 'left'), half = px(one('FuelOilFill'), 'height');
        assert.equal(place, ROW[side][wide][0], hint);
        send('LowLevel'); assert.equal(one('FuelOilLabel').text(), 'Oil level: |low', hint); assert(/FuelOilOff/.test(one('FuelOil').className) && px(one('FuelOilFill'), 'height') < half, hint);
        send('Over_High_Level_GE'); assert.equal(one('FuelOilLabel').text(), 'Oil level: |too high', hint); assert(/FuelOilOff/.test(one('FuelOil').className) && px(one('FuelOilFill'), 'height') > half, hint);
        assert.equal(px(one('FuelOil'), 'left'), place, 'never moves: ' + hint);
        for (const level of ['GrayOut', 'systemMalfunction', 'toString']) { send(level); assert(!one('FuelOil') && !one('FuelOilLabel'), level + hint); assert(/Engine/.test(s._screen.layer.text())); }
        s.cleanUp();
    }
}
// a level that came before this module: the stock app still has it; without the i-stop row it is shown too; the theme colours it
{
    const q = page({ loaded: true }), get = q.win.framework.getAppInstance;
    q.win.framework.getAppInstance = id => id === 'vsm' ? { _barValue: 'Normal_Level_3Quarters' } : get(id);
    q.set({ tyre_data: 'off' }); q.load('EcoStatusCtrl');
    const s = q.control('iEloopOnly'); q.run(); const fill = all(s._screen.layer, 'FuelOilFill')[0];
    assert(fill && !fill.style.backgroundColor, 'kept by the stock app, stock blue');
    assert.equal(px(all(s._screen.layer, 'FuelOil')[0], 'left'), 256);
    q.set({ button_side: 'right', tyre_data: 'off' }); const r = q.control('iEloopOnly'); q.run(); assert.equal(px(all(r._screen.layer, 'FuelOil')[0], 'left'), 544, 'clear of the i-ELOOP logo'); r.cleanUp();
    q.win.document.body = Object.assign(node(), { className: 'mzd-theme-green' }); s._screen.recolour(); assert(/16,220,96/.test(fill.style.backgroundColor), 'theme colour');
    oilMessage(q, 'GrayOut'); s.setIEloopData(); q.run(); assert.equal(all(s._screen.layer, 'FuelOil').length, 0, 'a newer signal counts'); s.cleanUp();
}
// The dipstick is the average of the last three levels, kept over the drives; the car's own warning counts at once
{
    const store = {}, disk = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }, KEY = 'mzd-fuel-oil-levels';
    const drive = () => {
        const q = page({ loaded: true }); q.win.localStorage = disk; q.set({ tyre_data: 'off' }); q.load('EcoStatusCtrl');
        const s = q.control('iEloopiStop'); q.engine.forEach(cb => cb(null, sixth)); q.run();
        const fill = () => { const f = all(s._screen.layer, 'FuelOilFill')[0]; return f ? px(f, 'height') : null; };
        return { fill, warn: () => all(s._screen.layer, 'FuelOilWarn').length, end: () => s.cleanUp(), send: level => { oilMessage(q, level); s.setIEloopData(); q.run(); return fill(); } };
    };
    const names = () => JSON.parse(store[KEY]).map(e => e[0].replace('Normal_Level_', '')).join();
    let d = drive(); assert.equal(d.send('NotReady'), null, 'nothing kept yet');
    const half = d.send('Normal_Level_half'), tube = half / 0.5, near = (got, share, why) => assert(Math.abs(got - share * tube) <= 1.5, why + ': ' + got);
    d.send('Normal_Level_half'); assert.equal(names(), 'half', 'the same level again at once is a repeat'); d.end();
    d = drive(); near(d.fill(), 0.5, 'the next drive shows it before the car has measured');
    near(d.send('UnderMeasurement'), 0.5, 'and while it measures');
    near(d.send('Normal_Level_3Quarters'), 0.57, 'average of two'); near(d.send('Normal_Level_quarter'), 0.5, 'average of three');
    near(d.send('Normal_Level_Full'), 0.59, 'the oldest is dropped'); assert.equal(names(), '3Quarters,quarter,Full');
    near(d.send('LowLevel'), 0.14, 'the warning is not averaged'); assert.equal(d.warn(), 1); d.end();
    d = drive(); near(d.fill(), 0.14, 'the warning stays until the next level'); assert.equal(d.warn(), 1);
    near(d.send('Normal_Level_quarter'), 0.43, 'then the average'); assert.equal(d.warn(), 0); d.end();
    // the same level counts again after the repeat time; low levels before a normal one do not pull it under MIN
    store[KEY] = JSON.stringify([['LowLevel', 1], ['Extreme_Low_Level', 1], ['Normal_Level_quarter', 1]]);
    d = drive(); near(d.fill(), 0.22, 'not under MIN without a warning'); d.send('Normal_Level_quarter'); assert.equal(names(), 'Extreme_Low_Level,quarter,quarter'); d.end();
    for (const bad of ['{', 'null', '5', '{"length":2}', '[["toString",1],null,[]]']) { store[KEY] = bad; d = drive(); assert.equal(d.fill(), null, 'bad store: ' + bad); d.end(); }
}
// Buttons on the right: the fuel screen is the mirror image, from the right the buttons, the values, the charts
for (const wide of [false, true]) {
    const at = {};
    for (const side of ['left', 'right']) {
        const q = page({ loaded: true }); if (wide) { wideBody(q); }
        Object.assign(q.win.FuelConsumptionCtrl.prototype, { _CDFEGraphBarValuesRight: [7, 8, 7, 8, 7], _CFERGraphBarValues: [7, 8, 7, 8, 7] });
        q.set({ button_side: side }); q.load(); const s = q.open()._screen;
        const cards = all(s.root, 'FuelCard'), values = all(s.root, 'FuelValues')[0], heading = all(s.root, 'FuelSince')[0];
        assert.equal(px(heading, 'left'), 0); assert.equal(px(heading, 'width'), px(values, 'width'), 'the heading over the whole column');
        at[side] = { card: [px(cards[0], 'left'), px(cards[0], 'left') + px(cards[0], 'width')], values: [px(values, 'left'), px(values, 'left') + px(values, 'width')] };
    }
    const { left, right } = at, near = (a, b, hint) => assert(Math.abs(a - b) <= 2, hint + ' ' + wide + JSON.stringify(at));
    near(right.values[0], 800 - left.values[1], 'values mirrored'); near(right.values[1], 800 - left.values[0], 'values mirrored');
    near(right.card[1], 800 - left.card[0], 'charts mirrored'); assert(right.card[0] < 0, 'the cards run off the left edge');
    assert(right.card[1] < right.values[0] && right.values[1] < 737, 'no card below the values, the values clear of the buttons');
}
function effectOf(q) {
    if (!q.win.EcoEffectCtrl) {
        q.win.EcoEffectCtrl = function () { this.properties = { mode: 'normal' }; this.divElt = node(); this.controlDiv = node(); this.controlDiv.className = 'EcoEffectCtrl'; this._createStructure(); };
        for (const n of ['_createStructure', 'cleanUp', 'handleControllerEvent', 'toggleUmpPanel']) { q.win.EcoEffectCtrl.prototype[n] = () => 'stock'; }
        q.load('EcoEffectCtrl');
    }
    return new q.win.EcoEffectCtrl();
}
// ... the home button goes above the button column, on all three screens, and back to its own place when the screen closes or the header is given back
for (const side of ['left', 'right']) {
    const q = page({ loaded: true }), home = Object.assign(node(), { offsetLeft: 1, offsetWidth: 58 }), bar = node(), name = node(), dom = node();
    bar.className = 'StatusBarCtrl StatusBarCtrl_Fade_In';
    q.win.document.querySelector = k => ({ '.StatusBarCtrlHomeBtn': home, '.StatusBarCtrl': bar, '.StatusBarCtrlAppName': name, '.StatusBarCtrlDomainIcon': dom }[k] || null);
    const mirrored = () => / FuelHeaderRight$/.test(bar.className), stock = hint => { assert(!home.style.left && !home.style.zIndex && !name.style.left, hint); assert.equal(bar.className, 'StatusBarCtrl StatusBarCtrl_Fade_In', hint); };
    q.set({ button_side: side }); q.load(); q.load('EcoStatusCtrl');
    const there = side === 'right' ? '741px' : undefined;
    let s = q.open(); assert.equal(home.style.left, there);
    const rule = () => all(bar, 'FuelHeaderLine'); assert.equal(rule().length, 0, 'no line on the fuel screen'); assert(!bar.style.height, 'the stock height');
    // the knob: above Applications the home button, a press opens the home screen; no further, and down again
    const b = s._screen.buttons, sent = [], send = q.win.framework.sendEventToMmui;
    // the line beside the column: two pixels, on the right mirrored; the header's line meets it
    const beside = all(b.root, 'FuelButtonsLine'); assert.equal(beside.length, 1);
    assert.equal(/ FuelButtonsLineRight$/.test(beside[0].className), side === 'right'); assert(beside[0].style.cssText.indexOf('left:' + (side === 'right' ? 737 : 61) + 'px;') === 0, beside[0].style.cssText);
    q.win.framework.sendEventToMmui = (...a) => { sent.push(a.slice(0, 2).join(':')); };
    for (const at of [0, -1, -1]) { s.handleControllerEvent('ccw'); assert.equal(b.focus, at); }
    s.handleControllerEvent('select'); assert.deepEqual(sent, ['common:Global.IntentHome']);
    s.handleControllerEvent('cw'); assert.equal(b.focus, 0); q.win.framework.sendEventToMmui = send;
    home.style.display = 'none'; s.handleControllerEvent('ccw'); assert.equal(b.focus, 0, 'no hidden home button'); home.style.display = '';
    assert.equal(home.style.zIndex, side === 'right' ? '5' : undefined);
    // the next screen opens before this one closes: the header stays mirrored, once; the title's place is the stylesheet's there
    for (const type of ['iEloopiStop', 'effect']) {
        const next = type === 'effect' ? effectOf(q) : q.control(type); s.cleanUp();
        assert.equal(home.style.left || undefined, there, type); assert.equal(mirrored(), side === 'right', type);
        assert.equal(bar.className.split('FuelHeaderRight').length, side === 'right' ? 2 : 1, type);
        assert.equal(rule().length, 1); assert.deepEqual([px(rule()[0], 'left'), px(rule()[0], 'width')], side === 'right' ? [0, 737] : [63, 737], 'from the column to the edge');
        // the bar's ground would dim the line beside the column: its upper part is in the bar too, once, at the same place
        const upper = all(bar, 'FuelButtonsLine'); assert.equal(upper.length, 1, type); assert.equal(/ FuelButtonsLineRight$/.test(upper[0].className), side === 'right');
        assert.deepEqual(['left', 'top', 'height'].map(k => px(upper[0], k)), [side === 'right' ? 737 : 61, 0, 64], type);
        assert.equal(name.style.left, side === 'right' ? '' : '69px', type); s = next;
    }
    s.cleanUp(); stock('closed');
    assert.equal(rule().length, 0); assert.equal(all(bar, 'FuelButtonsLine').length, 0);
    s = q.open(); q.win.framework._setStatusBar('system', 'Applications'); stock('with the title'); s.cleanUp();
    s = q.open({ mode: 'ending' }); assert(!home.style.left, 'the ending screen keeps the stock place'); s.cleanUp();
}
// ... MZD Tweaks' icons package sets the home button's picture with !important: the selection tile wins over it, with the
// house of the package; not selected, and after the screen, the package's own picture shows
for (const pack of ['', 'solid', 'light']) {
    const q = page({ loaded: true }), home = Object.assign(node(), { offsetLeft: 1, offsetWidth: 58 }), houses = [];
    home.style.backgroundImage = 'url(stock.png)';
    q.win.document.body = Object.assign(node(), { className: 'mzd-theme-green' + (pack ? ' mzd-icon-pack mzd-icon-pack-' + pack : '') });
    q.win.document.querySelector = k => (k === '.StatusBarCtrlHomeBtn' ? home : null);
    const create = q.win.document.createElement;
    q.win.document.createElement = tag => {
        const e = create(tag), at = [], x = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => { if (k === 'moveTo') { at.push(a.join()); } if (k === 'fill' && at[0] === '6.01,17.67') { houses.push('solid'); } }) });
        if (tag === 'canvas') { e.getContext = () => x; } return e;
    };
    q.load(); const s = q.open(), important = () => home.style.priority['background-image'];
    assert(!important(), 'the package shows its own'); assert.notEqual(home.style.backgroundImage, 'url(stock.png)');
    s.handleControllerEvent('ccw'); s.handleControllerEvent('ccw'); assert.equal(s._screen.buttons.focus, -1);
    assert.equal(important(), 'important', 'the tile over the package: ' + pack); assert.equal(houses.length, pack === 'solid' ? 1 : 0, pack);
    s.handleControllerEvent('cw'); assert(!important(), 'not selected');
    s.handleControllerEvent('ccw'); assert.equal(important(), 'important'); s.cleanUp();
    assert(!important(), 'closed'); assert.equal(home.style.backgroundImage, 'url(stock.png)');
}
// ... the i-stop effectiveness screen: its content away from the buttons on a translucent ground; left stays stock
for (const side of ['left', 'right']) {
    const q = page({ loaded: true });
    q.win.EcoEffectCtrl = function () { this.properties = { mode: 'normal' }; this.divElt = node(); this.controlDiv = node(); this.controlDiv.className = 'EcoEffectCtrl'; this._createStructure(); };
    for (const n of ['_createStructure', 'cleanUp', 'handleControllerEvent', 'toggleUmpPanel']) { q.win.EcoEffectCtrl.prototype[n] = () => 'stock'; }
    q.set({ button_side: side }); q.load('EcoEffectCtrl');
    const e = new q.win.EcoEffectCtrl(), screen = e._screen; assert(screen, 'own screen');
    assert.equal(e.controlDiv.className, 'EcoEffectCtrl FuelEffect' + (side === 'right' ? ' FuelEffectRight' : ''));
    screen.fail(new Error('injected')); assert.equal(e.controlDiv.className, 'EcoEffectCtrl', 'a fault gives the stock place back');
}
// The look is in the stylesheet: colours, fonts and corners never inline, so themes and body.widescreen can override them
p = page({ loaded: true }); p.load(); c = p.open();
const css = fs.readFileSync(path.join(assets, 'css/vehicle-monitor.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
assert.equal(p.css, '/data_persist/mzd-tweaks/gui/modules/fuel-consumption-values/assets/css/vehicle-monitor.css');
assert(!css.includes('!important') && !css.includes('gradient') && !css.includes('var('));
assert.match(css, /body\.widescreen \.FuelScreen \{ left: -35px; \}/);
assert.match(css, /body\.widescreen \.FuelIcon, body\.widescreen \.FuelRing \{[^}]*scaleX\(0\.67\)/);
// Widescreen: the i-ELOOP pictures narrow around the car's middle (x 400), so the arrow pairs keep their place on it
const STOCK_LEFT = { _anim: 276, _animRight: 413, _animTop: 377, DischargeLeft: 256, DischargeLeft_J03A: 264, DischargeLeft_J78A: 260, DischargeRight: 403, DischargeRight_J03A: 394,
    DischargeRight_J78A: 400, Ctrl_iEloop_CarBottomLayer_J03A: 198, Ctrl_iEloop_CarBottomLayer_J03K: 199 };
let ruleAt = -1;
for (const part in STOCK_LEFT) {
    const o = STOCK_LEFT[part] === 400 ? '0' : 400 - STOCK_LEFT[part] + 'px';
    const at = css.indexOf(`body.widescreen div.EcoStatusCtrl_iEloop_Container > div[class*=${part}] { -o-transform-origin: ${o} center; transform-origin: ${o} center; }`);
    assert(at > ruleAt, part + ': its rule, after the more general one'); ruleAt = at;
}
const used = new Set(), inline = [];
(function walk(e) { String(e.className || '').split(' ').filter(n => /^Fuel/.test(n)).forEach(n => used.add(n)); inline.push(e.style && e.style.cssText || ''); (e.children || []).forEach(walk); })(c._screen.root);
assert(used.size > 12);
used.forEach(n => assert(css.includes('.' + n) || ['FuelPicture', 'FuelScreenRtl'].includes(n), n + ' has a rule'));
inline.forEach(t => assert(!/color|background|font-family|radius|shadow/.test(t), t));
// Readable text: WCAG contrast of every text colour on the lightest plain ground (the chart card), 10:1; the coloured warning 4.5:1
const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const long = h => (h.length === 4 ? '#' + h.slice(1).replace(/./g, '$&$&') : h);
for (const rule of css.split('}')) {
    const colour = /[{;]\s*color:\s*(#\w+)/.exec(rule), name = rule.split('{')[0].trim();
    const own = /background:\s*(#\w+)/.exec(rule);   // a rule with its own ground: against that
    if (colour) { const r = contrast(long(colour[1]), own ? long(own[1]) : '#15171b'); assert(r >= (['.FuelTyreWarn', '.FuelOilWarn'].includes(name) ? 4.5 : 10), name + ' ' + r.toFixed(1) + ':1'); }
}
// While a reading is awaited the values give their place to a turning ring
assert(/\.FuelTyreBusy \.FuelTyrePressure, \.FuelTyreBusy \.FuelTyreTemp \{ visibility: hidden; \}/.test(css));
assert(/@-o-keyframes FuelTyreTurn/.test(css), 'the car has Opera');
// Colour theme of MZD Tweaks: charts, gauges and the selected button follow it, also when it changes while the screen is open
const THEMES = { soul_red: '240,48,58', blue: '0,153,255', green: '16,220,96', orange: '255,149,0', purple: '162,75,238', pink: '255,45,120', silver: '216,226,236', gold: '255,215,0', cyan: '0,229,255' };
const paints = (themeClass, screen) => {
    const q = page({ loaded: true }), body = Object.assign(node(), { className: themeClass }), used = new Set();
    q.win.document.body = body;
    q.win.document.createElement = tag => { const e = node(tag); e.getContext = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; if (/^(stroke|fill)Style$/.test(k)) { used.add(String(v)); } return true; } }); return e; };
    q.load(); const s = screen === 'fuel' ? q.open() : q.control('iEloopiStop');
    if (screen === 'fuel') { s._screen.shown = true; s._screen.paint(1); } else { q.run(); q.engine[q.engine.length - 1]('', { engine: { coolant: 90, pedal: 20, intake: 25 } }); }
    return { body, used, tick() { used.clear(); q.run(); }, done() { s.cleanUp(); } };
};
const RED = 'rgba(255,40,30,1)', GAUGE = '#b0bdf9', SELECTED = 'rgba(118,132,194,0.85)';
for (const [screen, plain] of [['fuel', RED], ['control', GAUGE]]) {
    for (const cls of ['', 'widescreen mzd-coins-glow', 'mzd-theme-unknown']) { const d = paints(cls, screen); assert(d.used.has(plain) && d.used.has(SELECTED), screen + ' stock colours: ' + cls); d.done(); }
    for (const [name, rgb] of Object.entries(THEMES)) {
        let d = paints('widescreen mzd-theme-' + name, screen);
        assert(d.used.has(`rgba(${rgb},1)`) && d.used.has(`rgba(${rgb},0.85)`), screen + ' ' + name); assert(!d.used.has(plain) && !d.used.has(SELECTED), screen + ' ' + name + ' only'); d.done();
        d = paints('', screen); d.body.className = 'mzd-theme-' + name; d.tick();
        assert(d.used.has(`rgba(${rgb},1)`) && d.used.has(`rgba(${rgb},0.85)`) && !d.used.has(plain), screen + ' changes to ' + name);
        d.body.className = ''; d.tick(); assert(d.used.has(plain) && d.used.has(SELECTED), screen + ' back to the stock colours'); d.done();
        assert(css.includes(`body.mzd-theme-${name} .FuelResetBar { background: rgb(${rgb.replace(/,/g, ', ')}); }`), 'Reset ' + name);
    }
}
// Without the stylesheet the stock screens stay
p = page({ loaded: true }); p.win.document.body = node(); p.load();
let zIndex = 'auto'; p.win.getComputedStyle = () => ({ zIndex });
c = p.open(); assert.equal(c._screen, undefined); assert.notEqual(c.divElt.style.display, 'none'); assert.equal(p.win.document.body.children.length, 0);
c = p.control('WithCylinder'); assert(!c._screen);
zIndex = '70'; c = p.open(); assert(c._screen, 'the new screen once the stylesheet is there'); c.cleanUp();
p = page({ broken: true }); p.load(); c = p.open(); assert.equal(c._screen, null); assert.equal(c.divElt.style.display, ''); assert.equal(c.parentDiv.children.length, 0);
assert.equal(p.logs.length, 1); assert.equal(c.setFuelEfficiency(), 'stock');

// Texts: every Mazda language on the screen and in the settings.
const words = source.split('var WORDS = ')[1].split('function el(')[0];
let settings; vm.runInNewContext(fs.readFileSync(path.join(assets, 'i18n.js'), 'utf8'), { window: { MzdGuiI18n: { register: (id, v) => { settings = v.languages; } } } });
assert.deepEqual(Object.keys(settings).sort(), LOCALES);
for (const code of LOCALES) {
    assert(new RegExp('\\b' + code + '\\b').test(words), code + ' is missing on the screen');
    assert.deepEqual(Object.keys(settings[code]), Object.keys(settings.en_US)); for (const k in settings[code]) { assert(settings[code][k].trim(), code + ' ' + k); }
}
// ES5 only: the Opera browser of the CMU has no let/const/arrow functions.
assert(!/\b(let|const)\s|=>/.test(source), 'ES5 syntax');
console.log('FUEL_VALUES_RESIDENT_PASSED: trip, refresh, missing counter, no stock panel, rotary, sides, ending time, driving time, control screen variants, tyre/SOC demo, engine gauges (chosen places, engine speed) and the car moving out for them, average in the corner, cleanup, hidden Applications row, cylinder layout and item, i-stop time/error modes, stock fallback and 41 languages.');

// G Monitor: a second view of the fuel screen. Next: fuel, forces, then the stock order; Reset clears only its forces.
const forcesPage = (set, extra) => {
    const q = page({ loaded: true }), calls = q.calls = [];
    q.win.MzdGMonitor = { create: (n, options) => { q.options = options; return { start: () => calls.push('start'), stop: () => calls.push('stop'), reset: () => calls.push('reset') }; } };
    q.load(); q.set(set); q.c = q.open(extra); q.s = q.c._screen; return q;
};
const pressKey = (q, i) => { q.s.buttons.focus = i; q.c.handleControllerEvent('select'); };
let g = forcesPage({}); assert.match(g.win.document.head.children[0].src, /fuel-consumption-values\/assets\/g-monitor\.js$/);
assert(!g.s.forces && g.calls.length === 0, 'the fuel screen first, nothing runs for the forces');
pressKey(g, 1); assert(g.s.forces); assert.equal(g.s.body.style.visibility, 'hidden'); assert.deepEqual(g.calls, ['start']); assert.equal(g.sent.length, 0, 'no stock event');
assert.equal(g.options.layout, null); assert.equal(g.options.comma, false); assert.equal(g.options.t('oil', 'x'), 'x');
pressKey(g, 2); assert.deepEqual(g.calls, ['start', 'reset']); assert.equal(g.sent.length, 0, 'the stock reset is not touched');
g.app._umpButtonConfigFuel.Reset = { disabled: true }; assert.equal(g.s.buttons.disabled('reset'), false); g.app._umpButtonConfigFuel = {};
// settings and back: the forces again; after Next the fuel screen
g.c.cleanUp(); assert.deepEqual(g.calls, ['start', 'reset', 'stop']); g.c = g.open(); g.s = g.c._screen; assert(g.s.forces, 'back to the forces');
pressKey(g, 1); assert.deepEqual(g.sent, ['SwitchView']); g.win.framework.sendEventToMmui('ecoenergy', 'SelectSwitchView');
g.c.cleanUp(); g.c = g.open(); g.s = g.c._screen; assert(!g.s.forces, 'a new round starts with the fuel screen');
pressKey(g, 2); assert.equal(g.sent[g.sent.length - 1], 'Reset', 'the fuel screen keeps the stock reset'); g.c.cleanUp();
// fuel screen turned off: its place opens for the forces and is not skipped; both off: skipped
g = forcesPage({ page_fuel: false }); assert(g.s.forces);
const toFuel = () => ({ msgType: 'ctxtChg', uiaId: 'ecoenergy', ctxtId: 'FuelConsumption', params: {} });
g.win.framework.routeMmuiMsg(toFuel()); g.run(); assert(!g.sent.includes('SelectSwitchView')); g.c.cleanUp();
g.set({ page_fuel: false, page_g: false }); g.win.framework.routeMmuiMsg(toFuel()); g.run(); assert(g.sent.includes('SelectSwitchView'));
// no other screen (a car without Switch View, or the others turned off): Next changes between the two
for (const [set, extra] of [[{}, { umpButtonConfig: {} }], [{ page_control: false, page_effect: false }, {}]]) {
    g = forcesPage(set, extra); pressKey(g, 1); assert(g.s.forces); pressKey(g, 1); assert(!g.s.forces); assert.equal(g.s.body.style.visibility, '');
    assert.equal(g.sent.length, 0); g.c.cleanUp();
}
g = forcesPage({ page_control: false, page_effect: false, page_fuel: false }); assert.equal(g.s.buttons.disabled('next'), true, 'the only screen'); g.c.cleanUp();
// tilted left: from the forces to the fuel screen; without another screen the two take turns
g = forcesPage({}); pressKey(g, 1); g.c.handleControllerEvent('left'); assert(!g.s.forces); assert.equal(g.sent.length, 0); g.c.cleanUp();
g = forcesPage({ page_control: false, page_effect: false }); g.c.handleControllerEvent('left'); assert(g.s.forces); g.c.handleControllerEvent('left'); assert(!g.s.forces); g.c.cleanUp();
// turned off, not loaded, faulty, the ending screen: the fuel screen as before
g = forcesPage({ page_g: false }); pressKey(g, 1); assert.deepEqual(g.sent, ['SwitchView']); g.c.cleanUp();
g = forcesPage({}); g.win.MzdGMonitor.create = () => { throw new Error('injected'); }; pressKey(g, 1);
assert(!g.s.forces && g.s.body.style.visibility === '' && /injected/.test(g.logs.join()));
assert.deepEqual(g.sent, ['SwitchView'], 'the same press goes on to the next stock screen'); pressKey(g, 1); pressKey(g, 1);
assert.equal(g.sent.length, 3, 'every press goes on'); assert.equal(g.logs.filter(l => /injected/.test(l)).length, 1, 'the fault is tried once'); g.c.cleanUp();
// a fault while it starts: it is stopped and left out; without another screen Next is not stuck on an error either
{
    const q = forcesPage({ page_control: false, page_effect: false }); let stops = 0;
    q.win.MzdGMonitor.create = () => ({ start() { throw new Error('start fault'); }, stop() { stops++; } });
    pressKey(q, 1); assert(!q.s.forces); assert.equal(stops, 1); pressKey(q, 1); assert.equal(q.logs.filter(l => /start fault/.test(l)).length, 1);
    q.c.cleanUp(); assert.equal(stops, 1, 'the faulty one is not touched again');
}
g = forcesPage({ page_fuel: false }, { mode: 'ending' }); assert(!g.s.forces && !g.s.buttons); g.c.cleanUp();
// buttons on the right: the mirror image
g = forcesPage({ button_side: 'right' }); pressKey(g, 1); assert.equal(g.options.layout.x, 260); assert(g.options.layout.waitingEnd < 737, 'left of the button column'); g.c.cleanUp();
// normal display: its own four rings; widescreen: the gauges of the settings, an empty place stays empty
assert.equal(g.options.rings, null);
for (const side of ['left', 'right']) {
    const q = page({ loaded: true }); wideBody(q); q.win.MzdGMonitor = { create: (n, o) => { q.options = o; return { start() {}, stop() {} }; } };
    q.load(); q.set({ button_side: side, gauge_1: 'atf', gauge_2: 'pedal', gauge_3: 'off', gauge_4: 'rpm', gauge_5: 'intake', gauge_6: 'oil' });
    q.s = (q.c = q.open())._screen; pressKey(q, 1);
    assert.equal(q.options.rings.map(r => r ? r.key : '-').join(), 'atf,pedal,-,rpm,intake,oil'); assert(q.options.rings[3].below && q.options.rings[3].max === 8000);
    if (side === 'right') { assert.equal(q.options.layout.rings.length, 6); assert(q.options.layout.rings[0][0] > q.options.layout.rings[3][0], 'places 1-3 next to the buttons'); }
    q.c.cleanUp();
}
assert.match(source, /FORCES_TEXTS = \{[^}]*pedal: 'accel_pedal', intake: 'intake_air'/);
console.log('G Monitor view: ok');

// Between two of our screens the framework's "Snap" replaces the cross-fade, so the button column does not fade; any other change stays stock.
{
    const q = page({ loaded: true });
    const t = q.win.framework.transitionsObj = { _getTransitionMapException: () => 'stock', _getInitClassForTransition: n => 'init ' + n,
        _getBoundTransitionFunction: n => ({ transitionName: n, functionRef: () => {}, duration_ms: 0 }) };
    q.load(); const own = { fuelCtrl: { _screen: {} } }, plain = { fuelCtrl: {} };
    const way = (from, to, a, b, app) => { t._prevTmpltInst = a; t._currTmpltInst = b; const r = t._getTransitionMapException(app || 'ecoenergy', from, 'ecoenergy', to); return r === 'stock' ? r : r.transitionName + '/' + r.initClass; };
    assert.equal(way('FuelConsumption', 'ControlStatus', own, own), 'Snap/init Snap'); assert.equal(way('Effectiveness', 'FuelConsumption', own, own), 'Snap/init Snap');
    assert.equal(way('FuelConsumption', 'ControlStatus', plain, own), 'stock', 'a stock (hybrid, faulty) screen'); assert.equal(way('FuelConsumption', 'ControlStatus', own, plain), 'stock');
    assert.equal(way('FuelConsumption', 'Settings', own, own), 'stock'); assert.equal(way('HomeScreen', 'FuelConsumption', null, own, 'system'), 'stock');
    t._getBoundTransitionFunction = () => { throw new Error('no snap'); }; assert.equal(way('FuelConsumption', 'ControlStatus', own, own), 'stock');
    t._getBoundTransitionFunction = () => ({ transitionName: 'Crossfade', functionRef: () => {} }); assert.equal(way('FuelConsumption', 'ControlStatus', own, own), 'stock');
    q.dispose(); assert.equal(way('FuelConsumption', 'ControlStatus', own, own), 'stock');
}
// A fault in the oil level code does not stop the stock message.
{
    const q = page({ loaded: true }); q.load(); q.win.Date = function () { throw new Error('oil fault'); };
    const m = { msgType: 'msg', uiaId: 'vsm', msgId: 'FluidlevelGauge', params: { payload: { get Level() { return 'x'; } } } };
    let reads = 0; Object.defineProperty(m.params.payload, 'Level', { get() { if (++reads > 1) { throw new Error('oil fault'); } return 'x'; } });
    assert.equal(q.win.framework.routeMmuiMsg(m), 'routed'); assert(/oil fault/.test(q.logs.join()));
}
