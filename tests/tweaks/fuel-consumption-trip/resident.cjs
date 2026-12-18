// Resident without a browser page: registration, trip requests, settings and the fallback to the stock screen.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assets = path.resolve(__dirname, '../../../usb/tweaks/fuel-consumption-trip/assets');
const source = fs.readFileSync(path.join(assets, 'resident.js'), 'utf8');
const LOCALES = 'ar_SA bg_BG cn_HK cs_CS da_DK de_DE el_GR en_AU en_UK en_US es_ES es_MX et_EE fi_FI fr_CN fr_FR he_IL hr_HR hu_HU id_ID it_IT ja_JP lt_LT lv_LV mn_TW ms_MY nl_NL no_NO pl_PL pt_BR pt_PT ro_RO ru_RU sk_SK sr_RS sv_SE th_TH tr_TR uk_UA zh_CN zh_TW'.split(' ');

function node() {
    return { style: {}, children: [], offsetWidth: 10, parentNode: null,
        appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
        insertBefore(c) { return this.appendChild(c); },
        removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; },
        get firstChild() { return this.children[0]; }, get lastChild() { return this.children[this.children.length - 1]; },
        addEventListener() {}, getContext: () => ({ beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} }),
        text() { return this.data !== undefined ? this.data : this.children.map(c => c.text()).join('|'); } };
}
function page({ broken = false, loaded = false } = {}) {
    const p = { logs: [], requests: [], timers: new Map(), registered: 0 };
    let serial = 0, host, dispose;
    const add = f => { p.timers.set(++serial, f); return serial; }, drop = id => p.timers.delete(id);
    function FuelConsumptionCtrl() {
        this.properties = { mode: 'normal', cumulativeFuelConfig: { yAxisLabelId: 'lkm', yAxisLimitValue: 15 }, fuelEfficiencyData: { fuelEfficiency: '9.9' } };
        this.parentDiv = node(); this.divElt = node(); this.umpPanelDiv = node(); this._createStructure();
    }
    for (const n of ['_createStructure', 'cleanUp', 'initializeCurrentDriveFuelGraph', 'initializeCurrentDriveFuelGraphRight', 'insertCurrentDriveFuelGraph', 'insertCurrentDriveFuelGraphRight',
        'initializeCumulativeFuelGraph', 'insertCurrentCumulativeFuelGraph', 'updateCurrentCumulativeFuelGraph', 'setFuelEfficiency', 'setUnitInformation']) { FuelConsumptionCtrl.prototype[n] = () => 'stock'; }
    function GuiFramework() {}
    GuiFramework.prototype.registerCtrlLoaded = () => { p.registered++; return 'registered'; };
    const win = { GuiFramework, setInterval: add, clearInterval: drop, setTimeout: f => { const id = add(() => { drop(id); f(); }); return id; }, clearTimeout: drop, isFinite, parseFloat,
        framework: { _appInstances: {}, localize: { getCurrentLanguage: () => { if (broken) { throw new Error('injected'); } return 'en_UK'; }, getLocStr: (a, id) => ({ lkm: 'L/100km', Km: 'km' }[id]) } },
        document: { createElement: node, createTextNode: data => Object.assign(node(), { data }) },
        MzdGuiResidents: { register: (id, factory) => { assert.equal(id, 'fuel-consumption-trip'); factory({ log: m => p.logs.push(m), onDispose: f => { dispose = f; },
            service: { request: (op, args, cb) => { assert.equal(op, 'trip'); p.requests.push(cb); } } }); } },
        MzdSettingsHost: { create: (context, options) => { host = options; } } };
    win.window = win;
    if (loaded) { win.FuelConsumptionCtrl = FuelConsumptionCtrl; }
    vm.runInNewContext(source, win);
    win.FuelConsumptionCtrl = FuelConsumptionCtrl;
    p.load = () => new GuiFramework().registerCtrlLoaded('FuelConsumptionCtrl');
    p.open = () => new FuelConsumptionCtrl();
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
assert(/Average\|7\.0\|/.test(text()) && text().includes('1.27') && text().includes('18.3') && !text().includes('9.9'), text());
[...p.timers.values()].find(f => /result/.test(String(f)))(); assert.equal(p.requests.length, 2);
p.requests[1]('Service is unavailable.'); p.run(); assert(text().includes('1.27'), 'A failed refresh keeps the last trip');
assert.equal(c.cleanUp(), 'stock'); assert.equal(p.timers.size, 0, 'Timers left after closing'); p.requests[1]('', { trip: null });

// No counter: never zero litres.
p = page(); p.load(); c = p.open(); p.requests[0]('', { trip: null }); p.run(); assert(text().includes('9.9') && !text().includes('0.00'));

// Side setting, control already loaded, and a disposed module leaves new screens stock.
p = page({ loaded: true }); p.set({ data_side: 'right', bar_animation: true }); c = p.open(); assert.equal(c._screen.gx, 76); assert.equal(c._screen.cx, 623); c.cleanUp();
p.set({ data_side: 'left' }); c = p.open(); assert.equal(c._screen.gx, 177); p.dispose(); c = p.open(); assert.equal(c._screen, undefined); assert.notEqual(c.divElt.style.display, 'none');

// A fault while drawing gives the stock screen back.
p = page({ broken: true }); p.load(); c = p.open(); assert.equal(c._screen, null); assert.equal(c.divElt.style.display, ''); assert.equal(c.parentDiv.children.length, 0);
assert.equal(p.logs.length, 1); assert.equal(p.timers.size, 0); assert.equal(c.setFuelEfficiency(), 'stock');

// Texts: every Mazda language on the screen and in the settings.
const words = source.split('var WORDS = ')[1].split('function el(')[0];
let settings; vm.runInNewContext(fs.readFileSync(path.join(assets, 'i18n.js'), 'utf8'), { window: { MzdGuiI18n: { register: (id, v) => { settings = v.languages; } } } });
assert.deepEqual(Object.keys(settings).sort(), LOCALES);
for (const code of LOCALES) {
    assert(new RegExp('\\b' + code + '\\b').test(words), code + ' is missing on the screen');
    assert.deepEqual(Object.keys(settings[code]), Object.keys(settings.en_US)); for (const k in settings[code]) { assert(settings[code][k].trim(), code + ' ' + k); }
}
console.log('FUEL_TRIP_RESIDENT_PASSED: trip, refresh, missing counter, sides, cleanup, stock fallback and 41 languages.');
