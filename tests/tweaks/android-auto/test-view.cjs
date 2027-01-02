const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');

const aaRoot = path.resolve(__dirname, '../../../usb/tweaks/android-auto');
const repo = path.resolve(aaRoot, '../../..');
const residentSource = fs.readFileSync(path.join(aaRoot, 'assets/resident.js'), 'utf8');
const viewSource = fs.readFileSync(path.join(aaRoot, 'assets/view.js'), 'utf8');

const queue = [];
const hostEvents = {};
const viewEvents = {};
const timers = new Map();
let timer = 0, writes = 0, reboots = 0, rebootError = null, control = null, dialogConfig = null, dialogsCreated = 0, dialogFailure = null;
let created = 0, destroyed = 0, attached = true, sb = 'Applications';

const byId = {};
function element(tagName) {
    return {
        tagName: tagName || 'div',
        children: [],
        style: { cssText: '' },
        className: '',
        attributes: {},
        textContent: '',
        set id(v) { this._id = v; byId[v] = this; },
        get id() { return this._id; },
        appendChild(e) { e.parentNode = this; this.children.push(e); },
        removeChild(e) { this.children.splice(this.children.indexOf(e), 1); e.parentNode = null; },
        get firstChild() { return this.children[0] || null; },
        set innerHTML(v) { this.children = []; },
        setAttribute(k, v) { this.attributes[k] = v; }
    };
}

function findElements(node, className, found = []) {
    if (node.className === className) { found.push(node); }
    for (const child of node.children) { findElements(child, className, found); }
    return found;
}

function findElement(node, className) {
    return findElements(node, className)[0] || null;
}

const status = element(), rootNode = element(), frame = element();
byId.status = status;
rootNode.style.cssText = 'old-style';
rootNode.appendChild(frame);

const head = element('head'), body = element('body');
const document = {
    head: head,
    body: body,
    getElementById: id => byId[id] || null,
    getElementsByTagName: name => name === 'head' ? [head] : name === 'iframe' ? [frame] : [],
    createElement: tagName => element(tagName)
};
let lastSbn = null;
const sbns = [];
let backFocused = false;
const common = {
    statusBar: {
        _iconDivs: {
            WifiSignal: { _display: 'none' }
        }
    },
    setSbName: v => { sb = v; },
    setSbNameId: (app, id) => { sb = id; },
    startTimedSbn: (uiaId, sbnId, type, props) => {
        lastSbn = { uiaId: uiaId, sbnId: sbnId, type: type, props: props };
        sbns.push(lastSbn);
    },
    // Mirrors the OEM LeftBtnCtrl/ButtonCtrl responses.
    leftBtn: {
        btnInstance: {
            get hasFocus() { return backFocused; }
        },
        handleControllerEvent(event) {
            if (event === 'acceptFocusFromRight' || event === 'acceptFocusInit') {
                backFocused = true;
                return 'consumed';
            }
            if (event === 'lostFocus') {
                backFocused = false;
                return 'consumed';
            }
            if (!backFocused) { return 'ignored'; }
            if (event === 'right') { return 'giveFocusRight'; }
            if (event === 'down') { return 'giveFocusDown'; }
            if (event === 'cw') { return 'giveFocusCw'; }
            if (event === 'select') {
                fw.sendEventToMmui('common', 'Global.GoBack');
                return 'consumed';
            }
            return 'ignored';
        }
    }
};

const appsTemplate = {
    divElt: { style: { visibility: 'hidden' } },
    list2Ctrl: { setLineNumbers() { this.restored = true; } },
    hasFocus: true,
    handleControllerEvent(event) {
        if (event === 'acceptFocusFromLeft') { this.hasFocus = true; }
        if (event === 'lostFocus') { this.hasFocus = false; }
        return 'consumed';
    }
};

let vehHudType = 'WHUD_color';
let netmgmtAppMock = { _wifiMode: 0 };
let btpairingAppMock = { _cachedBTStatusAndList: { status: 1, listItem: [{ itemLabel: 'Phone 1' }] } };
const originalSend = () => {};
const fw = {
    common: common,
    _frameworkState: 'idle',
    _templatesLoaded: {},
    _controlsLoaded: {},
    _processedFilePaths: {},
    registerCtrlLoaded(name) {
        this._controlsLoaded[name] = { isLoaded: true, nameCounter: 0 };
    },
    registerTmpltLoaded(name) {
        this._templatesLoaded[name] = { isLoaded: true, nameCounter: 0 };
    },
    getCurrentApp: () => 'system',
    getCurrCtxtId: () => 'Applications',
    getAppInstance: name => {
        if (name === 'vehsettings') { return { _HudType: vehHudType }; }
        if (name === 'netmgmt') { return netmgmtAppMock; }
        if (name === 'btpairing') { return btpairingAppMock; }
        return { _currentContextTemplate: appsTemplate };
    },
    sendEventToMmui: originalSend,
    instantiateControl(app, parent, type, props) {
        assert.equal(type, 'List2Ctrl');
        assert.equal(props.titleConfiguration, 'noTitle');
        assert.equal(props.numberedList, true);
        assert(parent.className.indexOf('TemplateWithStatusLeft List2Tmplt') === 0);
        created++;
        control = {
            props: props,
            rendered: true,
            focus: props.focussedItem || 0,
            hasFocus: false,
            dataList: props.dataList,
            handleControllerEvent(event) {
                if (event === 'acceptFocusInit') {
                    this.hasFocus = true;
                }
                if (event === 'leftStart') { return 'giveFocusLeft'; }
                if (event === 'acceptFocusFromLeft' || event === 'acceptFocusFromRight') {
                    this.hasFocus = true;
                    return 'consumed';
                }
                if (event === 'lostFocus') {
                    this.hasFocus = false;
                    return 'consumed';
                }
                if (event === 'cw' || event === 'down') {
                    this.focus = (this.focus + 1) % this.dataList.items.length;
                }
                if (event === 'ccw' || event === 'up') {
                    this.focus = (this.focus + this.dataList.items.length - 1) % this.dataList.items.length;
                }
                if (event === 'select') {
                    props.selectCallback(this, this.dataList.items[this.focus].appData);
                }
            },
            getContextCapture() {
                return { hasFocus: this.hasFocus, focussedItem: this.focus, topItem: 0 };
            },
            restoreContext(c) {
                this.focus = c.focussedItem;
            },
            setDataList(d) {
                this.dataList = d;
                this.rendered = false;
            },
            setDataListAndUpdateItems(d) {
                this.dataList = d;
                this.rendered = true;
            }
        };
        return control;
    },
    instantiateTemplate(app, parent, type, props) {
        assert.equal(type, 'Dialog3Tmplt');
        assert.equal(this._templatesLoaded.Dialog3Tmplt.isLoaded, true, 'OEM template assets are registered before instantiation');
        assert.equal(this._frameworkState, 'idle', 'Instantiating a preloaded dialog does not change framework state');
        assert.equal(parent.parentNode, body, 'OEM dialog root is a body-level overlay');
        if (dialogFailure) {
            const message = dialogFailure;
            dialogFailure = null;
            throw new Error(message);
        }
        dialogsCreated++;
        dialogConfig = props.Dialog3Ctrl;
        const buttons = Object.keys(dialogConfig.buttonConfig).sort().map(key => dialogConfig.buttonConfig[key]);
        let dialogFocus = dialogConfig.initialFocus || 0;
        const dialogElement = element();
        dialogElement.className = 'TemplateFull Dialog3Tmplt';
        parent.appendChild(dialogElement);
        return {
            divElt: dialogElement,
            dialog3Ctrl: {},
            cleanUp() {},
            handleControllerEvent(event) {
                if (event === 'right' || event === 'down' || event === 'cw') {
                    dialogFocus = 1;
                }
                if (event === 'left' || event === 'up' || event === 'ccw') {
                    dialogFocus = 0;
                }
                if (event === 'select') {
                    dialogConfig.defaultSelectCallback(this, buttons[dialogFocus].appData);
                }
            }
        };
    },
    destroyControl(c) {
        destroyed++;
        if (control === c) { control = null; }
    }
};

const ASSET_REGISTRATIONS = {
    'ButtonCtrl.js': ['registerCtrlLoaded', 'ButtonCtrl'],
    'Dialog3Ctrl.js': ['registerCtrlLoaded', 'Dialog3Ctrl'],
    'Dialog3Tmplt.js': ['registerTmpltLoaded', 'Dialog3Tmplt']
};
head.appendChild = function (node) {
    node.parentNode = head;
    head.children.push(node);
    if (node.tagName === 'script') {
        const file = node.src.substring(node.src.lastIndexOf('/') + 1);
        const registration = ASSET_REGISTRATIONS[file];
        assert(registration, 'Unexpected Mazda dialog asset: ' + node.src);
        fw[registration[0]](registration[1]);
    }
    if (typeof node.onload === 'function') { node.onload(); }
};

let intervalsStarted = 0, intervalsCleared = 0;
const host = {
    location: { hostname: 'localhost', origin: undefined },
    framework: fw,
    addEventListener: (n, f) => { hostEvents[n] = f; },
    removeEventListener: n => { delete hostEvents[n]; },
    setTimeout: (f, ms) => {
        timers.set(++timer, { f: f, ms: ms });
        return timer;
    },
    clearTimeout: n => timers.delete(n),
    setInterval: f => { intervalsStarted++; host.refresh = f; return intervalsStarted; },
    clearInterval: () => { intervalsCleared++; delete host.refresh; }
};

const viewMessages = [];
const parent = {
    postMessage: data => {
        const cloned = structuredClone(data);
        viewMessages.push(cloned.type);
        queue.push(() => {
            if (hostEvents.message) {
                hostEvents.message({ source: view, data: cloned });
            }
        });
    }
};

const view = {
    parent: parent,
    location: { hash: '#mzdgui=fixture-token' },
    addEventListener: (n, f) => (viewEvents[n] || (viewEvents[n] = [])).push(f),
    removeEventListener: (n, f) => {
        if (viewEvents[n]) {
            viewEvents[n] = viewEvents[n].filter(x => x !== f);
            if (!viewEvents[n].length) delete viewEvents[n];
        }
    },
    setTimeout: host.setTimeout,
    clearTimeout: host.clearTimeout,
    postMessage: (data, target) => {
        assert.equal(target, '*', 'Wildcard target required for file-origin postMessage');
        const cloned = structuredClone(data);
        queue.push(() => {
            for (const f of (viewEvents.message || []).slice()) {
                f({ source: parent, data: cloned });
            }
        });
    }
};

frame.contentWindow = view;
parent.framework = fw;

let savedSettings = {
    resolution_dpi: 141,
    touch: true,
    wireless: false,
    aa_iface: 'wlan0',
    aa_channel: 6,
    aa_hub_override: true,
    hud: true,
    hud_transport: 'svcnavi',
    force_street_name: true,
    hud_fold_latin: true,
    use_protocol_v1_6: true,
    roundabout_prepend_exit_number: true,
    hud_maneuver_max_distance_m: 0,
    compass_always_on: true,
    aa_speed_limit: false,
    aa_speed_limit_flavors: '',
    bt_pairing_bypass_all_devices: false,
    bt_pairing_show_device_notification: false,
    mute_pauses_phone: true,
    unmute_starts_playback: false,
    block_headunit_media_play: true,
    aa_audio_low_latency: false
};
// Like entry.lua: a key's baseline is its value before its first write through
// the service, and a reboot is required while a written key differs from it.
const applied = {};
function writeSetting(key, value) {
    if (!(key in applied)) { applied[key] = savedSettings[key]; }
    savedSettings[key] = value;
}
let availableFlavors = ['google_maps', 'waze'];
function serviceResult() {
    return {
        success: true,
        settings: Object.assign({}, savedSettings),
        limits: {
            resolution_dpi: { min: 100, max: 240, step: 1 },
            aa_speed_limit_flavors: availableFlavors.slice()
        },
        unavailable: {},
        rebootRequired: Object.keys(applied).some(k => applied[k] !== savedSettings[k])
    };
}
const serviceCalls = [];
let forgetReply = cb => cb(null, { success: true, saved: true });
let viewAttached = false;

const resident = {
    onServiceReady: fn => { resident.reconnected = fn; },
    view: () => viewAttached ? { source: view, frame: frame, token: 'fixture-token' } : null,
    onMessage: fn => { hostEvents.message = fn; },
    onViewClose: fn => { resident.closed = fn; },
    onDispose: fn => { hostEvents.unload = fn; },
    service: {
        request(op, args, cb) {
            serviceCalls.push(op);
            queue.push(() => {
                if (op === 'get') {
                    cb(null, serviceResult());
                } else if (op === 'set') {
                    writes++;
                    writeSetting(args.key, args.value);
                    cb(null, serviceResult());
                } else if (op === 'save') {
                    writes++;
                    Object.keys(args.settings || {}).forEach(k => writeSetting(k, args.settings[k]));
                    cb(null, serviceResult());
                } else if (op === 'reboot') {
                    reboots++;
                    if (rebootError) { cb(rebootError); } else { cb(null, { success: true }); }
                } else if (op === 'forget-devices') {
                    forgetReply(cb);
                } else {
                    throw Error('Unexpected operation: ' + op);
                }
            });
        }
    }
};

// Saves sent while holdService is set wait in heldCallbacks; a held save is
// written only when its callback succeeds.
let holdService = false;
const heldCallbacks = [];
const origServiceRequest = resident.service.request;
const holdRequest = function (op, args, cb) {
    if (holdService && (op === 'set' || op === 'save')) {
        queue.push(() => {
            writes++;
            heldCallbacks.push(err => {
                if (err) {
                    cb(err);
                } else {
                    if (op === 'save') {
                        Object.keys(args.settings || {}).forEach(k => writeSetting(k, args.settings[k]));
                    } else {
                        writeSetting(args.key, args.value);
                    }
                    cb(null, serviceResult());
                }
            });
        });
    } else {
        origServiceRequest.call(this, op, args, cb);
    }
};
function holdSaves() {
    holdService = true;
    resident.service.request = holdRequest;
}
function releaseSave(error) {
    holdService = false;
    heldCallbacks.shift()(error);
    flush();
    resident.service.request = origServiceRequest;
}

host.document = document;
const hostContext = {
    window: host,
    document: document
};
document.documentElement = { contains: () => attached };
vm.runInNewContext(fs.readFileSync(path.join(repo, 'usb/lib/gui-runtime/residents.js'), 'utf8'), hostContext);
vm.runInNewContext(fs.readFileSync(path.join(repo, 'usb/lib/gui-runtime/settings-host.js'), 'utf8'), hostContext);
const residentsApi = host.MzdGuiResidents;
resident.createNativeMenu = opts => residentsApi.createNativeMenu(opts);
resident.notify = (text, isError) => residentsApi.notify('android-auto', text, isError);
resident.log = msg => residentsApi.log('android-auto', msg);
host.MzdGuiResidents = {
    ...residentsApi,
    register(id, fn) {
        assert.equal(id, 'android-auto');
        fn(resident);
    }
};

// Run resident script
vm.runInNewContext(residentSource, hostContext);
assert.equal(host.AaNativeMenu, undefined, 'No global namespace pollution');
assert.equal(intervalsStarted, 0, 'Polling interval not started at resident registration');
resident.reconnected(); // the service becomes ready at boot
assert.deepEqual(serviceCalls, [], 'No settings are read before the view opens');
viewAttached = true;

assert.equal(byId['mzd-settings-view-css'], undefined, 'settings-view.css is not loaded at boot');

// Run SDK
vm.runInNewContext(fs.readFileSync(path.join(repo, 'usb/lib/gui-runtime/sdk.js'), 'utf8'), { window: view });
vm.runInNewContext(fs.readFileSync(path.join(repo, 'usb/lib/gui-runtime/settings-view.js'), 'utf8'), { window: view, document: document });

// Run view script
vm.runInNewContext(viewSource, { window: view, document: document });

// Deliver i18n dictionary to SDK
let dictionary;
vm.runInNewContext(fs.readFileSync(path.join(aaRoot, 'assets/i18n.js'), 'utf8'), {
    window: {
        MzdGuiI18n: {
            register(id, value) { dictionary = value; }
        }
    }
});
const texts = dictionary.languages.en_US;
const wirelessKeys = [
    'section_wireless', 'aa_wireless', 'aa_wlan0_wifi_hint', 'aa_wlan0_bt_hint', 'on', 'off',
    'aa_iface', 'aa_iface_wlan0', 'aa_iface_wlan0_hint', 'aa_iface_wlan0_short', 'aa_iface_wlan1', 'aa_iface_wlan1_hint', 'aa_iface_wlan1_short',
    'aa_channel', 'aa_channel_regulations_hint', 'aa_channel_24_std_hint', 'aa_channel_24_ext_hint',
    'aa_channel_5_g1_hint', 'aa_channel_5_g4_hint',
    'aa_wireless_info', 'aa_wireless_info_title', 'aa_wireless_info_body', 'ok',
    'resolution_dpi_hint', 'requires_whud_color', 'hud_maneuver_max_distance_hint',
    'bt_pairing_bypass_all_devices_hint', 'bt_pairing_show_device_notification_hint',
    'forget_devices', 'forget_devices_hint', 'forget_devices_question', 'forget_devices_done', 'forget_devices_error', 'forget_devices_unsaved'
];
const hintKeys = [
    'aa_wlan0_wifi_hint', 'aa_wlan0_bt_hint',
    'aa_channel_regulations_hint', 'aa_channel_24_std_hint', 'aa_channel_24_ext_hint',
    'aa_channel_5_g1_hint', 'aa_channel_5_g4_hint', 'forget_devices_hint'
];
const shortKeys = ['on', 'off', 'aa_iface_wlan0_short', 'aa_iface_wlan1_short'];
for (const [locale, language] of Object.entries(dictionary.languages)) {
    const isCjk = /^(ja|zh|cn|mn)_/.test(locale);
    for (const key of ['reboot', 'rebootQuestion', 'rebootFallback', 'always', 'touch_hint']) {
        assert.equal(typeof language[key], 'string', locale + ' has the ' + key + ' translation');
        assert.ok(language[key].length > 0, locale + ' ' + key + ' is non-empty');
    }
    assert.ok(language.touch_hint.includes('Touchscreen While Driving'), locale + ' touch_hint keeps tweak name untranslated');
    assert.ok(
        language.touch_hint.length <= (isCjk ? 36 : (locale.indexOf('en_') === 0 ? 54 : 45)),
        locale + ' touch_hint fits row width (' + language.touch_hint.length + ')'
    );
    for (const key of wirelessKeys) {
        assert.equal(typeof language[key], 'string', locale + ' has the ' + key + ' translation');
        assert.ok(language[key].length > 0, locale + ' ' + key + ' is non-empty');
    }
    for (const key of hintKeys) {
        // The Bluetooth hint may be longer: its 45-character texts are no wider in the CMU font than other 43-character hints.
        const maxLength = isCjk ? 22 : (key === 'aa_wlan0_bt_hint' ? 45 : 43);
        assert.ok(language[key].length <= maxLength, locale + ' ' + key + ' fits visible width (' + language[key].length + ')');
    }
    for (const key of shortKeys) {
        assert.ok(language[key].length <= 14, locale + ' ' + key + ' fits short detail (' + language[key].length + ')');
    }
    assert.ok(language.section_wireless.length <= (isCjk ? 16 : 32), locale + ' section_wireless fits header (' + language.section_wireless.length + ')');
    for (const key of ['default', 'rebootNotice', 'rebootError', 'aa_channel_5_g2_hint', 'aa_channel_5_g3_hint', 'aa_channel_5_g5_hint']) {
        assert.equal(Object.prototype.hasOwnProperty.call(language, key), false, locale + ' has no obsolete ' + key + ' text');
    }
    if (locale.indexOf('en_') !== 0) {
        assert.notEqual(language.rebootQuestion, texts.rebootQuestion, locale + ' has a translated reboot question');
        assert.notEqual(language.touch_hint, texts.touch_hint, locale + ' has a translated touch_hint');
    }
    assert.equal(language.rebootFallback.length <= 48, true, locale + ' reboot fallback fits a short notification');
}
assert.equal(texts.reboot, 'Reboot to apply changes');
assert.equal(texts.rebootQuestion, 'Do you want to reboot MZD to apply Android Auto settings?');
assert.equal(texts.rebootFallback, 'Hold NAV + MUTE to reboot');
assert.equal(texts.always, 'Always');

// English fallbacks in the scripts match en_US
for (const [, key, fallback] of viewSource.matchAll(/\b(?:tr|t)\('([a-zA-Z0-9_]+)', '([^']*)'\)/g)) {
    assert.equal(fallback, texts[key], 'view.js fallback for ' + key + ' matches en_US');
}
for (const [name, key] of Object.entries({ saveError: 'saveError', reboot: 'reboot', rebootFallback: 'rebootFallback' })) {
    assert(residentSource.includes(name + ": '" + texts[key] + "'"), 'resident.js default for ' + name + ' matches en_US');
}

for (const fn of viewEvents.message.slice()) {
    fn({
        source: parent,
        data: {
            type: 'mzd-gui-language',
            token: 'fixture-token',
            value: { language: 'en_US', direction: 'ltr', texts: texts }
        }
    });
}

function flush() {
    let n = 0;
    while (queue.length) {
        assert(++n < 200, 'message loop safety check');
        queue.shift()();
    }
    const ready = [...timers.entries()].filter(([id, t]) => t.ms === 0);
    for (const [id, t] of ready) {
        timers.delete(id);
        t.f();
    }
    if (queue.length) flush();
}

function click(i) {
    control.focus = i;
    control.props.selectCallback(control, control.dataList.items[i].appData);
    flush();
}

function input(action, phase = 'step') {
    for (const f of viewEvents.message.slice()) {
        f({ source: parent, data: { type: 'mzd-gui-input', token: 'fixture-token', action: action, phase: phase } });
    }
    flush();
}

function residentMessage(data) {
    hostEvents.message({ source: view, data: Object.assign({ token: 'fixture-token' }, data) });
    flush();
}

const rebootRow = () => control.dataList.items[0];
const dpiRow = () => control.dataList.items[2];
const dialogs = () => findElements(body, 'TemplateFull Dialog3Tmplt');

function stepDpi(val, isFinal = true) {
    control.focus = 2;
    control.dataList.items[2].value = val;
    control.props.selectCallback(control, control.dataList.items[2].appData, { value: val, finalAdjustment: isFinal });
    flush();
}

// 1. Initial load
flush();
assert.equal(intervalsStarted, 1, 'Polling interval started on view open');
assert.equal(sb, 'Android Auto Settings');
assert(head.children.some(c => c.tagName === 'link' && c.href === '/jci/gui/common/templates/Dialog3/css/Dialog3Tmplt.css'), 'Dialog3Tmplt.css preloaded for modal z-index parity');
assert.notEqual(byId['mzd-settings-view-css'], undefined, 'settings-view.css is lazy-loaded when entering view');
assert.equal(byId['mzd-settings-view-css'].href, '/data_persist/mzd-tweaks/gui/runtime/settings-view.css');
assert(!fs.existsSync(path.join(aaRoot, 'assets/css/style.css')), 'assets/css/style.css inlined into view.html');
assert(fs.readFileSync(path.join(aaRoot, 'assets/view.html'), 'utf8').includes('<style>'), 'view.html inlines fallback style');
assert(fs.existsSync(path.join(repo, 'usb/lib/gui-runtime/settings-view.css')), 'shared settings-view.css exists in gui-runtime/');
const settingsViewCss = fs.readFileSync(path.join(repo, 'usb/lib/gui-runtime/settings-view.css'), 'utf8');
function cssRule(css, selector) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = css.match(new RegExp(escaped + '\\s*\\{([^}]*)\\}'));
    assert.ok(match, 'Expected CSS rule for ' + selector);
    return match[1];
}
assert(cssRule(settingsViewCss, '.mzd-dialog-compact .Dialog3Ctrl_Style02').includes('height: 299px;'), 'compact modal expands body height by 66px');
assert(cssRule(settingsViewCss, '.mzd-dialog-compact .Dialog3Ctrl_Buttons').includes('top: 384px;'), 'compact modal keeps buttons at bottom');
assert(cssRule(settingsViewCss, '.mzd-dialog-compact .Dialog3Ctrl_Style02_Text1').includes('height: auto !important;'), 'compact modal overrides Dialog3Ctrl 5-line height clamp');
assert(!fs.existsSync(path.join(aaRoot, 'assets/css/settings-view.css')), 'per-tweak android-auto settings-view.css removed');
assert(!fs.existsSync(path.join(aaRoot, 'assets/style.css')), 'old assets/style.css removed');
assert.equal(control.dataList.items.length, 28);
assert.equal(control.props.smallItemText, true, 'AA settings use the Safety-tab compact text size');
assert.equal(control.hasFocus, true, 'The settings list takes focus when it opens');
assert.equal(control.focus, 2, 'Entering view highlights the first active item (Resolution DPI) when reboot is disabled');

// Check row 0 (reboot): first item on the list, disabled until a change is saved
assert.equal(rebootRow().text1, 'Reboot to apply changes');
assert.equal(rebootRow().image1, 'common/images/icons/IcnListSynchronize_Ds.png');
assert.equal(rebootRow().disabled, true, 'Reboot is disabled before any setting changes');
click(0);
assert.equal(dialogConfig, null, 'A disabled reboot row does not open the confirmation dialog');

// Check section headers
assert.equal(control.dataList.items[1].text1, 'Display');
assert.equal(control.dataList.items[1].itemStyle, 'style01');
assert.equal(control.dataList.items[1].disabled, true);
assert.equal(control.dataList.items[4].text1, 'Wireless connection');
assert.equal(control.dataList.items[4].disabled, true);
assert.equal(control.dataList.items[5].text1, 'Android Auto Wireless');
assert.equal(control.dataList.items[5].itemStyle, 'style06');
assert.equal(control.dataList.items[5].label1, 'Off');
assert.equal(control.dataList.items[5].hasCaret, true);
assert.equal(control.dataList.items[6].text1, 'Enable AAW on non-AA USB hub');
assert.equal(control.dataList.items[6].text2, 'Wireless only. Wired unsupported');
assert.equal(control.dataList.items[6].itemStyle, 'style05');
assert.equal(control.dataList.items[6].checked, true);
assert.equal(control.dataList.items[6].disabled, false);
assert.equal(control.dataList.items[7].text1, 'Navigation');
assert.equal(control.dataList.items[7].disabled, true);
assert.equal(control.dataList.items[16].text1, 'Speed Limit Recognition');
assert.equal(control.dataList.items[16].itemStyle, 'style01');
assert.equal(control.dataList.items[16].disabled, true);
assert.equal(control.dataList.items[17].text1, 'Show speed limit from AA navigation');
assert.equal(control.dataList.items[17].text2, 'Overrides Nav SD limit; camera signs take priority');
assert.equal(control.dataList.items[17].itemStyle, 'style05');
assert.equal(control.dataList.items[17].checked, false);
assert.equal(control.dataList.items[17].disabled, false, 'aa_speed_limit is enabled when profiles exist');
assert.equal(control.dataList.items[18].text1, 'Sign reader profiles');
assert.equal(control.dataList.items[18].text2, 'Set priority order for your most used nav apps');
assert.equal(control.dataList.items[18].label1, 'Auto');
assert.equal(control.dataList.items[18].hasCaret, true);
assert.equal(control.dataList.items[18].disabled, true, 'Sign reader profiles disabled when aa_speed_limit is off');
click(18);
assert.equal(writes, 0, 'Clicking disabled Sign reader profiles row does not trigger save');
assert.equal(control.dataList.items[19].text1, 'Audio');
assert.equal(control.dataList.items[19].disabled, true);
assert.equal(control.dataList.items[24].text1, 'Bluetooth pairing');
assert.equal(control.dataList.items[24].disabled, true);

// Check row 2 (resolution_dpi): styleStep with hint text2 under Display section
assert.equal(dpiRow().label1, 'Resolution DPI');
assert.equal(dpiRow().text1, 'Bigger value bigger buttons');
assert.equal(dpiRow().styleMod, 'hint');
assert.equal(dpiRow().itemStyle, 'styleStep');
assert.equal(dpiRow().value, 141);
assert.equal(dpiRow().min, 100);
assert.equal(dpiRow().max, 240);
assert.equal(dpiRow().increment, 1);
assert.equal(dpiRow().disabled, false);
assert.equal(dpiRow().image1, '');

// Check Bluetooth pairing rows (rows 25 and 26) have text2 hints
assert.equal(control.dataList.items[25].text1, 'Allow unknown wireless adapters');
assert.equal(control.dataList.items[25].text2, "Enable when wireless dongle doesn't connect");
assert.equal(control.dataList.items[25].itemStyle, 'style05');
assert.equal(control.dataList.items[26].text1, 'Show wireless adapter name');
assert.equal(control.dataList.items[26].text2, 'Enable to report unknown adapter to vendor');
assert.equal(control.dataList.items[26].itemStyle, 'style05');

// Check row 27 (forget_devices): an action behind a confirmation, not a saved setting
{
    const forgetCalls = () => serviceCalls.filter(op => op === 'forget-devices').length;
    const row = control.dataList.items[27];
    assert.equal(row.text1, 'Forget Android Auto devices');
    assert.equal(row.text2, 'MZD asks to enable Android Auto again');
    assert.equal(row.itemStyle, 'style04');
    assert.equal(row.hasCaret, true);
    assert.equal(row.disabled, false);

    click(27);
    assert.equal(dialogs().length, 1, 'Forgetting asks first');
    assert.equal(dialogConfig.title, 'Forget Android Auto devices');
    assert.equal(dialogConfig.text1, texts.forget_devices_question);
    assert.equal(dialogConfig.initialFocus, 0);
    assert.equal(dialogConfig.buttonConfig.button1.appData, 'no', 'No is the default selection');
    input('select');
    assert.equal(dialogs().length, 0);
    assert.equal(forgetCalls(), 0, 'No forgets nothing');

    const confirmForget = reply => {
        forgetReply = reply;
        lastSbn = null;
        click(27);
        dialogConfig.defaultSelectCallback(null, 'yes');
        flush();
    };
    confirmForget(cb => cb(null, { success: true, saved: true }));
    assert.equal(forgetCalls(), 1, 'Yes forgets the devices once');
    assert.equal(lastSbn.props.text1, 'Android Auto devices forgotten');
    confirmForget(cb => cb(null, { success: true, saved: false }));
    assert.equal(lastSbn.props.text1, 'Turn the ignition off to save');
    confirmForget(cb => cb('MZD settings did not answer (Set).'));
    assert.equal(lastSbn.props.text1, 'Could not forget devices');
    confirmForget(cb => cb(null, {}));
    assert.equal(lastSbn.props.text1, 'Could not forget devices', 'An unreadable reply is not success');

    let late;
    const before = forgetCalls();
    confirmForget(cb => { late = cb; });
    assert.equal(lastSbn, null, 'No result is shown before the reply');
    confirmForget(cb => { late = cb; });
    assert.equal(forgetCalls(), before + 1, 'A second request waits for the first reply');
    late(null, { success: true, saved: true });
    assert.equal(lastSbn.props.text1, 'Android Auto devices forgotten');
    lastSbn = null;
    dialogsCreated = 0;

    assert.equal(writes, 0, 'Forgetting saves no setting');
    assert.equal(rebootRow().disabled, true, 'Forgetting needs no reboot');
}

// Check row 3 (touch): boolean toggle with secondary hint -> style05, value 1 (on)
assert.equal(control.dataList.items[3].text1, 'Touchscreen in Android Auto');
assert.equal(control.dataList.items[3].text2, 'Requires Touchscreen While Driving tweak installation');
assert.equal(control.dataList.items[3].text2Id, null);
assert.equal(control.dataList.items[3].itemStyle, 'style05');
assert.equal(control.dataList.items[3].image2, 'common/controls/List2/images/IcnListCheck_Checked_En.png');
assert.equal(control.dataList.items[3].value, 1);
assert.equal(control.dataList.items[3].checked, true);
assert.equal(control.dataList.items[3].hasCaret, false);

// Check row 9 (hud_transport): styleOnOff, value 1 (svcnavi is on)
assert.equal(control.dataList.items[9].text1, 'Show speed limit with Nav SD');
assert.equal(control.dataList.items[9].itemStyle, 'styleOnOff');
assert.equal(control.dataList.items[9].value, 1);
assert.equal(control.dataList.items[9].checked, true);

// Check Navigation row order:
// 8: hud, 9: hud_transport, 10: use_protocol_v1_6, 11: force_street_name, 12: roundabout_prepend_exit_number, 13: hud_fold_latin, 14: hud_maneuver_max_distance_m
assert.equal(control.dataList.items[10].text1, 'Detailed HUD turns & lanes');
assert.equal(control.dataList.items[10].disabled, false);
assert.equal(control.dataList.items[11].text1, 'Show street name on HUD');
assert.equal(control.dataList.items[11].disabled, false, 'force_street_name enabled when WHUD_color detected');
assert.equal(control.dataList.items[11].text2, undefined);
assert.equal(control.dataList.items[12].text1, 'Show roundabout exit number');
assert.equal(control.dataList.items[12].disabled, false, 'roundabout_prepend_exit_number enabled when WHUD_color detected');
assert.equal(control.dataList.items[12].text2, 'For apps like Waze that omit exit angles');
assert.equal(control.dataList.items[13].text1, 'Fix accented HUD letters');
assert.equal(control.dataList.items[13].disabled, false, 'hud_fold_latin enabled when WHUD_color detected');
assert.equal(control.dataList.items[13].text2, undefined);

// Incompatible HUD (CHUD_mono): WHUD-only rows disabled with text2, general HUD rows remain enabled
vehHudType = 'CHUD_mono';
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(control.dataList.items[8].disabled, false, 'hud enabled on CHUD_mono');
assert.equal(control.dataList.items[9].disabled, false, 'hud_transport enabled on CHUD_mono');
assert.equal(control.dataList.items[10].disabled, false, 'use_protocol_v1_6 enabled on CHUD_mono');
assert.equal(control.dataList.items[11].disabled, true, 'force_street_name disabled when WHUD_color not detected');
assert.equal(control.dataList.items[11].text2, 'Requires windshield color HUD');
assert.equal(control.dataList.items[12].disabled, true, 'roundabout_prepend_exit_number disabled when WHUD_color not detected');
assert.equal(control.dataList.items[12].text2, 'Requires windshield color HUD');
assert.equal(control.dataList.items[13].disabled, true, 'hud_fold_latin disabled when WHUD_color not detected');
assert.equal(control.dataList.items[13].text2, 'Requires windshield color HUD');
assert.equal(control.dataList.items[14].disabled, false, 'hud_maneuver_max_distance_m enabled on CHUD_mono');

// No HUD detected (Default): hud/use_protocol_v1_6 stay enabled while true so they can be turned off; hud_transport and hud_maneuver_max_distance_m disabled
vehHudType = 'Default';
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(control.dataList.items[8].disabled, false, 'hud stays enabled when true even without HUD');
assert.equal(control.dataList.items[9].disabled, true, 'hud_transport disabled when no HUD');
assert.equal(control.dataList.items[10].disabled, false, 'use_protocol_v1_6 stays enabled when true even without HUD');
assert.equal(control.dataList.items[14].disabled, true, 'hud_maneuver_max_distance_m disabled when no HUD');

// When hud and use_protocol_v1_6 are false and no HUD is detected, they are disabled too
savedSettings.hud = false;
savedSettings.use_protocol_v1_6 = false;
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(control.dataList.items[8].disabled, true, 'hud disabled when false and no HUD');
assert.equal(control.dataList.items[10].disabled, true, 'use_protocol_v1_6 disabled when false and no HUD');
savedSettings.hud = true;
savedSettings.use_protocol_v1_6 = true;
vehHudType = 'WHUD_color';
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(control.dataList.items[11].disabled, false, 'force_street_name re-enabled when WHUD_color detected');
assert.equal(control.dataList.items[12].disabled, false, 'roundabout_prepend_exit_number re-enabled when WHUD_color detected');
assert.equal(control.dataList.items[13].disabled, false, 'hud_fold_latin re-enabled when WHUD_color detected');

// Check row 14 (hud_maneuver_max_distance_m): style06 with label1="Always", hasCaret=true, and no text2
assert.equal(control.dataList.items[14].text1, 'Show HUD turns within');
assert.equal(control.dataList.items[14].itemStyle, 'style06');
assert.equal(control.dataList.items[14].text2, undefined);
assert.equal(control.dataList.items[14].label1, 'Always');
assert.equal(control.dataList.items[14].hasCaret, true);

// 1c. Resolution DPI stepping, deferred save, spinner, and reboot requirement
// Turning rotary knob without finalAdjustment updates value locally but defers save
stepDpi(122, false);
assert.equal(dpiRow().value, 122);
assert.equal(writes, 0, 'In-flight adjust does not send save immediately');
assert.equal(dpiRow().disabled, false);
assert.equal(dpiRow().image1, '');

// Stepping with isFinal=true (pressing Enter / clicking knob) triggers the save
holdSaves();
stepDpi(122, true);
assert.equal(writes, 1);
assert.equal(dpiRow().disabled, true, 'DPI row disabled while save in progress');
assert.equal(dpiRow().image1, 'common/controls/List2/images/IcnStatBgFunctions_Refreshing_01.png', 'DPI row shows spinner during save');
assert.equal(rebootRow().disabled, true, 'Reboot row stays disabled while DPI save is in progress');
assert.equal(control.dataList.items[3].disabled, false, 'Other settings stay usable while DPI saves');
assert.equal(control.dataList.items[3].image1, '', 'Only the saving DPI row shows the spinner');
releaseSave();
assert.equal(savedSettings.resolution_dpi, 122);
assert.equal(dpiRow().disabled, false, 'DPI row re-enabled after save completes');
assert.equal(dpiRow().image1, '', 'DPI row spinner removed after save completes');
assert.equal(rebootRow().disabled, false, 'Changing DPI enables reboot');

// Stepping without finalAdjustment, then losing secondary focus (+/- deactivation) commits save
stepDpi(135, false);
assert.equal(dpiRow().value, 135);
assert.equal(writes, 1, 'In-flight adjust does not save yet');
holdSaves();
viewEvents.message.forEach(fn => fn({
    source: view.parent,
    data: { type: 'aa-native-focus', token: 'fixture-token', index: 2, secondary: false }
}));
flush();
assert.equal(writes, 2, 'Exiting secondary multicontroller triggers DPI save');
assert.equal(dpiRow().image1, 'common/controls/List2/images/IcnStatBgFunctions_Refreshing_01.png', 'DPI row shows left spinner during save');
releaseSave();
assert.equal(savedSettings.resolution_dpi, 135);
assert.equal(dpiRow().image1, '', 'Spinner removed after save');

// Stepping without finalAdjustment, then moving focus to row 3 commits save
stepDpi(138, false);
assert.equal(dpiRow().value, 138);
assert.equal(writes, 2);
holdSaves();
viewEvents.message.forEach(fn => fn({
    source: view.parent,
    data: { type: 'aa-native-focus', token: 'fixture-token', index: 3 }
}));
flush();
assert.equal(writes, 3, 'Moving focus away from row 2 triggers DPI save');
releaseSave();
assert.equal(savedSettings.resolution_dpi, 138);

// Stepping DPI back to baseline (141) disables reboot again
stepDpi(141, true);
assert.equal(writes, 4);
assert.equal(savedSettings.resolution_dpi, 141);
assert.equal(rebootRow().disabled, true, 'Restoring boot DPI disables reboot row');

// Unavailable Resolution DPI disables row
let customServiceResult = null;
const origResultFn = serviceResult;
serviceResult = () => customServiceResult || origResultFn();
customServiceResult = {
    success: true,
    settings: Object.assign({}, savedSettings),
    limits: {},
    unavailable: { resolution_dpi: 'Missing settings.conf' },
    rebootRequired: false
};
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(dpiRow().disabled, true, 'Unavailable DPI disables the stepper row');
click(2);
assert.equal(writes, 4, 'Clicking disabled DPI row does not trigger save');
customServiceResult = null;
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(dpiRow().disabled, false, 'Available DPI restores row enablement');

// The DPI range comes from the service limits, not from the view
customServiceResult = {
    success: true,
    settings: Object.assign({}, savedSettings),
    limits: { resolution_dpi: { min: 120, max: 150, step: 5 } },
    unavailable: {},
    rebootRequired: false
};
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(dpiRow().min, 120, 'The stepper minimum follows the service');
assert.equal(dpiRow().max, 150, 'The stepper maximum follows the service');
assert.equal(dpiRow().increment, 5, 'The stepper increment follows the service');
assert.equal(dpiRow().value, 141);
stepDpi(155, true);
assert.equal(writes, 4, 'A value above the service maximum is never saved');
stepDpi(110, true);
assert.equal(writes, 4, 'A value below the service minimum is never saved');
customServiceResult = null;
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(dpiRow().min, 100, 'New limits replace the old ones');
assert.equal(dpiRow().max, 240);
assert.equal(dpiRow().increment, 1);

// 2. A save in progress keeps reboot disabled; a successful save enables it
holdSaves();
click(3);
assert.equal(control.dataList.items[3].checked, false);
assert.equal(control.dataList.items[3].image2, 'common/controls/List2/images/IcnListCheck_Unchecked_En.png');
assert.equal(rebootRow().disabled, true, 'Reboot stays disabled while a save is in progress');
assert.equal(dpiRow().disabled, true, 'The DPI row waits while any other setting saves');
assert.equal(dpiRow().image1, '', 'The DPI row shows no spinner for another setting');
assert.equal(control.dataList.items[3].image1, '', 'A saving toggle row shows no spinner');
assert.equal(control.dataList.items[8].disabled, false, 'Other toggle rows stay usable while one saves');
releaseSave();
assert.equal(dpiRow().disabled, false, 'The DPI row is usable again after the save');
assert.equal(savedSettings.touch, false);
assert.equal(writes, 5);
assert.equal(rebootRow().disabled, false, 'A successful save enables reboot');

// 3. Restoring the boot value disables reboot again
click(3);
assert.equal(savedSettings.touch, true);
assert.equal(control.dataList.items[3].checked, true);
assert.equal(control.dataList.items[3].image2, 'common/controls/List2/images/IcnListCheck_Checked_En.png');
assert.equal(writes, 6);
assert.equal(rebootRow().disabled, true, 'A setting toggled back to its boot value needs no reboot');

// 4. Click hud_transport row (toggle to vbs / OFF)
click(9);
assert.equal(savedSettings.hud_transport, 'vbs');
assert.equal(control.dataList.items[9].value, 2);
assert.equal(control.dataList.items[9].checked, false);
assert.equal(writes, 7);
assert.equal(rebootRow().disabled, false);

// 5. The confirmation dialog defaults to No and restores list focus
click(0);
assert.equal(dialogConfig.text1, 'Do you want to reboot MZD to apply Android Auto settings?');
assert.equal(dialogConfig.initialFocus, 0, 'No is the default selection');
assert.equal(dialogConfig.buttonConfig.button1.labelId, 'common.No', 'OEM dialog uses the localized No button first');
assert.equal(dialogConfig.buttonConfig.button1.appData, 'no');
assert.equal(dialogConfig.buttonConfig.button2.labelId, 'common.Yes', 'OEM dialog uses the localized Yes button second');
assert.equal(dialogConfig.buttonConfig.button2.appData, 'yes');
assert.equal(dialogs().length, 1, 'The OEM dialog covers the full interface');
assert.equal(fw._frameworkState, 'idle', 'Opening the dialog does not enter the framework template-loading state');
assert.equal(control.hasFocus, false, 'The list gives focus to the dialog');
resident.reconnected();
flush();
assert.equal(dialogsCreated, 1, 'A settings refresh does not recreate the open dialog');
assert.equal(dialogs().length, 1, 'Only one OEM dialog is shown');
input('select');
assert.equal(reboots, 0, 'Default No selection does not reboot');
assert.equal(dialogs().length, 0, 'Selecting No removes the OEM dialog');
assert.equal(control.hasFocus, true, 'Dismissing the dialog restores list focus');
const focusBeforeDialogDismissal = control.focus;
input('down');
assert.notEqual(control.focus, focusBeforeDialogDismissal, 'List navigation works after dismissing the dialog');

// 6. Yes requests the reboot
click(0);
assert.equal(dialogs().length, 1, 'Confirmation dialog can be opened again');
input('right');
input('select');
assert.equal(dialogs().length, 0, 'Selecting Yes removes the OEM dialog');
assert.equal(reboots, 1, 'Yes requests reboot through the GUI service');

// 7. A failed reboot tells the driver how to reboot manually
rebootError = 'Failed to reboot MZD (status 1)';
click(0);
input('right');
input('select');
assert.equal(reboots, 2);
assert.equal(lastSbn.type, 'typeD');
assert.equal(lastSbn.props.text1, 'Hold NAV + MUTE to reboot', 'Reboot failure shows the manual fallback');
rebootError = null;

// 8. A dialog that cannot be created leaves a working list
dialogFailure = 'Simulated dialog failure';
click(0);
assert.equal(dialogs().length, 0, 'A failed dialog leaves no overlay');
assert.equal(sb, 'Hold NAV + MUTE to reboot', 'A failed dialog shows the manual reboot fallback');
assert.equal(control.hasFocus, true, 'A failed dialog restores list focus');
click(8);
assert.equal(savedSettings.hud, false, 'The list accepts selections after a failed dialog');
assert.equal(sb, 'Android Auto Settings', 'The fallback notice clears on the next selection');
click(8);
assert.equal(savedSettings.hud, true);
assert.equal(writes, 9);

// 9. Opening the dialog by touch while the Back button has focus
input('left');
assert.equal(backFocused, true, 'Left from the list transfers focus to the Mazda Back button');
assert.equal(control.hasFocus, false);
click(0);
assert.equal(backFocused, false, 'Opening the dialog releases the Back button');
input('select');
assert.equal(dialogs().length, 0);
assert.equal(control.hasFocus, true, 'The list has focus after the dialog closes');
assert.equal(backFocused, false, 'The Back button stays unfocused after the dialog closes');

// 10. Rapid consecutive clicks queue; a reboot cannot overtake them
holdSaves();
click(3);
assert.equal(control.dataList.items[3].checked, false);
assert.equal(writes, 10);
click(8);
assert.equal(control.dataList.items[8].checked, false);
assert.equal(writes, 10, 'Second save waits in the resident queue');
assert.equal(rebootRow().disabled, true, 'Reboot is disabled while saves are queued');
residentMessage({ type: 'aa-request', action: 'reboot' });
assert.equal(reboots, 2, 'A reboot request cannot overtake queued saves');
releaseSave();
assert.equal(writes, 11);
assert.equal(savedSettings.touch, false);
assert.equal(savedSettings.hud, false);
assert.equal(control.dataList.items[3].checked, false);
assert.equal(control.dataList.items[8].checked, false);
click(3);
click(8);
assert.equal(savedSettings.touch, true);
assert.equal(savedSettings.hud, true);
assert.equal(writes, 13);

// 11. Distance submenu
click(14);
assert.equal(sb, 'Show HUD turns within');
assert.equal(control.dataList.items.length, 10);
assert.equal(control.dataList.items[0].text1, 'Always');
assert.equal(control.dataList.items[0].itemStyle, 'style03');
assert.equal(control.dataList.items[0].image1, 'tick');
assert.equal(control.dataList.items[0].checked, true);
assert.equal(control.dataList.items[1].text1, '500 m');
assert.equal(control.dataList.items[1].checked, false);
assert.equal(control.dataList.items[2].text1, '1 km');
assert.equal(control.dataList.items[2].checked, false);
click(2);
assert.equal(savedSettings.hud_maneuver_max_distance_m, 1000);
assert.equal(sb, 'Android Auto Settings', 'Accepting a distance returns to Android Auto settings');
assert.equal(control.dataList.items.length, 28);
assert.equal(control.dataList.items[14].label1, '1 km');
assert.equal(control.dataList.items[14].itemStyle, 'style09');
assert.equal(control.dataList.items[14].text2, 'Hides navigation when above distance');
assert.equal(control.dataList.items[14].hasCaret, true);
assert.equal(control.focus, 14, 'Returning restores focus to the distance setting');
assert.equal(writes, 14);

// 11b. Wireless connection subpage, conditional disabling, channel filtering, auto-reset, and commit on leave
{
    const writesBeforeWireless = writes;
    // Open Wireless subpage (row 5)
    click(5);
    assert.equal(sb, 'Android Auto Wireless');
    assert.equal(control.dataList.items.length, 4);
    assert.equal(control.dataList.items[0].text1, 'Android Auto Wireless');
    assert.equal(control.dataList.items[0].itemStyle, 'styleOnOff');
    assert.equal(control.dataList.items[0].checked, false);
    assert.equal(control.dataList.items[1].text1, 'Wi-Fi adapter');
    assert.equal(control.dataList.items[1].label1, 'Built-in');
    assert.equal(control.dataList.items[1].disabled, true, 'aa_iface disabled when wireless=false');
    assert.equal(control.dataList.items[2].text1, 'Wi-Fi channel');
    assert.equal(control.dataList.items[2].label1, '6');
    assert.equal(control.dataList.items[2].disabled, true, 'aa_channel disabled when wireless=false');
    assert.equal(control.dataList.items[3].text1, 'Read more about AA Wireless');
    assert.equal(control.dataList.items[3].image1, 'common/images/icons/IcnUmpInfo_En.png');
    assert.equal(control.dataList.items[3].hasCaret, true);
    assert.equal(control.dataList.items[3].disabled, false, 'aa_wireless_info remains enabled when wireless=false');

    // Selecting "Read more about AA Wireless" opens a compact OEM confirmation modal instead of a subpage
    click(3);
    assert.equal(sb, 'Android Auto Wireless', 'Info row opens modal instead of subpage');
    assert.equal(dialogs().length, 1);
    assert.equal(dialogs()[0].parentNode.className, 'mzd-dialog-compact');
    assert.equal(dialogConfig.titleStyle, 'titleStyle01');
    assert.equal(dialogConfig.title, 'How to connect AA Wireless?');
    assert.equal(
        dialogConfig.text1,
        'Pair again all phones with Mazda Bluetooth. Keep Bluetooth on in only one nearby phone.\nTurn off MZD Wi-Fi and CPW to use built-in 2.4 GHz AAW and unplug any wireless dongle.\nTo use external 5 GHz Wi-Fi, install RTL8811AU driver and plug TP-Link Archer T2U into USB.'
    );
    assert.equal(dialogConfig.buttonCount, 1);
    assert.equal(dialogConfig.buttonConfig.button1.labelId, 'common.Ok');
    assert.equal(dialogConfig.buttonConfig.button1.appData, 'ok');
    input('select');
    assert.equal(dialogs().length, 0, 'Selecting OK closes the info modal');
    assert.equal(sb, 'Android Auto Wireless');
    assert.equal(control.hasFocus, true, 'Closing info modal restores list focus');

    // Leaving without changes does not trigger a save
    fw.sendEventToMmui('common', 'Global.GoBack');
    flush();
    assert.equal(sb, 'Android Auto Settings');
    assert.equal(writes, writesBeforeWireless, 'No save when leaving wireless subpage unchanged');

    // Re-open, toggle wireless ON, verify aa_iface and aa_channel become enabled
    click(5);
    click(0);
    assert.equal(control.dataList.items[0].checked, true);
    assert.equal(control.dataList.items[1].disabled, false);
    assert.equal(control.dataList.items[2].disabled, false);
    assert.equal(writes, writesBeforeWireless, 'Toggling inside subpage does not save until leave');

    // Open Wi-Fi adapter subpage: wlan0 is checked by default
    click(1);
    assert.equal(sb, 'Wi-Fi adapter');
    assert.equal(control.dataList.items[0].text1, 'MZD built-in 2.4 GHz');
    assert.equal(control.dataList.items[0].itemStyle, 'style04');
    assert.equal(control.dataList.items[0].text2, 'Turn off MZD Wi-Fi and CPW. Turn on BT in one phone only');
    assert.equal(control.dataList.items[0].image1, 'common/images/icons/IcnListCheckmark.png');
    assert.equal(control.dataList.items[1].text1, 'External USB 5 GHz');
    assert.equal(control.dataList.items[1].itemStyle, 'style04');
    assert.equal(control.dataList.items[1].text2, 'TP-Link Archer T2U requires RTL8811AU driver');
    assert.equal(control.dataList.items[1].image1, '');
    fw.sendEventToMmui('common', 'Global.GoBack');
    flush();
    assert.equal(sb, 'Android Auto Wireless');

    // Open Wi-Fi channel subpage for wlan0: grouped 1-11 and 12-13 with hints before each group, no headers
    click(2);
    assert.equal(sb, 'Wi-Fi channel');
    assert.equal(control.dataList.items[0].text1, 'Check local Wi-Fi laws before changing');
    assert.equal(control.dataList.items[0].disabled, true);
    assert.equal(control.dataList.items[0].image1, 'common/images/icons/IcnUmpInfo_En.png');
    assert.equal(control.dataList.items[1].text1, 'Standard; works everywhere (1, 6, 11 best)');
    assert.equal(control.dataList.items[1].disabled, true);
    assert.equal(control.dataList.items[2].text1, '1');
    const ext24HintIdx = control.dataList.items.findIndex(it => it.text1 === 'EU/Japan only; not allowed in US');
    assert.ok(ext24HintIdx > 2 && control.dataList.items[ext24HintIdx + 1].text1 === '12');
    assert.equal(control.dataList.items[ext24HintIdx + 2].text1, '13');
    assert.ok(!control.dataList.items.some(it => it.text1 === '14'), 'Channel 14 is omitted from wlan0');
    assert.ok(control.dataList.items.some(it => it.text1 === '6' && it.checked === true));
    assert.ok(!control.dataList.items.some(it => it.text1 === '2.4 GHz channel'), '2.4 GHz header removed');
    assert.ok(!control.dataList.items.some(it => it.text1 === '5 GHz channel'), '5 GHz header removed');
    assert.ok(!control.dataList.items.some(it => it.text1 === '36'), '5 GHz channels hidden on wlan0');
    // Select channel 11
    const ch11Idx = control.dataList.items.findIndex(it => it.text1 === '11');
    assert.ok(ch11Idx > 0);
    click(ch11Idx);
    assert.equal(control.dataList.items[2].label1, '11');

    // Switch to wlan1: channel 11 is out of range for 5 GHz, so auto-resets to 36
    click(1);
    click(1);
    assert.equal(control.dataList.items[1].label1, 'USB');
    assert.equal(control.dataList.items[2].label1, '36', 'Channel 11 auto-resets to 36 on wlan1');

    // Re-open Wi-Fi adapter subpage to verify wlan1 shows checkmark and wlan0 clears checkmark icon
    click(1);
    assert.equal(control.dataList.items[0].image1, '');
    assert.equal(control.dataList.items[1].image1, 'common/images/icons/IcnListCheckmark.png');
    fw.sendEventToMmui('common', 'Global.GoBack');
    flush();
    assert.equal(sb, 'Android Auto Wireless');

    // Open Wi-Fi channel subpage for wlan1: hints before 36-48 and 149-165, no DFS or 169-177
    click(2);
    assert.equal(control.dataList.items[0].text1, 'Check local Wi-Fi laws before changing');
    assert.equal(control.dataList.items[1].text1, 'Best compatibility; works everywhere');
    assert.equal(control.dataList.items[2].text1, '36');
    assert.equal(control.dataList.items[2].checked, true);
    const g4Idx = control.dataList.items.findIndex(it => it.text1 === 'No radar check; not legal everywhere');
    assert.ok(g4Idx > 2 && control.dataList.items[g4Idx + 1].text1 === '149');
    assert.equal(control.dataList.items[g4Idx + 5].text1, '165');
    assert.equal(control.dataList.items.length, g4Idx + 6);
    for (const removedCh of ['52', '100', '144', '169', '177']) {
        assert.ok(!control.dataList.items.some(it => it.text1 === removedCh), 'Channel ' + removedCh + ' omitted from wlan1');
    }
    for (const removedHint of ['Radar check; connection may pause', 'Radar check; avoid near airports', 'US only; not allowed in EU']) {
        assert.ok(!control.dataList.items.some(it => it.text1 === removedHint), 'Removed hint omitted: ' + removedHint);
    }
    assert.ok(!control.dataList.items.some(it => it.text1 === '5 GHz channel'), '5 GHz header removed');
    assert.ok(!control.dataList.items.some(it => it.text1 === '2.4 GHz channel'), '2.4 GHz header removed');
    assert.ok(!control.dataList.items.some(it => it.text1 === 'U-NII-1 (No DFS)'), 'U-NII headers removed');
    assert.ok(!control.dataList.items.some(it => it.text1 === '6'), '2.4 GHz channels hidden on wlan1');
    const ch48Idx = control.dataList.items.findIndex(it => it.text1 === '48');
    click(ch48Idx);
    assert.equal(control.dataList.items[2].label1, '48');

    // Hold service to verify spinner + disabled on main page while saving onLeave
    holdSaves();
    fw.sendEventToMmui('common', 'Global.GoBack');
    flush();
    assert.equal(sb, 'Android Auto Settings');
    assert.equal(writes, writesBeforeWireless + 1, 'Leaving wireless subpage triggers batch save');
    assert.equal(control.dataList.items[5].label1, 'On');
    assert.equal(control.dataList.items[5].disabled, true, 'Wireless row is disabled while saving');
    assert.notEqual(control.dataList.items[5].image1, '', 'Wireless row shows spinner while saving');
    assert.equal(dpiRow().disabled, true, 'DPI row is disabled while wireless saves');
    releaseSave();

    assert.equal(control.dataList.items[5].disabled, false, 'Wireless row re-enables after save');
    assert.equal(control.dataList.items[5].image1, '', 'Wireless spinner clears after save');
    assert.equal(savedSettings.wireless, true);
    assert.equal(savedSettings.aa_iface, 'wlan1');
    assert.equal(savedSettings.aa_channel, 48);
    assert.equal(rebootRow().disabled, false, 'Reboot row is enabled after wireless save');
}

// 11c. Conditional wlan0 hint rows under Android Auto Wireless on main page only
{
    const refreshMain = () => {
        residentMessage({ type: 'aa-request', action: 'get' });
        flush();
    };
    const rowIndex = id => control.dataList.items.findIndex(it => it.appData && it.appData.id === id);
    const rowById = id => control.dataList.items.find(it => it.appData && it.appData.id === id);
    const origWireless = savedSettings.wireless;
    const origIface = savedSettings.aa_iface;
    const origChannel = savedSettings.aa_channel;

    // With wireless=true and wlan1, neither hint row appears even when Wi-Fi is on and 2 phones are paired
    netmgmtAppMock = { _wifiMode: 1 };
    common.statusBar._iconDivs.WifiSignal._display = 'inline-block';
    btpairingAppMock = { _cachedBTStatusAndList: { status: 1, listItem: [{ itemLabel: 'Phone A' }, { itemLabel: 'Phone B' }] } };
    refreshMain();
    assert.equal(control.dataList.items.length, 28, 'No wlan0 hints when aa_iface=wlan1');
    assert.equal(rowIndex('aa_wlan0_wifi_hint'), -1);
    assert.equal(rowIndex('aa_wlan0_bt_hint'), -1);
    const baseWirelessIdx = rowIndex('wireless');
    const baseHudIdx = rowIndex('hud');
    assert.equal(rowIndex('aa_hub_override'), baseWirelessIdx + 1);
    assert.equal(rowIndex('section_navigation'), baseWirelessIdx + 2);

    // Switching interface in Wireless subpage (wlan1 -> wlan0) and leaving to save updates hints
    {
        click(rowIndex('wireless'));
        click(rowIndex('aa_iface'));
        click(rowIndex('iface-wlan0'));
        fw.sendEventToMmui('common', 'Global.GoBack');
        flush();
        assert.equal(savedSettings.aa_iface, 'wlan0');
        assert.equal(control.dataList.items.length, 30, 'Both hints appear after switching to wlan0 and saving');
        assert.equal(rowIndex('aa_wlan0_wifi_hint'), rowIndex('wireless') + 1);
        assert.equal(rowIndex('aa_wlan0_bt_hint'), rowIndex('wireless') + 2);
        assert.equal(rowIndex('aa_hub_override'), rowIndex('wireless') + 3);
        assert.equal(rowIndex('section_navigation'), rowIndex('wireless') + 4);

        // Switching back to wlan1 and saving removes both hints
        click(rowIndex('wireless'));
        click(rowIndex('aa_iface'));
        click(rowIndex('iface-wlan1'));
        fw.sendEventToMmui('common', 'Global.GoBack');
        flush();
        assert.equal(savedSettings.aa_iface, 'wlan1');
        assert.equal(control.dataList.items.length, 28, 'Hints disappear after switching back to wlan1 and saving');
        assert.equal(rowIndex('aa_wlan0_wifi_hint'), -1);
        assert.equal(rowIndex('aa_wlan0_bt_hint'), -1);
    }

    // With wireless=false and wlan0, neither hint row appears
    savedSettings.wireless = false;
    savedSettings.aa_iface = 'wlan0';
    refreshMain();
    assert.equal(control.dataList.items.length, 28, 'No wlan0 hints when wireless=false');
    assert.equal(rowIndex('aa_wlan0_wifi_hint'), -1);
    assert.equal(rowIndex('aa_wlan0_bt_hint'), -1);

    // With wireless=true and wlan0, Wi-Fi off and only 1 real phone (+ empty padded slots), neither hint row appears
    savedSettings.wireless = true;
    savedSettings.aa_channel = 6;
    netmgmtAppMock = { _wifiMode: 0 };
    common.statusBar._iconDivs.WifiSignal._display = 'none';
    btpairingAppMock = {
        _cachedBTStatusAndList: {
            status: 1,
            listItem: [{ itemLabel: 'Phone A' }, { itemLabel: '' }, { itemLabel: '' }]
        }
    };
    refreshMain();
    assert.equal(control.dataList.items.length, 28, 'No hints when Wi-Fi is off and only 1 phone is paired');
    assert.equal(rowIndex('aa_wlan0_wifi_hint'), -1);
    assert.equal(rowIndex('aa_wlan0_bt_hint'), -1);

    // Non-numeric _wifiMode values with WifiSignal hidden do not trigger the Wi-Fi hint
    for (const badMode of ['1', null, undefined, true]) {
        netmgmtAppMock = { _wifiMode: badMode };
        refreshMain();
        assert.equal(rowIndex('aa_wlan0_wifi_hint'), -1, 'Non-numeric _wifiMode (' + String(badMode) + ') shows no Wi-Fi hint');
    }

    // Wi-Fi Client mode (_wifiMode=1) shows only the Wi-Fi hint row right under Android Auto Wireless
    netmgmtAppMock = { _wifiMode: 1 };
    refreshMain();
    assert.equal(control.dataList.items.length, 29);
    assert.equal(rowIndex('aa_wlan0_wifi_hint'), rowIndex('wireless') + 1);
    assert.equal(rowIndex('aa_wlan0_bt_hint'), -1);
    const wifiHint = rowById('aa_wlan0_wifi_hint');
    assert.equal(wifiHint.text1, 'Turn off MZD Wi-Fi and CPW');
    assert.equal(wifiHint.disabled, false);
    assert.equal(wifiHint.hasCaret, true);
    assert.equal(wifiHint.image1, 'common/images/icons/IcnListCarHealthAmber_Med.png');
    assert.equal(wifiHint.background, 'grey');
    assert.equal(rowIndex('aa_hub_override'), rowIndex('wireless') + 2);
    assert.equal(rowIndex('section_navigation'), rowIndex('wireless') + 3);

    // Wi-Fi AP mode (_wifiMode=2, e.g. CarPlay Wireless) also shows the Wi-Fi hint row
    netmgmtAppMock = { _wifiMode: 2 };
    refreshMain();
    assert.equal(control.dataList.items.length, 29);
    assert.equal(rowIndex('aa_wlan0_wifi_hint'), rowIndex('wireless') + 1);
    assert.equal(rowById('aa_wlan0_wifi_hint').text1, 'Turn off MZD Wi-Fi and CPW');

    // Cold-boot Client fallback: _wifiMode=0 with WifiSignal icon visible shows the Wi-Fi hint row
    netmgmtAppMock = { _wifiMode: 0 };
    common.statusBar._iconDivs.WifiSignal._display = 'inline-block';
    refreshMain();
    assert.equal(control.dataList.items.length, 29);
    assert.equal(rowIndex('aa_wlan0_wifi_hint'), rowIndex('wireless') + 1);
    assert.equal(rowById('aa_wlan0_wifi_hint').text1, 'Turn off MZD Wi-Fi and CPW');

    // Two contiguous paired Bluetooth devices show only the Bluetooth hint row
    common.statusBar._iconDivs.WifiSignal._display = 'none';
    btpairingAppMock = {
        _cachedBTStatusAndList: {
            status: 1,
            listItem: [{ itemLabel: 'Phone A' }, { itemLabel: 'Phone B' }]
        }
    };
    refreshMain();
    assert.equal(control.dataList.items.length, 29);
    assert.equal(rowIndex('aa_wlan0_wifi_hint'), -1);
    assert.equal(rowIndex('aa_wlan0_bt_hint'), rowIndex('wireless') + 1);
    assert.equal(rowById('aa_wlan0_bt_hint').text1, 'Turn on Bluetooth in only one nearby phone');

    // More than one paired Bluetooth phone (with empty slot in between) shows only the Bluetooth hint row
    btpairingAppMock = {
        _cachedBTStatusAndList: {
            status: 1,
            listItem: [{ itemLabel: 'Phone A' }, { itemLabel: '' }, { itemLabel: 'Phone B' }]
        }
    };
    refreshMain();
    assert.equal(control.dataList.items.length, 29);
    assert.equal(rowIndex('aa_wlan0_bt_hint'), rowIndex('wireless') + 1);
    const btHint = rowById('aa_wlan0_bt_hint');
    assert.equal(btHint.text1, 'Turn on Bluetooth in only one nearby phone');
    assert.equal(btHint.disabled, false);
    assert.equal(btHint.hasCaret, true);
    assert.equal(btHint.image1, 'common/images/icons/IcnListCarHealthAmber_Med.png');
    assert.equal(btHint.background, 'grey');
    assert.equal(rowIndex('aa_hub_override'), rowIndex('wireless') + 2);
    assert.equal(rowIndex('section_navigation'), rowIndex('wireless') + 3);

    // Both conditions active: Wi-Fi hint first, Bluetooth hint second, both directly under Android Auto Wireless
    netmgmtAppMock = { _wifiMode: 1 };
    refreshMain();
    assert.equal(control.dataList.items.length, 30);
    assert.equal(rowIndex('aa_wlan0_wifi_hint'), rowIndex('wireless') + 1);
    assert.equal(rowIndex('aa_wlan0_bt_hint'), rowIndex('wireless') + 2);
    assert.equal(rowIndex('aa_hub_override'), rowIndex('wireless') + 3);
    assert.equal(rowIndex('section_navigation'), rowIndex('wireless') + 4);
    assert.equal(rowById('aa_wlan0_wifi_hint').text1, 'Turn off MZD Wi-Fi and CPW');
    assert.equal(rowById('aa_wlan0_bt_hint').text1, 'Turn on Bluetooth in only one nearby phone');

    // Hint rows open the stock Bluetooth and Network Management screens through Settings > Devices
    {
        const origSend = fw.sendEventToMmui, origApp = fw.getCurrentApp, origCtxt = fw.getCurrCtxtId;
        const writesBeforeHintClick = writes;
        let sent = [], app = 'system', ctxt = 'Applications', atSpeed = false;
        const pendingPolls = () => [...timers.entries()].filter(([, t]) => t.ms === 100);
        const poll = () => {
            const polls = pendingPolls();
            assert.equal(polls.length, 1, 'One wait for the Devices tab is running');
            timers.delete(polls[0][0]);
            polls[0][1].f();
        };
        const at = (nextApp, nextCtxt) => { app = nextApp; ctxt = nextCtxt; };
        const start = id => {
            sent = [];
            at('system', 'Applications');
            click(rowIndex(id));
            assert.deepEqual(sent, [['common', 'Global.IntentSettingsTab', 'Devices']]);
            sent = [];
        };
        fw.sendEventToMmui = (uiaId, event, params) => {
            sent.push(params ? [uiaId, event, params.payload.settingsTab] : [uiaId, event]);
        };
        fw.getCurrentApp = () => app;
        fw.getCurrCtxtId = () => ctxt;
        common.getAtSpeedValue = () => atSpeed;
        try {
            for (const [id, event] of [['aa_wlan0_bt_hint', 'SelectBluetooth'], ['aa_wlan0_wifi_hint', 'SelectNetworkManagement']]) {
                start(id);
                poll();
                at('syssettings', 'Applications'); // the app changes before its screen is shown
                poll();
                assert.deepEqual(sent, [], 'Nothing is selected before the Devices tab is shown');
                at('syssettings', 'DevicesTab');
                poll();
                assert.deepEqual(sent, [['syssettings', event]]);
                assert.equal(pendingPolls().length, 0);
            }

            start('aa_wlan0_bt_hint');
            click(rowIndex('aa_wlan0_wifi_hint'));
            assert.deepEqual(sent, [], 'A second press while the screen is opening is ignored');
            at('system', 'HomeScreen');
            poll();
            assert.deepEqual(sent, [], 'Another screen chosen meanwhile is kept');
            assert.equal(pendingPolls().length, 0);

            atSpeed = true;
            start('aa_wlan0_wifi_hint');
            at('syssettings', 'DevicesTab');
            poll();
            assert.deepEqual(sent, [], 'Network Management is not opened while driving');
            start('aa_wlan0_bt_hint');
            at('syssettings', 'DevicesTab');
            poll();
            assert.deepEqual(sent, [['syssettings', 'SelectBluetooth']], 'Bluetooth opens while driving, as in MZD');

            start('aa_wlan0_bt_hint');
            for (let i = 0; i < 50; i++) { poll(); }
            assert.equal(pendingPolls().length, 0, 'Waiting for the Devices tab ends');
            assert.deepEqual(sent, []);
        } finally {
            fw.sendEventToMmui = origSend;
            fw.getCurrentApp = origApp;
            fw.getCurrCtxtId = origCtxt;
            delete common.getAtSpeedValue;
        }
        assert.equal(writes, writesBeforeHintClick, 'Hint rows do not write settings');
    }

    // Click-through on shifted rows below hints (+2 offset)
    {
        assert.equal(rowIndex('hud'), baseHudIdx + 2, 'Rows below hints shift by +2');
        click(rowIndex('hud'));
        assert.equal(savedSettings.hud, false, 'Shifted row below hints toggles the right setting');
        assert.equal(rowById('hud').checked, false);
        click(rowIndex('hud'));
        assert.equal(savedSettings.hud, true);
        assert.equal(rowById('hud').checked, true);
    }

    // Hints are shown only on the main page, not inside the Android Auto Wireless subpage, and returning preserves focus
    const wirelessIdx = rowIndex('wireless');
    click(wirelessIdx);
    assert.equal(sb, 'Android Auto Wireless');
    assert.equal(control.dataList.items.length, 4, 'Wireless subpage does not duplicate the main-page wlan0 hint rows');
    fw.sendEventToMmui('common', 'Global.GoBack');
    flush();
    assert.equal(sb, 'Android Auto Settings');
    assert.equal(control.focus, wirelessIdx, 'Returning from Wireless subpage keeps focus on Android Auto Wireless');
    assert.equal(rowIndex('aa_wlan0_wifi_hint'), wirelessIdx + 1);
    assert.equal(rowIndex('aa_wlan0_bt_hint'), wirelessIdx + 2);

    // Missing app instances, null cached BT list, or getAppInstance throwing fail safely with no hints
    netmgmtAppMock = null;
    btpairingAppMock = null;
    common.statusBar._iconDivs.WifiSignal._display = 'none';
    refreshMain();
    assert.equal(control.dataList.items.length, 28, 'Missing netmgmt/btpairing instances show no false hints');
    btpairingAppMock = { _cachedBTStatusAndList: null };
    refreshMain();
    assert.equal(control.dataList.items.length, 28, 'Null _cachedBTStatusAndList shows no false hints');
    {
        const origGetAppInstance = fw.getAppInstance;
        fw.getAppInstance = () => { throw new Error('Simulated getAppInstance failure'); };
        try {
            refreshMain();
            assert.equal(control.dataList.items.length, 28, 'getAppInstance throwing shows no false hints');
            assert.equal(rowIndex('aa_wlan0_wifi_hint'), -1);
            assert.equal(rowIndex('aa_wlan0_bt_hint'), -1);
        } finally {
            fw.getAppInstance = origGetAppInstance;
        }
    }

    // Restore fixture state for subsequent tests
    netmgmtAppMock = { _wifiMode: 0 };
    btpairingAppMock = { _cachedBTStatusAndList: { status: 1, listItem: [{ itemLabel: 'Phone 1' }] } };
    common.statusBar._iconDivs.WifiSignal._display = 'none';
    savedSettings.wireless = origWireless;
    savedSettings.aa_iface = origIface;
    savedSettings.aa_channel = origChannel;
    refreshMain();
    assert.equal(control.dataList.items.length, 28);
}

// 11c. Speed Limit Recognition & Sign reader profiles subpage
{
    const rowIndex = id => control.dataList.items.findIndex(item => item.appData && item.appData.id === id);
    const rowById = id => control.dataList.items.find(item => item.appData && item.appData.id === id);
    const refreshMain = () => {
        residentMessage({ type: 'aa-request', action: 'get' });
    };

    // Enable aa_speed_limit -> Sign reader profiles becomes enabled with Auto label and style09
    click(rowIndex('aa_speed_limit'));
    assert.equal(savedSettings.aa_speed_limit, true);
    assert.equal(rowById('aa_speed_limit').checked, true);
    assert.equal(rowById('aa_speed_limit_flavors').disabled, false);
    assert.equal(rowById('aa_speed_limit_flavors').itemStyle, 'style09');
    assert.equal(rowById('aa_speed_limit_flavors').label1, 'Auto');

    const flavorsParentIdx = rowIndex('aa_speed_limit_flavors');

    // Open Sign reader profiles subpage: checkbox off, hint, sorted formatted folder names disabled
    click(flavorsParentIdx);
    assert.equal(sb, 'Sign reader profiles');
    assert.equal(control.dataList.items.length, 4);
    assert.equal(control.dataList.items[0].text1, 'Enable custom order');
    assert.equal(control.dataList.items[0].itemStyle, 'styleOnOff');
    assert.equal(control.dataList.items[0].checked, false);
    assert.equal(control.dataList.items[1].text1, 'Press knob and rotate to change order');
    assert.equal(control.dataList.items[1].disabled, true);
    assert.equal(control.dataList.items[2].text1, 'Google Maps');
    assert.equal(control.dataList.items[2].disabled, true);
    assert.equal(control.dataList.items[3].text1, 'Waze');
    assert.equal(control.dataList.items[3].disabled, true);

    // Turning ON without reordering saves google_maps,waze on leave, switches label to Custom,
    // keeps parent row enabled while saving, and preserves focus on Sign reader profiles
    click(0);
    assert.equal(control.dataList.items[0].checked, true);
    assert.equal(control.dataList.items[2].disabled, false);
    assert.equal(control.dataList.items[3].disabled, false);
    holdSaves();
    fw.sendEventToMmui('common', 'Global.GoBack');
    flush();
    assert.equal(sb, 'Android Auto Settings');
    assert.equal(control.focus, flavorsParentIdx, 'Leaving flavors subpage keeps focus on Sign reader profiles row');
    assert.equal(rowById('aa_speed_limit_flavors').disabled, false, 'Sign reader profiles stays enabled while saving so focus stays on row');
    assert.equal(rowById('aa_speed_limit_flavors').label1, 'Custom');
    releaseSave();
    assert.equal(savedSettings.aa_speed_limit_flavors, 'google_maps,waze');
    assert.equal(control.focus, flavorsParentIdx, 'Focus remains on Sign reader profiles after save completes');

    // Reopen, select Google Maps, rotate down to move after Waze, press back once to release selection, then back to save
    click(flavorsParentIdx);
    assert.equal(control.dataList.items[0].checked, true);
    click(2);
    assert.equal(control.dataList.items[2].checked, true, 'Google Maps active for reordering');
    input('rotateRight', 'step');
    assert.equal(control.dataList.items[2].text1, 'Waze');
    assert.equal(control.dataList.items[3].text1, 'Google Maps');
    assert.equal(control.dataList.items[3].checked, true);
    assert.equal(control.focus, 3);
    input('back', 'release');
    assert.equal(sb, 'Sign reader profiles', 'Back while reordering cancels reorder mode without leaving');
    assert.equal(control.dataList.items[3].checked, false);
    fw.sendEventToMmui('common', 'Global.GoBack');
    flush();
    assert.equal(sb, 'Android Auto Settings');
    assert.equal(control.focus, flavorsParentIdx);
    assert.equal(savedSettings.aa_speed_limit_flavors, 'waze,google_maps');
    assert.equal(rowById('aa_speed_limit_flavors').label1, 'Custom');

    // Turning OFF and leaving via on-screen Back button (left + select) while focused on row 1
    // must NOT leak the subpage focus index onto home (row 1 on home is the Display header)
    click(flavorsParentIdx);
    assert.equal(control.dataList.items[2].text1, 'Waze', 'Custom order shown while enabled');
    assert.equal(control.dataList.items[3].text1, 'Google Maps');
    click(0);
    assert.equal(control.dataList.items[0].checked, false);
    assert.equal(control.dataList.items[2].text1, 'Google Maps', 'Turning custom order off immediately shows Auto priority order');
    assert.equal(control.dataList.items[3].text1, 'Waze');
    control.focus = 1;
    holdSaves();
    input('left');
    assert.equal(backFocused, true);
    input('select');
    assert.equal(sb, 'Android Auto Settings');
    assert.equal(control.focus, flavorsParentIdx, 'Leaving flavors via Back button keeps focus on Sign reader profiles');
    releaseSave();
    assert.equal(savedSettings.aa_speed_limit_flavors, '');
    assert.equal(control.focus, flavorsParentIdx, 'Save completion after Back button keeps focus on Sign reader profiles');
    assert.equal(rowById('aa_speed_limit_flavors').label1, 'Auto');

    // Same Back-button (left + select) leave check for Android Auto Wireless subpage
    {
        const wirelessIdx = rowIndex('wireless');
        const origWireless = savedSettings.wireless;
        click(wirelessIdx);
        click(0);
        control.focus = 1;
        holdSaves();
        input('left');
        assert.equal(backFocused, true);
        input('select');
        assert.equal(sb, 'Android Auto Settings');
        assert.equal(control.focus, wirelessIdx, 'Leaving Wireless via Back button keeps focus on Wireless row');
        releaseSave();
        assert.equal(control.focus, wirelessIdx, 'Save completion after Wireless Back button keeps focus on Wireless row');
        // Restore wireless state
        click(wirelessIdx);
        click(0);
        input('left');
        input('select');
        assert.equal(savedSettings.wireless, origWireless);
        assert.equal(control.focus, wirelessIdx);
    }

    // Loaded non-matching config value treated as Auto (matches aa_splimit.cpp)
    savedSettings.aa_speed_limit_flavors = 'nonexistent_app';
    refreshMain();
    assert.equal(rowById('aa_speed_limit_flavors').label1, 'Auto');
    click(rowIndex('aa_speed_limit_flavors'));
    assert.equal(control.dataList.items[0].checked, false);
    assert.equal(control.dataList.items[2].text1, 'Google Maps');
    assert.equal(control.dataList.items[3].text1, 'Waze');
    const writesBeforePeek = writes;
    fw.sendEventToMmui('common', 'Global.GoBack');
    flush();
    assert.equal(writes, writesBeforePeek, 'Peeking without changes does not write');

    // Loaded partial config value keeps valid flavors first and appends remaining in service priority order (matches aa_splimit.cpp)
    savedSettings.aa_speed_limit_flavors = 'waze,removed_app';
    refreshMain();
    assert.equal(rowById('aa_speed_limit_flavors').label1, 'Custom');
    click(rowIndex('aa_speed_limit_flavors'));
    assert.equal(control.dataList.items[0].checked, true);
    assert.equal(control.dataList.items[2].text1, 'Waze');
    assert.equal(control.dataList.items[3].text1, 'Google Maps');
    fw.sendEventToMmui('common', 'Global.GoBack');
    flush();

    // Non-alphabetical priority order from service is preserved (not re-sorted alphabetically)
    availableFlavors = ['waze', 'google_maps'];
    savedSettings.aa_speed_limit_flavors = '';
    refreshMain();
    click(rowIndex('aa_speed_limit_flavors'));
    assert.equal(control.dataList.items[0].checked, false);
    assert.equal(control.dataList.items[2].text1, 'Waze', 'Auto mode preserves service priority order');
    assert.equal(control.dataList.items[3].text1, 'Google Maps');
    fw.sendEventToMmui('common', 'Global.GoBack');
    flush();
    availableFlavors = ['google_maps', 'waze'];

    // No available flavor folders disables entire Speed Limit Recognition UI with reason
    availableFlavors = [];
    refreshMain();
    assert.equal(rowById('aa_speed_limit').disabled, true, 'aa_speed_limit disabled when no flavor folders exist');
    assert.equal(rowById('aa_speed_limit').text2, 'No sign reader profiles found');
    assert.equal(rowById('aa_speed_limit_flavors').disabled, true, 'Sign reader profiles disabled when no flavor folders exist');

    // HUD gating: requires color HUD (WHUD_color / CHUD_color) and hud = true (except turning off an already-enabled setting)
    availableFlavors = ['google_maps', 'waze'];
    vehHudType = 'WHUD_color';
    savedSettings.hud = false;
    savedSettings.aa_speed_limit = false;
    refreshMain();
    assert.equal(rowById('aa_speed_limit').disabled, true, 'aa_speed_limit disabled when hud is off');
    assert.equal(rowById('aa_speed_limit').text2, 'Enable navigation on HUD first');
    assert.equal(rowById('aa_speed_limit_flavors').disabled, true, 'Sign reader profiles disabled when hud is off');

    savedSettings.aa_speed_limit = true;
    refreshMain();
    assert.equal(rowById('aa_speed_limit').disabled, false, 'aa_speed_limit stays enabled when already on so user can disable it');
    assert.equal(rowById('aa_speed_limit').text2, 'Enable navigation on HUD first');
    assert.equal(rowById('aa_speed_limit_flavors').disabled, true, 'Sign reader profiles disabled when hud is off even if aa_speed_limit is on');

    // CHUD_color is a supported color HUD
    vehHudType = 'CHUD_color';
    savedSettings.hud = true;
    savedSettings.aa_speed_limit = false;
    refreshMain();
    assert.equal(rowById('aa_speed_limit').disabled, false, 'aa_speed_limit enabled on CHUD_color when hud is on');
    assert.equal(rowById('aa_speed_limit').text2, 'Overrides Nav SD limit; camera signs take priority');
    savedSettings.hud = false;
    refreshMain();
    assert.equal(rowById('aa_speed_limit').disabled, true, 'aa_speed_limit disabled on CHUD_color when hud is off');
    assert.equal(rowById('aa_speed_limit').text2, 'Enable navigation on HUD first');

    // CHUD_mono (monochrome HUD) does not display speed limits
    vehHudType = 'CHUD_mono';
    savedSettings.hud = true;
    savedSettings.aa_speed_limit = false;
    refreshMain();
    assert.equal(rowById('aa_speed_limit').disabled, true, 'aa_speed_limit disabled on CHUD_mono');
    assert.equal(rowById('aa_speed_limit').text2, 'Requires color HUD');
    assert.equal(rowById('aa_speed_limit_flavors').disabled, true, 'Sign reader profiles disabled on CHUD_mono');

    savedSettings.aa_speed_limit = true;
    refreshMain();
    assert.equal(rowById('aa_speed_limit').disabled, false, 'aa_speed_limit stays enabled on CHUD_mono when already on so user can disable it');
    assert.equal(rowById('aa_speed_limit').text2, 'Requires color HUD');
    assert.equal(rowById('aa_speed_limit_flavors').disabled, true, 'Sign reader profiles disabled on CHUD_mono even if aa_speed_limit is on');

    // No HUD installed
    vehHudType = 'none';
    savedSettings.hud = false;
    savedSettings.aa_speed_limit = false;
    refreshMain();
    assert.equal(rowById('aa_speed_limit').disabled, true, 'aa_speed_limit disabled when vehicle has no HUD');
    assert.equal(rowById('aa_speed_limit').text2, 'Requires color HUD');
    assert.equal(rowById('aa_speed_limit_flavors').disabled, true, 'Sign reader profiles disabled when vehicle has no HUD');

    // Restore fixture state
    vehHudType = 'WHUD_color';
    savedSettings.hud = true;
    savedSettings.aa_speed_limit_flavors = '';
    savedSettings.aa_speed_limit = false;
    refreshMain();
    assert.equal(rowById('aa_speed_limit').disabled, false);
    assert.equal(rowById('aa_speed_limit_flavors').disabled, true);
}

// Save error preserves header title in the view and does not set title to 'Failed to save'
for (const fn of viewEvents.message) {
    fn({
        source: view.parent,
        data: { type: 'aa-response', token: 'fixture-token', error: 'Failed to save settings', saving: false, pending: [] }
    });
}
flush();
assert.equal(sb, 'Android Auto Settings', 'Header title preserved on save error');

// 12. Leaving through the Mazda Back button hands focus back to Applications
input('left');
assert.equal(backFocused, true);
input('right');
assert.equal(backFocused, false, 'Right from the Back button returns focus to the settings list');
assert.equal(control.hasFocus, true);
input('left');
assert.equal(backFocused, true, 'Back button can be focused again');
appsTemplate.hasFocus = false; // touching embedded controls lets Common take focus from the hidden list
sbns.length = 0;
input('select');
assert(viewMessages.includes('mzd-gui-close'), 'Selecting the Back button closes the settings view');
resident.closed(); // the runtime calls onViewClose when the view closes
assert.equal(backFocused, false, 'Leaving through the Back button releases its focus');
assert.equal(appsTemplate.hasFocus, true, 'The Applications list regains focus');
assert.equal(sb, 'Applications', 'Closing Android Auto settings restores the Applications header even when its template is hidden');
assert.equal(sbns.length, 1);
assert.equal(lastSbn.props.text1, 'Reboot to apply changes', 'Leaving with saved changes prompts for a reboot');
assert.equal(intervalsCleared, 1, 'Polling interval cleared on view close');
assert.equal(host.refresh, undefined, 'Polling callback removed');
assert.equal(control, null, 'List control destroyed on close');
assert.equal(fw.sendEventToMmui, originalSend, 'Original sendEventToMmui restored');

view.MzdGuiModule._dispose();
flush();

// 13. Notifications use the view's language, also after the view closed
residentMessage({
    type: 'aa-request',
    action: 'texts',
    payload: {
        saveError: 'Échec de l’enregistrement',
        reboot: 'Redémarrer pour appliquer',
        rebootFallback: 'Maintenir NAV + MUTE'
    }
});

// 14. A save that finishes after leaving shows the reboot notice
lastSbn = null;
const writesBefore14 = writes;
holdSaves();
residentMessage({ type: 'aa-request', action: 'set', payload: { key: 'touch', value: false } });
assert.equal(writes, writesBefore14 + 1);
assert.equal(lastSbn, null, 'No saving notification is shown');
let reopened = null;
viewEvents.message = [event => { if (event.data && event.data.type === 'aa-response') { reopened = event.data; } }];
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(savedSettings.touch, true, 'The held save is not written yet');
assert.equal(reopened.state.touch, false, 'Reopening during a background save keeps the pending value');
assert.equal(reopened.saving, true, 'Reopening during a background save keeps reboot disabled');
sbns.length = 0;
residentMessage({ type: 'aa-native-release' });
resident.closed();
assert.equal(sbns.length, 0, 'Leaving during a save waits for its result');
releaseSave();
assert.equal(savedSettings.touch, false);
assert.equal(lastSbn.type, 'typeD');
assert.equal(lastSbn.props.text1, 'Redémarrer pour appliquer', 'A save finishing after leaving prompts for a reboot');

// 14b. Untrusted aa-native-release is ignored
lastSbn = null;
hostEvents.message({ source: {}, data: { type: 'aa-native-release', token: 'untrusted-token' } });
assert.equal(lastSbn, null, 'Untrusted aa-native-release ignored');

// 15. A failed save after leaving shows only the error, even after an earlier success
residentMessage({
    type: 'aa-native-render',
    menu: { page: 'home', title: 'Android Auto Settings', rows: [{ label: 'Touch', itemStyle: 'styleOnOff' }], index: 0 }
});
residentMessage({ type: 'aa-request', action: 'set', payload: { key: 'force_street_name', value: true } });
assert.equal(savedSettings.force_street_name, true);
holdSaves();
residentMessage({ type: 'aa-request', action: 'set', payload: { key: 'hud', value: false } });
sbns.length = 0;
residentMessage({ type: 'aa-native-release' });
resident.closed();
assert.equal(sbns.length, 0, 'No reboot notice while a save is still running');
releaseSave('disk error');
assert.equal(savedSettings.hud, true, 'The failed save was not written');
assert.equal(sbns.length, 1, 'No reboot notice follows a failed save');
assert.equal(sbns[0].type, 'errorNotification');
assert.equal(sbns[0].props.text1, 'Échec de l’enregistrement');

// 16. Concurrency: callbacks in syncFromService are queued and all invoked
let pendingServiceCb = null;
let getRequests = 0;
resident.service.request = (op, args, cb) => {
    if (op === 'get') {
        getRequests++;
        pendingServiceCb = cb;
    } else if (op === 'set') {
        queue.push(() => {
            cb('set error');
        });
    }
};
// Trigger first failure which calls syncFromService(cb1)
residentMessage({ type: 'aa-request', action: 'set', payload: { key: 'touch', value: true } });
assert.equal(getRequests, 1, 'First get request started');
assert.notEqual(pendingServiceCb, null, 'Service get request in flight');

// Trigger a second event while get is still in flight (calls syncFromService without a second get request)
resident.reconnected();
assert.equal(getRequests, 1, 'Second sync call queued without duplicate request');

// Now resolve the in-flight get request
let broadcastCount = 0;
viewEvents.message = [event => {
    if (event.data && event.data.type === 'aa-response') {
        broadcastCount++;
    }
}];
pendingServiceCb(null, serviceResult());
flush();
assert.equal(broadcastCount >= 1, true, 'Queued sync completed and broadcast state');
resident.service.request = origServiceRequest;

// 17. Initial get failure broadcasts error to view even when cachedSettings is null
{
    let errorReceived = null;
    const testView = {
        location: { hash: '#mzdgui=err-token' },
        addEventListener: () => {},
        removeEventListener: () => {},
        postMessage: data => {
            if (data.type === 'aa-response') {
                errorReceived = data.error;
            }
        }
    };
    let freshHostEvents;
    const testHostContext = {
        window: {
            MzdGuiResidents: {
                ...residentsApi,
                register(id, fn) {
                    fn({
                        view: () => ({ source: testView, token: 'err-token' }),
                        onMessage: fn => { freshHostEvents = fn; },
                        onViewClose: () => {},
                        onDispose: () => {},
                        onServiceReady: () => {},
                        createNativeMenu: opts => residentsApi.createNativeMenu(opts),
                        notify: (text, isError) => residentsApi.notify('android-auto', text, isError),
                        log: msg => residentsApi.log('android-auto', msg),
                        service: {
                            request(op, args, cb) {
                                if (op === 'get') {
                                    cb('Initial connection failed');
                                }
                            }
                        }
                    });
                }
            }
        },
        document: hostContext.document
    };
    vm.runInNewContext(fs.readFileSync(path.join(repo, 'usb/lib/gui-runtime/settings-host.js'), 'utf8'), testHostContext);
    vm.runInNewContext(residentSource, testHostContext);
    freshHostEvents({
        source: testView,
        data: { type: 'aa-request', token: 'err-token', action: 'get' }
    });
    assert.equal(errorReceived, 'Initial connection failed', 'Error broadcast when cachedSettings is null');
}

// 18. NativeMenu check is exception-safe when framework is temporarily undefined
assert.doesNotThrow(() => {
    const origFw = host.framework;
    delete host.framework;
    if (host.refresh) { host.refresh(); }
    host.framework = origFw;
}, 'check does not throw when framework is undefined');

// 19. Every view open reads the settings again; outside edits show up but do not ask for a reboot
let reloadedState = null, reloadedReboot = null;
const getsBefore = serviceCalls.filter(op => op === 'get').length;
savedSettings.compass_always_on = false; // edited over SSH
viewEvents.message = [event => {
    if (event.data && event.data.type === 'aa-response') {
        reloadedState = event.data.state;
        reloadedReboot = event.data.rebootRequired;
    }
}];
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(serviceCalls.filter(op => op === 'get').length, getsBefore + 1, 'Opening the view reads the settings again');
assert.equal(reloadedState.compass_always_on, false, 'An outside edit shows up on the next open');
assert.equal(reloadedState.hud_maneuver_max_distance_m, 1000);
assert.equal(reloadedState.touch, false);
assert.equal(reloadedReboot, true, 'Changes saved in the view still need a reboot');
writeSetting('touch', true);
writeSetting('hud_maneuver_max_distance_m', 0);
writeSetting('hud_transport', 'svcnavi');
writeSetting('force_street_name', true);
writeSetting('wireless', false);
writeSetting('aa_iface', 'wlan0');
writeSetting('aa_channel', 6);
writeSetting('aa_speed_limit', false);
writeSetting('aa_speed_limit_flavors', '');
residentMessage({ type: 'aa-request', action: 'get' });
assert.equal(reloadedState.compass_always_on, false);
assert.equal(reloadedReboot, false, 'An outside edit alone does not ask for a reboot');

hostEvents.unload();
flush();

// 20. OEM dialog components that are already loaded are not loaded again
{
    const assetsBefore = head.children.length;
    let fastMessage;
    const fastWindow = Object.assign({}, host, {
        Dialog3Tmplt: function () {},
        MzdGuiResidents: {
            ...residentsApi,
            register(id, fn) {
                fn({
                    view: () => ({ source: view, frame: frame, token: 'fast-token' }),
                    onMessage: f => { fastMessage = f; },
                    onViewClose: () => {},
                    onDispose: () => {},
                    onServiceReady: () => {},
                    createNativeMenu: opts => residentsApi.createNativeMenu(opts),
                    notify: (text, isError) => residentsApi.notify('android-auto', text, isError),
                    log: msg => residentsApi.log('android-auto', msg),
                    service: { request() {} }
                });
            }
        }
    });
    vm.runInNewContext(fs.readFileSync(path.join(repo, 'usb/lib/gui-runtime/settings-host.js'), 'utf8'), { window: fastWindow, document: document });
    vm.runInNewContext(residentSource, { window: fastWindow, document: document });
    fastMessage({
        source: view,
        data: { type: 'aa-native-render', token: 'fast-token', menu: { page: 'home', title: 'Fast', rows: [{ label: 'Row' }], index: 0 } }
    });
    assert.equal(head.children.length, assetsBefore, 'Already registered OEM dialog components are reused');
}

console.log('ANDROID_AUTO_VIEW_PASSED: MZD Connect styling, reboot row enabled only for changes saved in the view, fresh settings on every open, single OEM confirmation dialog, No/Yes and failed reboot, dialog failure recovery, Back button focus handoff, localized reboot notices, settings navigation and cleanup.');
