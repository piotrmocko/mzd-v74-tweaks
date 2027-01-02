/*
 * MZD Tweaks resident and view on the shared settings code (usb/lib/gui-runtime/settings-host.js and settings-view.js).
 * The resident keeps window.mzdTweaks, read by runtime hooks, in step with the saved
 * settings: it changes only after the service confirmed a read or a save. The view
 * declares settings rows and subpages. The resident applies StatusBarCtrl changes
 * at runtime. Fake contexts, no CMU.
 * Run: node tests/tweaks/mzd-tweaks/settings.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.resolve(__dirname, '../../..');
const settingsHostSource = fs.readFileSync(path.join(repo, 'usb/lib/gui-runtime/settings-host.js'), 'utf8');
const settingsViewSource = fs.readFileSync(path.join(repo, 'usb/lib/gui-runtime/settings-view.js'), 'utf8');
const residentSource = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/resident.js'), 'utf8');
const i18nRuntimeSource = fs.readFileSync(path.join(repo, 'usb/lib/gui-runtime/i18n.js'), 'utf8');
const tweaksI18nSource = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/i18n.js'), 'utf8');
const viewSource = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/view.js'), 'utf8');
const plain = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

const DEFAULT_AUDIO_ORDER = {
  audio_traffic_info: 0,
  audio_fm_radio: 1,
  audio_am_radio: 2,
  audio_dab: 3,
  audio_sat_radio: 4,
  audio_xm_audio: 5,
  audio_aha_radio: 6,
  audio_pandora: 7,
  audio_stitcher: 8,
  audio_bt_audio: 9,
  audio_car_play_wifi: 10,
  audio_car_play: 11,
  audio_android_auto: 12,
  audio_usb_a: 13,
  audio_usb_b: 14,
  audio_cd: 15,
  audio_aux_in: 16,
  audio_dvd: 17,
  audio_tv: 18
};

const DEFAULT_MAIN_MENU_ORDER = {
  main_menu_app: 0,
  main_menu_ent: 1,
  main_menu_com: 2,
  main_menu_nav: 3,
  main_menu_set: 4
};

const DEFAULTS = {
  main_menu_loop: false,
  main_menu_coins_layout: 'ellipse',
  main_menu_coins_size: 100,
  main_menu_icons: 'stock',
  icon_pack: 'stock',
  main_menu_set_opens: 'settings',
  main_menu_coins_glow: true,
  main_menu_com_aa_cp: false,
  main_menu_nav_aa_cp: false,
  main_menu_ent_first_source: false,
  list_loop: false,
  list_beep: true,
  short_delay: false,
  statusbar_date: 'off',
  nav_notification: true,
  aa_cp_notification: true,
  bluetooth_notification: true,
  theme: 'red',
  main_menu_order_custom: false,
  main_menu_order: DEFAULT_MAIN_MENU_ORDER,
  usb_reconnect_notification: true,
  nav_sd_notification: true,
  audio_order_custom: false,
  sharper_text: false,
  fuel_ending_delay: 7,
  audio_order: DEFAULT_AUDIO_ORDER
};

// --- Resident ---------------------------------------------------------------

function residentPage(boot, options) {
  options = options || {};
  const win = { setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}, addEventListener() {} };
  if (options.framework) { win.framework = options.framework; }
  if (options.MainMenuCtrl) { win.MainMenuCtrl = options.MainMenuCtrl; }
  if (options.Common) { win.Common = options.Common; }
  if (options.StatusBarCtrl) { win.StatusBarCtrl = options.StatusBarCtrl; }
  if (options.Intl) { win.Intl = options.Intl; }
  if (options.utility) { win.utility = options.utility; }
  if (options.Image) { win.Image = options.Image; }
  if (options.previewServices) { win.mzdPreviewServiceDefaults = options.previewServices; }
  if (options.parentPreviewServices) { win.parent = { mzdPreviewServiceDefaults: options.parentPreviewServices }; }
  const scripts = [];
  if (boot) { win.mzdTweaks = boot; }
  const head = { appendChild(script) { scripts.push(script); } };
  const document = {
    head: head,
    documentElement: head,
    body: options.body || null,
    createElement: options.createElement || (() => ({})),
    getElementsByClassName(name) {
      if (name === 'StatusBarCtrlClock') { return options.statusbarElements || []; }
      return [];
    }
  };
  win.document = document;
  vm.runInNewContext(settingsHostSource, { window: win });
  const registered = [], logs = [];
  win.MzdGuiResidents = { register(id, factory) { registered.push(id); win.factory = factory; }, log(id, message) { logs.push([id, message]); } };
  if (options.i18n) {
    // The real shared translation runtime and the real mzd-tweaks dictionaries.
    vm.runInNewContext(i18nRuntimeSource, { window: win, document: document });
    win.MzdGuiI18n.start([{ id: 'mzd-tweaks', translations: '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/i18n.js' }]);
    vm.runInNewContext(tweaksI18nSource, { window: win });
  }
  vm.runInNewContext(residentSource, { window: win, document: document });

  const source = { messages: [], postMessage(message) { this.messages.push(plain(message)); } };
  const ctx = { requests: [], notes: [], options: null, handlers: {}, current: { source: source, token: 'tok', frame: {} } };
  ctx.view = () => ctx.current;
  ctx.onMessage = fn => { ctx.handlers.message = fn; };
  ctx.onViewClose = () => {};
  ctx.onDispose = () => {};
  ctx.logs = [];
  ctx.log = message => ctx.logs.push(message);
  ctx.loadLanguage = fn => { if (win.MzdGuiI18n) { win.MzdGuiI18n.load('mzd-tweaks', fn); } };
  ctx.onServiceReady = fn => { ctx.handlers.ready = fn; };
  ctx.notify = (text, isError) => ctx.notes.push([text, isError]);
  ctx.createNativeMenu = options => { ctx.options = options; return { close() {}, check() {}, owns: () => false }; };
  ctx.service = { request(op, args, cb) { ctx.requests.push({ op: op, args: plain(args), cb: cb }); } };
  win.factory(ctx);
  return { win, ctx, source, scripts, registered, logs, document };
}

function fakeElement() {
  let text = '';
  const element = {
    style: {},
    children: [],
    appendChild(child) { this.children.push(child); return child; }
  };
  Object.defineProperty(element, 'innerText', {
    get() { return this.children.length ? this.children.map(child => child.innerText || child.textContent).join('\n') : text; },
    set(value) { text = String(value); this.children = []; }
  });
  Object.defineProperty(element, 'textContent', {
    get() { return this.children.length ? this.children.map(child => child.textContent || child.innerText).join('') : text; },
    set(value) { text = String(value); this.children = []; }
  });
  return element;
}

function statusbarFixture(mode, contextId, usePrivateClock, existingBeforeHook, currentApp, disableIntl, language) {
  const currentTime = new Date(2026, 10, 18, 8, 26);
  const clocks = [];
  const framework = {
    localize: {
      getCurrentLanguage: () => language || 'en_US',
      getTimeFormat: () => '24hrs'
    },
    common: { getCurrentTime: () => currentTime },
    getCurrCtxtId: () => contextId || 'Home',
    getCurrentApp: () => currentApp || (contextId === 'AndroidAutoUI' ? 'androidauto' : contextId === 'CarPlayUI' ? 'carplay' : 'system')
  };
  function StatusBarCtrl() {
    this.clock = fakeElement(); // stock v74 has no date element
    clocks.push(this.clock);
    if (usePrivateClock) { this._updateClock(currentTime); }
    else { this.updateClock(currentTime); }
  }
  const updateClock = function () {
    this.clock.innerText = contextId === 'AndroidAutoUI' || contextId === 'CarPlayUI' ? '' : '08:26';
  };
  if (usePrivateClock) { StatusBarCtrl.prototype._updateClock = updateClock; }
  else { StatusBarCtrl.prototype.updateClock = updateClock; }
  const control = existingBeforeHook ? new StatusBarCtrl() : null;
  const pageOptions = {
    framework,
    StatusBarCtrl,
    statusbarElements: clocks,
    createElement: () => fakeElement(),
    i18n: !!language
  };
  if (!disableIntl) { pageOptions.Intl = Intl; }
  const page = residentPage(Object.assign({}, DEFAULTS, { statusbar_date: mode }), pageOptions);
  return { page, control: control || new page.win.StatusBarCtrl() };
}

function request(ctx, action, payload) {
  ctx.handlers.message({ source: ctx.current.source, data: { type: 'mzd-tweaks-request', token: 'tok', action: action, payload: payload } });
}

function complete(ctx, op, error, result) {
  const index = ctx.requests.findIndex(r => r.op === op);
  assert(index >= 0, op + ' request is waiting');
  ctx.requests.splice(index, 1)[0].cb(error, result);
}

function lastResponse(source) {
  const all = source.messages.filter(m => m.type === 'mzd-tweaks-response');
  return all[all.length - 1];
}

{
  const on = statusbarFixture(true).control;
  assert.equal(on.clock.innerText, '08:26\nWed 18', 'On shows the time with the short date below it');
  assert.equal(on.clock.children[0].style.fontSize, '30px', 'the time font is smaller');
  assert.equal(on.clock.children[1].style.fontSize, '22px', 'the date is smaller than the time');
  assert.equal(on.clock.style.top, '0', 'the factory clock box is reused, so the bar does not grow');

  for (const value of ['off', false, 'long', 'on', 'stacked', undefined]) {
    const stock = statusbarFixture(value).control;
    assert.equal(stock.clock.innerText, '08:26', 'only a known mode changes the clock: ' + String(value));
    assert(!stock.clock.style.top, 'other values keep stock styling');
  }
  // 18 November 2026, Wednesday. true from an older settings.js reads as weekday.
  for (const [mode, text] of [['weekday', 'Wed 18'], ['month_text', 'Nov 18'], ['month_numeric', '11/18'], [true, 'Wed 18']]) {
    assert.equal(statusbarFixture(mode).control.clock.innerText, '08:26\n' + text, 'mode ' + String(mode));
  }

  const missing = statusbarFixture(true);
  delete missing.page.win.mzdTweaks.statusbar_date;
  missing.control.updateClock();
  assert.equal(missing.control.clock.innerText, '08:26', 'a missing setting leaves the stock clock intact');

  for (const contextId of ['AndroidAutoUI', 'CarPlayUI']) {
    const projection = statusbarFixture(true, contextId).control;
    assert.equal(projection.clock.innerText, '', contextId + ' keeps the stock empty clock');
    assert(!projection.clock.style.top, contextId + ' keeps OEM clock styling');
  }

  const activeProjectionApp = statusbarFixture(true, 'Home', false, false, 'androidauto').control;
  assert.equal(activeProjectionApp.clock.innerText, '08:26\nWed 18',
    'the stock context ID, not the current audio app, determines projection behavior');

  const noIntl = statusbarFixture(true, null, false, false, null, true).control;
  assert.equal(noIntl.clock.innerText, '08:26\nWed 18', 'English day names are used when Intl is unavailable');

  // Pass the fixture time: a no-argument OEM update uses the real current date, which is not fixed.
  const repeat = statusbarFixture(true).control;
  repeat.updateClock(new Date(2026, 10, 18, 8, 26));
  assert.equal(repeat.clock.innerText, '08:26\nWed 18', 'a repeated OEM update does not duplicate the date');

  // The framework reports 0 until the first system time arrives; the date is
  // left out until a real time is available rather than showing a stale date.
  const noTime = statusbarFixture(true);
  noTime.page.win.framework.common.getCurrentTime = () => 0;
  noTime.control.updateClock(0);
  assert.equal(noTime.control.clock.innerText, '08:26',
    'a zero system time keeps the factory clock without a date');
  assert(!noTime.control.clock.style.top,
    'a zero system time keeps stock styling');
  noTime.page.win.framework.common.getCurrentTime = () => new Date(0);
  noTime.control.updateClock(new Date(0));
  assert.equal(noTime.control.clock.innerText, '08:26',
    'an epoch Date object is treated as unset time and keeps the factory clock');
  assert(!noTime.control.clock.style.top,
    'an epoch Date object keeps stock styling');

  // An unreadable context must keep the factory clock, never draw over AA/CarPlay.
  const unknownContext = statusbarFixture(true);
  unknownContext.page.win.framework.getCurrCtxtId = () => { throw new Error('no context'); };
  unknownContext.control.updateClock();
  assert.equal(unknownContext.control.clock.innerText, '08:26', 'an unknown context keeps the factory clock');
  assert(!unknownContext.control.clock.style.top, 'an unknown context keeps stock styling');

  // A render failure restores the clock instead of leaving it half built.
  const broken = statusbarFixture(true);
  broken.page.win.document.createElement = () => { throw new Error('no elements'); };
  broken.control.updateClock();
  assert.equal(broken.control.clock.innerText, '08:26', 'a render failure leaves the factory clock');

  for (const existingBeforeHook of [false, true]) {
    const live = statusbarFixture(false, null, true, existingBeforeHook);
    complete(live.page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS) });
    request(live.page.ctx, 'set', { key: 'statusbar_date', value: 'weekday' });
    assert.equal(live.control.clock.innerText, '08:26', 'unsaved changes do not affect the status bar');
    complete(live.page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { statusbar_date: 'weekday' }) });
    assert.equal(live.control.clock.innerText, '08:26\nWed 18', 'a confirmed setting refreshes the clock');
    request(live.page.ctx, 'set', { key: 'statusbar_date', value: 'month_numeric' });
    complete(live.page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { statusbar_date: 'month_numeric' }) });
    assert.equal(live.control.clock.innerText, '08:26\n11/18', 'changing the format refreshes the clock');
    request(live.page.ctx, 'set', { key: 'statusbar_date', value: 'off' });
    complete(live.page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { statusbar_date: 'off' }) });
    assert.equal(live.control.clock.innerText, '08:26', 'switching to Off restores the stock clock');
    assert(!live.control.clock.style.top, 'switching to Off restores stock styling');
  }

  // Preview services and boot settings.js can update window.mzdTweaks before onConfirmed runs.
  {
    const preUpdated = statusbarFixture('off', null, false, false);
    complete(preUpdated.page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS) });
    request(preUpdated.page.ctx, 'set', { key: 'statusbar_date', value: 'month_text' });
    preUpdated.page.win.mzdTweaks.statusbar_date = 'month_text';
    complete(preUpdated.page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { statusbar_date: 'month_text' }) });
    assert.equal(preUpdated.control.clock.innerText, '08:26\nNov 18',
      'refresh runs even when window.mzdTweaks was updated before onConfirmed');
  }

  // Clock elements not returned by getElementsByClassName('StatusBarCtrlClock') are still refreshed
  // via tracked StatusBarCtrl instances, even if framework.common.getCurrentTime is unavailable.
  {
    const currentTime = new Date(2026, 10, 18, 8, 26);
    const framework = {
      localize: { getCurrentLanguage: () => 'en_US', getTimeFormat: () => '24hrs' },
      common: {},
      getCurrCtxtId: () => 'Home',
      getCurrentApp: () => 'system',
      instantiateControl(uia, parent, type) {
        if (type === 'StatusBarCtrl') { return new this._StatusBarCtrl(); }
        return null;
      }
    };
    function StatusBarCtrl() {
      this.clock = fakeElement();
      this.updateClock(currentTime);
    }
    StatusBarCtrl.prototype.updateClock = function () {
      this.clock.innerText = '08:26';
    };
    framework._StatusBarCtrl = StatusBarCtrl;
    const page = residentPage(Object.assign({}, DEFAULTS, { statusbar_date: 'off' }), {
      framework,
      StatusBarCtrl,
      statusbarElements: [],
      createElement: () => fakeElement()
    });
    const control = page.win.framework.instantiateControl(null, null, 'StatusBarCtrl', {});
    complete(page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS) });
    request(page.ctx, 'set', { key: 'statusbar_date', value: 'weekday' });
    complete(page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { statusbar_date: 'weekday' }) });
    assert.equal(control.clock.innerText, '08:26\nWed 18',
      'tracked StatusBarCtrl refreshes immediately without DOM class match or getCurrentTime');
    request(page.ctx, 'set', { key: 'statusbar_date', value: 'month_numeric' });
    complete(page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { statusbar_date: 'month_numeric' }) });
    assert.equal(control.clock.innerText, '08:26\n11/18',
      'tracked StatusBarCtrl updates format immediately without DOM class match or getCurrentTime');
  }
}

{
  const page = residentPage();
  assert.deepEqual(page.registered, ['mzd-tweaks']);
  assert.deepEqual(plain(page.win.mzdTweaks), DEFAULTS, 'the patched OEM code finds its defaults before anything is read');
  assert.equal(page.scripts.length, 1);
  assert.equal(page.scripts[0].src, '/tmp/mnt/data_persist/mzd-tweaks/data/mzd-tweaks/settings.js', 'the boot script is still requested');
  const prevented = [];
  assert.equal(page.scripts[0].onerror({ preventDefault() { prevented.push(true); } }), true);
  assert.deepEqual(prevented, [true], 'a missing boot script does not raise a page error');
  assert.equal(page.logs.length, 1, 'a missing boot script is logged');
  assert.equal(page.logs[0][0], 'mzd-tweaks');

  assert.equal(page.ctx.options.prefix, 'mzd-tweaks');
  assert.equal(page.ctx.options.dialog, false, 'no dialogs are needed');
  assert.deepEqual(page.ctx.requests.map(r => r.op), ['get'], 'the saved settings are read at startup, before any view opens');

  // A view that opens while the first read runs gets no unconfirmed values.
  request(page.ctx, 'get');
  assert.equal(page.ctx.requests.length, 1, 'it joins the read that is running');
  assert.equal(lastResponse(page.source), undefined, 'the inline defaults are never shown as saved values');

  const expectedSettings = { main_menu_loop: true, main_menu_coins_layout: 'ellipse', main_menu_coins_size: 100, main_menu_icons: 'stock', icon_pack: 'stock', main_menu_set_opens: 'settings', main_menu_coins_glow: true, main_menu_com_aa_cp: false, main_menu_nav_aa_cp: false, main_menu_ent_first_source: false, list_loop: true, list_beep: false, short_delay: true, statusbar_date: 'off', nav_notification: true, aa_cp_notification: true, bluetooth_notification: true, theme: 'red', audio_order_custom: false };
  complete(page.ctx, 'get', null, { settings: expectedSettings });
  assert.equal(page.win.mzdTweaks.main_menu_loop, true, 'the saved settings reach the globals');
  assert.equal(page.win.mzdTweaks.list_loop, true);
  assert.equal(page.win.mzdTweaks.list_beep, false);
  assert.equal(page.win.mzdTweaks.short_delay, true);
  assert.equal(page.win.mzdTweaks.audio_order_custom, false);
  assert.deepEqual(lastResponse(page.source).state, expectedSettings, 'state broadcast check');
}

{
  const page = residentPage(undefined, { parentPreviewServices: { 'mzd-tweaks': {} } });
  assert.equal(page.scripts.length, 0, 'the emulator preview service replaces the vehicle settings.js boot script');
  assert.deepEqual(page.ctx.requests.map(r => r.op), ['get'], 'the preview service still loads settings at startup');
}

{
  const page = residentPage({ list_loop: true, theme: 'blue' });
  assert.equal(lastResponse(page.source), undefined, 'boot values are not shown before the service confirmed them');
  assert.deepEqual(plain(page.win.mzdTweaks), { main_menu_loop: false, main_menu_coins_layout: 'ellipse', main_menu_coins_size: 100, main_menu_icons: 'stock', icon_pack: 'stock', main_menu_set_opens: 'settings', main_menu_coins_glow: true, main_menu_com_aa_cp: false, main_menu_nav_aa_cp: false, main_menu_ent_first_source: false, list_loop: true, list_beep: true, short_delay: false, statusbar_date: 'off', nav_notification: true, aa_cp_notification: true, bluetooth_notification: true, theme: 'blue', main_menu_order_custom: false, main_menu_order: DEFAULT_MAIN_MENU_ORDER, usb_reconnect_notification: true, nav_sd_notification: true, audio_order_custom: false, sharper_text: false, fuel_ending_delay: 7, audio_order: DEFAULT_AUDIO_ORDER },
    'existing globals are kept; a settings.js without the fuel ending time gets 7 s');
}

{
  // At boot the service is usually still starting: the first read fails at once.
  const page = residentPage({ main_menu_loop: true, main_menu_coins_glow: true, list_loop: false, list_beep: true, short_delay: false, audio_order_custom: false });
  complete(page.ctx, 'get', 'Module service is starting or unavailable. Please retry.');
  assert.deepEqual(page.ctx.logs, [], 'the expected boot failure is not logged');
  assert.equal(page.win.mzdTweaks.main_menu_loop, true, 'a failed read keeps the boot values');
  page.ctx.current = null;
  page.ctx.handlers.ready();
  assert.deepEqual(page.ctx.requests.map(r => r.op), ['get'], 'the settings are read when the service is ready, with no view open');
  complete(page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS, { list_loop: true }) });
  assert.equal(page.win.mzdTweaks.list_loop, true, 'the service values reach the globals');
  page.ctx.handlers.ready();
  complete(page.ctx, 'get', 'Disk error');
  assert.deepEqual(page.ctx.logs, ['Settings read failed: Disk error'], 'a later failed read with no view open is logged');
}

{
  const page = residentPage();
  complete(page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS) });
  request(page.ctx, 'set', { key: 'short_delay', value: true });
  assert.equal(page.win.mzdTweaks.short_delay, false, 'the globals wait until the service has saved the change');
  assert.equal(page.ctx.requests.length, 1);
  assert.deepEqual(page.ctx.requests[0].args, { key: 'short_delay', value: true });

  // A second change while saving waits for its own confirmation.
  request(page.ctx, 'set', { key: 'list_loop', value: true });
  assert.equal(page.win.mzdTweaks.list_loop, false);
  complete(page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { short_delay: true }) });
  assert.equal(page.win.mzdTweaks.short_delay, true, 'a confirmed save reaches the globals');
  assert.equal(page.win.mzdTweaks.list_loop, false, 'a queued value is not applied before it is saved');
  complete(page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { short_delay: true, list_loop: true }) });
  assert.equal(page.win.mzdTweaks.list_loop, true);
  assert.equal(lastResponse(page.source).saving, false);
}

{
  // Confirming a changed audio_order or audio_order_custom calls mzdTweaksResortEntertainment;
  // the service confirms the full settings on every read and save, so unchanged ones do not.
  const page = residentPage();
  let resortCount = 0;
  page.win.mzdTweaksResortEntertainment = () => { resortCount += 1; };
  complete(page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS) });
  assert.equal(resortCount, 0, 'no resort when the initial get confirms the defaults');

  request(page.ctx, 'set', { key: 'audio_order_custom', value: true });
  complete(page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { audio_order_custom: true }) });
  assert.equal(page.win.mzdTweaks.audio_order_custom, true);
  assert.equal(resortCount, 1, 'resort is called after audio_order_custom save');

  request(page.ctx, 'set', { key: 'audio_order', value: { audio_fm_radio: 0, audio_am_radio: 1 } });
  complete(page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { audio_order_custom: true, 'audio_order.audio_fm_radio': 0, 'audio_order.audio_am_radio': 1 }) });
  assert.equal(page.win.mzdTweaks.audio_order.audio_fm_radio, 0);
  assert.equal(resortCount, 2, 'resort is called after audio_order reorder save');

  request(page.ctx, 'set', { key: 'list_loop', value: true });
  complete(page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { audio_order_custom: true, list_loop: true, 'audio_order.audio_fm_radio': 0, 'audio_order.audio_am_radio': 1 }) });
  assert.equal(page.win.mzdTweaks.list_loop, true);
  assert.equal(resortCount, 2, 'saving an unrelated setting does not resort');
}

{
  // The first confirmation applies a saved audio order that differs from the booted defaults.
  const page = residentPage();
  let resortCount = 0;
  page.win.mzdTweaksResortEntertainment = () => { resortCount += 1; };
  complete(page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS, { audio_order_custom: true, 'audio_order.audio_dab': 0 }) });
  assert.equal(resortCount, 1, 'resort is called when the initial get brings a saved order');
}

{
  // applyGlobals applies the theme and the main menu order only when their values change.
  let themeCalls = 0;
  const body = { _cn: '', get className() { return this._cn; }, set className(v) { themeCalls += 1; this._cn = v; } };
  const page = residentPage(Object.assign({}, DEFAULTS), { body, createElement: () => ({ setAttribute() {}, getAttribute() { return null; } }) });
  const settings = changes => ({ settings: Object.assign({}, DEFAULTS, changes) });
  const custom = { main_menu_order_custom: true, main_menu_order: { main_menu_app: 1, main_menu_ent: 0, main_menu_com: 2, main_menu_nav: 3, main_menu_set: 4 } };
  complete(page.ctx, 'get', null, settings(custom));
  assert(/mzd-main-menu-custom/.test(body.className), 'custom order marks the body');
  assert(/mzd-coins-glow/.test(body.className), 'the theme classes stay');
  const writes = themeCalls;
  // The same confirmation again, as when the MZD Tweaks menu is reopened: no class rewrite.
  request(page.ctx, 'get');
  complete(page.ctx, 'get', null, settings(custom));
  request(page.ctx, 'get');
  complete(page.ctx, 'get', null, settings(custom));
  assert.equal(themeCalls, writes, 'identical confirmations do not rewrite body.className');
  request(page.ctx, 'set', { key: 'list_loop', value: true });
  complete(page.ctx, 'set', null, settings(Object.assign({ list_loop: true }, custom)));
  assert.equal(themeCalls, writes, 'an unrelated setting does not rewrite body.className');
  request(page.ctx, 'set', { key: 'theme', value: 'blue' });
  complete(page.ctx, 'set', null, settings(Object.assign({ theme: 'blue' }, custom)));
  assert(/mzd-theme-blue/.test(body.className) && /mzd-main-menu-custom/.test(body.className), 'a theme change still applies and keeps the order class');
  assert(themeCalls > writes, 'and rewrites body.className');

  // Preview service or view can pre-mutate window.mzdTweaks.theme before onConfirmed runs; switching or restoring must still apply.
  page.win.mzdTweaks.theme = 'green';
  request(page.ctx, 'set', { key: 'theme', value: 'green' });
  complete(page.ctx, 'set', null, settings(Object.assign({ theme: 'green' }, custom)));
  assert(/mzd-theme-green/.test(body.className), 'switching theme applies even when window.mzdTweaks.theme was pre-mutated');

  page.win.mzdTweaks.theme = 'red';
  request(page.ctx, 'set', { key: 'theme', value: 'red' });
  complete(page.ctx, 'set', null, settings(Object.assign({ theme: 'red' }, custom)));
  assert(!/mzd-theme-/.test(body.className), 'restoring stock theme applies even when window.mzdTweaks.theme was pre-mutated');
}

{
  // The same set of classes in a different order is not a change.
  let assigns = 0;
  const body = { _cn: 'mzd-coins-glow mzd-main-menu-custom', get className() { return this._cn; }, set className(v) { assigns += 1; this._cn = v; } };
  const page = residentPage(Object.assign({}, DEFAULTS, { main_menu_order_custom: true }), { body });
  assert.equal(assigns, 0, 'the resident leaves an equal class set in another order alone');
  page.win.mzdTweaksApplyMainMenuOrder();
  assert.equal(assigns, 0, 'also when the order is applied');
}

{
  const page = residentPage();
  complete(page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS) });
  request(page.ctx, 'set', { key: 'main_menu_loop', value: true });
  assert.equal(page.win.mzdTweaks.main_menu_loop, false);
  complete(page.ctx, 'set', 'Disk full');
  assert.equal(page.win.mzdTweaks.main_menu_loop, false, 'a failed save never reaches the globals');
  assert.equal(lastResponse(page.source).state.main_menu_loop, false, 'the view goes back to the saved value at once');
  complete(page.ctx, 'get', 'Module service timed out. Please retry.');
  assert.equal(page.win.mzdTweaks.main_menu_loop, false, 'also when the follow-up read fails');
  assert.equal(lastResponse(page.source).state.main_menu_loop, false);
  assert.deepEqual(page.ctx.notes, [['Failed to save settings', true]]);
  assert.deepEqual(page.ctx.logs, ['Settings save failed: Disk full']);
}

{
  function makeFakeControls() {
    function MainMenuCtrl() {
      this._focus = 0;
      this._highlight = 0;
    }
    MainMenuCtrl.prototype._getFocus = function () { return this._focus; };
    MainMenuCtrl.prototype._setFocus = function (idx) { this._focus = idx; };
    MainMenuCtrl.prototype._setHighlight = function (idx) { this._highlight = idx; };
    MainMenuCtrl.prototype._offsetFocus = function (direction) {
      var dir = (direction === -1 || direction === 'left') ? -1 : (direction === 1 || direction === 'right') ? 1 : 0;
      if (dir === 0) return;
      var current = this._getFocus();
      var next = current + dir;
      if (next < 0) next = 0;
      if (next > 4) next = 4;
      this._setFocus(next);
      this._setHighlight(next);
    };

    function makeFakeDomItem(ref) {
      const classes = new Set();
      return {
        ref: ref,
        domElt: {
          classList: {
            add: (c) => classes.add(c),
            remove: (c) => classes.delete(c),
            contains: (c) => classes.has(c)
          }
        }
      };
    }

    function List2Ctrl() {
      this.focussedIndex = 0;
      this._lastItemWithFocus = 0;
      this.dataList = { itemCount: 5, items: [{ disabled: false }, { disabled: false }, { disabled: false }, { disabled: false }, { disabled: false }] };
      this.beeps = [];
      this.init();
      this._rebuildItems();
    }
    List2Ctrl.prototype.defaultProperties = {
      autoscrollTier1Timeout: 1500,
      autoscrollTier2Timeout: 5000,
      autoscrollTier1Interval: 500,
      autoscrollTier2Interval: 1000
    };
    List2Ctrl.prototype.init = function () {
      this.properties = Object.assign({}, List2Ctrl.prototype.defaultProperties);
    };
    List2Ctrl.prototype._rebuildItems = function () {
      const count = this.dataList ? this.dataList.itemCount : 0;
      this.items = [];
      for (let i = 0; i < count; i++) {
        const item = makeFakeDomItem(i);
        if (i === this.focussedIndex) {
          item.domElt.classList.add('focus');
        }
        this.items.push(item);
      }
    };
    List2Ctrl.prototype._getFocussedIndex = function () {
      return this.focussedIndex;
    };
    // Like OEM: focus and scroll changes are ignored while list data is loading.
    List2Ctrl.prototype._loadingLocked = function () {
      return this._inLoading === true && !this.properties.scrollingDuringLoading;
    };
    List2Ctrl.prototype._showFocus = function (idx, allowOffscreen) {
      if (this._loadingLocked()) return;
      this._manageFocus(idx);
    };
    List2Ctrl.prototype._manageFocus = function (idx) {
      this.focussedIndex = idx;
      this._lastItemWithFocus = idx;
      if (this.items) {
        for (let i = 0; i < this.items.length; i++) {
          if (this.items[i].ref === idx) {
            this.items[i].domElt.classList.add('focus');
          } else {
            this.items[i].domElt.classList.remove('focus');
          }
        }
      }
    };
    List2Ctrl.prototype._beep = function (pressType, eventCause) { this.beeps.push([pressType, eventCause]); };
    List2Ctrl.prototype._handleMCCW = function () {
      if (this.focussedIndex >= 0 && this.dataList && this.dataList.items) {
        let next = this.focussedIndex + 1;
        while (next < this.dataList.itemCount && this.dataList.items[next] && this.dataList.items[next].disabled) {
          next++;
        }
        if (next < this.dataList.itemCount && !this.dataList.items[next].disabled) {
          this._manageFocus(next);
        }
      }
      return 'consumed';
    };
    List2Ctrl.prototype._handleMCCCW = function () {
      if (this.focussedIndex > 0 && this.dataList && this.dataList.items) {
        let prev = this.focussedIndex - 1;
        while (prev >= 0 && this.dataList.items[prev] && this.dataList.items[prev].disabled) {
          prev--;
        }
        if (prev >= 0 && !this.dataList.items[prev].disabled) {
          this._manageFocus(prev);
        }
      }
      return 'consumed';
    };
    List2Ctrl.prototype._handleMCDown = function () {
      return this._handleMCCW();
    };
    List2Ctrl.prototype._handleMCUp = function () {
      return this._handleMCCCW();
    };
    List2Ctrl.prototype._getListPosition = function () {
      const vis = (this.properties && typeof this.properties.visibleItems === 'number') ? this.properties.visibleItems : 5;
      if (this.dataList.itemCount <= vis) return 'onepage';
      if (this.focussedIndex === 0) return 'top';
      if (this.focussedIndex === this.dataList.itemCount - 1) return 'bottom';
      return 'middle';
    };
    List2Ctrl.prototype._scrollTo = function (pos) {
      if (this._loadingLocked()) return;
      const vis = typeof this.properties.visibleItems === 'number' ? this.properties.visibleItems : 6;
      const top = Math.max(0, Math.min(pos, this.dataList.itemCount - vis));
      this._scrollPos = top;
      this._topItem = top;
    };
    List2Ctrl.prototype._scrollDownPage = function () {
      var pos = this._getListPosition();
      if (pos === 'onepage' || pos === 'bottom') return 'atLimit';
      var next = Math.min(this.focussedIndex + 4, this.dataList.itemCount - 1);
      while (next > this.focussedIndex && this.dataList.items[next] && this.dataList.items[next].disabled) {
        next--;
      }
      if (next === this.focussedIndex) return 'atLimit';
      this._manageFocus(next);
      return 'paged';
    };
    List2Ctrl.prototype._scrollUpPage = function () {
      var pos = this._getListPosition();
      if (pos === 'onepage' || pos === 'top') return 'atLimit';
      var prev = Math.max(this.focussedIndex - 4, 0);
      while (prev < this.focussedIndex && this.dataList.items[prev] && this.dataList.items[prev].disabled) {
        prev++;
      }
      if (prev === this.focussedIndex) return 'atLimit';
      this._manageFocus(prev);
      return 'paged';
    };
    List2Ctrl.prototype.handleControllerEvent = function (eventID) {
      if (eventID === 'downStart') {
        return this._handleMCDown();
      } else if (eventID === 'upStart') {
        return this._handleMCUp();
      } else if (eventID === 'cw') {
        return this._handleMCCW();
      } else if (eventID === 'ccw') {
        return this._handleMCCCW();
      }
      return 'consumed';
    };

    return { MainMenuCtrl, List2Ctrl };
  }

  // 1. With hooks installed and settings disabled: stock behavior preserved
  const controls1 = makeFakeControls();
  const win1 = {
    MainMenuCtrl: controls1.MainMenuCtrl,
    List2Ctrl: controls1.List2Ctrl,
    setTimeout: (fn) => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {}
  };
  vm.runInNewContext(settingsHostSource, { window: win1 });
  win1.MzdGuiResidents = { register: () => {}, log: () => {} };
  const doc1 = { head: { appendChild: () => {} }, documentElement: {} };
  vm.runInNewContext(residentSource, { window: win1, document: doc1 });

  // MainMenuCtrl when main_menu_loop is false
  const menuCtrl1 = new controls1.MainMenuCtrl();
  menuCtrl1._setFocus(4);
  menuCtrl1._offsetFocus(1);
  assert.equal(menuCtrl1._getFocus(), 4, 'without loop, focus stays at 4 when moving right');
  menuCtrl1._setFocus(0);
  menuCtrl1._offsetFocus(-1);
  assert.equal(menuCtrl1._getFocus(), 0, 'without loop, focus stays at 0 when moving left');

  // List2Ctrl when list_loop is false, list_beep is true, short_delay is false
  const listCtrl1 = new controls1.List2Ctrl();
  listCtrl1.focussedIndex = 4;
  listCtrl1._handleMCCW();
  assert.equal(listCtrl1.focussedIndex, 4, 'without list loop, focus stays at end when moving forward');
  listCtrl1.focussedIndex = 0;
  listCtrl1._handleMCCCW();
  assert.equal(listCtrl1.focussedIndex, 0, 'without list loop, focus stays at start when moving backward');

  listCtrl1._beep('Long', 'Multicontroller');
  assert.deepEqual(listCtrl1.beeps, [['Long', 'Multicontroller']], 'beep sounds when list_beep is default true');
  listCtrl1.focussedIndex = 4;
  assert.equal(listCtrl1._scrollDownPage(), 'atLimit', 'without list loop, page down stops at limit');
  assert.equal(listCtrl1.focussedIndex, 4);
  listCtrl1.focussedIndex = 0;
  assert.equal(listCtrl1._scrollUpPage(), 'atLimit', 'without list loop, page up stops at limit');
  assert.equal(listCtrl1.focussedIndex, 0);

  assert.equal(listCtrl1.properties.autoscrollTier1Timeout, 1500, 'stock autoscrollTier1Timeout is 1500');
  assert.equal(listCtrl1.properties.autoscrollTier2Timeout, 5000, 'stock autoscrollTier2Timeout is 5000');
  assert.equal(listCtrl1.properties.autoscrollTier1Interval, 500, 'stock autoscrollTier1Interval is 500');
  assert.equal(listCtrl1.properties.autoscrollTier2Interval, 1000, 'stock autoscrollTier2Interval is 1000');

  // 2. Enable features dynamically
  win1.mzdTweaks.main_menu_loop = true;
  win1.mzdTweaks.list_loop = true;
  win1.mzdTweaks.list_beep = false;
  win1.mzdTweaks.short_delay = true;

  // Main menu loop active
  menuCtrl1._setFocus(4);
  menuCtrl1._offsetFocus(1);
  assert.equal(menuCtrl1._getFocus(), 0, 'with main_menu_loop, focus wraps from 4 to 0');
  menuCtrl1._offsetFocus(-1);
  assert.equal(menuCtrl1._getFocus(), 4, 'with main_menu_loop, focus wraps from 0 to 4');
  menuCtrl1._offsetFocus('right');
  assert.equal(menuCtrl1._getFocus(), 0, 'with main_menu_loop, string "right" wraps from 4 to 0');
  menuCtrl1._offsetFocus('left');
  assert.equal(menuCtrl1._getFocus(), 4, 'with main_menu_loop, string "left" wraps from 0 to 4');
  menuCtrl1._setFocus(2);
  menuCtrl1._offsetFocus(0);
  assert.equal(menuCtrl1._getFocus(), 2, 'unexpected direction 0 delegates to original without moving focus');
  menuCtrl1._offsetFocus(undefined);
  assert.equal(menuCtrl1._getFocus(), 2, 'unexpected undefined direction delegates to original without moving focus');
  menuCtrl1._setFocus(-1);
  menuCtrl1._offsetFocus(-1);
  assert.equal(menuCtrl1._getFocus(), 0, 'unfocused -1 delegates to original without wrapping to 4');
  menuCtrl1._setFocus(0);

  // List loop active
  listCtrl1.focussedIndex = 4;
  listCtrl1._handleMCCW();
  assert.equal(listCtrl1.focussedIndex, 0, 'with list_loop, rotary CW wraps from bottom to top');
  listCtrl1.focussedIndex = 0;
  listCtrl1._handleMCCCW();
  assert.equal(listCtrl1.focussedIndex, 4, 'with list_loop, rotary CCW wraps from top to bottom');
  listCtrl1.focussedIndex = 4;
  listCtrl1._handleMCDown();
  assert.equal(listCtrl1.focussedIndex, 0, 'with list_loop, tilt down wraps from bottom to top');
  listCtrl1.focussedIndex = 0;
  listCtrl1._handleMCUp();
  assert.equal(listCtrl1.focussedIndex, 4, 'with list_loop, tilt up wraps from top to bottom');

  // List loop does not wrap backwards or forwards when unfocused
  listCtrl1.focussedIndex = -1;
  listCtrl1._handleMCCCW();
  assert.equal(listCtrl1.focussedIndex, -1, 'backward rotation when no item is focused does not wrap to the end');
  listCtrl1._handleMCUp();
  assert.equal(listCtrl1.focussedIndex, -1, 'tilt up when no item is focused does not wrap to the end');
  listCtrl1._handleMCCW();
  assert.equal(listCtrl1.focussedIndex, -1, 'forward rotation when no item is focused does not wrap');
  listCtrl1._handleMCDown();
  assert.equal(listCtrl1.focussedIndex, -1, 'tilt down when no item is focused does not wrap');

  // Tilt-and-hold autoscroll (like MainMenuCtrl) loops continuously without stopping
  listCtrl1.focussedIndex = 4;
  listCtrl1.handleControllerEvent('downStart');
  assert.equal(listCtrl1.focussedIndex, 0, 'downStart on last item loops to 0');
  assert.equal(listCtrl1._scrollPos, 0, 'short list keeps scroll at 0');
  assert.equal(listCtrl1._topItem, 0, 'short list keeps _topItem at 0');
  listCtrl1._handleMCDown();
  assert.equal(listCtrl1.focussedIndex, 1, 'autoscroll step continues to 1 without stopping');
  listCtrl1.handleControllerEvent('down');
  assert.equal(listCtrl1._tiltHoldTimeoutId, null, 'releasing down clears timeout');
  assert.equal(listCtrl1._tiltHoldIntervalId, null, 'releasing down clears interval');

  listCtrl1.focussedIndex = 0;
  listCtrl1.handleControllerEvent('upStart');
  assert.equal(listCtrl1.focussedIndex, 4, 'upStart on first item loops to 4');
  assert.equal(listCtrl1._scrollPos, 0, 'short list keeps scroll at 0 when looping up');
  assert.equal(listCtrl1._topItem, 0, 'short list keeps _topItem at 0 when looping up');
  listCtrl1._handleMCUp();
  assert.equal(listCtrl1.focussedIndex, 3, 'autoscroll step continues to 3 without stopping');
  listCtrl1.handleControllerEvent('up');
  assert.equal(listCtrl1._tiltHoldTimeoutId, null, 'releasing up clears timeout');
  assert.equal(listCtrl1._tiltHoldIntervalId, null, 'releasing up clears interval');

  // Test continuous autoscroll timer and interval execution across multiple full loops
  let timeoutFn = null;
  let intervalFn = null;
  win1.setTimeout = (fn) => { timeoutFn = fn; return 101; };
  win1.setInterval = (fn) => { intervalFn = fn; return 202; };
  listCtrl1.focussedIndex = 3;
  listCtrl1.handleControllerEvent('downStart');
  assert.equal(listCtrl1.focussedIndex, 4, 'downStart moves from 3 to 4');
  assert.equal(listCtrl1._tiltHoldTimeoutId, 101, 'timeout is scheduled');
  assert.equal(typeof timeoutFn, 'function');
  timeoutFn(); // timeout triggers autoscroll step
  assert.equal(listCtrl1.focussedIndex, 0, 'timeout step wraps from 4 to 0');
  assert.equal(listCtrl1._tiltHoldIntervalId, 202, 'interval is scheduled');
  assert.equal(typeof intervalFn, 'function');
  intervalFn(); // tick 1
  assert.equal(listCtrl1.focussedIndex, 1, 'interval step continues to 1');
  intervalFn(); // tick 2
  assert.equal(listCtrl1.focussedIndex, 2, 'interval step continues to 2');
  intervalFn(); // tick 3
  assert.equal(listCtrl1.focussedIndex, 3, 'interval step continues to 3');
  intervalFn(); // tick 4
  assert.equal(listCtrl1.focussedIndex, 4, 'interval step continues to 4');
  intervalFn(); // tick 5: loops again without stopping!
  assert.equal(listCtrl1.focussedIndex, 0, 'interval step loops again to 0');
  assert.equal(listCtrl1._scrollPos, 0, 'short list keeps scroll at 0 across multiple loops');
  assert.equal(listCtrl1._topItem, 0, 'short list keeps _topItem at 0 across multiple loops');
  listCtrl1.handleControllerEvent('down'); // user releases down
  assert.equal(listCtrl1._tiltHoldTimeoutId, null, 'releasing down clears timeout');
  assert.equal(listCtrl1._tiltHoldIntervalId, null, 'releasing down clears interval');

  // Multi-page list wraps page scrolling
  const multiPageList = new controls1.List2Ctrl();
  multiPageList.dataList = {
    itemCount: 10,
    items: Array.from({ length: 10 }, () => ({ disabled: false }))
  };
  multiPageList.properties.visibleItems = 5;
  multiPageList._rebuildItems();
  multiPageList._manageFocus(9);
  assert.equal(multiPageList._scrollDownPage(), 'paged', 'multi-page scroll down wraps to top page');
  assert.equal(multiPageList.focussedIndex, 0, 'focus placed on first item after wrap');
  assert.equal(multiPageList._scrollPos, 0, 'scrolled to top');

  multiPageList._manageFocus(0);
  assert.equal(multiPageList._scrollUpPage(), 'paged', 'multi-page scroll up wraps to bottom page');
  assert.equal(multiPageList.focussedIndex, 9, 'focus placed on last item after wrap');
  assert.equal(multiPageList._scrollPos, 5, 'scrolled to bottom');

  // AA Settings simulation: 17 items, item 16 (reboot) is disabled
  const aaList = new controls1.List2Ctrl();
  aaList.dataList = {
    itemCount: 17,
    items: Array.from({ length: 17 }, (_, i) => ({ disabled: i === 16 }))
  };
  aaList.properties.visibleItems = 6;
  aaList._rebuildItems();
  aaList._manageFocus(15); // focused at last enabled item

  function getFocusRef(ctrl) {
    let ref = -1;
    let count = 0;
    for (const it of ctrl.items) {
      if (it.domElt.classList.contains('focus')) {
        ref = it.ref;
        count++;
      }
    }
    return { ref, count };
  }

  assert.deepEqual(getFocusRef(aaList), { ref: 15, count: 1 }, 'initially focus is on item 15 with highlight');

  // 1. Rotary CW from 15 loops forward to 0 (skipping disabled reboot item 16)
  aaList._handleMCCW();
  assert.equal(aaList.focussedIndex, 0, 'CW on last enabled item wraps to 0');
  assert.deepEqual(getFocusRef(aaList), { ref: 0, count: 1 }, 'DOM focus highlight preserved on item 0');
  assert.equal(aaList._scrollPos, 0, 'scrollPos reset to top');
  aaList._handleMCCW();
  assert.equal(aaList.focussedIndex, 1, 'very next CW after forward wrap advances to 1 on first click without stall');
  assert.deepEqual(getFocusRef(aaList), { ref: 1, count: 1 }, 'DOM focus highlight on item 1');

  // 2. Rotary CCW from 0 loops backward to 15 (skipping disabled reboot item 16)
  aaList._manageFocus(0);
  aaList._handleMCCCW();
  assert.equal(aaList.focussedIndex, 15, 'CCW on 0 wraps to 15');
  assert.deepEqual(getFocusRef(aaList), { ref: 15, count: 1 }, 'DOM focus highlight preserved on item 15');
  assert.equal(aaList._scrollPos, 11, 'backward wrap scrolls to the OEM bottom position (17 - 6)');
  assert.equal(aaList._topItem, 11, '_topItem follows the clamped scroll position');
  aaList._handleMCCCW();
  assert.equal(aaList.focussedIndex, 14, 'very next CCW after backward wrap advances to 14 on first click without stall');
  assert.deepEqual(getFocusRef(aaList), { ref: 14, count: 1 }, 'DOM focus highlight on item 14');

  // 3. Tilt Down from 15 loops forward to 0
  aaList._manageFocus(15);
  aaList._handleMCDown();
  assert.equal(aaList.focussedIndex, 0, 'tilt down wraps to 0');
  assert.deepEqual(getFocusRef(aaList), { ref: 0, count: 1 }, 'highlight preserved on 0');
  aaList._handleMCDown();
  assert.equal(aaList.focussedIndex, 1, 'tilt down on 0 advances to 1 on first click without stall');

  // 4. Tilt Up from 0 loops backward to 15
  aaList._manageFocus(0);
  aaList._handleMCUp();
  assert.equal(aaList.focussedIndex, 15, 'tilt up wraps to 15');
  assert.deepEqual(getFocusRef(aaList), { ref: 15, count: 1 }, 'highlight preserved on 15');
  aaList._handleMCUp();
  assert.equal(aaList.focussedIndex, 14, 'tilt up on 15 advances to 14 on first click without stall');

  // 5. Continuous autoscroll (downStart and upStart) across disabled boundary
  aaList._manageFocus(15);
  aaList.handleControllerEvent('downStart');
  assert.equal(aaList.focussedIndex, 0, 'downStart on 15 wraps to 0');
  assert.deepEqual(getFocusRef(aaList), { ref: 0, count: 1 }, 'highlight on 0 after downStart');
  aaList.handleControllerEvent('down');
  aaList.handleControllerEvent('downStart');
  assert.equal(aaList.focussedIndex, 1, 'downStart on 0 advances to 1 on first click without stall');
  aaList.handleControllerEvent('down');

  aaList._manageFocus(0);
  aaList.handleControllerEvent('upStart');
  assert.equal(aaList.focussedIndex, 15, 'upStart on 0 wraps to 15');
  assert.deepEqual(getFocusRef(aaList), { ref: 15, count: 1 }, 'highlight on 15 after upStart');
  aaList.handleControllerEvent('up');
  aaList.handleControllerEvent('upStart');
  assert.equal(aaList.focussedIndex, 14, 'upStart on 15 advances to 14 on first click without stall');
  aaList.handleControllerEvent('up');

  // 6. Page down and page up across disabled boundary
  aaList._manageFocus(15);
  aaList._scrollPos = 11;
  assert.equal(aaList._scrollDownPage(), 'paged', 'page down wraps to 0');
  assert.equal(aaList.focussedIndex, 0, 'page down placed focus on 0');
  assert.deepEqual(getFocusRef(aaList), { ref: 0, count: 1 }, 'highlight preserved on 0 after page down');

  assert.equal(aaList._scrollUpPage(), 'paged', 'page up wraps to 15');
  assert.equal(aaList.focussedIndex, 15, 'page up placed focus on 15');
  assert.deepEqual(getFocusRef(aaList), { ref: 15, count: 1 }, 'highlight preserved on 15 after page up');
  assert.equal(aaList._scrollPos, 11, 'page up aligned scrollPos to 11');

  // 6b. No wrap while OEM waits for list data: the list would move only half way
  aaList._manageFocus(15);
  aaList._scrollTo(11);
  aaList._inLoading = true;
  aaList._handleMCCW();
  assert.equal(aaList.focussedIndex, 15, 'CW at the end does not wrap while the list is loading');
  assert.equal(aaList._topItem, 11, 'loading list keeps its scroll position on CW');
  aaList._manageFocus(0);
  aaList._handleMCCCW();
  assert.equal(aaList.focussedIndex, 0, 'CCW at the start does not wrap while the list is loading');
  assert.equal(aaList._topItem, 11, 'loading list keeps its scroll position on CCW');
  aaList.properties.scrollingDuringLoading = true;
  aaList._handleMCCCW();
  assert.equal(aaList.focussedIndex, 15, 'a list that scrolls during loading still wraps');
  aaList.properties.scrollingDuringLoading = false;
  aaList._inLoading = false;

  // 6c. No wrap in list reorder or letter index mode
  aaList._manageFocus(15);
  aaList._inListReorder = true;
  aaList._handleMCCW();
  assert.equal(aaList.focussedIndex, 15, 'CW does not wrap in list reorder mode');
  aaList._inListReorder = false;
  aaList._inLetterIndexMulticontroller = true;
  aaList._handleMCCW();
  assert.equal(aaList.focussedIndex, 15, 'CW does not wrap in letter index mode');
  aaList._inLetterIndexMulticontroller = false;

  // 7. Middle disabled row (Audio Custom Order simulation: 21 items, item 1 disabled)
  const audioList = new controls1.List2Ctrl();
  audioList.dataList = {
    itemCount: 21,
    items: Array.from({ length: 21 }, (_, i) => ({ disabled: i === 1 }))
  };
  audioList.properties.visibleItems = 5;
  audioList._rebuildItems();
  audioList._manageFocus(0);

  audioList._handleMCCW();
  assert.equal(audioList.focussedIndex, 2, 'CW skips disabled item 1 to item 2');
  assert.deepEqual(getFocusRef(audioList), { ref: 2, count: 1 }, 'highlight on 2');

  audioList._handleMCCCW();
  assert.equal(audioList.focussedIndex, 0, 'CCW skips disabled item 1 back to item 0');
  assert.deepEqual(getFocusRef(audioList), { ref: 0, count: 1 }, 'highlight on 0');

  audioList._handleMCCCW();
  assert.equal(audioList.focussedIndex, 20, 'CCW on 0 wraps to 20');
  assert.deepEqual(getFocusRef(audioList), { ref: 20, count: 1 }, 'highlight on 20');

  audioList._handleMCCW();
  assert.equal(audioList.focussedIndex, 0, 'CW on 20 wraps to 0');
  assert.deepEqual(getFocusRef(audioList), { ref: 0, count: 1 }, 'highlight on 0');

  // List beep muted
  listCtrl1.beeps = [];
  listCtrl1._beep('Long', 'Multicontroller');
  assert.deepEqual(listCtrl1.beeps, [], 'beep is muted when list_beep is false');
  listCtrl1._beep('Short', 'Multicontroller');
  assert.deepEqual(listCtrl1.beeps, [['Short', 'Multicontroller']], 'only long multicontroller beep is muted');

  // Shorter delay active
  assert.equal(listCtrl1.properties.autoscrollTier1Timeout, 500, 'short_delay sets autoscrollTier1Timeout to 500');
  assert.equal(listCtrl1.properties.autoscrollTier2Timeout, 1500, 'short_delay sets autoscrollTier2Timeout to 1500');
  assert.equal(listCtrl1.properties.autoscrollTier1Interval, 300, 'short_delay sets autoscrollTier1Interval to 300');
  assert.equal(listCtrl1.properties.autoscrollTier2Interval, 500, 'short_delay sets autoscrollTier2Interval to 500');
  assert.equal(controls1.List2Ctrl.prototype.defaultProperties.autoscrollTier1Timeout, 500, 'short_delay sets autoscrollTier1Timeout on defaultProperties');
}

{
  // Main menu order: the boot poll (every 100 ms for up to 30 s) must not rebuild an
  // already arranged main menu. Re-appending coins cancels their CSS transitions and
  // forces a layout, which made left/right on the main menu choppy after boot.
  function fakeNode(className) {
    return {
      className: className,
      listeners: [],
      addEventListener(type, fn) { this.listeners.push(fn); },
      removeEventListener(type, fn) { const i = this.listeners.indexOf(fn); if (i >= 0) { this.listeners.splice(i, 1); } }
    };
  }

  function mainMenuPage(createBeforeHook, settings) {
    const counts = { appends: 0, hitAreas: 0, highlights: 0 };
    const template = {};
    const pending = []; // boot retries scheduled with setTimeout
    const logs = [];
    function MainMenuCtrl() {
      this._coins = ['App', 'Ent', 'Com', 'Nav', 'Set'].map(key => ({ key: key }));
      this._focus = 0;
      this._fullyHighlightedIndex = null;
      this.divElt = {
        children: [],
        appendChild(node) {
          counts.appends++;
          const i = this.children.indexOf(node);
          if (i >= 0) { this.children.splice(i, 1); }
          this.children.push(node);
          return node;
        }
      };
      this.createStructure();
    }
    // Like the OEM createStructure: coins for the current _coins order, appended in z-order 1, 2, 3, 4, 0.
    MainMenuCtrl.prototype.createStructure = function () {
      const self = this;
      this._coins.forEach((coin, i) => {
        coin.div = fakeNode('MainMenuCtrl' + coin.key + 'Div');
        coin.highlight = fakeNode('MainMenuCtrl' + coin.key + 'Highlight');
        coin.setHighlightEndBinder = self._setHighlightEnd.bind(self, i);
        coin.div.addEventListener('OTransitionEnd', coin.setHighlightEndBinder);
      });
      [1, 2, 3].forEach(i => this.divElt.appendChild(this._coins[i].highlight));
      [1, 2, 3].forEach(i => this.divElt.appendChild(this._coins[i].div));
      [4, 0].forEach(i => { this.divElt.appendChild(this._coins[i].highlight); this.divElt.appendChild(this._coins[i].div); });
      this._iconNameDiv = fakeNode('MainMenuCtrlIconName');
      this.divElt.appendChild(this._iconNameDiv);
      this._coins.forEach(coin => this._computeHitAreas(coin));
    };
    MainMenuCtrl.prototype._computeHitAreas = function () { counts.hitAreas++; };
    MainMenuCtrl.prototype._setHighlightEnd = function () {};
    MainMenuCtrl.prototype._getFocus = function () { return this._focus; };
    MainMenuCtrl.prototype._setFocus = function (index) { this._focus = index; };
    MainMenuCtrl.prototype._setHighlight = function (index) {
      counts.highlights++;
      this._coins.forEach((coin, i) => {
        coin.div.className = coin.div.className.replace(/\s*MainMenuCtrlCoinFocus/g, '') + (i === index ? ' MainMenuCtrlCoinFocus' : '');
      });
    };

    const early = createBeforeHook ? new MainMenuCtrl() : null;
    if (early) {
      // The menu already exists when the resident loads; count only what the resident does to it.
      template.mainMenuCtrl = early;
      counts.appends = 0; counts.hitAreas = 0; counts.highlights = 0;
    }
    const win = {
      MainMenuCtrl: MainMenuCtrl,
      framework: { getAppInstance: id => (id === 'system' ? { _currentContextTemplate: template } : null) },
      // No instantiateControl, so the boot retries run until their budget is used up.
      setTimeout(fn, delay) { pending.push({ fn: fn, delay: delay }); return pending.length; },
      clearTimeout() {},
      mzdTweaks: Object.assign({}, DEFAULTS, { main_menu_order: Object.assign({}, DEFAULT_MAIN_MENU_ORDER) }, settings)
    };
    vm.runInNewContext(settingsHostSource, { window: win });
    win.MzdGuiResidents = { register() {}, log(id, message) { logs.push(message); } };
    const doc = { head: { appendChild() {} }, documentElement: {}, body: { className: '' }, createElement: () => ({}) };
    win.document = doc;
    vm.runInNewContext(residentSource, { window: win, document: doc });
    const ctrl = early || new MainMenuCtrl();
    template.mainMenuCtrl = ctrl;
    const afterLoad = Object.assign({}, counts);
    // Runs the next scheduled boot retry, up to the given number of times.
    function tick(times) {
      for (let n = 0; n < times && pending.length; n++) {
        pending.shift().fn();
      }
    }
    function reset() { counts.appends = 0; counts.hitAreas = 0; counts.highlights = 0; }
    return { win, doc, ctrl, counts, afterLoad, tick, reset, pending, logs };
  }

  const keys = ctrl => ctrl._coins.map(coin => coin.key).join(',');
  const domKeys = ctrl => ctrl.divElt.children.filter(n => /Div/.test(n.className)).map(n => n.className.match(/MainMenuCtrl(\w{3})Div/)[1]).join(',');

  // Control created after the hooks: createStructure already arranged it, the poll does nothing.
  {
    const page = mainMenuPage(false);
    page.reset();
    assert.equal(page.pending.length, 1, 'one boot retry is scheduled while hooks are missing');
    page.tick(100);
    assert.equal(page.pending.length, 0, 'the retries stop when their budget is used up');
    assert.deepEqual(page.counts, { appends: 0, hitAreas: 0, highlights: 0 }, 'default order: every boot retry leaves the main menu alone');
    assert.equal(keys(page.ctrl), 'App,Ent,Com,Nav,Set');
    assert(/\bmzd-coin mzd-coin-1\b/.test(page.ctrl._coins[0].div.className), 'slot classes are set by createStructure');

    // A custom order saved later rebuilds once, keeps the focused slot, then stays quiet.
    page.ctrl._setFocus(2);
    page.ctrl._setHighlight(2);
    page.reset();
    page.win.mzdTweaks.main_menu_order = { main_menu_set: 0, main_menu_app: 1, main_menu_ent: 2, main_menu_com: 3, main_menu_nav: 4 };
    page.win.mzdTweaks.main_menu_order_custom = true;
    page.win.mzdTweaksApplyMainMenuOrder();
    assert.equal(keys(page.ctrl), 'Set,App,Ent,Com,Nav', 'custom order is applied live');
    assert.equal(domKeys(page.ctrl), 'App,Ent,Com,Nav,Set', 'DOM follows slot z-order 1, 2, 3, 4, 0, so slot 1 (Set) is on top');
    assert.equal(page.counts.appends, 11, 'one rebuild: 5 coins, 5 highlights and the name');
    assert.equal(page.counts.hitAreas, 5, 'hit areas are computed once per coin');
    assert.equal(page.counts.highlights, 1, 'the highlight is restored once');
    assert.equal(page.ctrl._getFocus(), 2, 'focus stays on the same slot');
    assert(/mzd-main-menu-custom/.test(page.doc.body.className), 'body marks the custom order');
    page.ctrl._coins.forEach(coin => assert.equal(coin.div.listeners.length, 1, 'one OTransitionEnd listener per coin'));
    page.reset();
    page.tick(300);
    page.win.mzdTweaksApplyMainMenuOrder();
    assert.deepEqual(page.counts, { appends: 0, hitAreas: 0, highlights: 0 }, 'custom order: poll ticks and repeated applies do nothing');

    // Turning the custom order off restores the factory order once.
    page.win.mzdTweaks.main_menu_order_custom = false;
    page.win.mzdTweaksApplyMainMenuOrder();
    assert.equal(keys(page.ctrl), 'App,Ent,Com,Nav,Set', 'factory order comes back');
    assert.equal(page.counts.appends, 11, 'switching back rebuilds once');
    assert(!/mzd-main-menu-custom/.test(page.doc.body.className), 'body no longer marks the custom order');
    page.reset();
    page.tick(300);
    assert.deepEqual(page.counts, { appends: 0, hitAreas: 0, highlights: 0 }, 'factory order again: the poll is quiet');
  }

  // Control created before the hooks, factory order: hooking moves nothing, it only stamps the slot classes.
  {
    const page = mainMenuPage(true);
    // The 5 hit-area calls are applyTheme's, once, for the body class it adds at load.
    assert.deepEqual(page.afterLoad, { appends: 0, hitAreas: 5, highlights: 0 }, 'factory order: no DOM move or highlight when the hooks install');
    assert(/\bmzd-coin mzd-coin-1\b/.test(page.ctrl._coins[0].div.className), 'slot classes are stamped on the coin');
    assert(/\bmzd-coin-highlight mzd-coin-highlight-5\b/.test(page.ctrl._coins[4].highlight.className), 'and on its highlight');
    page.reset();
    page.tick(300);
    assert.deepEqual(page.counts, { appends: 0, hitAreas: 0, highlights: 0 }, 'poll ticks never touch the main menu');
    assert.equal(keys(page.ctrl), 'App,Ent,Com,Nav,Set');
  }

  // Control created before the hooks, custom order: arranged once when the hooks install, never by the poll.
  {
    const page = mainMenuPage(true, { main_menu_order_custom: true, main_menu_order: { main_menu_set: 0, main_menu_app: 1, main_menu_ent: 2, main_menu_com: 3, main_menu_nav: 4 } });
    assert.equal(keys(page.ctrl), 'Set,App,Ent,Com,Nav', 'the saved order is applied to the built menu');
    assert.equal(page.afterLoad.appends, 11, 'arranged once when the hooks install');
    page.reset();
    page.tick(300);
    assert.deepEqual(page.counts, { appends: 0, hitAreas: 0, highlights: 0 }, 'poll ticks never touch the main menu');
  }

  // Re-entering Home creates a new control: instantiateControl hooks, createStructure arranges it, nothing else runs.
  {
    const page = mainMenuPage(false, { main_menu_order_custom: true, main_menu_order: { main_menu_set: 0, main_menu_app: 1, main_menu_ent: 2, main_menu_com: 3, main_menu_nav: 4 } });
    assert.equal(keys(page.ctrl), 'Set,App,Ent,Com,Nav', 'createStructure applies the saved order');
    page.reset();
    page.win.mzdTweaksApplyMainMenuOrder();
    assert.deepEqual(page.counts, { appends: 0, hitAreas: 0, highlights: 0 }, 'a control arranged by createStructure is left alone');
  }
}

{
  // No boot timer when instantiateControl, systemApp and Common are hooked in the first pass.
  // MainMenuCtrl and List2Ctrl load later and are hooked by the instantiateControl wrapper.
  let timers = 0;
  function SystemApp() {}
  SystemApp.prototype._buildEntertainmentDataList = function () { return { items: [] }; };
  function Common() {}
  Common.prototype.startTimedSbn = function () {};
  const fwControls = makeFakeControls();
  const win = {
    framework: { instantiateControl: () => ({}) },
    systemApp: SystemApp,
    Common: Common,
    setTimeout: () => { timers++; return 1; },
    clearTimeout() {}
  };
  vm.runInNewContext(settingsHostSource, { window: win });
  win.MzdGuiResidents = { register: () => {}, log: () => {} };
  vm.runInNewContext(residentSource, { window: win, document: { head: { appendChild: () => {} }, documentElement: {} } });
  assert.equal(timers, 0, 'no boot timer when nothing is left to wait for');
  assert.equal(SystemApp.prototype._mzdTweaksHooked, true, 'systemApp hooked in the first pass');
  win.MainMenuCtrl = fwControls.MainMenuCtrl;
  win.List2Ctrl = fwControls.List2Ctrl;
  win.framework.instantiateControl(null, null, 'MainMenuCtrl', {});
  win.framework.instantiateControl(null, null, 'List2Ctrl', {});
  assert.equal(fwControls.MainMenuCtrl.prototype._mzdTweaksHooked, true, 'MainMenuCtrl hooked when it is instantiated');
  assert.equal(fwControls.List2Ctrl.prototype._mzdTweaksHooked, true, 'List2Ctrl hooked when it is instantiated');
  assert.equal(timers, 0, 'and still no timer');
}

{
  // Boot retries back off (100 ms, 200 ms ... up to 1 s), stop within the budget and report the hooks that never came.
  const scheduled = [];
  const logged = [];
  const timerWin = { setTimeout: (cb, delay) => { scheduled.push({ cb, delay }); return scheduled.length; } };
  vm.runInNewContext(settingsHostSource, { window: timerWin });
  timerWin.MzdGuiResidents = { register: () => {}, log: (id, message) => logged.push([id, message]) };
  const timerDoc = { head: { appendChild: () => {} }, documentElement: {}, createElement: () => ({}) };
  timerWin.document = timerDoc;
  vm.runInNewContext(residentSource, { window: timerWin, document: timerDoc });

  assert.equal(scheduled.length, 1, 'a retry is scheduled when the hooks are missing');
  assert.equal(scheduled[0].delay, 100, 'the first retry comes after 100 ms');
  const delays = [];
  while (scheduled.length) {
    const next = scheduled.shift();
    delays.push(next.delay);
    assert(delays.length < 40, 'the retries are bounded');
    next.cb();
  }
  const total = delays.reduce((sum, delay) => sum + delay, 0);
  assert.deepEqual(delays.slice(0, 11), [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1000], 'the delay grows by 100 ms, then stays at 1 s');
  assert(delays.slice(9).every(delay => delay === 1000), 'the delay is capped at 1 s: ' + delays.join(', '));
  assert(total <= 15000, 'the retries stay within 15 s: ' + total);
  assert(total > 14000, 'and use the whole budget: ' + total);
  assert(delays.length <= 25, 'far fewer ticks than the former 300: ' + delays.length);
  assert.equal(logged.length, 1, 'one message when giving up: ' + JSON.stringify(logged));
  assert.equal(logged[0][0], 'mzd-tweaks');
  assert(/Hooks not ready after \d+ s: framework\.instantiateControl, systemApp, Common/.test(logged[0][1]), logged[0][1]);
}

{
  // The retries stop as soon as the missing hooks appear.
  const scheduled = [];
  const logged = [];
  function SystemApp() {}
  SystemApp.prototype._buildEntertainmentDataList = function () { return { items: [] }; };
  function Common() {}
  Common.prototype.startTimedSbn = function () {};
  const win = { framework: {}, setTimeout: (cb, delay) => { scheduled.push({ cb, delay }); return 1; } };
  vm.runInNewContext(settingsHostSource, { window: win });
  win.MzdGuiResidents = { register: () => {}, log: (id, message) => logged.push(message) };
  const doc2 = { head: { appendChild: () => {} }, documentElement: {}, createElement: () => ({}) };
  win.document = doc2;
  vm.runInNewContext(residentSource, { window: win, document: doc2 });
  assert.equal(scheduled.length, 1, 'waiting for the framework, systemApp and Common');
  scheduled.shift().cb();
  assert.equal(scheduled.length, 1, 'still waiting');
  win.framework.instantiateControl = () => ({});
  win.systemApp = SystemApp;
  win.Common = Common;
  scheduled.shift().cb();
  assert.equal(scheduled.length, 0, 'no further retry once everything is hooked');
  assert.deepEqual(logged, [], 'and nothing is reported');
}

{
  // framework.instantiateControl hook
  let origInstantiateCalled = false;
  const fwControls = makeFakeControls();
  const fwWin = {
    framework: {
      instantiateControl: () => {
        origInstantiateCalled = true;
        return {};
      }
    },
    setInterval: () => 1,
    clearInterval: () => {}
  };
  vm.runInNewContext(settingsHostSource, { window: fwWin });
  fwWin.MzdGuiResidents = { register: () => {}, log: () => {} };
  const fwDoc = { head: { appendChild: () => {} }, documentElement: {} };
  vm.runInNewContext(residentSource, { window: fwWin, document: fwDoc });

  fwWin.MainMenuCtrl = fwControls.MainMenuCtrl;
  fwWin.List2Ctrl = fwControls.List2Ctrl;
  assert.equal(fwControls.MainMenuCtrl.prototype._mzdTweaksHooked, undefined);
  assert.equal(fwControls.List2Ctrl.prototype._mzdTweaksHooked, undefined);

  fwWin.framework.instantiateControl(null, null, 'MainMenuCtrl', {});
  assert.equal(origInstantiateCalled, true);
  assert.equal(fwControls.MainMenuCtrl.prototype._mzdTweaksHooked, true, 'MainMenuCtrl hooked on instantiateControl');

  fwWin.framework.instantiateControl(null, null, 'List2Ctrl', {});
  assert.equal(fwControls.List2Ctrl.prototype._mzdTweaksHooked, true, 'List2Ctrl hooked on instantiateControl');
}

{
  // proto.defaultProperties defined after hookList2 is bound dynamically by init()
  const controlsLate = makeFakeControls();
  delete controlsLate.List2Ctrl.prototype.defaultProperties;
  const lateWin = {
    List2Ctrl: controlsLate.List2Ctrl,
    setInterval: () => 1,
    clearInterval: () => {}
  };
  vm.runInNewContext(settingsHostSource, { window: lateWin });
  lateWin.MzdGuiResidents = { register: () => {}, log: () => {} };
  const lateDoc = { head: { appendChild: () => {} }, documentElement: {} };
  vm.runInNewContext(residentSource, { window: lateWin, document: lateDoc });

  // defaultProperties added after initial hook
  controlsLate.List2Ctrl.prototype.defaultProperties = {
    autoscrollTier1Timeout: 1500,
    autoscrollTier2Timeout: 5000,
    autoscrollTier1Interval: 500,
    autoscrollTier2Interval: 1000
  };
  lateWin.mzdTweaks.short_delay = true;
  const lateList = new controlsLate.List2Ctrl();
  assert.equal(lateList.properties.autoscrollTier1Timeout, 500, 'instance properties bound by init()');
  assert.equal(controlsLate.List2Ctrl.prototype.defaultProperties.autoscrollTier1Timeout, 500, 'proto.defaultProperties bound by init() when added late');
}

{
  // systemApp runtime hook test: _buildEntertainmentDataList returns sorted copy without mutating master list
  function FakeSystemApp() {
    this._initEntertainmentDataList();
  }
  FakeSystemApp.prototype._initEntertainmentDataList = function () {
    this._masterEntertainmentDataList = {
      items: [
        { appData: { audioSourceId: 'USB_B' }, defaultIndex: 1 },
        { appData: { audioSourceId: 'FMRadio' }, defaultIndex: 0 },
        { appData: { audioSourceId: 'USB_A' }, defaultIndex: 2 }
      ]
    };
    this._USB1EntIndex = 2;
    this._USB2EntIndex = 0;
  };
  FakeSystemApp.prototype._buildEntertainmentDataList = function () {
    this.built = true;
    return {
      items: this._masterEntertainmentDataList.items.slice()
    };
  };

  const sysWin = {
    systemApp: FakeSystemApp,
    setInterval: () => 1,
    clearInterval: () => {}
  };
  vm.runInNewContext(settingsHostSource, { window: sysWin });
  sysWin.MzdGuiResidents = { register: () => {}, log: () => {} };
  const sysDoc = { head: { appendChild: () => {} }, documentElement: {} };
  vm.runInNewContext(residentSource, { window: sysWin, document: sysDoc });

  assert.equal(FakeSystemApp.prototype._mzdTweaksHooked, true, 'systemApp prototype hooked');
  const app = new FakeSystemApp();
  // Master list items remain untouched in OEM order
  assert.equal(app._masterEntertainmentDataList.items[0].appData.audioSourceId, 'USB_B', 'master list preserved in OEM order');
  assert.equal(app._USB1EntIndex, 2, '_USB1EntIndex preserved');
  assert.equal(app._USB2EntIndex, 0, '_USB2EntIndex preserved');

  // When custom order is off, _buildEntertainmentDataList sorts by defaultIndex
  const defaultList = app._buildEntertainmentDataList();
  assert.equal(defaultList.items[0].appData.audioSourceId, 'FMRadio', 'defaults sort by defaultIndex');
  assert.equal(defaultList.items[1].appData.audioSourceId, 'USB_B');
  assert.equal(defaultList.items[2].appData.audioSourceId, 'USB_A');

  // Custom order re-sorting
  sysWin.mzdTweaks.audio_order_custom = true;
  sysWin.mzdTweaks.audio_order = {
    audio_usb_a: 0,
    audio_usb_b: 1,
    audio_fm_radio: 2
  };
  const customList = app._buildEntertainmentDataList();
  assert.equal(customList.items[0].appData.audioSourceId, 'USB_A');
  assert.equal(customList.items[1].appData.audioSourceId, 'USB_B');
  assert.equal(customList.items[2].appData.audioSourceId, 'FMRadio');
  // Master list still untouched
  assert.equal(app._masterEntertainmentDataList.items[0].appData.audioSourceId, 'USB_B');
  assert.equal(app._USB1EntIndex, 2);

  // Turning custom order off restores OEM stock order
  sysWin.mzdTweaks.audio_order_custom = false;
  const restoredList = app._buildEntertainmentDataList();
  assert.equal(restoredList.items[0].appData.audioSourceId, 'FMRadio', 'OEM order restored after custom order disabled');
  assert.equal(restoredList.items[1].appData.audioSourceId, 'USB_B');
  assert.equal(restoredList.items[2].appData.audioSourceId, 'USB_A');

  // OEM items without defaultIndex also restore properly via DEFAULT_AUDIO_ORDER
  const appNoDefault = new FakeSystemApp();
  appNoDefault._masterEntertainmentDataList.items = [
    { appData: { audioSourceId: 'USB_B' } },
    { appData: { audioSourceId: 'FMRadio' } },
    { appData: { audioSourceId: 'USB_A' } }
  ];
  sysWin.mzdTweaks.audio_order_custom = true;
  const customNoDefault = appNoDefault._buildEntertainmentDataList();
  assert.equal(customNoDefault.items[0].appData.audioSourceId, 'USB_A');
  assert.equal(customNoDefault.items[1].appData.audioSourceId, 'USB_B');
  assert.equal(customNoDefault.items[2].appData.audioSourceId, 'FMRadio');

  sysWin.mzdTweaks.audio_order_custom = false;
  const restoredNoDefault = appNoDefault._buildEntertainmentDataList();
  assert.equal(restoredNoDefault.items[0].appData.audioSourceId, 'FMRadio', 'stock order restored without defaultIndex');
  assert.equal(restoredNoDefault.items[1].appData.audioSourceId, 'USB_A');
  assert.equal(restoredNoDefault.items[2].appData.audioSourceId, 'USB_B');
}

// --- View -------------------------------------------------------------------

function viewPage(options) {
  options = options || {};
  const posts = [], listeners = {};
  const previewTime = new Date(2026, 10, 18, 8, 26);
  const framework = {
    localize: { getCurrentLanguage: () => 'en_US', getTimeFormat: () => '24hrs' },
    common: { getCurrentTime: () => previewTime }
  };
  let readyCalls = 0;
  let inputHandler = null;
  const notes = [];
  const status = { style: {}, textContent: 'Opening MZD Tweaks...', dir: '' };
  const win = {
    parent: { framework, postMessage(message) { posts.push(plain(message)); } },
    Intl,
    addEventListener(name, fn) { listeners[name] = fn; },
    removeEventListener() {}
  };
  vm.runInNewContext(settingsViewSource, { window: win });
  if (!options.noSdk) {
    win.MzdGuiModule = {
      token: 'tok',
      t: (key, fallback) => fallback,
      onInput(fn) { inputHandler = fn; },
      onDispose() {},
      ready() { readyCalls += 1; },
      notify(text, isError) { notes.push([text, isError]); },
      loadLanguage() {}
    };
  }
  if (options.noView) { delete win.MzdSettingsView; }
  vm.runInNewContext(viewSource, { window: win, document: { getElementById: () => status } });
  const respond = (state, saving, limits) => listeners.message({ source: win.parent, data: { type: 'mzd-tweaks-response', token: 'tok', state: state, saving: !!saving, pending: saving ? ['audio_order'] : [], limits: limits || {}, unavailable: {} } });
  const select = (index, params) => listeners.message({ source: win.parent, data: { type: 'mzd-tweaks-native-select', token: 'tok', index: index, params: params } });
  const dialogSelect = value => listeners.message({ source: win.parent, data: { type: 'mzd-tweaks-native-dialog-select', token: 'tok', value: value } });
  const lastDialog = () => {
    const dialogs = posts.filter(m => m.type === 'mzd-tweaks-native-dialog');
    return dialogs.length ? dialogs[dialogs.length - 1].dialog : null;
  };
  const input = (action, phase) => {
    if (inputHandler) {
      const handled = inputHandler(action, phase);
      if (action === 'home' && phase !== 'press' && !handled) {
        win.parent.postMessage({ type: 'mzd-gui-home', token: 'tok' });
      }
      return handled;
    }
    return false;
  };
  const menu = () => posts.filter(m => m.type === 'mzd-tweaks-native-render').pop().menu;
  const sets = () => posts.filter(m => m.type === 'mzd-tweaks-request' && m.action === 'set').map(m => m.payload);
  return { win, posts, status, respond, select, dialogSelect, lastDialog, notes, input, menu, sets, readyCalls: () => readyCalls };
}

// Fuel ending screen time: the row exists only while the service gives its limits,
// which it does only while Fuel Consumption Ending Screen 1.1.0+ is installed.
{
  const FUEL_LIMITS = { fuel_ending_delay: { min: 5, max: 30, step: 1 } };
  const page = viewPage();
  page.respond({ statusbar_date: false });
  assert(!page.menu().rows.some(r => r.key === 'fuel_ending_delay'), 'no limits: no fuel ending row');
  page.respond({ statusbar_date: false, fuel_ending_delay: 12 }, false, FUEL_LIMITS);
  let rows = page.menu().rows;
  const index = rows.findIndex(r => r.key === 'fuel_ending_delay');
  assert.equal(index, rows.length - 1, 'the fuel ending row is the last row');
  assert.equal(rows[index].label, 'Fuel ending time (s)');
  assert.equal(rows[index].itemStyle, 'styleStep');
  assert.deepEqual([rows[index].value, rows[index].min, rows[index].max, rows[index].increment], [12, 5, 30, 1]);
  // The shared SDK stepper saves once, when the adjustment is finished.
  page.select(index, { value: 13 });
  page.select(index, { value: 14 });
  assert.deepEqual(page.sets(), [], 'steps while adjusting are not saved yet');
  page.select(index, { value: 14, finalAdjustment: true });
  assert.deepEqual(page.sets(), [{ key: 'fuel_ending_delay', value: 14 }], 'the finished adjustment saves the new time once');
  page.select(index, { value: 31, finalAdjustment: true });
  page.select(index, { value: 4, finalAdjustment: true });
  assert.equal(page.sets().length, 1, 'values outside 5-30 are not saved');
  page.respond({ statusbar_date: false }, false, FUEL_LIMITS);
  assert.equal(page.menu().rows[index].value, 7, 'a missing value shows the 7 s default');
  page.respond({ statusbar_date: false });
  assert(!page.menu().rows.some(r => r.key === 'fuel_ending_delay'), 'the row goes away when the limits go away');
}

{
  const page = residentPage(DEFAULTS);
  complete(page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS, { fuel_ending_delay: 7 }), limits: {} });
  request(page.ctx, 'set', { key: 'fuel_ending_delay', value: 15 });
  assert.equal(page.win.mzdTweaks.fuel_ending_delay, 7, 'the global changes only after the service confirmed the save');
  complete(page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, { fuel_ending_delay: 15 }) });
  assert.equal(page.win.mzdTweaks.fuel_ending_delay, 15, 'the confirmed time reaches window.mzdTweaks for the ecoenergy app');
}

{
  const page = viewPage();
  page.respond({ statusbar_date: 'off' });
  let row = page.menu().rows[18];
  assert.deepEqual([row.label, row.detail, row.caret], ['Date in status bar', 'Off', true], 'the date row shows Off and opens a page');
  page.select(18);
  let sub = page.menu();
  assert.equal(sub.title, 'Date in status bar');
  // The view uses the framework time (18 November 2026 in this fixture), like the status bar.
  assert.deepEqual(sub.rows.map(r => r.label), ['Off', 'Wed 18', 'Nov 18', '11/18'], 'the options are examples of today');
  assert.deepEqual(sub.rows.map(r => r.checked), [true, false, false, false], 'Off is checked');
  page.select(2);
  assert.deepEqual(page.sets(), [{ key: 'statusbar_date', value: 'month_text' }], 'choosing an example saves its mode');
  assert.notEqual(page.menu().title, 'Date in status bar', 'choosing returns to the main page');
  page.respond({ statusbar_date: 'month_text' });
  assert.equal(page.menu().rows[18].detail, 'Nov 18', 'the row shows the chosen format');
  page.respond({ statusbar_date: true });
  assert.equal(page.menu().rows[18].detail, 'Wed 18', 'true from an older settings.js shows as weekday');
  page.select(18);
  assert.deepEqual(page.menu().rows.map(r => r.checked), [false, true, false, false], 'weekday is checked for true');
  page.select(1);
  assert.equal(page.sets().length, 1, 'choosing the current mode saves nothing');
  page.respond({ statusbar_date: 'stacked' });
  assert.equal(page.menu().rows[18].detail, 'Off', 'an unknown value shows Off');
}

{
  const page = viewPage();
  page.respond({ nav_notification: true });
  assert.equal(page.menu().rows[19].label, 'Current street notification');
  assert.equal(page.menu().rows[19].checked, true, 'the current street notification is on by default');
  page.select(19);
  assert.deepEqual(page.sets(), [{ key: 'nav_notification', value: false }], 'switching current street notification off saves false');
}

{
  const page = viewPage();
  page.respond({ aa_cp_notification: true });
  assert.equal(page.menu().rows[20].label, 'AA/CP connection notification');
  assert.equal(page.menu().rows[20].checked, true, 'the AA/CP connection notification is on by default');
  page.select(20);
  assert.deepEqual(page.sets(), [{ key: 'aa_cp_notification', value: false }], 'switching AA/CP connection notification off saves false');
}

{
  const page = viewPage();
  page.respond({ bluetooth_notification: true });
  assert.equal(page.menu().rows[21].label, 'Bluetooth connection notification');
  assert.equal(page.menu().rows[21].checked, true, 'the bluetooth notification is on by default');
  page.select(21);
  assert.deepEqual(page.sets(), [{ key: 'bluetooth_notification', value: false }], 'switching bluetooth notification off saves false');
}

{
  const page = viewPage();
  assert.deepEqual(page.posts.map(m => m.type + ':' + m.action), ['mzd-tweaks-request:get'], 'the view asks the resident for the settings');
  page.respond({ main_menu_loop: true, main_menu_coins_glow: true, list_loop: false, short_delay: false, main_menu_order_custom: false, audio_order_custom: false });
  const menu = page.menu();
  assert.equal(menu.title, 'MZD Tweaks');
  assert.deepEqual(menu.rows.map(r => r.id), ['theme_menu', 'icon_pack_menu', 'section_main_menu', 'main_menu_coins_layout_menu', 'main_menu_coins_glow', 'main_menu_icons_menu', 'main_menu_coins_size_menu', 'main_menu_order_menu', 'main_menu_loop', 'main_menu_com_aa_cp', 'main_menu_nav_aa_cp', 'main_menu_ent_first_source', 'main_menu_set_opens', 'section_list_menu', 'list_loop', 'list_beep', 'short_delay', 'section_status_bar', 'statusbar_date_menu', 'nav_notification', 'aa_cp_notification', 'bluetooth_notification', 'usb_reconnect_notification', 'nav_sd_notification', 'section_others', 'audio_order_menu', 'sharper_text']);
  assert.deepEqual(menu.rows.map(r => r.label), ['Theme', 'Icons package', 'Main menu', 'Main menu layout', 'Main menu icons glow', 'Main menu icons style', 'Main menu icons size', 'Main Menu icons order', 'Main menu loop', 'Communication opens AA/CP phone', 'Navigation opens AA/CP maps', 'Entertainment opens first source', 'Settings opens', 'List menu', 'List menu loop', 'List menu beep', 'List menu shorter delay', 'Status bar', 'Date in status bar', 'Current street notification', 'AA/CP connection notification', 'Bluetooth connection notification', 'USB reconnect notification', 'SD card notification', 'Others', 'Entertainment menu order', 'Sharper text']);
  for (const idx of [2, 13, 17, 24]) {
    assert.equal(menu.rows[idx].disabled, true, `section header at ${idx} is disabled`);
    assert.equal(menu.rows[idx].itemStyle, 'style01', `section header at ${idx} uses style01`);
    assert.equal(menu.rows[idx].background, 'lightGrey', `section header at ${idx} uses built-in bgLightGrey`);
    assert.equal(menu.rows[idx].disabledStyleMod, 'white', `section header at ${idx} uses built-in disabledWhite`);
    assert.equal(menu.rows[idx].styleMod, undefined, `section header at ${idx} has no styleMod`);
    page.select(idx);
  }
  assert.equal(page.sets().length, 0, 'selecting section headers does not trigger any save');
  assert.equal(page.menu().title, 'MZD Tweaks', 'selecting section headers stays on main menu');
  assert.equal(menu.rows[0].detail, 'Default');
  assert.equal(menu.rows[0].caret, true);
  assert.equal(menu.rows[6].detail, 'Default');
  assert.equal(menu.rows[6].caret, true);
  assert.equal(menu.rows[7].detail, 'Default', 'main menu order detail shows Default when off');
  assert.equal(menu.rows[7].caret, true);
  assert.equal(menu.rows[9].checked, false, 'Communication opens AA/CP phone is off by default');
  page.select(9);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_com_aa_cp', value: true }, 'checking Communication opens AA/CP phone saves true');
  page.respond({ main_menu_com_aa_cp: true });
  assert.equal(page.menu().rows[9].checked, true);
  page.select(9);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_com_aa_cp', value: false }, 'unchecking Communication opens AA/CP phone saves false');
  page.respond({ main_menu_com_aa_cp: false });
  assert.equal(page.menu().rows[9].checked, false);
  assert.equal(menu.rows[10].checked, false, 'Navigation opens AA/CP maps is off by default');
  page.select(10);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_nav_aa_cp', value: true }, 'checking Navigation opens AA/CP maps saves true');
  page.respond({ main_menu_nav_aa_cp: true });
  assert.equal(page.menu().rows[10].checked, true);
  page.select(10);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_nav_aa_cp', value: false }, 'unchecking Navigation opens AA/CP maps saves false');
  page.respond({ main_menu_nav_aa_cp: false });
  assert.equal(page.menu().rows[10].checked, false);
  assert.equal(menu.rows[11].checked, false, 'Entertainment opens first source is off by default');
  page.select(11);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_ent_first_source', value: true }, 'checking Entertainment opens first source saves true');
  page.respond({ main_menu_ent_first_source: true });
  assert.equal(page.menu().rows[11].checked, true);
  page.select(11);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_ent_first_source', value: false }, 'unchecking Entertainment opens first source saves false');
  page.respond({ main_menu_ent_first_source: false });
  assert.equal(page.menu().rows[11].checked, false);
  assert.equal(menu.rows[25].detail, 'Default', 'detail shows Default when custom order is off');
  assert.equal(menu.rows[25].caret, true);
  assert.equal(menu.rows[22].checked, true, 'the USB reconnect notification is on (shown) by default');
  page.select(22);
  assert.deepEqual(page.sets().pop(), { key: 'usb_reconnect_notification', value: false }, 'unchecking the USB reconnect row saves false');
  page.respond({ usb_reconnect_notification: false });
  assert.equal(page.menu().rows[22].checked, false);
  assert.equal(menu.rows[23].checked, true, 'the SD card notification is on (shown) by default');
  page.select(23);
  assert.deepEqual(page.sets().pop(), { key: 'nav_sd_notification', value: false }, 'unchecking the SD card notification row saves false');
  page.respond({ nav_sd_notification: false });
  assert.equal(page.menu().rows[23].checked, false);

  // Main menu layout: a row with a caret that opens a page of three choices
  assert.equal(menu.rows[3].detail, 'Default');
  assert.equal(menu.rows[3].caret, true);
  page.select(3);
  assert.equal(page.menu().title, 'Main menu layout');
  assert.deepEqual(page.menu().rows.map(r => r.label), ['Curve (default)', 'Flat', 'Vertical']);
  assert.deepEqual(page.menu().rows.map(r => r.checked), [true, false, false]);
  page.select(1);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_coins_layout', value: 'flat' });
  page.respond({ main_menu_coins_layout: 'flat', main_menu_coins_size: 60 });
  assert.equal(page.menu().title, 'MZD Tweaks', 'a choice returns to the settings');
  assert.equal(page.menu().rows[3].detail, 'Flat');
  assert.equal(page.menu().rows[6].disabled, false, 'the flat layout keeps the icon size');
  page.select(3);
  assert.deepEqual(page.menu().rows.map(r => r.checked), [false, true, false]);
  page.select(2);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_coins_layout', value: 'vertical' });
  page.respond({ main_menu_coins_layout: 'vertical', main_menu_coins_size: 60 });
  assert.equal(page.menu().rows[3].detail, 'Vertical');
  assert.equal(page.menu().rows[6].disabled, true, 'the vertical layout disables the icon size');
  assert.equal(page.menu().rows[6].detail, 'Mini', 'the saved icon size is kept and shown');
  assert.equal(page.menu().rows[6].text2, 'Not available in vertical layout');
  const savesBefore = page.sets().length;
  page.select(6);
  assert.equal(page.menu().title, 'MZD Tweaks', 'a disabled icon size does not open');
  page.select(3);
  page.select(0);
  assert.deepEqual(page.sets().slice(savesBefore), [{ key: 'main_menu_coins_layout', value: 'ellipse' }], 'changing the layout never saves a size');
  page.respond({ main_menu_coins_layout: 'ellipse', main_menu_coins_size: 100 });
  assert.equal(page.menu().rows[6].disabled, false);

  // Open the Coin size subpage
  page.select(6);
  const sizeMenu = page.menu();
  assert.equal(sizeMenu.title, 'Main menu icons size');
  assert.equal(sizeMenu.rows.length, 3);
  assert.equal(sizeMenu.rows[0].key, 'coins_size_100');
  assert.equal(sizeMenu.rows[0].checked, true);
  assert.equal(sizeMenu.rows[1].key, 'coins_size_80');
  assert.equal(sizeMenu.rows[1].checked, false);
  assert.equal(sizeMenu.rows[2].key, 'coins_size_60');
  assert.equal(sizeMenu.rows[2].checked, false);

  // Select Small (80)
  page.select(1);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_coins_size', value: 80 });
  page.respond({ main_menu_coins_size: 80 });
  assert.equal(page.menu().rows[6].detail, 'Small');

  page.select(5);
  assert.equal(page.menu().title, 'Main menu icons style', 'the icon style opens with the original icons');
  page.select(3);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_icons', value: 'tile' });
  page.respond({ main_menu_icons: 'tile' });
  assert.equal(page.menu().rows[5].detail, 'Tile');
  page.respond({ main_menu_icons: 'stock' });

  page.select(1);
  const packMenu = page.menu();
  assert.equal(packMenu.title, 'Icons package');
  assert.deepEqual(packMenu.rows.map(r => r.key), ['icon_pack_stock', 'icon_pack_solid', 'icon_pack_light']);
  assert.deepEqual(packMenu.rows.map(r => r.label), ['Original (default)', 'Modern solid', 'Modern light']);
  assert.deepEqual(packMenu.rows.map(r => r.checked), [true, false, false]);
  page.select(1);
  assert.deepEqual(page.sets().pop(), { key: 'icon_pack', value: 'solid' });
  page.respond({ icon_pack: 'solid' });
  assert.equal(page.menu().rows[1].detail, 'Solid', 'the row detail is short enough not to be cut off');
  assert.equal(page.menu().rows[5].detail, 'Default', 'the modern icons keep the factory coins until a style is chosen');
  assert(!page.menu().rows[5].text2, 'the icon style needs nothing else');

  page.select(5);
  const iconsMenu = page.menu();
  assert.equal(iconsMenu.title, 'Main menu icons style');
  assert.deepEqual(iconsMenu.rows.map(r => r.key), ['icons_stock', 'icons_line', 'icons_solid', 'icons_tile', 'icons_minimal']);
  assert.deepEqual(iconsMenu.rows.map(r => r.checked), [true, false, false, false, false]);
  page.select(2);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_icons', value: 'solid' });
  page.respond({ icon_pack: 'solid', main_menu_icons: 'solid' });
  assert.equal(page.menu().rows[5].detail, 'Solid');

  page.select(1);
  page.select(0);
  assert.deepEqual(page.sets().pop(), { key: 'icon_pack', value: 'stock' });
  page.respond({ icon_pack: 'stock', main_menu_icons: 'solid' });
  assert.equal(page.menu().rows[1].detail, 'Default');
  assert.equal(page.menu().rows[5].detail, 'Solid', 'going back to the original icons keeps the icon style');

  page.select(15);
  assert.deepEqual(page.sets().pop(), { key: 'list_beep', value: false });
  page.respond({ main_menu_loop: true, main_menu_coins_glow: true, list_loop: false, list_beep: false, short_delay: false });
  assert.equal(page.menu().rows[15].checked, false);
  page.select(15);
  assert.deepEqual(page.sets().pop(), { key: 'list_beep', value: true });
  page.select(4);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_coins_glow', value: false });
  page.respond({ main_menu_loop: true, main_menu_coins_glow: false, list_loop: false, list_beep: true, short_delay: false });
  assert.equal(page.menu().rows[4].checked, false);
  page.select(4);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_coins_glow', value: true });
  page.respond({ main_menu_loop: true, main_menu_coins_glow: true, list_loop: false, list_beep: true, short_delay: false });
  page.select(8);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_loop', value: false });

  // Open the Main menu order subpage
  page.win.parent.framework = {
    localize: {
      getLocStr(app, id) {
        const dict = {
          Applications: 'Aplikacje',
          Entertainment: 'Rozrywka',
          Communication: 'Komunikacja',
          NavigationTitle: 'Nawigacja',
          Settings: 'Ustawienia'
        };
        return dict[id] || id;
      }
    }
  };
  page.select(7);
  const mmMenu = page.menu();
  assert.equal(mmMenu.title, 'Main Menu icons order');
  assert.equal(mmMenu.rows.length, 7);
  assert.equal(mmMenu.rows[0].key, 'main_menu_order_custom');
  assert.equal(mmMenu.rows[0].itemStyle, 'styleOnOff');
  assert.equal(mmMenu.rows[0].checked, false);
  assert.equal(mmMenu.rows[1].key, 'main_menu_reorder_hint');
  assert.equal(mmMenu.rows[1].disabled, true);
  assert.equal(mmMenu.rows[1].styleMod, 'hint');
  assert.equal(mmMenu.rows[1].background, 'lightGrey');
  assert.equal(mmMenu.rows[1].disabledStyleMod, 'white');
  assert.equal(mmMenu.rows[1].image1, 'common/images/icons/IcnUmpInfo_En.png');
  assert.deepEqual(mmMenu.rows.slice(2).map(r => r.label), ['Aplikacje', 'Rozrywka', 'Komunikacja', 'Nawigacja', 'Ustawienia'], 'main menu labels use JCI system translations');
  assert(mmMenu.rows.slice(2).every(r => r.disabled === true), 'main menu items disabled when custom is off');

  // Enable custom main menu order, reorder Applications down, and leave to auto-save
  page.select(0);
  assert.deepEqual(page.sets().pop(), { key: 'main_menu_order_custom', value: true });
  page.respond({ main_menu_order_custom: true });
  assert(page.menu().rows.slice(2).every(r => r.disabled === false), 'main menu items enabled');
  page.select(2);
  assert.equal(page.menu().rows[2].checked, true);
  page.input('rotateRight', 'step');
  assert.equal(page.menu().rows[3].key, 'mm_main_menu_app', 'Applications moved to second slot');
  page.input('back', 'release');
  page.input('back', 'release');
  const mmOrderSaves = page.sets().filter(s => s.key === 'main_menu_order');
  assert.equal(mmOrderSaves.length, 1, 'leaving main_menu_order subpage auto-saved order');
  assert.deepEqual(mmOrderSaves[0].value, {
    main_menu_ent: 0,
    main_menu_app: 1,
    main_menu_com: 2,
    main_menu_nav: 3,
    main_menu_set: 4
  });
  page.respond({ main_menu_order_custom: true, main_menu_order: mmOrderSaves[0].value });
  assert.equal(page.menu().rows[7].detail, 'Custom', 'main menu order detail shows Custom');
  page.notes.length = 0;
  delete page.win.parent.framework;

  // Open the Theme subpage
  page.select(0);
  const themeMenu = page.menu();
  assert.equal(themeMenu.title, 'Theme');
  assert.equal(themeMenu.rows.length, 10);
  assert.equal(themeMenu.rows[0].key, 'theme_red');
  assert.equal(themeMenu.rows[0].checked, true);
  assert.equal(themeMenu.rows[1].key, 'theme_soul_red');
  assert.equal(themeMenu.rows[1].checked, false);

  // Selecting a theme saves it, returns to the main menu and shows its short label
  page.select(1);
  assert.deepEqual(page.sets().pop(), { key: 'theme', value: 'soul_red' });
  page.respond({ theme: 'soul_red' });
  assert.equal(page.menu().rows[0].detail, 'Red');
  page.select(0);
  page.select(0);
  page.respond({ theme: 'red' });
  assert.equal(page.menu().rows[0].detail, 'Default');
  page.select(0);
  page.select(2);
  assert.deepEqual(page.sets().pop(), { key: 'theme', value: 'blue' });
  page.respond({ theme: 'blue' });
  assert.equal(page.menu().rows[0].detail, 'Blue');

  // Open the Entertainment menu order subpage
  page.select(25);
  const subMenu = page.menu();
  assert.equal(subMenu.title, 'Entertainment menu order');
  assert.equal(subMenu.rows[0].key, 'audio_order_custom');
  assert.equal(subMenu.rows[0].itemStyle, 'styleOnOff');
  assert.equal(subMenu.rows[0].checked, false);

  assert.equal(subMenu.rows[1].key, 'reorder_hint');
  assert.equal(subMenu.rows[1].disabled, true);
  assert.equal(subMenu.rows[1].styleMod, 'hint');
  assert.equal(subMenu.rows[1].background, 'lightGrey');
  assert.equal(subMenu.rows[1].disabledStyleMod, 'white');
  assert.equal(subMenu.rows[1].image1, 'common/images/icons/IcnUmpInfo_En.png');

  // Audio items are disabled when custom order is off
  assert(subMenu.rows.slice(2).every(r => r.disabled === true), 'audio source items disabled when custom is off');

  // Enable custom order
  page.select(0);
  assert.deepEqual(page.sets().pop(), { key: 'audio_order_custom', value: true });
  page.respond({ audio_order_custom: true });

  const customMenu = page.menu();
  assert.equal(customMenu.rows[0].checked, true);
  assert(customMenu.rows.slice(2).every(r => r.disabled === false), 'audio source items enabled');

  // Select an audio item to activate reorder mode (toggles checkmark)
  const firstItem = customMenu.rows[2];
  page.select(2);
  assert.equal(page.menu().rows[2].checked, true, 'item is now checked for reordering');

  // Reorder with rotary knob (rotateRight / down moves down)
  page.input('rotateRight', 'step');
  assert.equal(page.menu().rows[3].key, firstItem.key, 'moved down to next position');

  // Commander tilt down release does not leak native input
  const nativeInputsBefore = page.posts.filter(m => m.type === 'mzd-tweaks-native-input').length;
  assert.equal(page.input('down', 'release'), true, 'down release consumed while reordering');
  assert.equal(page.posts.filter(m => m.type === 'mzd-tweaks-native-input').length, nativeInputsBefore, 'no native down event leaked on release');

  // Reorder with tilt up (up moves up)
  page.input('up', 'press');
  assert.equal(page.menu().rows[2].key, firstItem.key, 'moved back up');

  // Commander tilt up release does not leak native input
  assert.equal(page.input('up', 'release'), true, 'up release consumed while reordering');
  assert.equal(page.posts.filter(m => m.type === 'mzd-tweaks-native-input').length, nativeInputsBefore, 'no native up event leaked on release');

  // Pressing back deselects reorder item without leaving the subpage
  assert.equal(page.input('back', 'press'), true, 'back press consumed while reordering');
  assert.equal(page.menu().page, 'audio_order', 'still on audio_order page during back press');
  assert.equal(page.menu().rows[2].checked, true, 'item still checked during press');

  assert.equal(page.input('back', 'release'), true, 'back release consumed while reordering');
  assert.equal(page.menu().page, 'audio_order', 'still on audio_order page after back release');
  assert.equal(page.menu().rows[2].checked, false, 'item is deselected');

  // Back step phase also deselects reordering item without leaving subpage
  page.select(2);
  assert.equal(page.menu().rows[2].checked, true, 'item checked again');
  assert.equal(page.input('back', 'step'), true, 'back step consumed while reordering');
  assert.equal(page.menu().page, 'audio_order', 'still on audio_order page after back step');
  assert.equal(page.menu().rows[2].checked, false, 'item is deselected by back step');

  // Touching checkbox to disable custom order while an item is selected deselects the item
  page.select(2);
  assert.equal(page.menu().rows[2].checked, true, 'item is selected for reordering');
  page.select(0); // touch checkbox to disable custom order
  assert.deepEqual(page.sets().pop(), { key: 'audio_order_custom', value: false });
  page.respond({ audio_order_custom: false });
  assert.equal(page.menu().rows[0].checked, false, 'custom order is disabled');
  assert.equal(page.menu().rows[2].checked, false, 'reordering item was automatically deselected');
  assert.equal(page.menu().index, 0, 'menu focus index moved to row 0');
  assert(page.menu().rows.slice(2).every(r => r.disabled === true), 'audio source items are disabled');

  const nativeInputsBeforeDisable = page.posts.filter(m => m.type === 'mzd-tweaks-native-input').length;
  const itemKeyBefore = page.menu().rows[2].key;
  assert.equal(page.input('rotateRight', 'step'), true);
  assert.equal(page.menu().rows[2].key, itemKeyBefore, 'item does not move when custom order is off');
  assert.equal(page.posts.filter(m => m.type === 'mzd-tweaks-native-input').length, nativeInputsBeforeDisable + 1, 'native input forwarded instead of reordering');

  // Re-enable custom order
  page.select(0);
  assert.deepEqual(page.sets().pop(), { key: 'audio_order_custom', value: true });
  page.respond({ audio_order_custom: true });
  assert.equal(page.menu().rows[0].checked, true);
  assert.equal(page.menu().rows[2].checked, false, 'item remains deselected after re-enabling');
  assert.equal(page.menu().index, 0, 'menu focus index is at row 0');

  // Now navigate to item 2 and press enter to activate checkmark
  page.select(2);
  assert.equal(page.menu().rows[2].checked, true, 'checkmark activates after re-enabling custom order and selecting item');

  // Reorder item again so we have modified order to save
  page.input('rotateRight', 'step');
  page.select(3); // deselect with enter key

  // Deselecting an item with Enter must NOT save settings yet
  assert.equal(page.sets().filter(s => s.key === 'audio_order').length, 0, 'deselecting with enter does not save');
  assert.equal(page.notes.length, 0, 'no notification on deselect');

  // Leaving via Back automatically saves, and upon confirmed save, emits notification
  assert.equal(page.input('back', 'press'), true, 'back press consumed at subpage');
  assert.equal(page.menu().page, 'audio_order', 'still on subpage during press');
  assert.equal(page.input('back', 'release'), true, 'back leaves subpage');
  assert.equal(page.menu().page, 'home', 'back to home page');

  const audioSets = page.sets().filter(s => s.key === 'audio_order');
  assert.equal(audioSets.length, 1, 'leaving subpage via back auto-saved audio_order');
  assert.equal(page.notes.length, 0, 'no notification before save confirmation');

  // Service confirms the save
  page.respond({ audio_order_custom: true });
  assert.deepEqual(page.notes[0], ['Settings saved', false], 'Settings saved notification emitted after save confirmation');

  // Re-enter audio order page, order is unchanged now. Leaving via Back should NOT trigger save again
  const setsCount = page.sets().length;
  const notesCount = page.notes.length;
  page.select(25);
  assert.equal(page.menu().page, 'audio_order');
  page.input('back', 'release');
  assert.equal(page.menu().page, 'home');
  assert.equal(page.sets().length, setsCount, 'no save triggered when order was unchanged');
  assert.equal(page.notes.length, notesCount, 'no notification emitted when order was unchanged');

  // Re-enter audio order page, reorder, and leave via Home
  page.select(25);
  assert.equal(page.menu().page, 'audio_order');
  page.select(2);
  page.input('rotateRight', 'step');
  page.select(3);

  // Leaving via Home automatically saves and navigates home, then notifies upon confirmation
  page.input('home', 'step');
  const homeSets = page.sets().filter(s => s.key === 'audio_order');
  assert.equal(homeSets.length, 2, 'leaving subpage via home auto-saved audio_order');
  const homePosts = page.posts.filter(m => m.type === 'mzd-tweaks-native-home' || m.type === 'mzd-gui-home');
  assert(homePosts.length > 0, 'leaving on home posts home exit message');

  // Confirm home save
  page.respond({ audio_order_custom: true });
  assert.deepEqual(page.notes[page.notes.length - 1], ['Settings saved', false], 'Settings saved notification emitted on confirmed home exit');

  // At home page, when not reordering, tilt down forwards native input
  const nativeCountBefore = page.posts.filter(m => m.type === 'mzd-tweaks-native-input').length;
  assert.equal(page.input('down', 'release'), true);
  assert.equal(page.posts.filter(m => m.type === 'mzd-tweaks-native-input').length, nativeCountBefore + 1, 'native input forwarded when not reordering');

  // At home page, back press is consumed, back release returns false to let SDK close the app
  assert.equal(page.input('back', 'press'), true, 'back press consumed at home page');
  assert.equal(page.input('back', 'release'), false, 'back release at home returns false to let SDK close view');
}

{
  const page = viewPage({ noSdk: true });
  assert.equal(page.status.textContent, 'Open through Applications.');
  assert.deepEqual(page.posts, [], 'outside Applications nothing is sent');
  const missing = viewPage({ noView: true });
  assert.equal(missing.status.textContent, 'The Mazda menu could not be opened. Please reopen the app.', 'without the shared settings code the view says so');
  assert.equal(missing.readyCalls(), 1, 'the view is ready, so the message stays until the driver goes back');
  assert.deepEqual(missing.posts, [], 'and nothing is sent');
}

{
  // i18n key-parity check for settings_saved across all registered languages
  const i18nSource = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/i18n.js'), 'utf8');
  let registeredI18n = null;
  const mockWin = {
    MzdGuiI18n: {
      register(id, payload) {
        registeredI18n = payload;
      }
    }
  };
  vm.runInNewContext(i18nSource, { window: mockWin });
  assert(registeredI18n && registeredI18n.languages, 'i18n loaded');
  const langs = Object.keys(registeredI18n.languages);
  assert.equal(langs.length, 41, 'all 41 languages registered');
  const english = registeredI18n.languages.en_US;
  for (const lang of langs.filter(name => !name.startsWith('en_'))) {
    for (const key of ['main_menu_layout', 'layout_curve', 'layout_flat', 'main_menu_coins_size_hint', 'main_menu_set_opens', 'main_menu_set_opens_hint', 'set_opens_settings', 'set_opens_vehicle', 'set_opens_vehicle_unavailable', 'set_opens_short_vehicle', 'set_opens_drivedash_hint', 'icon_pack_solid', 'icon_pack_light', 'icon_pack_short_solid', 'icon_pack_short_light',
      'icons_line', 'icons_solid', 'icons_tile', 'icons_short_line', 'icons_short_solid', 'icons_short_tile']) {
      assert(registeredI18n.languages[lang][key], lang + ' has ' + key);
      assert.notEqual(registeredI18n.languages[lang][key], english[key], lang + ' translates ' + key);
    }
  }
  for (const lang of langs) {
    const dict = registeredI18n.languages[lang];
    assert(dict.settings_saved && dict.settings_saved.length > 0, 'settings_saved present in ' + lang);
    assert(dict.enable_custom_order && dict.enable_custom_order.length > 0, 'enable_custom_order present in ' + lang);
    assert(dict.custom_order_hint && dict.custom_order_hint.length > 0, 'custom_order_hint present in ' + lang);
    assert(dict.default && dict.default.length > 0, 'default present in ' + lang);
    assert(dict.custom && dict.custom.length > 0, 'custom present in ' + lang);
    assert(dict.audio_order_title && dict.audio_order_title.length > 0, 'audio_order_title present in ' + lang);
    assert(dict.main_menu_order_title && dict.main_menu_order_title.length > 0, 'main_menu_order_title present in ' + lang);
    assert(dict.main_menu_com_aa_cp && dict.main_menu_com_aa_cp.length > 0, 'main_menu_com_aa_cp present in ' + lang);
    assert(dict.main_menu_nav_aa_cp && dict.main_menu_nav_aa_cp.length > 0, 'main_menu_nav_aa_cp present in ' + lang);
    assert(dict.main_menu_ent_first_source && dict.main_menu_ent_first_source.length > 0, 'main_menu_ent_first_source present in ' + lang);
    assert(dict.main_menu_coins_glow && dict.main_menu_coins_glow.length > 0, 'main_menu_coins_glow present in ' + lang);
    for (const key of ['main_menu_layout', 'layout_curve', 'layout_flat', 'layout_vertical', 'main_menu_coins_size_hint']) {
      assert(dict[key] && dict[key].length > 0, key + ' present in ' + lang);
    }
    assert(dict.main_menu_coins_size && dict.main_menu_coins_size.length > 0, 'main_menu_coins_size present in ' + lang);
    assert(dict.coins_size_100 && dict.coins_size_100.length > 0, 'coins_size_100 present in ' + lang);
    assert(dict.coins_size_80 && dict.coins_size_80.length > 0, 'coins_size_80 present in ' + lang);
    assert(dict.coins_size_60 && dict.coins_size_60.length > 0, 'coins_size_60 present in ' + lang);
    assert(dict.main_menu_icons && dict.main_menu_icons.length > 0, 'main_menu_icons present in ' + lang);
    for (const set of ['stock', 'line', 'solid', 'tile', 'minimal']) {
      assert(dict['icons_' + set] && dict['icons_' + set].length > 0, 'icons_' + set + ' present in ' + lang);
      assert(dict['icons_short_' + set] && dict['icons_short_' + set].length > 0, 'icons_short_' + set + ' present in ' + lang);
    }
    for (const key of ['icon_pack', 'icon_pack_stock', 'icon_pack_short_stock', 'icon_pack_solid', 'icon_pack_short_solid', 'icon_pack_light', 'icon_pack_short_light']) {
      assert(dict[key] && dict[key].length > 0, key + ' present in ' + lang);
    }
    assert(dict.statusbar_date && dict.statusbar_date.length > 0, 'statusbar_date present in ' + lang);
    assert(dict.theme && dict.theme.length > 0, 'theme present in ' + lang);
    for (const color of ['red', 'soul_red', 'blue', 'green', 'orange', 'purple', 'pink', 'silver', 'gold', 'cyan']) {
      assert(dict['theme_' + color] && dict['theme_' + color].length > 0, 'theme_' + color + ' present in ' + lang);
      assert(dict['color_' + color] && dict['color_' + color].length > 0, 'color_' + color + ' present in ' + lang);
    }
    assert(dict.nav_notification && dict.nav_notification.length > 0, 'nav_notification present in ' + lang);
    assert(dict.aa_cp_notification && dict.aa_cp_notification.length > 0, 'aa_cp_notification present in ' + lang);
    assert(dict.bluetooth_notification && dict.bluetooth_notification.length > 0, 'bluetooth_notification present in ' + lang);
    assert(dict.usb_reconnect_notification && dict.usb_reconnect_notification.length > 0, 'usb_reconnect_notification present in ' + lang);
    assert(dict.nav_sd_notification && dict.nav_sd_notification.length > 0, 'nav_sd_notification present in ' + lang);
    assert(dict.sharper_text && dict.sharper_text.length > 0, 'sharper_text present in ' + lang);
    for (const day of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']) {
      assert(dict['weekday_' + day] && dict['weekday_' + day].length > 0, 'weekday_' + day + ' present in ' + lang);
    }
    for (const month of ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']) {
      assert(dict['month_' + month] && dict['month_' + month].length > 0, 'month_' + month + ' present in ' + lang);
    }
    assert(dict.statusbar_date_off && dict.statusbar_date_off.length > 0, 'statusbar_date_off present in ' + lang);
    assert(/\{m\}/.test(dict.date_numeric_format) && /\{d\}/.test(dict.date_numeric_format), 'date_numeric_format in ' + lang);
    assert(/\{d\}/.test(dict.date_text_format) && /\{[Mn]\}/.test(dict.date_text_format), 'date_text_format in ' + lang);
    assert.equal(dict.title, 'MZD Tweaks', 'title not translated in ' + lang);
    assert.equal(dict['gui.label'], 'MZD Tweaks', 'gui.label not translated in ' + lang);
  }
}


{
  // The head unit browser has no Intl: weekdays must come from the mzd-tweaks translations.
  let registered = null;
  vm.runInNewContext(tweaksI18nSource, { window: { MzdGuiI18n: { register(id, payload) { registered = payload; } } } });
  const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  for (const lang of Object.keys(registered.languages)) {
    const control = statusbarFixture(true, null, false, false, null, true, lang).control;
    for (let n = 0; n < 7; n++) {
      control.updateClock(new Date(2026, 10, 15 + n, 8, 26)); // 15 November 2026 is a Sunday
      const expected = registered.languages[lang]['weekday_' + days[n]] + ' ' + (15 + n);
      assert.equal(control.clock.children[1].textContent, expected, 'translated weekday without Intl in ' + lang + ' for ' + days[n]);
    }
  }
  const german = statusbarFixture(true, null, false, false, null, true, 'de_DE').control;
  assert.equal(german.clock.innerText, '08:26\nMi 18', 'German weekday is shown on the status bar');
  const regional = statusbarFixture(true, null, false, false, null, true, 'de_AT').control;
  assert.equal(regional.clock.children[1].textContent, 'Mi 18', 'a regional variant uses the base language weekdays');
  const unknown = statusbarFixture(true, null, false, false, null, true, 'sw_KE').control;
  assert.equal(unknown.clock.children[1].textContent, 'Wed 18', 'an unsupported language falls back to English');

  // Month formats: two-digit numbers in the language order, and the short month name.
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  for (const lang of Object.keys(registered.languages)) {
    const dict = registered.languages[lang];
    for (const [mode, date] of [['month_numeric', new Date(2026, 0, 5, 8, 26)], ['month_numeric', new Date(2026, 10, 18, 8, 26)],
      ['month_text', new Date(2026, 0, 5, 8, 26)], ['month_text', new Date(2026, 8, 28, 8, 26)]]) {
      const control = statusbarFixture(mode, null, false, false, null, true, lang).control;
      control.updateClock(date);
      const m = date.getMonth(), d = date.getDate();
      const expected = mode === 'month_numeric' ?
        dict.date_numeric_format.replace('{m}', String(m + 1).padStart(2, '0')).replace('{d}', String(d).padStart(2, '0')) :
        dict.date_text_format.replace('{M}', dict['month_' + months[m]]).replace('{n}', String(m + 1)).replace('{d}', String(d));
      assert.equal(control.clock.children[1].textContent, expected, mode + ' in ' + lang + ' for ' + date.toDateString());
    }
  }
  for (const [lang, numeric, text] of [['en_US', '11/18', 'Nov 18'], ['en_UK', '18/11', '18 Nov'], ['de_DE', '18.11', '18. Nov.'],
    ['hu_HU', '11.18', 'nov. 18.'], ['ja_JP', '11/18', '11月18日'], ['sw_KE', '11/18', 'Nov 18']]) {
    assert.equal(statusbarFixture('month_numeric', null, false, false, null, true, lang).control.clock.children[1].textContent, numeric, 'numeric ' + lang);
    assert.equal(statusbarFixture('month_text', null, false, false, null, true, lang).control.clock.children[1].textContent, text, 'text ' + lang);
  }
}

{
  // Theme and Coins Glow stylesheet and body class management
  const headElements = [];
  const byId = {};
  const mockHead = {
    appendChild(el) {
      headElements.push(el);
      if (el.id) byId[el.id] = el;
      el.parentNode = mockHead;
      return el;
    },
    removeChild(el) {
      const idx = headElements.indexOf(el);
      if (idx !== -1) headElements.splice(idx, 1);
      if (el.id) delete byId[el.id];
      el.parentNode = null;
      return el;
    }
  };
  const mockBody = { className: '' };
  const mockDoc = {
    head: mockHead,
    documentElement: mockHead,
    body: mockBody,
    createElement(tag) {
      return { tagName: tag, setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k]; } };
    },
    getElementById(id) {
      return byId[id] || null;
    },
    getElementsByClassName() { return []; }
  };

  const win = {
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}, addEventListener() {},
    document: mockDoc,
    mzdTweaks: { main_menu_loop: false, main_menu_coins_glow: true, theme: 'red' },
    MzdGuiResidents: { register(id, factory) { win.factory = factory; }, log() {} }
  };
  vm.runInNewContext(settingsHostSource, { window: win });
  vm.runInNewContext(residentSource, { window: win, document: mockDoc });

  // Initial state with theme: 'red' and main_menu_coins_glow: true
  assert.equal(byId['mzd-tweaks-base-css'] !== undefined, true, 'mzd-tweaks.css is always loaded');
  assert.equal(byId['mzd-tweaks-theme-common-css'], undefined, 'theme-common.css is not loaded when theme is red');
  assert.equal(byId['mzd-tweaks-theme-color-css'], undefined, 'theme color css is not loaded when theme is red');
  assert.equal(mockBody.className.indexOf('mzd-coins-glow') !== -1, true, 'mzd-coins-glow is on body when enabled');
  assert.equal(mockBody.className.indexOf('mzd-no-coins-glow'), -1, 'mzd-no-coins-glow is not on body');

  // Switch to Cobalt Blue
  let hostOptions = null;
  const originalCreate = win.MzdSettingsHost.create;
  win.MzdSettingsHost.create = (c, opts) => {
    hostOptions = opts;
    return originalCreate(c, opts);
  };
  const source = { messages: [], postMessage(message) { this.messages.push(plain(message)); } };
  const ctx = {
    requests: [],
    notes: [],
    options: null,
    handlers: {},
    current: { source: source, token: 'tok', frame: {} },
    logs: [],
    log(message) { this.logs.push(message); },
    notify(text, isError) { this.notes.push([text, isError]); },
    view() { return this.current; },
    onMessage(fn) { this.handlers.message = fn; },
    onViewClose(fn) { this.handlers.viewClose = fn; },
    onDispose(fn) { this.handlers.dispose = fn; },
    loadLanguage(fn) { if (typeof fn === 'function') fn(); },
    onServiceReady(fn) { this.handlers.ready = fn; },
    createNativeMenu(options) { this.options = options; return { close() {}, check() {}, owns: () => false }; },
    service: { request(op, args, cb) { ctx.requests.push({ op: op, args: plain(args), cb: cb }); } }
  };
  win.factory(ctx);
  hostOptions.onConfirmed({ theme: 'blue' });

  assert.equal(byId['mzd-tweaks-base-css'] !== undefined, true, 'mzd-tweaks.css remains loaded');
  assert.equal(byId['mzd-tweaks-theme-common-css'] !== undefined, true, 'theme-common.css is loaded when custom theme is blue');
  assert.equal(byId['mzd-tweaks-theme-color-css'] !== undefined, true, 'theme color css is loaded');
  assert.equal(mockBody.className.indexOf('mzd-theme-blue') !== -1, true, 'mzd-theme-blue is on body');
  assert.equal(mockBody.className.indexOf('mzd-coins-glow') !== -1, true, 'mzd-coins-glow remains on body');

  // Switch between two non-red themes (blue -> green)
  hostOptions.onConfirmed({ theme: 'green' });
  assert.equal(byId['mzd-tweaks-theme-common-css'] !== undefined, true, 'theme-common.css remains loaded');
  assert.equal(byId['mzd-tweaks-theme-color-css'].getAttribute('data-theme'), 'green', 'data-theme updated to green');
  assert.equal(byId['mzd-tweaks-theme-color-css'].href, '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/css/themes/theme-green.css', 'href updated to theme-green.css');
  assert.equal(mockBody.className.indexOf('mzd-theme-blue'), -1, 'old mzd-theme-blue class removed');
  assert.equal(mockBody.className.indexOf('mzd-theme-green') !== -1, true, 'new mzd-theme-green class added');

  hostOptions.onConfirmed({ theme: 'soul_red' });
  assert.equal(byId['mzd-tweaks-theme-color-css'].href, '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/css/themes/theme-soul_red.css', 'href updated to theme-soul_red.css');
  assert.equal(byId['mzd-tweaks-theme-common-css'] !== undefined, true, 'soul red uses theme-common.css');
  assert.equal(mockBody.className.indexOf('mzd-theme-soul_red') !== -1, true, 'mzd-theme-soul_red is on body');

  // Unrecognized theme falls back to factory red
  hostOptions.onConfirmed({ theme: 'bogus-theme' });
  assert.equal(byId['mzd-tweaks-theme-common-css'], undefined, 'unrecognized theme removes theme-common.css');
  assert.equal(byId['mzd-tweaks-theme-color-css'], undefined, 'unrecognized theme removes theme-color.css');
  assert.equal(mockBody.className.indexOf('mzd-theme-'), -1, 'unrecognized theme adds no theme class');

  // Re-apply blue before testing glow and red fallback
  hostOptions.onConfirmed({ theme: 'blue' });
  assert.equal(mockBody.className.indexOf('mzd-theme-blue') !== -1, true);

  // Disable main_menu_coins_glow
  hostOptions.onConfirmed({ main_menu_coins_glow: false });
  assert.equal(mockBody.className.indexOf('mzd-coins-glow'), -1, 'mzd-coins-glow is removed from body');
  assert.equal(mockBody.className.indexOf('mzd-no-coins-glow') !== -1, true, 'mzd-no-coins-glow is added to body');

  // Switch back to factory red
  hostOptions.onConfirmed({ theme: 'red' });
  assert.equal(byId['mzd-tweaks-base-css'] !== undefined, true, 'mzd-tweaks.css remains loaded');
  assert.equal(byId['mzd-tweaks-theme-common-css'], undefined, 'theme-common.css is unloaded when theme is red');
  assert.equal(byId['mzd-tweaks-theme-color-css'], undefined, 'theme color css is unloaded when theme is red');
  assert.equal(mockBody.className.indexOf('mzd-no-coins-glow') !== -1, true, 'mzd-no-coins-glow persists in factory red');

  // Test main_menu_coins_layout DOM classes
  hostOptions.onConfirmed({ main_menu_coins_layout: 'flat' });
  assert.equal(mockBody.className.indexOf('mzd-layout-flat') !== -1, true, 'mzd-layout-flat is added when flat layout is enabled');
  hostOptions.onConfirmed({ main_menu_coins_layout: 'ellipse' });
  assert.equal(mockBody.className.indexOf('mzd-layout-flat'), -1, 'mzd-layout-flat is removed when ellipse layout is selected');

  // Test main_menu_coins_size DOM classes
  hostOptions.onConfirmed({ main_menu_coins_size: 80 });
  assert.equal(mockBody.className.indexOf('mzd-coins-80') !== -1, true, 'mzd-coins-80 is added for 80% size');
  assert.equal(mockBody.className.indexOf('mzd-coins-60'), -1, 'mzd-coins-60 is not present');
  hostOptions.onConfirmed({ main_menu_coins_size: 60 });
  assert.equal(mockBody.className.indexOf('mzd-coins-80'), -1, 'mzd-coins-80 is removed when switching to 60%');
  assert.equal(mockBody.className.indexOf('mzd-coins-60') !== -1, true, 'mzd-coins-60 is added for 60% size');
  hostOptions.onConfirmed({ main_menu_coins_layout: 'vertical' });
  assert.equal(mockBody.className.indexOf('mzd-layout-vertical') !== -1, true, 'mzd-layout-vertical is added');
  assert.equal(mockBody.className.indexOf('mzd-coins-60'), -1, 'the vertical layout ignores the saved size');
  hostOptions.onConfirmed({ main_menu_coins_layout: 'flat' });
  assert.equal(mockBody.className.indexOf('mzd-layout-vertical'), -1, 'mzd-layout-vertical is removed');
  assert.equal(mockBody.className.indexOf('mzd-coins-60') !== -1, true, 'the saved size is used again in the flat layout');
  hostOptions.onConfirmed({ main_menu_coins_layout: 'ellipse' });
  hostOptions.onConfirmed({ main_menu_coins_size: 100 });
  assert.equal(mockBody.className.indexOf('mzd-coins-80'), -1, 'mzd-coins-80 is removed when reset to 100%');
  assert.equal(mockBody.className.indexOf('mzd-coins-60'), -1, 'mzd-coins-60 is removed when reset to 100%');

  const iconClasses = () => mockBody.className.split(' ').filter(c => c.indexOf('mzd-icon') === 0).sort();
  const assertFactoryIcons = why => {
    assert.deepEqual(iconClasses(), [], why + ' leaves no icon class');
    assert.equal(byId['mzd-tweaks-icon-sets-css'], undefined, why + ' unloads icon-sets.css');
    assert.equal(byId['mzd-tweaks-icon-pack-css'], undefined, why + ' unloads icon-pack.css');
  };
  const assertOriginalPackage = (set, why) => {
    assert.deepEqual(iconClasses(), ['mzd-icon-pack', 'mzd-icon-pack-stock', 'mzd-icons', 'mzd-icons-' + set], why + ' keeps the style');
    assert(byId['mzd-tweaks-icon-sets-css'], why + ' loads icon-sets.css');
    assert.equal(byId['mzd-tweaks-icon-pack-css'], undefined, why + ' leaves the status bar original');
  };
  hostOptions.onConfirmed({ icon_pack: 'stock', main_menu_icons: 'tile' });
  assertOriginalPackage('tile', 'a style with the original package');
  hostOptions.onConfirmed({ icon_pack: 'light' });
  assert.deepEqual(iconClasses(), ['mzd-icon-pack', 'mzd-icon-pack-light', 'mzd-icons', 'mzd-icons-tile'], 'the modern icons replace the original ones in the same style');
  assert.equal(byId['mzd-tweaks-icon-sets-css'].href, '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/css/icon-sets.css', 'icon-sets.css is loaded from the module assets');
  assert.equal(byId['mzd-tweaks-icon-pack-css'].href, '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/css/icon-pack.css', 'icon-pack.css is loaded from the module assets');
  hostOptions.onConfirmed({ icon_pack: 'solid' });
  assert.deepEqual(iconClasses(), ['mzd-icon-pack', 'mzd-icon-pack-solid', 'mzd-icons', 'mzd-icons-tile'], 'switching packages leaves no class of the previous package');
  hostOptions.onConfirmed({ main_menu_icons: 'minimal' });
  assert.deepEqual(iconClasses(), ['mzd-icon-pack', 'mzd-icon-pack-solid', 'mzd-icons', 'mzd-icons-minimal'], 'switching sets leaves no class of the previous set');
  assert.equal(mockBody.className.indexOf('-tile'), -1, 'no fragment of the previous set class remains');
  for (const unknown of ['stock', 'bogus', undefined]) {
    hostOptions.onConfirmed({ main_menu_icons: unknown });
    assert.deepEqual(iconClasses(), ['mzd-icon-pack', 'mzd-icon-pack-solid'], 'modern icons with the style ' + unknown + ' keep the factory coins');
    assert.equal(byId['mzd-tweaks-icon-sets-css'], undefined, 'the style ' + unknown + ' unloads icon-sets.css');
  }
  hostOptions.onConfirmed({ icon_pack: 'bogus' });
  assertFactoryIcons('an unknown icons package without a style');
  hostOptions.onConfirmed({ icon_pack: 'light', main_menu_icons: 'line' });
  hostOptions.onConfirmed({ icon_pack: 'stock' });
  assertOriginalPackage('line', 'going back to the original package');
  hostOptions.onConfirmed({ main_menu_icons: 'stock' });
  assertFactoryIcons('the original package and style');
}

{
  // Deferred applyTheme when document.body is initially null attaches only one DOMContentLoaded listener
  const byId = {};
  const mockHead = {
    appendChild(el) {
      if (el.id) byId[el.id] = el;
      el.parentNode = mockHead;
      return el;
    },
    removeChild(el) {
      if (el.id) delete byId[el.id];
      el.parentNode = null;
      return el;
    }
  };
  const domListeners = [];
  const deferDoc = {
    head: mockHead,
    documentElement: mockHead,
    body: null,
    addEventListener(name, fn) {
      if (name === 'DOMContentLoaded') domListeners.push(fn);
    },
    createElement(tag) {
      return { tagName: tag, setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k]; } };
    },
    getElementById(id) { return byId[id] || null; },
    getElementsByClassName() { return []; }
  };
  const deferWin = {
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}, addEventListener() {},
    document: deferDoc,
    mzdTweaks: { theme: 'purple' },
    MzdGuiResidents: { register(id, factory) { deferWin.factory = factory; }, log() {} }
  };
  let deferHostOptions = null;
  vm.runInNewContext(settingsHostSource, { window: deferWin });
  const origCreate = deferWin.MzdSettingsHost.create;
  deferWin.MzdSettingsHost.create = (c, opts) => { deferHostOptions = opts; return origCreate(c, opts); };
  vm.runInNewContext(residentSource, { window: deferWin, document: deferDoc });

  // Trigger another applyTheme before DOMContentLoaded while body is still null
  deferWin.factory({
    view: () => null, onMessage() {}, onViewClose() {}, onDispose() {}, loadLanguage() {},
    onServiceReady() {}, createNativeMenu() { return { close() {}, check() {}, owns: () => false }; },
    log() {}, notify() {}, service: { request() {} }
  });
  deferHostOptions.onConfirmed({ theme: 'cyan' });
  assert.equal(domListeners.length, 1, 'attaches only a single DOMContentLoaded listener when body is null');

  deferDoc.body = { className: '' };
  domListeners[0]();
  assert.equal(deferDoc.body.className.indexOf('mzd-theme-cyan') !== -1, true, 'deferred DOMContentLoaded applies latest theme');
  assert.equal(byId['mzd-tweaks-theme-color-css'].getAttribute('data-theme'), 'cyan');
}

{
  // Sharper text: body class and its stylesheet only while the option is on
  const byId = {};
  const head = {
    appendChild(el) {
      if (el.id) byId[el.id] = el;
      el.parentNode = head;
      return el;
    },
    removeChild(el) {
      if (el.id) delete byId[el.id];
      el.parentNode = null;
      return el;
    }
  };
  const doc = {
    head: head,
    documentElement: head,
    body: { className: 'mzdCommon' },
    addEventListener() {},
    createElement(tag) {
      return { tagName: tag, setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k]; } };
    },
    getElementById(id) { return byId[id] || null; },
    getElementsByClassName() { return []; }
  };
  const win = {
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}, addEventListener() {},
    document: doc,
    mzdTweaks: { theme: 'red', sharper_text: true },
    MzdGuiResidents: { register(id, factory) { win.factory = factory; }, log() {} }
  };
  let hostOptions = null;
  vm.runInNewContext(settingsHostSource, { window: win });
  const origCreate = win.MzdSettingsHost.create;
  win.MzdSettingsHost.create = (c, opts) => { hostOptions = opts; return origCreate(c, opts); };
  vm.runInNewContext(residentSource, { window: win, document: doc });
  win.factory({
    view: () => null, onMessage() {}, onViewClose() {}, onDispose() {}, loadLanguage() {},
    onServiceReady() {}, createNativeMenu() { return { close() {}, check() {}, owns: () => false }; },
    log() {}, notify() {}, service: { request() {} }
  });
  const sharperCss = 'mzd-tweaks-sharper-text-css';
  assert(/\bmzd-sharper-text\b/.test(doc.body.className), 'sharper text on at boot adds mzd-sharper-text');
  assert(byId[sharperCss] && /\/css\/sharper-text\.css$/.test(byId[sharperCss].href), 'sharper text on at boot loads sharper-text.css');
  assert(/\bmzdCommon\b/.test(doc.body.className), 'other body classes are kept');

  hostOptions.onConfirmed({ sharper_text: false });
  assert(!/\bmzd-sharper-text\b/.test(doc.body.className), 'sharper text off removes mzd-sharper-text');
  assert.equal(byId[sharperCss], undefined, 'sharper text off removes sharper-text.css');
  assert(/\bmzdCommon\b/.test(doc.body.className), 'other body classes are kept when it is turned off');

  hostOptions.onConfirmed({ sharper_text: true, theme: 'blue' });
  assert(/\bmzd-sharper-text\b/.test(doc.body.className) && /\bmzd-theme-blue\b/.test(doc.body.className),
    'sharper text works together with a theme');
  assert(byId[sharperCss], 'sharper text on again loads sharper-text.css');

  // Every rule of sharper-text.css applies only under body.mzd-sharper-text, and list grey is brightened.
  const sharperSource = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/sharper-text.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const selectorRe = /([^{}]+)\{[^{}]*\}/g;
  let rule, selectors = 0;
  while ((rule = selectorRe.exec(sharperSource))) {
    for (const sel of rule[1].split(',')) {
      assert(/^body\.mzd-sharper-text\b/.test(sel.trim()), 'sharper-text.css rule is scoped: ' + sel.trim());
      selectors += 1;
    }
  }
  assert(selectors > 200, 'sharper-text.css has the List2 color rules');
  assert(!/#c8c8c8/i.test(sharperSource), 'sharper-text.css leaves no #c8c8c8 grey');
  assert(/text-shadow:\s*0px 1px 0px #000/.test(sharperSource), 'sharper-text.css adds the text shadow');
  assert(!/!important/.test(sharperSource), 'sharper-text.css does not use !important');
}

{
  // Theme swatch classes in _getListItem and updateItems use appData.page/appData.id, strip unconditionally, and log errors
  function SwatchList2Ctrl() {
    this.parentDiv = { className: 'TemplateWithStatusLeft List2Tmplt mzd-custom-menu' };
    this.dataList = { itemCount: 0, items: [] };
    this.items = [];
    this.init();
  }
  SwatchList2Ctrl.prototype.init = function () { this.properties = {}; };
  SwatchList2Ctrl.prototype._getListItem = function (listItem, dataListIndex) {
    return listItem;
  };
  SwatchList2Ctrl.prototype.updateItems = function () {
    return 'updated';
  };

  const swatchLogs = [];
  const swatchDoc = { head: { appendChild() {} }, documentElement: {}, createElement() { return {}; }, getElementsByClassName() { return []; } };
  const swatchWin = {
    List2Ctrl: SwatchList2Ctrl,
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}, addEventListener() {},
    MzdGuiResidents: { register() {}, log(id, msg) { swatchLogs.push([id, msg]); } }
  };
  vm.runInNewContext(settingsHostSource, { window: swatchWin });
  vm.runInNewContext(residentSource, { window: swatchWin, document: swatchDoc });

  const ctrl = new swatchWin.List2Ctrl();
  // Reordered 2-item theme subpage (not 9 items, not positional)
  ctrl.dataList = {
    itemCount: 2,
    items: [
      { appData: { page: 'theme', id: 'theme-cyan' } },
      { appData: { page: 'theme', id: 'theme-blue' } }
    ]
  };
  const li0 = ctrl._getListItem({ className: 'ListItem style03' }, 0);
  const li1 = ctrl._getListItem({ className: 'ListItem style03' }, 1);
  assert.equal(li0.className, 'ListItem style03 mzd-theme-row mzd-theme-row-cyan', '_getListItem applies cyan swatch by appData.id');
  assert.equal(li1.className, 'ListItem style03 mzd-theme-row mzd-theme-row-blue', '_getListItem applies blue swatch by appData.id');

  // Unrecognized theme id does not add swatch class and strips stale class
  ctrl.dataList = {
    itemCount: 1,
    items: [{ appData: { page: 'theme', id: 'theme-neon' } }]
  };
  const liInvalid = ctrl._getListItem(li0, 0);
  assert.equal(liInvalid.className, 'ListItem style03', '_getListItem strips stale swatch class on invalid theme id');

  // updateItems applies swatch classes and then strips them unconditionally when leaving theme page
  ctrl.dataList = {
    itemCount: 2,
    items: [
      { appData: { page: 'theme', id: 'theme-gold' } },
      { appData: { page: 'theme', id: 'theme-pink' } }
    ]
  };
  ctrl.items = [
    { ref: 0, domElt: { className: 'ListItem style03' } },
    { ref: 1, domElt: { className: 'ListItem style03' } }
  ];
  assert.equal(ctrl.updateItems(), 'updated');
  assert.equal(ctrl.items[0].domElt.className, 'ListItem style03 mzd-theme-row mzd-theme-row-gold');
  assert.equal(ctrl.items[1].domElt.className, 'ListItem style03 mzd-theme-row mzd-theme-row-pink');

  // Switching to non-theme page strips swatch classes via updateItems
  ctrl.dataList = {
    itemCount: 2,
    items: [
      { appData: { page: 'home', id: 'list_loop' } },
      { appData: { page: 'home', id: 'theme_menu' } }
    ]
  };
  ctrl.updateItems();
  assert.equal(ctrl.items[0].domElt.className, 'ListItem style03', 'updateItems strips swatch class when not on theme page');
  assert.equal(ctrl.items[1].domElt.className, 'ListItem style03', 'updateItems strips swatch class on all rows');

  // Non-custom menu does not receive swatch classes even if appData matches
  ctrl.parentDiv.className = 'TemplateWithStatusLeft List2Tmplt';
  ctrl.dataList = { itemCount: 1, items: [{ appData: { page: 'theme', id: 'theme-red' } }] };
  ctrl.items = [{ ref: 0, domElt: { className: 'ListItem style03 mzd-theme-row mzd-theme-row-red' } }];
  ctrl.updateItems();
  assert.equal(ctrl.items[0].domElt.className, 'ListItem style03', 'non-custom menu strips and never adds swatch classes');

  // Exceptions in _getListItem and updateItems are logged via MzdGuiResidents.log
  const throwingElt = {
    get className() { throw new Error('DOM class error'); },
    set className(_) {}
  };
  ctrl.parentDiv.className = 'TemplateWithStatusLeft List2Tmplt mzd-custom-menu';
  ctrl._getListItem(throwingElt, 0);
  ctrl.items = [{ ref: 0, domElt: throwingElt }];
  ctrl.updateItems();
  assert.equal(swatchLogs.length, 2, 'exceptions in _getListItem and updateItems are logged');
  assert.equal(swatchLogs[0][0], 'mzd-tweaks');
  assert(swatchLogs[0][1].indexOf('DOM class error') !== -1);
  assert.equal(swatchLogs[1][0], 'mzd-tweaks');
  assert(swatchLogs[1][1].indexOf('DOM class error') !== -1);
}

{
  // DialPad2 call button keeps DialPad_CallIcon.png in both focused and active states across all themes
  const themeCommonCss = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/theme-common.css'), 'utf8');
  assert(
    /body\[class\*="mzd-theme-"\]\s+\.DialPad2Ctrl\.DialpadStyle02\s+\.callBtn\.focused,\s*body\[class\*="mzd-theme-"\]\s+\.DialPad2Ctrl\.DialpadStyle02\s+\.callBtn\.active\s*\{[^}]*background-position:\s*center center,\s*center center\s*!important;[^}]*background-repeat:\s*no-repeat,\s*no-repeat\s*!important;/s.test(themeCommonCss),
    'theme-common.css keeps centered no-repeat layers on callBtn.focused and callBtn.active'
  );

  const themes = ['blue', 'cyan', 'gold', 'green', 'orange', 'pink', 'purple', 'silver', 'soul_red'];
  for (const theme of themes) {
    const css = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/themes/theme-' + theme + '.css'), 'utf8');
    for (const state of ['focused', 'active']) {
      const ruleRe = new RegExp('body\\.mzd-theme-' + theme + '\\s+\\.DialPad2Ctrl\\.DialpadStyle02\\s+\\.callBtn\\.' + state + '\\s*\\{([^}]*)\\}');
      const match = css.match(ruleRe);
      assert(match, 'theme-' + theme + '.css defines .callBtn.' + state);
      const body = match[1];
      assert(
        body.includes('background-image: url(/jci/gui/common/controls/DialPad2/images/DialPad_CallIcon.png), -o-linear-gradient('),
        'theme-' + theme + '.css .callBtn.' + state + ' keeps DialPad_CallIcon.png with -o-linear-gradient'
      );
      assert(
        body.includes('background-image: url(/jci/gui/common/controls/DialPad2/images/DialPad_CallIcon.png), linear-gradient('),
        'theme-' + theme + '.css .callBtn.' + state + ' keeps DialPad_CallIcon.png with linear-gradient'
      );
    }
  }
  // Test Common.prototype.startTimedSbn and showStateSbn hooks for bluetooth_notification
  const calls = [];
  const stateCalls = [];
  const endCalls = [];
  function MockCommon() {}
  MockCommon.prototype.startTimedSbn = function (uiaId, sbnId, type, props) {
    calls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
  };
  MockCommon.prototype.showStateSbn = function (uiaId, sbnId, type, props) {
    stateCalls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
  };
  MockCommon.prototype.endStateSbn = function (uiaId, sbnId, type) {
    endCalls.push({ uiaId: uiaId, sbnId: sbnId, type: type });
  };
  const mockFw = { common: new MockCommon() };
  const page = residentPage({ bluetooth_notification: false }, { framework: mockFw, Common: MockCommon });

  // When bluetooth_notification is false, PhoneConnectionStatus, AudioConnectionStatus, and contacts import progress/success SBNs are suppressed:
  mockFw.common.startTimedSbn('btpairing', 'PhoneConnectionStatus', 'btConnecting', { text1Id: 'PhoneConnected' });
  mockFw.common.startTimedSbn('btpairing', 'PhoneConnectionStatus', 'btConnecting', { text1Id: 'PhoneDisconnected' });
  mockFw.common.startTimedSbn('btpairing', 'AudioConnectionStatus', 'btConnecting', { text1Id: 'AudioConnected' });
  mockFw.common.startTimedSbn('btpairing', 'AudioConnectionStatus', 'btConnecting', { text1Id: 'AudioDisconnected' });
  mockFw.common.showStateSbn('contacts', 'ImportedContactsStatus', 'deviceConnected', { text1Id: 'ConatctImport' });
  mockFw.common.startTimedSbn('contacts', 'ImportedContactsStatus', 'deviceConnected', { text1Id: 'ImportSuccessSbn' });
  assert.equal(calls.length, 0, 'Phone/Audio connection and contacts import success SBNs are suppressed when bluetooth_notification is false');
  assert.equal(stateCalls.length, 0, 'Contacts import progress state SBN is suppressed when bluetooth_notification is false');

  // ImportFailureSbn is NOT suppressed:
  mockFw.common.startTimedSbn('contacts', 'ImportedContactsStatus', 'deviceConnected', { text1Id: 'ImportFailureSbn' });
  assert.equal(calls.length, 1, 'ImportFailureSbn is not suppressed');
  assert.equal(calls[0].props.text1Id, 'ImportFailureSbn');

  // endStateSbn is never suppressed:
  mockFw.common.endStateSbn('contacts', 'ImportedContactsStatus', 'deviceConnected');
  assert.equal(endCalls.length, 1, 'endStateSbn is not suppressed');

  // PairingSuccessStatus is NOT suppressed:
  mockFw.common.startTimedSbn('btpairing', 'PairingSuccessStatus', 'btConnecting', { text1Id: 'PairingSuccess' });
  assert.equal(calls.length, 2, 'PairingSuccessStatus is not suppressed');
  assert.equal(calls[1].sbnId, 'PairingSuccessStatus');

  // Non-Bluetooth SBNs are NOT suppressed:
  mockFw.common.startTimedSbn('system', 'SomeSbn', 'typeE', {});
  mockFw.common.showStateSbn('system', 'StateSbn_vuiState', 'typeB', {});
  assert.equal(calls.length, 3, 'Non-bluetooth timed SBN is not suppressed');
  assert.equal(stateCalls.length, 1, 'Non-bluetooth state SBN is not suppressed');

  // When bluetooth_notification is true, Phone/Audio connection and contacts import SBNs pass through:
  page.win.mzdTweaks.bluetooth_notification = true;
  mockFw.common.startTimedSbn('btpairing', 'PhoneConnectionStatus', 'btConnecting', { text1Id: 'PhoneConnected' });
  mockFw.common.startTimedSbn('btpairing', 'AudioConnectionStatus', 'btConnecting', { text1Id: 'AudioConnected' });
  mockFw.common.showStateSbn('contacts', 'ImportedContactsStatus', 'deviceConnected', { text1Id: 'ConatctImport' });
  mockFw.common.startTimedSbn('contacts', 'ImportedContactsStatus', 'deviceConnected', { text1Id: 'ImportSuccessSbn' });
  assert.equal(calls.length, 6, 'Phone/Audio connection and contacts import finish SBNs pass through when bluetooth_notification is true');
  assert.equal(calls[3].sbnId, 'PhoneConnectionStatus');
  assert.equal(calls[4].sbnId, 'AudioConnectionStatus');
  assert.equal(calls[5].sbnId, 'ImportedContactsStatus');
  assert.equal(stateCalls.length, 2, 'Contacts import progress state SBN passes through when bluetooth_notification is true');
  assert.equal(stateCalls[1].sbnId, 'ImportedContactsStatus');
}

{
  // Test Common.prototype.showStateSbn hook for nav_notification
  const calls = [];
  const stateCalls = [];
  const endCalls = [];
  function MockCommon() {}
  MockCommon.prototype.startTimedSbn = function (uiaId, sbnId, type, props) {
    calls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
  };
  MockCommon.prototype.showStateSbn = function (uiaId, sbnId, type, props) {
    stateCalls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
  };
  MockCommon.prototype.endStateSbn = function (uiaId, sbnId, type) {
    endCalls.push({ uiaId: uiaId, sbnId: sbnId, type: type });
  };
  const mockFw = { common: new MockCommon() };
  const page = residentPage({ nav_notification: false }, { framework: mockFw, Common: MockCommon });

  // When nav_notification is false, street-only emnaviTurnByTurnStateSbn is suppressed and endStateSbn is called:
  mockFw.common.showStateSbn('emnavi', 'emnaviTurnByTurnStateSbn', 'navigationNear', {
    sbnStyle: 'Style05',
    hasManeuverIcon: false,
    hasManeuverDistance: false,
    text3: 'Main St'
  });
  assert.equal(stateCalls.length, 0, 'Street-only navigation SBN is suppressed when nav_notification is false');
  assert.equal(endCalls.length, 1, 'Suppressing street-only navigation SBN ends any active turn-by-turn SBN');
  assert.deepEqual(endCalls[0], { uiaId: 'emnavi', sbnId: 'emnaviTurnByTurnStateSbn', type: 'navigationNear' });

  // Active turn-by-turn guidance SBNs (with maneuver icon or distance) are NOT suppressed:
  mockFw.common.showStateSbn('emnavi', 'emnaviTurnByTurnStateSbn', 'navigationNear', {
    sbnStyle: 'Style05',
    hasManeuverIcon: true,
    hasManeuverDistance: false,
    text3: 'Main St'
  });
  mockFw.common.showStateSbn('emnavi', 'emnaviTurnByTurnStateSbn', 'navigationFar', {
    sbnStyle: 'Style05',
    hasManeuverIcon: false,
    hasManeuverDistance: true,
    text1SubMap: { value: 200, spacing: '' },
    text3: 'Main St'
  });
  assert.equal(stateCalls.length, 2, 'Active turn-by-turn SBNs are not suppressed when nav_notification is false');

  // Other emnavi SBNs (SD card, ETC) and endStateSbn are NOT suppressed:
  mockFw.common.startTimedSbn('emnavi', 'emnaviSDCardSbn', 'deviceConnected', { text1Id: 'SDCradInserted' });
  mockFw.common.endStateSbn('emnavi', 'emnaviTurnByTurnStateSbn', 'navigationNear');
  assert.equal(calls.length, 1, 'emnavi SD card SBN is not suppressed');
  assert.equal(endCalls.length, 2, 'explicit endStateSbn is not suppressed');

  // When nav_notification is true, street-only emnaviTurnByTurnStateSbn passes through:
  page.win.mzdTweaks.nav_notification = true;
  mockFw.common.showStateSbn('emnavi', 'emnaviTurnByTurnStateSbn', 'navigationNear', {
    sbnStyle: 'Style05',
    hasManeuverIcon: false,
    hasManeuverDistance: false,
    text3: 'Main St'
  });
  assert.equal(stateCalls.length, 3, 'Street-only navigation SBN passes through when nav_notification is true');
}

{
  // Test Common.prototype.startTimedSbn hook for aa_cp_notification
  const calls = [];
  function MockCommon() {}
  MockCommon.prototype.startTimedSbn = function (uiaId, sbnId, type, props) {
    calls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
  };
  MockCommon.prototype.showStateSbn = function () {};
  const mockFw = { common: new MockCommon() };
  const page = residentPage({ aa_cp_notification: false }, { framework: mockFw, Common: MockCommon });

  // When aa_cp_notification is false, AndroidAutoConnected and CarPlay_ConnectionStatus_Sbn are suppressed:
  mockFw.common.startTimedSbn('androidauto', 'AndroidAutoConnected', 'deviceConnected', { text1Id: 'ADAutoConnect' });
  mockFw.common.startTimedSbn('carplay', 'CarPlay_ConnectionStatus_Sbn', 'deviceConnected', { text1Id: 'AppleCarPlayConnected' });
  assert.equal(calls.length, 0, 'AA/CP connection SBNs are suppressed when aa_cp_notification is false');

  // Error/failure SBNs in androidauto and carplay are NOT suppressed:
  mockFw.common.startTimedSbn('androidauto', 'NotResponding', 'errorNotification', { text1Id: 'ADAutoNotRes' });
  mockFw.common.startTimedSbn('carplay', 'CarPlay_SessionFailure_Sbn', 'errorNotification', { text1Id: 'CarPlayFailed' });
  assert.equal(calls.length, 2, 'AA/CP error SBNs are not suppressed when aa_cp_notification is false');

  // When aa_cp_notification is true, AA/CP connection SBNs pass through:
  page.win.mzdTweaks.aa_cp_notification = true;
  mockFw.common.startTimedSbn('androidauto', 'AndroidAutoConnected', 'deviceConnected', { text1Id: 'ADAutoConnect' });
  mockFw.common.startTimedSbn('carplay', 'CarPlay_ConnectionStatus_Sbn', 'deviceConnected', { text1Id: 'AppleCarPlayConnected' });
  assert.equal(calls.length, 4, 'AA/CP connection SBNs pass through when aa_cp_notification is true');
}

{
  // Test Common.prototype.startTimedSbn hook for nav_sd_notification
  const calls = [];
  function MockCommon() {}
  MockCommon.prototype.startTimedSbn = function (uiaId, sbnId, type, props) {
    calls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
  };
  MockCommon.prototype.showStateSbn = function () {};
  const mockFw = { common: new MockCommon() };
  const page = residentPage({ nav_sd_notification: false }, { framework: mockFw, Common: MockCommon });

  // When nav_sd_notification is false, emnaviSDCardSbn with SDCradInserted is suppressed:
  mockFw.common.startTimedSbn('emnavi', 'emnaviSDCardSbn', 'deviceConnected', { sbnStyle: 'Style02', text1Id: 'SDCradInserted', imagePath1: 'IcnSbnSdCard.png' });
  assert.equal(calls.length, 0, 'SD card inserted SBN is suppressed when nav_sd_notification is false');

  // SD card removed, invalid SD card, and other emnavi SBNs are NOT suppressed:
  mockFw.common.startTimedSbn('emnavi', 'emnaviSDCardSbn', 'deviceRemoved', { sbnStyle: 'Style02', text1Id: 'SDCradRemoved', imagePath1: 'IcnSbnSdCard.png' });
  mockFw.common.startTimedSbn('emnavi', 'emnaviSDCardSbn', 'errorNotification', { sbnStyle: 'Style02', text1Id: 'SDCardInvalid', imagePath1: 'IcnSbnSdCard.png' });
  mockFw.common.startTimedSbn('emnavi', 'emnaviETCNotif1', 'driverId', { sbnStyle: 'Style01', text1: 'ETC' });
  assert.equal(calls.length, 3, 'SD card removed, invalid, and other emnavi SBNs are not suppressed when nav_sd_notification is false');

  // When nav_sd_notification is true, SDCradInserted passes through:
  page.win.mzdTweaks.nav_sd_notification = true;
  mockFw.common.startTimedSbn('emnavi', 'emnaviSDCardSbn', 'deviceConnected', { sbnStyle: 'Style02', text1Id: 'SDCradInserted', imagePath1: 'IcnSbnSdCard.png' });
  assert.equal(calls.length, 4, 'SD card inserted SBN passes through when nav_sd_notification is true');
}

{
  // Vertical layout: up/down tilts move through the main menu, left/right tilts go to the
  // Android Auto / CarPlay button and back. The fakes route and answer events like the factory code.
  function makeMenu() {
    let index = 2, lastStart = '';
    const menu = { focused: true, holding: false, selected: 0, index: () => index };
    const starts = { leftStart: -1, rightStart: 1 };
    menu.handleControllerEvent = (event) => {
      if (event === 'lostFocus') { menu.focused = false; return 'consumed'; }
      if (event === 'acceptFocusFromTop') { menu.focused = true; return 'consumed'; }
      if (starts[event]) {
        index = Math.max(0, Math.min(4, index + starts[event]));
        lastStart = event;
        menu.holding = true;
      } else if (event === 'left' || event === 'right') {
        if (lastStart === event + 'Start') { menu.holding = false; }
        lastStart = '';
      } else if (event === 'cw') {
        index++;
      } else if (event === 'ccw') {
        index--;
      } else if (event === 'select') {
        menu.selected++;
      } else if (event === 'upStart') {
        lastStart = '';
        return 'giveFocusUp';
      } else if (event !== 'up') {
        return 'ignored';
      }
      return 'consumed';
    };
    return menu;
  }
  function makeButton() {
    let pressed = false;
    const button = { hasFocus: false, selected: 0 };
    const gives = { left: 'giveFocusLeft', right: 'giveFocusRight', up: 'giveFocusUp', down: 'giveFocusDown' };
    button.handleControllerEvent = (event) => {
      if (event === 'acceptFocusFromBottom') { button.hasFocus = true; return 'consumed'; }
      if (event === 'lostFocus') { button.hasFocus = false; pressed = false; return 'consumed'; }
      if (event === 'selectStart') { pressed = true; return 'consumed'; }
      if (event === 'select') {
        if (pressed) { pressed = false; button.selected++; }
        return 'consumed';
      }
      return gives[event] || null;
    };
    return button;
  }
  function Common(control, isMainMenu, button) {
    this.seen = [];
    this._cachedTemplate = { handleControllerEvent: control.handleControllerEvent };
    if (isMainMenu) { this._cachedTemplate.mainMenuControl = control; }
    this.statusBar = { remoteUiBtn: button, handleControllerEvent: event => button.handleControllerEvent(event) };
  }
  Common.prototype.startTimedSbn = function () {};
  Common.prototype.handleControllerEvent = function (event, firstEvent) {
    this.seen.push(event);
    if (firstEvent) { return; }
    const button = this.statusBar.remoteUiBtn, template = this._cachedTemplate;
    if (button && button.hasFocus) {
      if (this.statusBar.handleControllerEvent(event) === 'giveFocusDown' &&
          template.handleControllerEvent('acceptFocusFromTop') === 'consumed') {
        this.statusBar.handleControllerEvent('lostFocus');
      }
    } else if (template.handleControllerEvent(event) === 'giveFocusUp' && button) {
      button.handleControllerEvent('acceptFocusFromBottom');
      template.handleControllerEvent('lostFocus');
    }
  };
  const page = residentPage({ main_menu_coins_layout: 'vertical' }, { Common: Common });
  const tilt = (common, direction) => {
    common.handleControllerEvent(direction + 'Start');
    common.handleControllerEvent(direction);
  };
  const make = (isMainMenu, withButton) => {
    const menu = makeMenu(), button = withButton ? makeButton() : null;
    return { menu, button, common: new Common(menu, isMainMenu, button) };
  };

  let { menu, button, common } = make(true, true);
  common.handleControllerEvent('downStart');
  assert.equal(menu.index(), 3, 'tilt down selects the next row');
  assert.equal(menu.holding, true, 'holding the tilt keeps moving');
  common.handleControllerEvent('down');
  assert.equal(menu.holding, false, 'releasing the tilt stops it');
  common.handleControllerEvent('upStart');
  assert.equal(menu.index(), 2, 'tilt up selects the previous row');
  common.handleControllerEvent('up');
  assert.equal(menu.holding, false);
  assert.equal(button.hasFocus, false, 'tilt up does not leave the menu');
  common.handleControllerEvent('cw');
  assert.equal(menu.index(), 3, 'turning the knob is unchanged');
  common.handleControllerEvent('ccw');
  assert.equal(menu.index(), 2, 'turning the knob counter-clockwise is unchanged');

  for (const there of ['left', 'right']) {
    for (const back of ['left', 'right', 'down']) {
      tilt(common, there);
      assert.equal(button.hasFocus, true, 'tilt ' + there + ' selects the button and its release keeps it');
      assert.equal(menu.focused, false);
      common.handleControllerEvent('selectStart');
      common.handleControllerEvent('select');
      tilt(common, 'up');
      assert.equal(button.hasFocus, true, 'tilt up stays on the button');
      tilt(common, back);
      assert.equal(button.hasFocus, false, 'tilt ' + back + ' returns to the menu');
      assert.equal(menu.focused, true);
      assert.equal(menu.index(), 2, 'the same row is selected again');
      assert.equal(menu.holding, false);
    }
  }
  assert.equal(button.selected, 6, 'a press opens the focused button');
  assert.equal(menu.selected, 0);

  common.handleControllerEvent('downStart', true);
  assert.equal(menu.index(), 2, 'the first event after touch is still thrown away');

  ({ menu, button, common } = make(true, false));
  tilt(common, 'left');
  tilt(common, 'right');
  assert.equal(menu.focused, true, 'without the button the menu keeps the focus');
  assert.equal(menu.index(), 2);

  const directions = ['left', 'right', 'up', 'down'];
  const factory = [].concat(...directions.map(d => [d + 'Start', d]));
  ({ common } = make(false, true));
  directions.forEach(d => tilt(common, d));
  assert.deepEqual(common.seen, factory, 'other screens get the factory events');
  for (const layout of ['ellipse', 'flat']) {
    page.win.mzdTweaks.main_menu_coins_layout = layout;
    ({ common } = make(true, true));
    directions.forEach(d => tilt(common, d));
    assert.deepEqual(common.seen, factory, 'the layout ' + layout + ' gets the factory events');
  }
}

{
  // Test Object.getPrototypeOf(framework.common) fallback when Common is absent
  const calls = [];
  const stateCalls = [];
  const commonProto = {
    startTimedSbn(uiaId, sbnId, type, props) {
      calls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
    },
    showStateSbn(uiaId, sbnId, type, props) {
      stateCalls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
    }
  };
  const mockFw = { common: Object.create(commonProto) };
  const page = residentPage({ bluetooth_notification: false }, { framework: mockFw });

  mockFw.common.startTimedSbn('btpairing', 'PhoneConnectionStatus', 'btConnecting', { text1Id: 'PhoneConnected' });
  mockFw.common.startTimedSbn('btpairing', 'AudioConnectionStatus', 'btConnecting', { text1Id: 'AudioConnected' });
  mockFw.common.showStateSbn('contacts', 'ImportedContactsStatus', 'deviceConnected', { text1Id: 'ConatctImport' });
  mockFw.common.startTimedSbn('contacts', 'ImportedContactsStatus', 'deviceConnected', { text1Id: 'ImportSuccessSbn' });
  assert.equal(calls.length, 0, 'fallback prototype hook suppresses BT connection and contacts import finish SBNs when Common is absent');
  assert.equal(stateCalls.length, 0, 'fallback prototype hook suppresses contacts import state SBN when Common is absent');

  mockFw.common.startTimedSbn('btpairing', 'PairingSuccessStatus', 'btConnecting', { text1Id: 'PairingSuccess' });
  assert.equal(calls.length, 1, 'fallback prototype hook passes non-connection SBNs');

  page.win.mzdTweaks.bluetooth_notification = true;
  mockFw.common.startTimedSbn('btpairing', 'PhoneConnectionStatus', 'btConnecting', { text1Id: 'PhoneConnected' });
  mockFw.common.showStateSbn('contacts', 'ImportedContactsStatus', 'deviceConnected', { text1Id: 'ConatctImport' });
  assert.equal(calls.length, 2, 'fallback prototype hook passes BT connection SBNs when enabled');
  assert.equal(stateCalls.length, 1, 'fallback prototype hook passes contacts import state SBN when enabled');
}

{
  // Test Object.getPrototypeOf(framework.common) fallback when Common.prototype exists without startTimedSbn
  const calls = [];
  function EmptyCommon() {}
  const actualProto = {
    startTimedSbn(uiaId, sbnId, type, props) {
      calls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
    }
  };
  const mockFw = { common: Object.create(actualProto) };
  const page = residentPage({ bluetooth_notification: false }, { framework: mockFw, Common: EmptyCommon });

  mockFw.common.startTimedSbn('btpairing', 'PhoneConnectionStatus', 'btConnecting', { text1Id: 'PhoneConnected' });
  mockFw.common.startTimedSbn('btpairing', 'AudioConnectionStatus', 'btConnecting', { text1Id: 'AudioConnected' });
  assert.equal(calls.length, 0, 'falls back to Object.getPrototypeOf(framework.common) when Common.prototype lacks startTimedSbn');
  assert.equal(actualProto._mzdTweaksBtHooked, true, 'actual prototype is marked hooked');
  assert.equal(EmptyCommon.prototype._mzdTweaksBtHooked, undefined, 'EmptyCommon.prototype is not marked hooked');

  page.win.mzdTweaks.bluetooth_notification = true;
  mockFw.common.startTimedSbn('btpairing', 'AudioConnectionStatus', 'btConnecting', { text1Id: 'AudioConnected' });
  assert.equal(calls.length, 1, 'fallback prototype hook passes BT connection SBNs when enabled');
}

{
  // Test framework.common own-property startTimedSbn when Common is absent
  const calls = [];
  const mockFw = {
    common: {
      startTimedSbn(uiaId, sbnId, type, props) {
        calls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
      }
    }
  };
  const page = residentPage({ bluetooth_notification: false }, { framework: mockFw });

  mockFw.common.startTimedSbn('btpairing', 'PhoneConnectionStatus', 'btConnecting', { text1Id: 'PhoneConnected' });
  mockFw.common.startTimedSbn('btpairing', 'AudioConnectionStatus', 'btConnecting', { text1Id: 'AudioConnected' });
  assert.equal(calls.length, 0, 'own-property framework.common.startTimedSbn suppresses BT connection SBNs');

  mockFw.common.startTimedSbn('system', 'SomeSbn', 'typeE', {});
  assert.equal(calls.length, 1, 'own-property hook passes non-BT SBNs');

  page.win.mzdTweaks.bluetooth_notification = true;
  mockFw.common.startTimedSbn('btpairing', 'PhoneConnectionStatus', 'btConnecting', { text1Id: 'PhoneConnected' });
  assert.equal(calls.length, 2, 'own-property hook passes BT connection SBNs when enabled');
}

{
  // Test framework.common own-property startTimedSbn when Common.prototype is ALSO hooked (no prototype shadowing bug)
  const protoCalls = [];
  const ownCalls = [];
  function ShadowCommon() {}
  ShadowCommon.prototype.startTimedSbn = function (uiaId, sbnId, type, props) {
    protoCalls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
  };
  const fwCommon = new ShadowCommon();
  fwCommon.startTimedSbn = function (uiaId, sbnId, type, props) {
    ownCalls.push({ uiaId: uiaId, sbnId: sbnId, type: type, props: props });
  };
  const mockFw = { common: fwCommon };
  const page = residentPage({ bluetooth_notification: false }, { framework: mockFw, Common: ShadowCommon });

  assert.equal(ShadowCommon.prototype._mzdTweaksBtHooked, true, 'Common.prototype is hooked');
  assert.equal(Object.prototype.hasOwnProperty.call(fwCommon, '_mzdTweaksBtHooked'), true,
    'framework.common receives own _mzdTweaksBtHooked even when Common.prototype._mzdTweaksBtHooked is true');

  fwCommon.startTimedSbn('btpairing', 'PhoneConnectionStatus', 'btConnecting', { text1Id: 'PhoneConnected' });
  fwCommon.startTimedSbn('btpairing', 'AudioConnectionStatus', 'btConnecting', { text1Id: 'AudioConnected' });
  assert.equal(ownCalls.length, 0, 'own-property startTimedSbn suppresses BT connection SBNs even when Common.prototype is hooked');
  assert.equal(protoCalls.length, 0, 'prototype startTimedSbn is not called by own-property method');

  fwCommon.startTimedSbn('btpairing', 'PairingSuccessStatus', 'btConnecting', { text1Id: 'PairingSuccess' });
  assert.equal(ownCalls.length, 1, 'own-property hook passes non-connection SBNs');

  page.win.mzdTweaks.bluetooth_notification = true;
  fwCommon.startTimedSbn('btpairing', 'PhoneConnectionStatus', 'btConnecting', { text1Id: 'PhoneConnected' });
  assert.equal(ownCalls.length, 2, 'own-property hook passes BT connection SBNs when enabled');
}

// MainMenuCtrl custom order runtime test: _coins & DOM reordering, positional classes, native label/selectCallback, and live reset
{
  function makeTestEl(cls) {
    const el = {
      className: cls || '',
      children: [],
      style: {},
      offsetLeft: 0,
      offsetTop: 0,
      offsetWidth: 142,
      offsetHeight: 152,
      _listeners: {},
      appendChild(child) {
        const idx = this.children.indexOf(child);
        if (idx !== -1) this.children.splice(idx, 1);
        this.children.push(child);
        child.parent = this;
        return child;
      },
      insertBefore(child, before) {
        const idx = this.children.indexOf(child);
        if (idx !== -1) this.children.splice(idx, 1);
        this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, child);
        child.parent = this;
        return child;
      },
      get nextSibling() {
        return this.parent ? this.parent.children[this.parent.children.indexOf(this) + 1] || null : null;
      },
      addEventListener(type, fn) {
        if (!this._listeners[type]) this._listeners[type] = [];
        this._listeners[type].push(fn);
      },
      removeEventListener(type, fn) {
        if (!this._listeners[type]) return;
        this._listeners[type] = this._listeners[type].filter(f => f !== fn);
      }
    };
    el.classList = {
      add(c) {
        const parts = el.className ? el.className.split(/\s+/) : [];
        if (parts.indexOf(c) === -1) {
          parts.push(c);
          el.className = parts.join(' ');
        }
      },
      remove(c) {
        const parts = el.className ? el.className.split(/\s+/) : [];
        el.className = parts.filter(p => p !== c).join(' ');
      },
      contains(c) {
        const parts = el.className ? el.className.split(/\s+/) : [];
        return parts.indexOf(c) !== -1;
      }
    };
    return el;
  }

  const sentEvents = [];
  const locStrings = {
    Applications: 'Aplikacje',
    Entertainment: 'Rozrywka',
    Communication: 'Komunikacja',
    NavigationTitle: 'Nawigacja',
    Settings: 'Ustawienia'
  };
  let liveCtrl = null;
  const mockFw = {
    sendEventToMmui(uiaId, eventId, params) {
      sentEvents.push({ uiaId, eventId, params });
    },
    getAppInstance(id) {
      if (id === 'system') {
        return { _currentContextTemplate: { mainMenuControl: liveCtrl } };
      }
      return null;
    },
    localize: {
      getLocStr(app, id) {
        return locStrings[id] || id;
      }
    }
  };

  function FakeMainMenuCtrl(uiaId, parentDiv, controlId, properties) {
    this.uiaId = uiaId || 'system';
    this.controlId = controlId || 'MainMenuCtrl';
    this.properties = properties || {};
    this._coins = [
      { key: 'App', focusTranslateX: 30,  focusTranslateY: -53, hasFocus: false, nameId: 'Applications' },
      { key: 'Ent', focusTranslateX: -15, focusTranslateY: -30, hasFocus: false, nameId: 'Entertainment' },
      { key: 'Com', focusTranslateX: -15, focusTranslateY: -30, hasFocus: false, nameId: 'Communication' },
      { key: 'Nav', focusTranslateX: -15, focusTranslateY: -30, hasFocus: false, nameId: 'NavigationTitle' },
      { key: 'Set', focusTranslateX: -58, focusTranslateY: -53, hasFocus: false, nameId: 'Settings' }
    ];
    this._fullyHighlightedIndex = null;
    this._hitAreaComputes = 0;
    this.createStructure();
    if (parentDiv && parentDiv.appendChild) parentDiv.appendChild(this.divElt);
    this.init();
  }
  FakeMainMenuCtrl.prototype.createStructure = function () {
    this.divElt = makeTestEl('MainMenuCtrl');
    const ellipse = makeTestEl('MainMenuCtrlEllipse');
    this.divElt.appendChild(ellipse);
    for (let i = 0; i < this._coins.length; i++) {
      const key = this._coins[i].key;
      const coinDiv = makeTestEl('MainMenuCtrl' + key + 'Div');
      coinDiv.appendChild(makeTestEl('MainMenuCtrl' + key + 'Focus'));
      coinDiv.appendChild(makeTestEl('MainMenuCtrl' + key + 'Normal'));
      this._coins[i].div = coinDiv;
      this._coins[i].highlight = makeTestEl('MainMenuCtrl' + key + 'Highlight');
      this._coins[i].setHighlightEndBinder = this._setHighlightEnd.bind(this, i);
      coinDiv.addEventListener('OTransitionEnd', this._coins[i].setHighlightEndBinder, false);
    }
    this.divElt.appendChild(this._coins[1].highlight);
    this.divElt.appendChild(this._coins[2].highlight);
    this.divElt.appendChild(this._coins[3].highlight);
    this.divElt.appendChild(this._coins[1].div);
    this.divElt.appendChild(this._coins[2].div);
    this.divElt.appendChild(this._coins[3].div);
    this.divElt.appendChild(this._coins[4].highlight);
    this.divElt.appendChild(this._coins[4].div);
    this.divElt.appendChild(this._coins[0].highlight);
    this.divElt.appendChild(this._coins[0].div);
    this._iconNameDiv = makeTestEl('MainMenuCtrlIconName');
    this.divElt.appendChild(this._iconNameDiv);
  };
  FakeMainMenuCtrl.prototype.init = function () {
    for (let i = 0; i < this._coins.length; i++) {
      this._computeHitAreas(this._coins[i]);
    }
    this._setFocus(2);
  };
  FakeMainMenuCtrl.prototype._computeHitAreas = function (coin) {
    this._hitAreaComputes++;
    const slotMatch = coin.div.className.match(/\bmzd-coin-(\d)\b/);
    const slot = slotMatch ? Number(slotMatch[1]) : 1;
    const lefts = [-35, 105, 330, 549, 721];
    coin.div.offsetLeft = lefts[slot - 1];
    coin.normalHitArea = { x: coin.div.offsetLeft + 71, y: 200, r2: 4900 };
    coin.focusHitArea = { x: coin.div.offsetLeft + 71 + coin.focusTranslateX, y: 200 + coin.focusTranslateY, r2: 7056 };
    coin.currentHitArea = coin.normalHitArea;
  };
  FakeMainMenuCtrl.prototype._getFocus = function () {
    for (let i = 0; i < this._coins.length; i++) {
      if (this._coins[i].hasFocus) return i;
    }
    return -1;
  };
  FakeMainMenuCtrl.prototype._setFocus = function (idx) {
    for (let i = 0; i < this._coins.length; i++) {
      this._coins[i].hasFocus = (i === idx);
    }
  };
  FakeMainMenuCtrl.prototype._setHighlight = function (idx) {
    if (this._fullyHighlightedIndex !== idx) {
      this._fullyHighlightedIndex = null;
      let name = '';
      for (let i = 0; i < this._coins.length; i++) {
        if (i === idx) {
          this._coins[i].div.classList.add('MainMenuCtrlCoinFocus');
          this._coins[i].highlight.classList.add('Visible');
          this._coins[i].currentHitArea = this._coins[i].focusHitArea;
          name = mockFw.localize.getLocStr(this.uiaId, this._coins[i].nameId);
        } else if (this._coins[i].highlight.style.opacity !== '0') {
          this._coins[i].div.classList.remove('MainMenuCtrlCoinFocus');
          this._coins[i].highlight.classList.remove('Visible');
          this._coins[i].currentHitArea = this._coins[i].normalHitArea;
        }
      }
      if (name !== '') {
        this._iconNameDiv.innerHTML = name;
      }
    }
  };
  FakeMainMenuCtrl.prototype._setHighlightEnd = function (index) {
    this._fullyHighlightedIndex = index;
  };
  FakeMainMenuCtrl.prototype._offsetFocus = function (dir) {
    const d = (dir === -1 || dir === 'left') ? -1 : (dir === 1 || dir === 'right') ? 1 : 0;
    const next = Math.max(0, Math.min(4, this._getFocus() + d));
    if (next !== this._getFocus()) {
      this._setFocus(next);
      this._setHighlight(next);
    }
  };
  FakeMainMenuCtrl.prototype._invokeSelectCallback = function (index) {
    const icon = this._coins[index].key.toLowerCase();
    const eventMap = {
      app: 'SelectApplications',
      ent: 'SelectEntertainment',
      com: 'SelectCommunication',
      nav: 'SelectNavigation',
      set: 'SelectSettings'
    };
    mockFw.sendEventToMmui('system', eventMap[icon]);
  };
  FakeMainMenuCtrl.prototype._hitTestEvent = function () { return 'factory'; };
  FakeMainMenuCtrl.prototype.cleanUp = function () {
    for (let i = 0; i < this._coins.length; i++) {
      this._coins[i].div.removeEventListener('OTransitionEnd', this._coins[i].setHighlightEndBinder, false);
    }
  };

  const mockBody = { className: '' };
  const page = residentPage({
    main_menu_order_custom: true,
    main_menu_order: {
      main_menu_set: 0,
      main_menu_nav: 1,
      main_menu_com: 2,
      main_menu_ent: 3,
      main_menu_app: 4
    }
  }, {
    MainMenuCtrl: FakeMainMenuCtrl,
    framework: mockFw,
    body: mockBody,
    createElement: () => makeTestEl('')
  });

  // sendEventToMmui is NOT wrapped for main menu order
  assert.equal(page.win.framework._mzdTweaksSendHooked, undefined, 'framework.sendEventToMmui is not wrapped');
  assert.equal(mockBody.className.indexOf('mzd-main-menu-custom') !== -1, true, 'body has mzd-main-menu-custom');

  const ctrl = new page.win.MainMenuCtrl('system', makeTestEl('MainMenuTmplt'), 'MainMenuCtrl', {});
  liveCtrl = ctrl;

  // _coins reordered to [Set, Nav, Com, Ent, App] with slot focusTranslate values
  assert.deepEqual(ctrl._coins.map(c => c.key), ['Set', 'Nav', 'Com', 'Ent', 'App']);
  assert.equal(ctrl._coins[0].focusTranslateX, 30);
  assert.equal(ctrl._coins[0].focusTranslateY, -53);
  assert.equal(ctrl._coins[4].focusTranslateX, -58);
  assert.equal(ctrl._coins[4].focusTranslateY, -53);

  // Positional classes applied to coin divs and highlights
  for (let s = 0; s < 5; s++) {
    assert(ctrl._coins[s].div.classList.contains('mzd-coin'), 'coin ' + s + ' has mzd-coin');
    assert(ctrl._coins[s].div.classList.contains('mzd-coin-' + (s + 1)), 'coin ' + s + ' has mzd-coin-' + (s + 1));
    assert(ctrl._coins[s].highlight.classList.contains('mzd-coin-highlight'), 'highlight ' + s + ' has mzd-coin-highlight');
    assert(ctrl._coins[s].highlight.classList.contains('mzd-coin-highlight-' + (s + 1)), 'highlight ' + s + ' has mzd-coin-highlight-' + (s + 1));
  }

  // DOM children really reordered in OEM z-order [1, 2, 3] highlights, [1, 2, 3] divs, [4], [0], IconName
  assert.deepEqual(
    ctrl.divElt.children.map(el => el.className.split(' ')[0]),
    [
      'MainMenuCtrlEllipse',
      'MainMenuCtrlNavHighlight', 'MainMenuCtrlComHighlight', 'MainMenuCtrlEntHighlight',
      'MainMenuCtrlNavDiv', 'MainMenuCtrlComDiv', 'MainMenuCtrlEntDiv',
      'MainMenuCtrlAppHighlight', 'MainMenuCtrlAppDiv',
      'MainMenuCtrlSetHighlight', 'MainMenuCtrlSetDiv',
      'MainMenuCtrlIconName'
    ]
  );

  // Initial focus is slot 2 (Com), navigating left to slot 0 highlights Set natively
  ctrl._setHighlight(2);
  assert.equal(ctrl._iconNameDiv.innerHTML, 'Komunikacja');
  ctrl._offsetFocus(-1);
  assert.equal(ctrl._getFocus(), 1);
  assert.equal(ctrl._iconNameDiv.innerHTML, 'Nawigacja');
  ctrl._offsetFocus(-1);
  assert.equal(ctrl._getFocus(), 0);
  assert.equal(ctrl._iconNameDiv.innerHTML, 'Ustawienia');
  assert(ctrl._coins[0].div.classList.contains('MainMenuCtrlCoinFocus'));

  // Selecting slot 0 invokes SelectSettings natively via _coins[0].key
  ctrl._invokeSelectCallback(0);
  assert.deepEqual(sentEvents[0], { uiaId: 'system', eventId: 'SelectSettings', params: undefined });

  // Live toggle back to default order reorders _coins, DOM, classes, hit areas, and OTransitionEnd binders
  page.win.mzdTweaks.main_menu_order_custom = false;
  const computesBefore = ctrl._hitAreaComputes;
  page.win.mzdTweaksApplyMainMenuOrder();
  assert.equal(mockBody.className.indexOf('mzd-main-menu-custom'), -1, 'mzd-main-menu-custom removed');
  assert.deepEqual(ctrl._coins.map(c => c.key), ['App', 'Ent', 'Com', 'Nav', 'Set']);
  assert.equal(ctrl._iconNameDiv.innerHTML, 'Aplikacje', 'slot 0 now shows Applications natively');
  assert(ctrl._coins[0].div.classList.contains('mzd-coin-1'));
  assert(ctrl._coins[4].div.classList.contains('mzd-coin-5'));
  assert(ctrl._hitAreaComputes > computesBefore, 'hit areas recomputed on live reorder');
  assert.deepEqual(
    ctrl.divElt.children.map(el => el.className.split(' ')[0]),
    [
      'MainMenuCtrlEllipse',
      'MainMenuCtrlEntHighlight', 'MainMenuCtrlComHighlight', 'MainMenuCtrlNavHighlight',
      'MainMenuCtrlEntDiv', 'MainMenuCtrlComDiv', 'MainMenuCtrlNavDiv',
      'MainMenuCtrlSetHighlight', 'MainMenuCtrlSetDiv',
      'MainMenuCtrlAppHighlight', 'MainMenuCtrlAppDiv',
      'MainMenuCtrlIconName'
    ]
  );

  // applyTheme recomputes hit areas AND restores focus/highlight state on live MainMenuCtrl
  {
    let setFocusCalls = 0;
    let setHighlightCalls = 0;
    const origSetFocus = ctrl._setFocus;
    const origSetHighlight = ctrl._setHighlight;
    ctrl._setFocus = function (idx) {
      setFocusCalls++;
      return origSetFocus.call(this, idx);
    };
    ctrl._setHighlight = function (idx) {
      setHighlightCalls++;
      return origSetHighlight.call(this, idx);
    };
    const computesBeforeTheme = ctrl._hitAreaComputes;
    page.ctx.handlers.ready();
    page.ctx.requests[0].cb(null, { settings: { main_menu_coins_layout: 'flat' } });
    assert.equal(mockBody.className.indexOf('mzd-layout-flat') !== -1, true, 'mzd-layout-flat applied');
    assert(ctrl._hitAreaComputes > computesBeforeTheme, 'applyTheme recomputed hit areas');
    assert.equal(setFocusCalls, 1, 'applyTheme restored focus');
    assert.equal(setHighlightCalls, 1, 'applyTheme re-applied highlight');
    assert.equal(ctrl._coins[0].currentHitArea, ctrl._coins[0].focusHitArea, 'applyTheme restored focusHitArea');
    ctrl._setFocus = origSetFocus;
    ctrl._setHighlight = origSetHighlight;
  }

  // Vertical layout: every icon gets its name right after it, one row is one touch area
  {
    const labels = () => ctrl.divElt.children.filter(el => /\bmzd-coin-label\b/.test(el.className));
    const touch = (x, y) => ctrl._hitTestEvent({ pageX: x, pageY: y });
    assert.equal(labels().length, 0, 'the other layouts add no names');
    assert.equal(touch(100, 200), 'factory', 'the other layouts keep the factory touch areas');
    page.ctx.requests[0].cb(null, { settings: { main_menu_coins_layout: 'vertical' } });
    assert(mockBody.className.indexOf('mzd-layout-vertical') !== -1);
    const check = (names) => {
      assert.equal(labels().length, 5);
      ctrl._coins.forEach((coin, i) => {
        const label = coin.div.nextSibling;
        assert.equal(label.className, 'mzd-coin-label mzd-coin-label-' + (i + 1), 'the name follows icon ' + i);
        assert.equal(label.innerHTML, names[i]);
      });
    };
    check(['Aplikacje', 'Rozrywka', 'Komunikacja', 'Nawigacja', 'Ustawienia']);
    for (const index of [1, 2, 3, 2, 1]) { ctrl._setHighlight(index); }
    check(['Aplikacje', 'Rozrywka', 'Komunikacja', 'Nawigacja', 'Ustawienia']);

    ctrl._setHighlight(-1); // without a selected icon only the reorder itself moves the names
    page.win.mzdTweaks.main_menu_order_custom = true;
    page.win.mzdTweaksApplyMainMenuOrder();
    check(['Ustawienia', 'Nawigacja', 'Komunikacja', 'Rozrywka', 'Aplikacje']);
    const customClass = () => mockBody.className.split(' ').includes('mzd-main-menu-custom');
    assert(!customClass(), 'the vertical layout does not use the custom places on the arc');
    for (const layout of ['ellipse', 'flat']) {
      page.ctx.requests[0].cb(null, { settings: { main_menu_coins_layout: layout } });
      assert(customClass(), 'the custom order is marked again in the layout ' + layout);
      page.ctx.requests[0].cb(null, { settings: { main_menu_coins_layout: 'vertical' } });
      assert(!customClass(), 'back in the vertical layout from ' + layout);
    }

    assert.equal(touch(100, 200), 'factory', 'without the CSS positions the factory touch areas stay');
    ctrl._coins.forEach((coin, i) => {
      Object.assign(coin.div, { offsetLeft: 57, offsetTop: -20 + 76 * i, offsetWidth: 142, offsetHeight: 152 });
      Object.assign(coin.div.nextSibling, { offsetLeft: 188, offsetWidth: 200 });
    });
    for (let i = 0; i < 5; i++) {
      const center = 64 + 56 + 76 * i;
      for (const y of [center - 37, center, center + 37]) { assert.equal(touch(128, y), i, 'icon of row ' + i + ' at ' + y); }
      assert.equal(touch(430, center), i, 'the name of row ' + i + ' can be touched');
      assert.equal(touch(600, center), -1, 'nothing beside the name of row ' + i);
    }
    assert.equal(touch(20, 272), -1);

    page.win.mzdTweaks.main_menu_order_custom = false;
    page.win.mzdTweaksApplyMainMenuOrder();
    ctrl._setHighlight(0);
  }

  // Rebound OTransitionEnd fires with updated slot index and cleanUp removes all listeners
  ctrl._coins[0].div._listeners.OTransitionEnd[0]();
  assert.equal(ctrl._fullyHighlightedIndex, 0);
  ctrl.cleanUp();
  for (let s = 0; s < 5; s++) {
    assert.equal(ctrl._coins[s].div._listeners.OTransitionEnd.length, 0, 'OTransitionEnd listener cleaned up for slot ' + s);
  }
}

// Soul Red keeps the factory back button and scrollbar and styles everything else the other colors do
{
  const themesDir = path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/themes');
  const selectors = (color) => {
    const css = fs.readFileSync(path.join(themesDir, 'theme-' + color + '.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    return css.split('}').flatMap(rule => rule.split('{')[0].split(','))
      .map(selector => selector.trim().split('mzd-theme-' + color).join('mzd-theme')).filter(Boolean);
  };
  const soulRed = selectors('soul_red');
  const factoryImages = ['LeftBtnCtrl', 'ScrollIndicator', 'Highlight', 'secondaryFocus', 'SliderCtrlFocusedFill', 'Ump3CtrlTooltip'];
  const missing = selectors('blue').filter(selector => !soulRed.includes(selector));
  assert.deepEqual(missing.filter(selector => !factoryImages.some(part => selector.includes(part))), []);
  assert.deepEqual(soulRed.filter(selector => factoryImages.some(part => selector.includes(part))),
    ['body.mzd-theme .Messaging2CtrlScrollIndicator', 'body.mzd-theme .Messaging2CtrlScrollIndicator.focus']);
  const css = fs.readFileSync(path.join(themesDir, 'theme-soul_red.css'), 'utf8');
  for (const image of ['MessageScrollbar.png', 'MessageScrollbar_Focus.png']) {
    assert(css.includes('url(/jci/gui/common/controls/Messaging2/images/' + image + ')'), 'the message scrollbar uses ' + image);
  }
}

// CSS positional contract: mzd-tweaks.css, theme-common.css, and themes/*.css do not couple placement/themes to icon names
{
  const mzdCss = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/mzd-tweaks.css'), 'utf8');
  const themeCommonCss = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/theme-common.css'), 'utf8');
  assert(!/\.MainMenuCtrl(App|Ent|Com|Nav|Set)(Div|Highlight)\b/.test(mzdCss),
    'mzd-tweaks.css uses slot classes (.mzd-coin-1..5) instead of icon-named Div/Highlight selectors');
  assert(!/\.MainMenuCtrl(App|Ent|Com|Nav|Set)(Div|Highlight|Normal)\b/.test(themeCommonCss),
    'theme-common.css uses positional classes instead of icon-named Div/Highlight/Normal selectors');
  for (let i = 1; i <= 5; i++) {
    assert(mzdCss.includes('.mzd-coin-' + i), 'mzd-tweaks.css styles .mzd-coin-' + i);
    assert(mzdCss.includes('.mzd-coin-highlight-' + i), 'mzd-tweaks.css styles .mzd-coin-highlight-' + i);
  }
  for (const baseImg of ['HomeApps_Focus_base.png', 'HomeAudio_Focus_base.png', 'HomeCom_Focus_base.png', 'HomeNav_Focus_base.png', 'HomeSet_Focus_base.png', 'HomeVeh_Focus_base.png']) {
    assert(themeCommonCss.includes(baseImg), 'theme-common.css includes :after overlay for ' + baseImg);
  }
  const iconSetsCss = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/icon-sets.css'), 'utf8');
  assert(!iconSetsCss.includes('background-size: contain'),
    'icon-sets.css keeps the factory coin proportions that compensate for the non-square display pixels');
  assert(!iconSetsCss.includes(':before'), 'icon-sets.css adds no :before element to the coins');
  // The CMU does not smooth the edges of CSS shapes, so the coins are images.
  assert(!iconSetsCss.includes('gradient('), 'icon-sets.css draws no shape with a gradient');
  assert.deepEqual(iconSetsCss.match(/border-radius: [^ ]+/g), ['border-radius: 3px'], 'only the Minimal underline is a CSS shape');
  const cssImages = css => css.split('url(').slice(1).map(part => part.slice(0, part.indexOf(')')));
  const assetsCss = path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css');
  const iconSetImages = cssImages(iconSetsCss);
  assert(iconSetImages.length > 0, 'icon-sets.css draws glyph images');
  // The original package shows the factory section icons, and its own gauge.
  const stockGlyphs = { App: 'IcnSbnApps', Ent: 'IcnSbnEnt', Com: 'IcnSbnComm', Nav: 'IcnSbnMap', Set: 'IcnSbnSettings' };
  const factoryIcon = name => '/jci/gui/common/images/icons/' + name + '.png';
  const stockGauge = '../images/icon-sets/stock-veh.png';
  for (const coin of Object.keys(stockGlyphs)) {
    for (const layer of ['Normal', 'Focus']) {
      const selector = scope => 'body.mzd-icon-pack.mzd-icons' + scope + '.mzd-icon-pack-stock .MainMenuCtrl .mzd-coin > .MainMenuCtrl' + coin + layer + ':after';
      const image = scope => iconSetsCss.split(selector(scope))[1].split('}')[0];
      assert(image('').includes('url(' + factoryIcon(stockGlyphs[coin]) + ')'), coin + layer + ' uses the factory section icon');
      if (coin === 'Set') {
        assert(image('.mzd-coin-vehicle').includes('url(' + stockGauge + ')'), coin + layer + ' can show the gauge');
        // The factory gear fills 35 of its 37 pixels, so it needs one pixel more to the right and down.
        for (const scope of ['', '.mzd-coin-vehicle']) {
          assert(image(scope).includes('background-position: 51.9% 51.9%'), coin + layer + scope + ' is centered in the coin');
          assert(image('.mzd-icons-minimal' + scope).includes('background-position: 53.6% 41.6%'), coin + layer + scope + ' is centered in Minimal');
        }
      }
    }
  }
  const factoryImages = iconSetImages.filter(image => image.startsWith('/'));
  assert.deepEqual(factoryImages, Object.values(stockGlyphs).map(factoryIcon), 'icon-sets.css uses no other factory image');
  assert(fs.existsSync(path.join(assetsCss, stockGauge)), 'the gauge is shipped');
  for (const image of iconSetImages.filter(name => !factoryImages.includes(name) && name !== stockGauge)) {
    const name = path.basename(image);
    assert(image.startsWith('../images/icon-sets/') && /^(line|fill|coin)-/.test(name),
      'icon-sets.css uses images for glyphs and coins only: ' + image);
    assert(fs.existsSync(path.join(assetsCss, image)), 'icon set image exists: ' + image);
  }
  for (const glyph of ['app', 'ent', 'com', 'nav', 'set', 'veh']) {
    for (const file of ['line-' + glyph + '.png', 'line-' + glyph + '-dim.png', 'fill-' + glyph + '.png', 'fill-' + glyph + '-dim.png']) {
      assert(fs.existsSync(path.join(assetsCss, '../images/icon-sets', file)), 'icon set glyph is shipped: ' + file);
    }
  }
  const coinSets = ['line', 'solid', 'tile'];
  const focusedCoin = ' .MainMenuCtrl .mzd-coin > div[class$="Focus"] {\n    background-image: url(';
  for (const set of coinSets) {
    assert(iconSetsCss.includes('body.mzd-icon-pack.mzd-icons.mzd-icons-' + set + focusedCoin + '../images/icon-sets/coin-' + set + '-red.png)'),
      'icon-sets.css colors the focused ' + set + ' coin for Stock Red');
  }
  assert(!iconSetsCss.includes('mzd-theme-'), 'icon-sets.css leaves the other coin colors to the theme files');
  const iconPackCss = fs.readFileSync(path.join(assetsCss, 'icon-pack.css'), 'utf8');
  const packStyles = { solid: 'fill', light: 'line' };
  for (const set of ['line', 'solid', 'tile', 'minimal']) {
    for (const pack of Object.keys(packStyles)) {
      for (const [coin, glyph] of [['App', 'app'], ['Ent', 'ent'], ['Com', 'com'], ['Nav', 'nav'], ['Set', 'set']]) {
        for (const layer of ['Normal', 'Focus']) {
          const dim = set === 'minimal' && layer === 'Normal';
          const selector = 'body.mzd-icon-pack.mzd-icons' + (dim ? '.mzd-icons-minimal' : '') + '.mzd-icon-pack-' + pack +
            ' .MainMenuCtrl .mzd-coin > .MainMenuCtrl' + coin + layer + ':after';
          const file = packStyles[pack] + '-' + glyph + (dim ? '-dim' : '') + '.png';
          assert(iconSetsCss.includes(selector), 'icon-sets.css has a rule for ' + selector);
          const body = iconSetsCss.slice(iconSetsCss.indexOf(selector)).split('}')[0];
          assert(body.includes('url(../images/icon-sets/' + file + ')'), set + ' ' + coin + layer + ' uses the glyph of the ' + pack + ' package');
        }
      }
    }
  }
  for (const pack of Object.keys(packStyles)) {
    const scope = 'body.mzd-icon-pack-' + pack + ' ';
    const image = glyph => ' {\n    background-image: url(../images/icon-pack/' + packStyles[pack] + '-' + glyph + '.png)';
    assert(iconPackCss.includes(scope + '.StatusBarCtrlHomeBtn' + image('home')), 'icon-pack.css replaces the Home button icon for ' + pack);
    for (const [domain, glyph] of [['IcnSbnApps.', 'app'], ['IcnSbnEnt.', 'ent'], ['IcnSbnComm.', 'com'], ['IcnSbnMap.', 'nav'], ['IcnSbnSettings.', 'set']]) {
      assert(iconPackCss.includes(scope + '.StatusBarCtrlDomainIcon[style*="' + domain + '"]' + image(glyph)), 'icon-pack.css replaces the section icon ' + domain + ' for ' + pack);
    }
  }
  assert(!iconPackCss.includes(':before') && !iconPackCss.includes(':after'), 'icon-pack.css adds no pseudo elements');
  for (const state of ['00', '01', '02', '03', '04', '05']) {
    assert(iconPackCss.includes('.StatusBarCtrlIcon[style*="IcnSbBatt_' + state + '."] {\n    background-image: url(../images/icon-pack/batt-' + state + '.png)'),
      'icon-pack.css replaces the battery icon for level ' + state);
    assert(iconPackCss.includes('.StatusBarCtrlIcon[style*="IcnSbPhoneSignal_' + state + '."] {\n    background-image: url(../images/icon-pack/signal-' + state + '.png)'),
      'icon-pack.css replaces the phone signal icon for level ' + state);
  }
  assert(iconPackCss.includes('.StatusBarCtrlIcon[style*="IcnSbBluetooth."]') && iconPackCss.includes('.StatusBarCtrlIcon[style*="IcnSbBluetooth_Ds."]'),
    'icon-pack.css replaces both Bluetooth icons');
  const iconPackImages = cssImages(iconPackCss).map(image => path.basename(image, '.png')).sort();
  assert.equal(iconPackImages.length, 26, 'icon-pack.css uses one image per icon');
  const preloadedImages = (settings, folder) => {
    const images = [];
    residentPage(settings, {
      body: { className: '' },
      Image: function () { images.push(this); this.src = ''; },
      createElement: () => ({ parentNode: { removeChild() {} }, getAttribute() { return null; }, setAttribute() {} })
    });
    return images.filter(img => img.src.includes('/images/' + folder + '/')).map(img => path.basename(img.src, '.png'));
  };
  const preloaded = Object.keys(packStyles).map(pack => preloadedImages({ icon_pack: pack }, 'icon-pack'));
  for (const names of preloaded) { assert.equal(names.length, 20, 'one icons package is preloaded, not both'); }
  assert.deepEqual([...new Set(preloaded[0].concat(preloaded[1]))].sort(), iconPackImages, 'the resident preloads the images icon-pack.css uses');
  for (const pack of Object.keys(packStyles)) {
    for (const set of coinSets.concat('minimal')) {
      for (const [theme, color] of [['red', 'red'], ['blue', 'blue'], ['soul_red', 'red']]) {
        const expected = ['app', 'ent', 'com', 'nav', 'set', 'veh'].flatMap(glyph =>
          [packStyles[pack] + '-' + glyph].concat(set === 'minimal' ? [packStyles[pack] + '-' + glyph + '-dim'] : []));
        if (set !== 'minimal') { expected.push('coin-' + set, 'coin-' + set + '-' + color); }
        assert.deepEqual(preloadedImages({ icon_pack: pack, main_menu_icons: set, theme: theme }, 'icon-sets').sort(), expected.sort(),
          'the resident preloads the main menu images of ' + set + ' with ' + pack + ' and ' + theme);
      }
    }
  }
  for (const set of coinSets.concat('minimal')) {
    const images = [];
    residentPage({ icon_pack: 'stock', main_menu_icons: set }, {
      body: { className: '' },
      Image: function () { images.push(this); this.src = ''; },
      createElement: () => ({ parentNode: { removeChild() {} }, getAttribute() { return null; }, setAttribute() {} })
    });
    const assets = '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/';
    const expected = factoryImages.concat(assets + 'icon-sets/stock-veh.png',
      set === 'minimal' ? [] : [assets + 'icon-sets/coin-' + set + '.png', assets + 'icon-sets/coin-' + set + '-red.png']);
    assert.deepEqual(images.map(img => img.src).filter(src => src.startsWith('/jci/') || src.includes('/icon-')).sort(), expected.sort(),
      'the resident preloads the main menu images of ' + set + ' with the original package');
  }
  for (const image of cssImages(iconPackCss)) {
    assert(fs.existsSync(path.join(assetsCss, image)), 'icons package image exists: ' + image);
  }
  const themes = ['blue', 'cyan', 'gold', 'green', 'orange', 'pink', 'purple', 'silver', 'soul_red'];
  for (const theme of themes) {
    const css = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/themes/theme-' + theme + '.css'), 'utf8');
    assert(!/\.MainMenuCtrl(App|Ent|Com|Nav|Set)/.test(css),
      'theme-' + theme + '.css contains no icon-name coin selectors');
    assert(css.includes('.MainMenuCtrl .mzd-coin > div[class$="Focus"]'),
      'theme-' + theme + '.css styles focused coins generically');
    assert(css.includes('body.mzd-icon-pack.mzd-icons.mzd-icons-minimal.mzd-theme-' + theme + ' .MainMenuCtrl .mzd-coin > div[class$="Focus"] {\n    background-color: #'),
      'theme-' + theme + '.css colors the Minimal underline');
    for (const set of coinSets) {
      const image = 'images/icon-sets/coin-' + set + '-' + (theme === 'soul_red' ? 'red' : theme) + '.png';
      assert(css.includes('body.mzd-icon-pack.mzd-icons.mzd-icons-' + set + '.mzd-theme-' + theme + focusedCoin + '../../' + image + ')'),
        'theme-' + theme + '.css colors the focused ' + set + ' coin');
      assert(fs.existsSync(path.join(assetsCss, '..', image)), 'coin image exists: ' + image);
    }
  }

  // CSS specificity & decoupling checks
  assert(!/body\.mzd-main-menu-custom\s+\.MainMenuCtrl\s+\.mzd-coin-/.test(mzdCss),
    'mzd-tweaks.css scopes custom-order slot overrides with :not(.mzd-layout-flat)');
  assert(mzdCss.includes('body.mzd-layout-flat .MainMenuCtrl .mzd-coin.MainMenuCtrlCoinFocus'),
    'flat layout focus selector includes .MainMenuCtrl .mzd-coin');
  assert(mzdCss.includes('body.mzd-layout-flat.mzd-coins-80 .MainMenuCtrl .mzd-coin.MainMenuCtrlCoinFocus'),
    'flat + 80% focus selector outranks .mzd-coin');
  assert(mzdCss.includes('body.mzd-layout-flat.mzd-coins-60 .MainMenuCtrl .mzd-coin.MainMenuCtrlCoinFocus'),
    'flat + 60% focus selector outranks .mzd-coin');

  // A class repeated in one selector only raises its specificity; name another class that is set instead
  {
    const cssFiles = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ?
      cssFiles(path.join(dir, entry.name)) : entry.name.endsWith('.css') ? [path.join(dir, entry.name)] : []);
    const files = ['mzd-tweaks', 'widescreen'].flatMap(id => cssFiles(path.join(repo, 'usb/tweaks', id)));
    assert(files.some(file => file.endsWith('theme-blue.css')) && files.some(file => file.endsWith('widescreen.css')));
    for (const file of files) {
      const css = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const [, selectors] of css.matchAll(/([^{}]+)\{/g)) {
        for (const element of selectors.split(/[\s,>+~]+/)) {
          const names = element.replace(/:not\([^)]*\)/g, '').match(/\.[\w-]+/g) || [];
          assert.equal(new Set(names).size, names.length, path.basename(file) + ' repeats a class in ' + element);
        }
      }
    }
  }

  // Vertical layout: five evenly spaced rows that fit, and a name scale that matches the touch area
  {
    const number = pattern => { const m = mzdCss.match(pattern); assert(m, String(pattern)); return Number(m[1]); };
    const scaleOf = selector => number(new RegExp(selector + ' \\{[^}]*\\btransform: scale\\(([\\d.]+)'));
    const all = 'body\\.mzd-layout-vertical \\.MainMenuCtrl ', factory = 'body\\.mzd-layout-vertical:not\\(\\.mzd-icons\\) \\.MainMenuCtrl ';
    const scale = scaleOf(all + '\\.mzd-coin');
    // The factory icons fill their image, so they need free space; the modern styles are smaller than theirs.
    for (const [rows, space] of [[all, -4], [factory, 4]]) {
      const focusScale = scaleOf(rows + '\\.mzd-coin\\.MainMenuCtrlCoinFocus');
      assert(focusScale > scale, 'the selected icon is larger');
      const top = (cls, i) => number(new RegExp(rows + cls + i + ' \\{\\s*top: (-?\\d+)px'));
      const centers = [1, 2, 3, 4, 5].map(i => top('\\.mzd-coin\\.mzd-coin-', i) + 76);
      for (let i = 0; i < 5; i++) {
        assert.equal(top('\\.mzd-coin-label-', i + 1) + 38, centers[i], 'name ' + (i + 1) + ' is level with its icon');
        assert.equal(top('\\.mzd-coin-highlight\\.mzd-coin-highlight-', i + 1) + 150, centers[i], 'glow ' + (i + 1) + ' is level with its icon');
        if (i) { assert.equal(centers[i] - centers[i - 1], centers[1] - centers[0], 'the rows are evenly spaced'); }
      }
      assert(centers[1] - centers[0] - 76 * (scale + focusScale) >= space, 'space between the selected icon and the next one');
      assert(centers[0] - 76 * focusScale >= Math.max(space, 0) && centers[4] + 76 * focusScale <= 416 - Math.max(space, 0), 'space to the status bar and the bottom edge');
    }
    assert(/body\.mzd-layout-vertical \.MainMenuCtrlIconName \{\s*display: none;/.test(mzdCss), 'the vertical layout shows no CarPlay or Android Auto name');
    assert.equal(number(/\.MainMenuCtrlCoinFocus \+ \.mzd-coin-label \{[^}]*\btransform: scale\(([\d.]+)/), Number(residentSource.match(/VERTICAL_LABEL_ZOOM = ([\d.]+)/)[1]));

    // The winning value of a property, among the rules made of plain classes and :not(.class).
    const wideCss = fs.readFileSync(path.join(repo, 'usb/tweaks/widescreen/assets/widescreen.css'), 'utf8');
    const winner = (css, chain, property) => {
      const fits = (part, classes) => !/[\[>+]/.test(part) && !/:(?!not\()/.test(part) &&
        (part.match(/:not\(\.[\w-]+\)/g) || []).every(not => !classes.includes(not.slice(6, -1))) &&
        (part.replace(/:not\([^)]*\)/g, '').match(/\.[\w-]+/g) || []).every(name => classes.includes(name.slice(1)));
      let best = { rank: -1 };
      for (const [, selectors, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const value = body.match(new RegExp('(?:^|[;\\s])' + property + ':\\s*([^;!]+?)\\s*(!important)?;'));
        if (!value) { continue; }
        for (const selector of selectors.split(',').map(s => s.trim())) {
          const parts = selector.split(/\s+/);
          const rank = (value[2] ? 1000 : 0) + (selector.match(/\.[\w-]+/g) || []).length;
          if (parts.length === 3 && parts.every((part, i) => fits(part, chain[i])) && rank >= best.rank) { best = { rank, value: value[1] }; }
        }
      }
      return best.value;
    };
    for (const icons of [[], ['mzd-icons']]) {
      for (const [css, wide, glowLeft] of [[mzdCss, [], '156px'], [mzdCss + wideCss, ['widescreen'], '125px'], [wideCss + mzdCss, ['widescreen'], '125px']]) {
        const body = ['mzd-layout-vertical'].concat(icons, wide);
        for (let i = 1; i <= 5; i++) {
          const at = (classes, property) => winner(css, [body, ['MainMenuCtrl'], classes], property), where = ' of row ' + i + ' with ' + body.join(' ');
          const coin = ['mzd-coin', 'mzd-coin-' + i], glow = ['mzd-coin-highlight', 'mzd-coin-highlight-' + i];
          assert.deepEqual(['left', 'width', 'height'].map(p => at(coin, p)), ['57px', '142px', '152px'], 'icon' + where);
          assert.equal(at(coin, 'transform'), 'scale(0.44, 0.44)', 'icon scale' + where);
          assert.equal(at(coin.concat('MainMenuCtrlCoinFocus'), 'transform'), icons.length ? 'scale(0.6, 0.6)' : 'scale(0.56, 0.56)', 'selected icon scale' + where);
          assert.equal(at(glow, 'left'), glowLeft, 'glow' + where);
          assert.equal(at(glow, 'transform'), (wide.length ? 'scaleX(0.67) ' : '') + 'rotate(90deg)', 'glow direction' + where);
        }
      }
    }
  }

  // Empty NowPlaying4Ctrl artwork border hide rule (Option A: empty/no_artwork_icon.png only)
  assert(mzdCss.includes('.NowPlaying4CtrlArtworkImage[src$="no_artwork_icon.png"] + .NowPlaying4CtrlArtworkImageBorder'),
    'mzd-tweaks.css hides NowPlaying4Ctrl artwork border when placeholder no_artwork_icon.png is shown');
  assert(mzdCss.includes('.NowPlaying4CtrlArtworkImage[src=""] + .NowPlaying4CtrlArtworkImageBorder'),
    'mzd-tweaks.css hides NowPlaying4Ctrl artwork border when artwork src is empty');
  assert(mzdCss.includes('.NowPlaying4CtrlArtworkImage:not([src]) + .NowPlaying4CtrlArtworkImageBorder'),
    'mzd-tweaks.css hides NowPlaying4Ctrl artwork border when artwork src is absent');
  assert(!/\.NowPlaying4CtrlArtworkImageDiv\b/.test(mzdCss),
    'mzd-tweaks.css does not hide NowPlaying4CtrlArtworkImageDiv globally');
  assert(!/^\s*\.NowPlaying4CtrlArtworkImageBorder\s*\{/m.test(mzdCss),
    'mzd-tweaks.css preserves OEM artwork border when real album art is shown');

  // netmgmtList2Ctrl and carplayList2Ctrl list item focus/hit and scrollbar selectors across all themes (Soul Red keeps the factory scrollbars)
  assert(themeCommonCss.includes('.netmgmtList2CtrlScrollIndicator'),
    'theme-common.css styles .netmgmtList2CtrlScrollIndicator');
  assert(themeCommonCss.includes('.carplayList2CtrlScrollIndicator'),
    'theme-common.css styles .carplayList2CtrlScrollIndicator');
  assert(themeCommonCss.includes('.xmdataList2CtrlScrollIndicator'),
    'theme-common.css styles .xmdataList2CtrlScrollIndicator');
  for (const theme of themes) {
    const css = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/themes/theme-' + theme + '.css'), 'utf8');
    for (const ctrl of ['netmgmtList2Ctrl', 'carplayList2Ctrl', 'xmdataList2Ctrl']) {
      assert(css.includes('body.mzd-theme-' + theme + ' .' + ctrl + '.normalItems .ListItem.focus'),
        'theme-' + theme + '.css styles .' + ctrl + '.normalItems .ListItem.focus');
      assert(css.includes('body.mzd-theme-' + theme + ' .' + ctrl + '.normalItems .ListItem.hit.focus'),
        'theme-' + theme + '.css styles .' + ctrl + '.normalItems .ListItem.hit.focus');
      assert(css.includes('body.mzd-theme-' + theme + ' .' + ctrl + '.normalItems .ListItem.pressed'),
        'theme-' + theme + '.css styles .' + ctrl + '.normalItems .ListItem.pressed');
      assert.equal(css.includes('body.mzd-theme-' + theme + ' .' + ctrl + 'ScrollIndicator'), theme !== 'soul_red',
        'theme-' + theme + '.css styles .' + ctrl + 'ScrollIndicator');
    }
    assert(css.includes('body.mzd-theme-' + theme + ' .xmdataList2Ctrl.thickItems .ListItem.focus'),
      'theme-' + theme + '.css styles .xmdataList2Ctrl.thickItems .ListItem.focus');
    assert(css.includes('body.mzd-theme-' + theme + ' .xmdataList2Ctrl.thickItems .ListItem.hit.focus'),
      'theme-' + theme + '.css styles .xmdataList2Ctrl.thickItems .ListItem.hit.focus');
    assert(css.includes('body.mzd-theme-' + theme + ' .xmdataList2Ctrl.thickItems .ListItem.pressed'),
      'theme-' + theme + '.css styles .xmdataList2Ctrl.thickItems .ListItem.pressed');
    assert.equal(css.includes('body.mzd-theme-' + theme + ' .xmdataScrollDetailCtrlScrollIndicator'), theme !== 'soul_red',
      'theme-' + theme + '.css styles .xmdataScrollDetailCtrlScrollIndicator');
    assert.equal(css.includes('body.mzd-theme-' + theme + ' .TrafficCtrlScrollIndicator'), theme !== 'soul_red',
      'theme-' + theme + '.css styles .TrafficCtrlScrollIndicator');
  }
}

// initCurrentOrder deterministic tie-breaker when duplicate order values exist
{
  const page = viewPage();
  page.respond({
    main_menu_order_custom: true,
    'main_menu_order.main_menu_app': 1,
    'main_menu_order.main_menu_ent': 1,
    'main_menu_order.main_menu_com': 0,
    'main_menu_order.main_menu_nav': 2,
    'main_menu_order.main_menu_set': 3
  });
  page.select(7);
  const rows = page.menu().rows.slice(2).map(r => r.key);
  assert.deepEqual(rows, [
    'mm_main_menu_com',
    'mm_main_menu_app',
    'mm_main_menu_ent',
    'mm_main_menu_nav',
    'mm_main_menu_set'
  ], 'initCurrentOrder breaks ties deterministically by allItems index');
}

// Coin base image preloading & mzd-coin-images-ready gating
{
  const themeCommonCss = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/theme-common.css'), 'utf8');
  assert(
    themeCommonCss.includes('body[class*="mzd-theme-"].mzd-coin-images-ready .MainMenuCtrl .mzd-coin > div[class$="Focus"]:after'),
    'theme-common.css gates :after coin icon overlay on .mzd-coin-images-ready'
  );
  for (const theme of ['blue', 'cyan', 'gold', 'green', 'orange', 'pink', 'purple', 'silver']) {
    const css = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/themes/theme-' + theme + '.css'), 'utf8');
    assert(
      css.includes('body.mzd-theme-' + theme + '.mzd-coin-images-ready .MainMenuCtrl .mzd-coin > div[class$="Focus"]'),
      'theme-' + theme + '.css gates coin radial-gradient on .mzd-coin-images-ready'
    );
  }

  const createdImages = [];
  function MockImage() {
    this.complete = false;
    this.onload = null;
    this.onerror = null;
    this.src = '';
    createdImages.push(this);
  }
  const body = { className: '' };
  const makeLink = () => ({
    attrs: {},
    parentNode: { removeChild() {} },
    getAttribute(k) { return this.attrs[k] || null; },
    setAttribute(k, v) { this.attrs[k] = v; }
  });
  const page = residentPage({ theme: 'blue', main_menu_coins_glow: true }, {
    body: body,
    Image: MockImage,
    createElement: makeLink
  });
  const coinImages = createdImages.filter(img => /\/images\/coins\/Home\w+_Focus_base\.png$/.test(img.src));
  assert.equal(coinImages.length, 6, 'all coin base PNGs are preloaded on custom theme boot');
  assert(
    createdImages.some(img => img.src.endsWith('/images/highlights/Glow_blue.png')),
    'active theme glow PNG is preloaded when glow is enabled'
  );
  assert.equal(body.className.includes('mzd-theme-blue'), true, 'mzd-theme-blue is applied immediately');
  assert.equal(body.className.includes('mzd-coin-images-ready'), false, 'mzd-coin-images-ready is withheld until coin PNGs finish loading');

  for (let i = 0; i < coinImages.length - 1; i++) {
    coinImages[i].complete = true;
    coinImages[i].onload();
    assert.equal(body.className.includes('mzd-coin-images-ready'), false, 'still waiting for remaining coin PNGs');
  }
  coinImages[coinImages.length - 1].complete = true;
  coinImages[coinImages.length - 1].onload();
  assert.equal(body.className.includes('mzd-coin-images-ready'), true, 'mzd-coin-images-ready is added once all coin PNGs load');

  const bootScript = page.scripts.find(s => s.src && s.src.endsWith('/settings.js'));
  page.win.mzdTweaks.theme = 'red';
  bootScript.onload();
  assert.equal(body.className.includes('mzd-coin-images-ready'), false, 'mzd-coin-images-ready is removed when switching back to red');
  page.win.mzdTweaks.theme = 'purple';
  bootScript.onload();
  assert.equal(body.className.includes('mzd-coin-images-ready'), true, 'mzd-coin-images-ready is immediately present once cached');
}

// Sharpened factory coins: loaded once the saved settings are known, except with a modern icon
// style, and used only once all of them can be drawn.
{
  const names = ['HomeApps', 'HomeAudio', 'HomeCom', 'HomeNav', 'HomeSet'];
  const has = body => body.className.split(' ').includes('mzd-sharp-coins');
  const isCoin = img => names.some(name => img.src.endsWith('/images/coins/' + name + '.png'));
  const start = (theme, saved, failedSettings) => {
    const images = [], body = { className: 'widescreen' };
    const page = residentPage({ theme: theme }, {
      body: body,
      Image: function () { images.push(this); },
      createElement: () => ({ parentNode: { removeChild() {} }, getAttribute: () => null, setAttribute() {} })
    });
    assert.equal(images.filter(isCoin).length, 0, 'nothing is loaded before the saved icon style is known');
    const settings = page.scripts.find(script => script.src && script.src.endsWith('/settings.js'));
    Object.assign(page.win.mzdTweaks, saved);
    if (failedSettings) { settings.onerror(); } else { settings.onload(); }
    return { page: page, body: body, all: images, coins: images.filter(isCoin) };
  };
  for (const theme of ['red', 'blue']) {
    const s = start(theme);
    assert.equal(s.coins.length, 5, theme + ': all five coins are loaded at startup');
    s.coins.slice(0, 4).forEach(img => img.onload());
    assert.equal(has(s.body), false, 'the factory coins stay until every image has loaded');
    s.coins[4].onload();
    assert.equal(has(s.body), true);
    assert(s.body.className.split(' ').includes('widescreen'), 'other body classes stay');
    const count = s.all.filter(img => names.some(name => img.src.endsWith('/' + name + '.png'))).length;
    s.page.win.mzdTweaks.theme = theme === 'red' ? 'green' : 'red';
    s.page.scripts.find(script => script.src && script.src.endsWith('/settings.js')).onload();
    assert.equal(has(s.body), true, 'a theme change keeps the sharpened coins');
    assert.equal(s.all.filter(img => names.some(name => img.src.endsWith('/' + name + '.png'))).length, count, 'and does not load them again');
  }
  assert.equal(start('red', {}, true).coins.length, 5, 'without a settings file the defaults load them');
  {
    // The modern styles never show them; they load when the factory icons come back.
    const s = start('red', { icon_pack: 'solid', main_menu_icons: 'line' });
    assert.equal(s.coins.length, 0, 'a modern icon style does not load them');
    assert.equal(start('red', { icon_pack: 'stock', main_menu_icons: 'line' }).coins.length, 0, 'also with the original package');
    s.page.win.mzdTweaks.main_menu_icons = 'stock';
    s.page.scripts.find(script => script.src && script.src.endsWith('/settings.js')).onload();
    const coins = s.all.filter(isCoin);
    assert.equal(coins.length, 5, 'the factory style loads them');
    coins.forEach(img => img.onload());
    assert.equal(has(s.body), true);
  }
  const failed = start('red');
  failed.coins.slice(0, 4).forEach(img => img.onload());
  failed.coins[4].onerror();
  assert.equal(has(failed.body), false, 'a missing image keeps the factory coins');
  const css = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/mzd-tweaks.css'), 'utf8');
  ['App', 'Ent', 'Com', 'Nav', 'Set'].forEach((coin, i) => {
    assert(css.includes('body.mzd-sharp-coins:not(.mzd-icons) .MainMenuCtrl .MainMenuCtrl' + coin + 'Normal {\n    background-image: url(../images/coins/' + names[i] + '.png);'));
    assert(fs.existsSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/images/coins', names[i] + '.png')));
  });
}

{
  // The CMU keeps the old status bar icons on screen until they are drawn again.
  const drawn = [], images = [], links = {};
  const icon = (name, display) => {
    const element = { style: { display: display } };
    Object.defineProperty(element, 'offsetWidth', { get() { drawn.push(name + ':' + this.style.display); return 0; } });
    return element;
  };
  const home = icon('home', 'block'), section = icon('section', ''), hidden = icon('hidden', 'none');
  const page = residentPage({ icon_pack: 'stock' }, {
    body: { className: '' },
    Image: function () { images.push(this); },
    createElement: () => ({ parentNode: { removeChild(link) { delete links[link.id]; } }, getAttribute() { return null; }, setAttribute() {} })
  });
  page.document.getElementById = id => links[id] || null;
  page.document.head.appendChild = link => { links[link.id] = link; };
  page.document.getElementsByClassName = name => ({
    StatusBarCtrlHomeBtn: [home], StatusBarCtrlDomainIcon: [section], StatusBarCtrlIcon: [hidden]
  }[name] || []);
  const redraws = () => drawn.splice(0);
  const once = ['home:none', 'section:none'];
  const save = settings => {
    request(page.ctx, 'set', { key: 'icon_pack', value: settings.icon_pack });
    complete(page.ctx, 'set', null, { settings: Object.assign({}, DEFAULTS, settings) });
  };
  const packImages = () => images.filter(image => image.src.includes('/icon-pack/'));

  const view = page.ctx.current;
  page.ctx.current = null;
  complete(page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS) });
  assert.deepEqual(redraws(), [], 'reading unchanged settings redraws nothing');
  assert.equal(packImages().length, 0, 'no icons package is preloaded at boot with the original icons');
  page.ctx.current = view;
  request(page.ctx, 'get');
  complete(page.ctx, 'get', null, { settings: Object.assign({}, DEFAULTS) });
  assert.equal(packImages().length, 40, 'an open settings view preloads both icons packages');

  save({ icon_pack: 'solid' });
  assert.deepEqual(redraws(), once, 'saving an icons package redraws the visible status bar icons at once');
  assert.deepEqual([home.style.display, section.style.display, hidden.style.display], ['block', '', 'none'], 'a redraw keeps what is shown');
  links['mzd-tweaks-icon-pack-css'].onload();
  assert.deepEqual(redraws(), once, 'the icons are redrawn when the package stylesheet has loaded');
  packImages().slice(20).forEach(image => image.onload());
  assert.deepEqual(redraws(), [], 'a preloaded package that is not selected redraws nothing');
  packImages().slice(0, 20).forEach((image, index) => {
    assert.deepEqual(redraws(), [], 'still waiting for image ' + index);
    image[index === 0 ? 'onerror' : 'onload']();
  });
  assert.deepEqual(redraws(), once, 'the icons are redrawn when the package images have loaded, even if one failed');

  save({ icon_pack: 'light' });
  assert.deepEqual(redraws(), once, 'switching between the modern packages redraws the icons');
  save({ icon_pack: 'light', main_menu_loop: true });
  assert.deepEqual(redraws(), [], 'another setting does not redraw them');
  save({ icon_pack: 'stock' });
  assert.deepEqual(redraws(), once, 'going back to the original icons redraws them');
}

{
  // settings-view.css is lazy-loaded when entering the custom tweak menu or when onRequest runs with an active view.
  const byId = {};
  const mockHead = {
    appendChild(el) { if (el.id) byId[el.id] = el; el.parentNode = mockHead; return el; },
    removeChild(el) { if (el.id) delete byId[el.id]; el.parentNode = null; return el; }
  };
  const doc = {
    head: mockHead,
    documentElement: mockHead,
    body: { className: '' },
    createElement(tag) { return { tagName: tag, setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k]; } }; },
    getElementById(id) { return byId[id] || null; },
    getElementsByClassName() { return []; }
  };
  function List2Ctrl() {
    this.parentDiv = { className: 'mzd-custom-menu' };
    this.items = [];
  }
  List2Ctrl.prototype.updateItems = function () {};
  const win = {
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}, addEventListener() {},
    document: doc,
    List2Ctrl,
    MzdGuiResidents: { register(id, factory) { win.factory = factory; }, log() {} }
  };
  let hostOptions = null;
  let activeView = null;
  vm.runInNewContext(settingsHostSource, { window: win });
  const origCreate = win.MzdSettingsHost.create;
  win.MzdSettingsHost.create = (c, opts) => { hostOptions = opts; return origCreate(c, opts); };
  vm.runInNewContext(residentSource, { window: win, document: doc });
  win.factory({
    view: () => activeView,
    onMessage() {}, onViewClose() {}, onDispose() {}, loadLanguage() {},
    onServiceReady() {}, createNativeMenu() { return { close() {}, check() {}, owns: () => false }; },
    log() {}, notify() {}, service: { request() {} }
  });

  assert.notEqual(doc.getElementById('mzd-tweaks-base-css'), null, 'mzd-tweaks.css is always loaded at boot');
  assert.equal(doc.getElementById('mzd-tweaks-settings-view-css'), null, 'settings-view.css is not loaded at boot');

  new List2Ctrl().updateItems();
  assert.notEqual(doc.getElementById('mzd-tweaks-settings-view-css'), null, 'settings-view.css is lazy-loaded when entering .mzd-custom-menu');

  delete byId['mzd-tweaks-settings-view-css'];
  hostOptions.onRequest();
  assert.equal(doc.getElementById('mzd-tweaks-settings-view-css'), null, 'onRequest does not load settings-view.css without an active view');
  activeView = {};
  hostOptions.onRequest();
  assert.notEqual(doc.getElementById('mzd-tweaks-settings-view-css'), null, 'onRequest loads settings-view.css when context.view() is active');
}

{
  // USB reconnect notification: systemApp contexts SourceReconnect and SourceReconnectFailed.
  const sent = [];
  function makeApp() {
    function ReconnectSystemApp() {
      // baseApp.init() gives every instance its own bound handleContext.
      this.entered = [];
      this.handleContext = function (contextObj) {
        this._currentContext = contextObj;
        this.entered.push(this._contextTable[contextObj.ctxtId]);
      }.bind(this);
    }
    ReconnectSystemApp.prototype.appInit = function () {
      this._contextTable = {
        HomeScreen: { hideHomeBtn: true },
        SourceReconnect: { template: 'Dialog3Tmplt', readyFunction: function () {} },
        SourceReconnectFailed: { template: 'Dialog3Tmplt', readyFunction: function () {} }
      };
    };
    ReconnectSystemApp.prototype._buildEntertainmentDataList = function () { return { items: [] }; };
    return ReconnectSystemApp;
  }
  const ctx = (ctxtId, audioSource) => ({ uiaId: 'system', ctxtId: ctxtId, params: { payload: { audioSource: audioSource } } });
  const loadResident = win => {
    vm.runInNewContext(settingsHostSource, { window: win });
    win.MzdGuiResidents = { register: () => {}, log: () => {} };
    vm.runInNewContext(residentSource, { window: win, document: { head: { appendChild: () => {} }, documentElement: {} } });
  };

  // App created after the resident: the hook arrives through appInit.
  const LateApp = makeApp();
  const win = { systemApp: LateApp, setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1,
    framework: { getAppInstance: () => null, sendEventToMmui(uiaId, eventId) { sent.push([uiaId, eventId]); } } };
  loadResident(win);
  assert.equal(LateApp.prototype._mzdTweaksReconnectHooked, true, 'systemApp appInit hooked');
  assert.equal(win.mzdTweaks.usb_reconnect_notification, true, 'shown by default');

  const app = new LateApp();
  app.appInit();
  const stock = app._contextTable.SourceReconnect;
  const stockFailed = app._contextTable.SourceReconnectFailed;
  app.handleContext(ctx('SourceReconnect', 'AndroidAuto'));
  assert.equal(app.entered.pop(), stock, 'shown: the OEM reconnect dialog opens');

  win.mzdTweaks.usb_reconnect_notification = false;
  for (const source of ['AndroidAuto', 'USB_A', 'USB_B', 'USBAudio']) {
    app.handleContext(ctx('SourceReconnect', source));
    const entry = app.entered.pop();
    assert.equal(entry.template, 'NoCtrlTmplt', 'suppressed: no dialog for ' + source);
    assert.equal(entry.properties.customBgImage, 'common/images/FullTransparent.png');
    entry.readyFunction();
    assert.deepEqual(sent.pop(), ['common', 'Global.IntentHome'], 'suppressed: home is requested for ' + source);
  }
  app.handleContext(ctx('SourceReconnectFailed', 'USB_A'));
  assert.equal(app.entered.pop().template, 'NoCtrlTmplt', 'suppressed: no failed dialog for USB');

  for (const source of ['BTAudio', 'CD', 'CarPlay', undefined]) {
    app.handleContext(ctx('SourceReconnect', source));
    assert.equal(app.entered.pop(), stock, 'suppressed: other sources keep the OEM dialog (' + source + ')');
  }
  app.handleContext({ uiaId: 'system', ctxtId: 'SourceReconnect' });
  assert.equal(app.entered.pop(), stock, 'suppressed: a context without payload keeps the OEM dialog');
  const home = app._contextTable.HomeScreen;
  app.handleContext(ctx('HomeScreen', 'AndroidAuto'));
  assert.equal(app.entered.pop(), home, 'other contexts are untouched');

  win.mzdTweaks.usb_reconnect_notification = 'false';
  app.handleContext(ctx('SourceReconnect', 'AndroidAuto'));
  assert.equal(app.entered.pop(), stock, 'only the boolean false suppresses it');

  win.mzdTweaks.usb_reconnect_notification = true;
  app.handleContext(ctx('SourceReconnectFailed', 'USB_A'));
  assert.equal(app.entered.pop(), stockFailed, 'switched back on without reboot: the OEM failed dialog is back');
  assert.equal(app._contextTable.SourceReconnect, stock, 'the OEM entry is back in the table');
  assert.equal(sent.length, 0, 'nothing else was sent to MMUI');

  // App that already exists when the resident loads.
  const EarlyApp = makeApp();
  const early = new EarlyApp();
  early.appInit();
  const earlyWin = { systemApp: EarlyApp, setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1,
    framework: { getAppInstance: id => (id === 'system' ? early : null), sendEventToMmui() {} } };
  loadResident(earlyWin);
  earlyWin.mzdTweaks.usb_reconnect_notification = false;
  early.handleContext(ctx('SourceReconnect', 'AndroidAuto'));
  assert.equal(early.entered.pop().template, 'NoCtrlTmplt', 'a running systemApp is hooked too');
  const wrapped = early.handleContext;
  early.appInit();
  assert.equal(early.handleContext, wrapped, 'handleContext is wrapped only once');
  earlyWin.mzdTweaks.usb_reconnect_notification = true;
  early.handleContext(ctx('SourceReconnect', 'AndroidAuto'));
  assert.equal(early.entered.pop().template, 'Dialog3Tmplt', 'after appInit rebuilt the table the OEM dialog is used again');
}

{
  // The OEM reconnect message is already open when settings.js or the service answer arrives.
  const sent = [];
  const scripts = [];
  const contextTable = {
    SourceReconnect: { template: 'Dialog3Tmplt' },
    SourceReconnectFailed: { template: 'Dialog3Tmplt' }
  };
  const open = { uiaId: 'system', ctxtId: 'SourceReconnect', params: { payload: { audioSource: 'AndroidAuto' } } };
  const running = { _contextTable: contextTable, _currentContext: open, handleContext() {} };
  function OpenSystemApp() {}
  OpenSystemApp.prototype.appInit = function () {};
  const win = { systemApp: OpenSystemApp, setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1,
    framework: { getAppInstance: id => (id === 'system' ? running : null), sendEventToMmui(uiaId, eventId) { sent.push([uiaId, eventId]); } } };
  const head = { appendChild(script) { scripts.push(script); } };
  vm.runInNewContext(settingsHostSource, { window: win });
  let factory = null;
  win.MzdGuiResidents = { register(id, fn) { factory = fn; }, log: () => {} };
  vm.runInNewContext(residentSource, { window: win, document: { head: head, documentElement: head, createElement: () => ({}) } });
  assert.deepEqual(sent, [], 'nothing is sent while the setting is still the inline default');

  // settings.js sets the saved value and its onload runs.
  win.mzdTweaks.usb_reconnect_notification = false;
  scripts[0].onload();
  assert.deepEqual(sent, [['common', 'Global.IntentHome']], 'an open USB reconnect message is left once settings.js says so');
  scripts[0].onload();
  assert.equal(sent.length, 1, 'the same open message is left only once');

  // The service confirms the settings while a Bluetooth message is open: it stays.
  running._currentContext = { uiaId: 'system', ctxtId: 'SourceReconnect', params: { payload: { audioSource: 'BTAudio' } } };
  const ctx = { requests: [], handlers: {}, current: null, view: () => null, onMessage() {}, onViewClose() {}, onDispose() {},
    log() {}, onServiceReady() {}, notify() {}, loadLanguage() {}, createNativeMenu: () => ({ close() {}, check() {}, owns: () => false }),
    service: { request(op, args, cb) { ctx.requests.push(cb); } } };
  win.MzdSettingsHost.create = (context, options) => { ctx.onConfirmed = options.onConfirmed; };
  factory(ctx);
  ctx.onConfirmed({ usb_reconnect_notification: false });
  assert.equal(sent.length, 1, 'other sources keep the OEM message');

  // A new USB reconnect message is open when the service confirms the setting.
  running._currentContext = { uiaId: 'system', ctxtId: 'SourceReconnectFailed', params: { payload: { audioSource: 'USB_A' } } };
  ctx.onConfirmed({ usb_reconnect_notification: false });
  assert.deepEqual(sent.pop(), ['common', 'Global.IntentHome'], 'a confirmed setting leaves an open USB failure message');
  running._currentContext = { uiaId: 'system', ctxtId: 'HomeScreen', params: {} };
  ctx.onConfirmed({ usb_reconnect_notification: false });
  running._currentContext = { uiaId: 'system', ctxtId: 'SourceReconnect', params: { payload: { audioSource: 'USB_B' } } };
  ctx.onConfirmed({ usb_reconnect_notification: true });
  assert.equal(sent.length, 1, 'nothing is sent from the home screen or when the setting is off');
}

{
  // Home screen Communication coin opens AA/CP phone/contacts when enabled and AA/CP is connected.
  function makeSystemHarness(options) {
    options = options || {};
    const sent = [];
    const timers = [];
    let nextTimerId = 1;
    function MockSystemApp() {
      this.uiaId = 'system';
      this._masterApplicationDataList = {
        items: [
          { appData: { appName: 'carplay' }, disabled: true },
          { appData: { appName: 'androidauto' }, disabled: true }
        ]
      };
      this._masterEntertainmentDataList = {
        items: [
          { appData: { appName: 'amradio', isVisible: false, audioSourceId: 'TrafficInfo', mmuiEvent: 'SelectTrafficAlert' }, disabled: false, image1: '' },
          { appData: { appName: 'fmradio', isVisible: true, audioSourceId: 'FMRadio', mmuiEvent: 'SelectRadioFM' }, disabled: false, image1: '' },
          { appData: { appName: 'amradio', isVisible: true, audioSourceId: 'AMRadio', mmuiEvent: 'SelectRadioAM' }, disabled: false, image1: '' },
          { appData: { appName: 'dab', isVisible: true, audioSourceId: 'DAB', mmuiEvent: 'SelectDAB' }, disabled: false, image1: '' },
          { appData: { appName: 'btaudio', isVisible: true, audioSourceId: 'BTAudio', mmuiEvent: 'SelectBTAudio' }, disabled: false, image1: '' },
          { appData: { appName: 'carplay', isVisible: true, audioSourceId: 'CarPlayWifi', mmuiEvent: 'SelectCarPlayWifi' }, disabled: false, image1: '' },
          { appData: { appName: 'carplay', isVisible: false, audioSourceId: 'CarPlay', mmuiEvent: 'SelectCarPlay' }, disabled: true, image1: '' },
          { appData: { appName: 'androidauto', isVisible: false, audioSourceId: 'AndroidAuto', mmuiEvent: 'SelectAndroidAuto' }, disabled: true, image1: '' },
          { appData: { appName: '', isVisible: true, audioSourceId: 'USB_A', mmuiEvent: 'SelectUSBA' }, disabled: true, image1: '' }
        ]
      };
      this.appInit();
    }
    MockSystemApp.prototype.appInit = function () {
      this._contextTable = {
        HomeScreen: {
          controlProperties: {
            MainMenuCtrl: {
              selectCallback: this._selectCallbackHomeScreen.bind(this)
            }
          }
        }
      };
    };
    MockSystemApp.prototype._buildEntertainmentDataList = function () {
      const items = [];
      for (let i = 0; i < this._masterEntertainmentDataList.items.length; i++) {
        const item = this._masterEntertainmentDataList.items[i];
        if (item.appData && item.appData.isVisible) {
          items.push(item);
        }
      }
      return { itemCountKnown: true, itemCount: items.length, items: items };
    };
    MockSystemApp.prototype._setRemoteUIButton = function (appName, enabled) {
      framework.common.setRemoteUiButton(this.uiaId, enabled, {
        appName: appName,
        appData: appName === 'carplay' ? 'SelectCarPlay' : 'SelectAndroidAuto'
      });
    };
    MockSystemApp.prototype._selectCallbackHomeScreen = function (ctrl, appData, params) {
      const map = {
        app: 'SelectApplications',
        com: 'SelectCommunication',
        ent: 'SelectEntertainment',
        nav: 'SelectNavigation',
        set: 'SelectSettings'
      };
      if (map[params.icon]) {
        framework.sendEventToMmui(this.uiaId, map[params.icon]);
      }
    };

    const framework = {
      common: {
        _remoteUiBtns: {},
        setRemoteUiButton(uiaId, enabled, config) {
          this._remoteUiBtns[uiaId] = enabled ? config : null;
        }
      },
      sendEventToMmui(uiaId, eventId, params) {
        sent.push({ uiaId: uiaId, eventId: eventId, params: params });
      },
      instantiateControl() {},
      getAppInstance(id) {
        return id === 'system' ? sysInstance : null;
      }
    };

    let sysInstance = options.earlyInstance ? new MockSystemApp() : null;
    const liveMainMenuCtrl = options.earlyCtrl ? {
      properties: { selectCallback: sysInstance._contextTable.HomeScreen.controlProperties.MainMenuCtrl.selectCallback }
    } : null;
    if (liveMainMenuCtrl) {
      sysInstance._currentContextTemplate = { mainMenuControl: liveMainMenuCtrl };
    }

    const win = {
      systemApp: MockSystemApp,
      Common: { prototype: { startTimedSbn() {}, showStateSbn() {} } },
      framework: framework,
      MainMenuCtrl: function () {},
      setTimeout(fn, delay) {
        const id = nextTimerId++;
        timers.push({ id: id, fn: fn, delay: delay });
        return id;
      },
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      addEventListener() {},
      mzdTweaks: Object.assign({}, DEFAULTS, options.boot || {})
    };
    const head = { appendChild() {} };
    vm.runInNewContext(settingsHostSource, { window: win });
    win.MzdGuiResidents = { register() {}, log() {} };
    vm.runInNewContext(residentSource, {
      window: win,
      document: { head: head, documentElement: head, createElement: () => ({}), body: { className: '' } }
    });
    if (!sysInstance) {
      sysInstance = new MockSystemApp();
    }
    return {
      win: win,
      sys: sysInstance,
      liveCtrl: liveMainMenuCtrl,
      sent: sent,
      timers: timers,
      flushTimers() {
        while (timers.length) {
          timers.shift().fn();
        }
      },
      setPlayingSource(sourceId) {
        for (let i = 0; i < sysInstance._masterEntertainmentDataList.items.length; i++) {
          const item = sysInstance._masterEntertainmentDataList.items[i];
          item.image1 = (sourceId && item.appData && item.appData.audioSourceId === sourceId)
            ? 'common/images/icons/IcnListEntNowPlaying_En.png'
            : '';
        }
      },
      selectIcon(icon) {
        const cb = liveMainMenuCtrl
          ? liveMainMenuCtrl.properties.selectCallback
          : sysInstance._contextTable.HomeScreen.controlProperties.MainMenuCtrl.selectCallback;
        cb(null, null, { icon: icon });
      }
    };
  }

  // 1. Default off: stock SelectCommunication even when AA/CP is connected.
  {
    const h = makeSystemHarness();
    h.sys._setRemoteUIButton('androidauto', true);
    h.selectIcon('com');
    assert.deepEqual(h.sent, [{ uiaId: 'system', eventId: 'SelectCommunication', params: undefined }],
      'default off keeps stock SelectCommunication when Android Auto is connected');
  }

  // 2. Enabled + no AA/CP connected (even with CarPlayWifi entertainment row enabled): stock SelectCommunication.
  {
    const h = makeSystemHarness({ boot: { main_menu_com_aa_cp: true } });
    h.selectIcon('com');
    assert.deepEqual(h.sent, [{ uiaId: 'system', eventId: 'SelectCommunication', params: undefined }],
      'CarPlayWifi list visibility alone does not trigger CarPlay Phone when disconnected');
  }

  // 3. Enabled + Android Auto connected via _setRemoteUIButton: sends Global.IntentPickUp.
  {
    const h = makeSystemHarness({ boot: { main_menu_com_aa_cp: true } });
    h.sys._setRemoteUIButton('androidauto', true);
    h.selectIcon('com');
    assert.deepEqual(h.sent, [{ uiaId: 'common', eventId: 'Global.IntentPickUp', params: undefined }],
      'Communication coin triggers Global.IntentPickUp when Android Auto is connected');

    // Other icons stay unaffected.
    h.selectIcon('app');
    h.selectIcon('ent');
    assert.deepEqual(h.sent.slice(1), [
      { uiaId: 'system', eventId: 'SelectApplications', params: undefined },
      { uiaId: 'system', eventId: 'SelectEntertainment', params: undefined }
    ]);

    // Disconnecting restores stock SelectCommunication.
    h.sys._setRemoteUIButton('androidauto', false);
    h.selectIcon('com');
    assert.deepEqual(h.sent.slice(3), [{ uiaId: 'system', eventId: 'SelectCommunication', params: undefined }]);
  }

  // 4. Enabled + Apple CarPlay connected: sends PressReleasePickUpButton True then False, guarding rapid taps.
  {
    const h = makeSystemHarness({ boot: { main_menu_com_aa_cp: true } });
    h.sys._setRemoteUIButton('carplay', true);
    h.selectIcon('com');
    assert.deepEqual(plain(h.sent), [{ uiaId: 'system', eventId: 'PressReleasePickUpButton', params: { payload: { isPressed: 'True' } } }],
      'CarPlay sends PressReleasePickUpButton pressed=True');
    assert.equal(h.timers.length, 1);

    // Rapid second tap while release is pending does not send a duplicate press.
    h.selectIcon('com');
    assert.equal(h.sent.length, 1);

    h.flushTimers();
    assert.deepEqual(plain(h.sent), [
      { uiaId: 'system', eventId: 'PressReleasePickUpButton', params: { payload: { isPressed: 'True' } } },
      { uiaId: 'system', eventId: 'PressReleasePickUpButton', params: { payload: { isPressed: 'False' } } }
    ], 'CarPlay release PressReleasePickUpButton isPressed=False fires after delay');

    // Disconnecting returns to stock SelectCommunication (even if _masterApplicationDataList still looks enabled).
    h.sys._masterApplicationDataList.items[0].disabled = false;
    h.sys._setRemoteUIButton('carplay', false);
    h.selectIcon('com');
    assert.deepEqual(plain(h.sent[2]), { uiaId: 'system', eventId: 'SelectCommunication' });
  }

  // 5. Late-bound boot order: systemApp and live MainMenuCtrl created before resident.js loads;
  //    early connection tracked via _masterApplicationDataList fallback when _remoteUiBtns.system is absent.
  {
    const h = makeSystemHarness({ earlyInstance: true, earlyCtrl: true, boot: { main_menu_com_aa_cp: true } });
    h.sys._masterApplicationDataList.items[1].disabled = false;
    h.selectIcon('com');
    assert.deepEqual(h.sent, [{ uiaId: 'common', eventId: 'Global.IntentPickUp', params: undefined }],
      'late-bound live MainMenuCtrl and systemApp trigger AA phone via _masterApplicationDataList fallback');
  }

  // 6. Navigation coin default off: stock SelectNavigation even when AA/CP is connected.
  {
    const h = makeSystemHarness();
    h.sys._setRemoteUIButton('androidauto', true);
    h.selectIcon('nav');
    h.sys._setRemoteUIButton('carplay', true);
    h.selectIcon('nav');
    assert.deepEqual(h.sent, [
      { uiaId: 'system', eventId: 'SelectNavigation', params: undefined },
      { uiaId: 'system', eventId: 'SelectNavigation', params: undefined }
    ], 'default off keeps stock SelectNavigation when AA or CarPlay is connected');
  }

  // 7. Navigation coin enabled + no AA/CP connected (even with CarPlayWifi entertainment row enabled): stock SelectNavigation.
  {
    const h = makeSystemHarness({ boot: { main_menu_nav_aa_cp: true } });
    h.selectIcon('nav');
    assert.deepEqual(h.sent, [{ uiaId: 'system', eventId: 'SelectNavigation', params: undefined }],
      'CarPlayWifi list visibility alone does not trigger CarPlay Maps when disconnected');
  }

  // 8. Navigation coin enabled + Android Auto connected: sends Global.IntentAndroidAutoNavi.
  {
    const h = makeSystemHarness({ boot: { main_menu_nav_aa_cp: true } });
    h.sys._setRemoteUIButton('androidauto', true);
    h.selectIcon('nav');
    assert.deepEqual(h.sent, [{ uiaId: 'common', eventId: 'Global.IntentAndroidAutoNavi', params: undefined }],
      'Navigation coin triggers Global.IntentAndroidAutoNavi when Android Auto is connected');

    // Other coins (including Communication when main_menu_com_aa_cp is off) stay unaffected.
    h.selectIcon('app');
    h.selectIcon('ent');
    h.selectIcon('com');
    assert.deepEqual(h.sent.slice(1), [
      { uiaId: 'system', eventId: 'SelectApplications', params: undefined },
      { uiaId: 'system', eventId: 'SelectEntertainment', params: undefined },
      { uiaId: 'system', eventId: 'SelectCommunication', params: undefined }
    ]);

    // Disconnecting restores stock SelectNavigation.
    h.sys._setRemoteUIButton('androidauto', false);
    h.selectIcon('nav');
    assert.deepEqual(h.sent.slice(4), [{ uiaId: 'system', eventId: 'SelectNavigation', params: undefined }]);
  }

  // 9. Navigation coin enabled + Apple CarPlay connected: sends Global.IntentCarPlayNavi with no timer.
  {
    const h = makeSystemHarness({ boot: { main_menu_nav_aa_cp: true } });
    h.sys._setRemoteUIButton('carplay', true);
    h.selectIcon('nav');
    assert.deepEqual(h.sent, [{ uiaId: 'common', eventId: 'Global.IntentCarPlayNavi', params: undefined }],
      'Navigation coin triggers Global.IntentCarPlayNavi when CarPlay is connected');
    assert.equal(h.timers.length, 0, 'CarPlay Navi intent requires no press/release timer');

    // Disconnecting returns to stock SelectNavigation (even if _masterApplicationDataList still looks enabled).
    h.sys._masterApplicationDataList.items[0].disabled = false;
    h.sys._setRemoteUIButton('carplay', false);
    h.selectIcon('nav');
    assert.deepEqual(h.sent.slice(1), [{ uiaId: 'system', eventId: 'SelectNavigation', params: undefined }]);
  }

  // 10. Late-bound boot order for Navigation coin via _masterApplicationDataList fallback.
  {
    const hAa = makeSystemHarness({ earlyInstance: true, earlyCtrl: true, boot: { main_menu_nav_aa_cp: true } });
    hAa.sys._masterApplicationDataList.items[1].disabled = false;
    hAa.selectIcon('nav');
    assert.deepEqual(hAa.sent, [{ uiaId: 'common', eventId: 'Global.IntentAndroidAutoNavi', params: undefined }],
      'late-bound live MainMenuCtrl and systemApp trigger AA navigation via _masterApplicationDataList fallback');

    const hCp = makeSystemHarness({ earlyInstance: true, earlyCtrl: true, boot: { main_menu_nav_aa_cp: true } });
    hCp.sys._masterApplicationDataList.items[0].disabled = false;
    hCp.selectIcon('nav');
    assert.deepEqual(hCp.sent, [{ uiaId: 'common', eventId: 'Global.IntentCarPlayNavi', params: undefined }],
      'late-bound live MainMenuCtrl and systemApp trigger CarPlay Maps via _masterApplicationDataList fallback');
  }

  // 11. Setting independence: main_menu_com_aa_cp alone leaves nav stock.
  {
    const h = makeSystemHarness({ boot: { main_menu_com_aa_cp: true, main_menu_nav_aa_cp: false } });
    h.sys._setRemoteUIButton('androidauto', true);
    h.selectIcon('nav');
    assert.deepEqual(h.sent, [{ uiaId: 'system', eventId: 'SelectNavigation', params: undefined }],
      'main_menu_com_aa_cp alone keeps Navigation coin on stock SelectNavigation');
  }

  // 12. Entertainment coin default off: stock SelectEntertainment even when idle or AA/CP is playing.
  {
    const h = makeSystemHarness();
    h.selectIcon('ent');
    h.setPlayingSource('AndroidAuto');
    h.selectIcon('ent');
    assert.deepEqual(h.sent, [
      { uiaId: 'system', eventId: 'SelectEntertainment', params: undefined },
      { uiaId: 'system', eventId: 'SelectEntertainment', params: undefined }
    ], 'default off keeps stock SelectEntertainment when idle or AA/CP is playing');
  }

  // 13. Entertainment coin enabled + no active source (default order): skips hidden TrafficInfo, opens FMRadio.
  {
    const h = makeSystemHarness({ boot: { main_menu_ent_first_source: true } });
    h.selectIcon('ent');
    assert.deepEqual(h.sent, [{ uiaId: 'system', eventId: 'SelectRadioFM', params: undefined }],
      'enabled with no active source opens first visible enabled source (FMRadio)');
  }

  // 14. Entertainment coin enabled + custom audio_order: skips disabled first item, opens next enabled source.
  {
    const h = makeSystemHarness({
      boot: {
        main_menu_ent_first_source: true,
        audio_order_custom: true,
        audio_order: Object.assign({}, DEFAULT_AUDIO_ORDER, {
          audio_usb_a: 0,
          audio_dab: 1,
          audio_fm_radio: 2
        })
      }
    });
    h.selectIcon('ent');
    assert.deepEqual(h.sent, [{ uiaId: 'system', eventId: 'SelectDAB', params: undefined }],
      'custom audio_order skips disabled USB_A and opens first enabled source (SelectDAB)');
  }

  // 15. Entertainment coin enabled + AA/CP playing: opens first enabled source (and respects CP/CPW/AA if ordered first!).
  {
    const h = makeSystemHarness({ boot: { main_menu_ent_first_source: true } });
    for (const src of ['CarPlay', 'CarPlayWifi', 'AndroidAuto']) {
      h.setPlayingSource(src);
      h.selectIcon('ent');
    }
    assert.deepEqual(h.sent, [
      { uiaId: 'system', eventId: 'SelectRadioFM', params: undefined },
      { uiaId: 'system', eventId: 'SelectRadioFM', params: undefined },
      { uiaId: 'system', eventId: 'SelectRadioFM', params: undefined }
    ], 'when CarPlay, CarPlayWifi, or AndroidAuto is playing, Entertainment opens first enabled source');

    // If CarPlayWifi is ordered first and enabled, respect it rather than skipping it.
    const hCpFirst = makeSystemHarness({
      boot: {
        main_menu_ent_first_source: true,
        audio_order_custom: true,
        audio_order: Object.assign({}, DEFAULT_AUDIO_ORDER, {
          audio_car_play_wifi: 0,
          audio_fm_radio: 1
        })
      }
    });
    hCpFirst.setPlayingSource('AndroidAuto');
    hCpFirst.selectIcon('ent');
    assert.deepEqual(hCpFirst.sent, [{ uiaId: 'system', eventId: 'SelectCarPlayWifi', params: undefined }],
      'when CarPlayWifi is explicitly ordered first and enabled, it is opened rather than skipped');

    // If AndroidAuto is ordered first and enabled (visible), respect it too.
    const hAaFirst = makeSystemHarness({
      boot: {
        main_menu_ent_first_source: true,
        audio_order_custom: true,
        audio_order: Object.assign({}, DEFAULT_AUDIO_ORDER, {
          audio_android_auto: 0,
          audio_fm_radio: 1
        })
      }
    });
    const aaItem = hAaFirst.sys._masterEntertainmentDataList.items.find(i => i.appData.audioSourceId === 'AndroidAuto');
    aaItem.appData.isVisible = true;
    aaItem.disabled = false;
    hAaFirst.selectIcon('ent');
    assert.deepEqual(hAaFirst.sent, [{ uiaId: 'system', eventId: 'SelectAndroidAuto', params: undefined }],
      'when AndroidAuto is ordered first and enabled, it is opened rather than skipped');
  }

  // 16. Entertainment coin enabled + non-AA/CP source playing: falls through to stock SelectEntertainment.
  {
    const h = makeSystemHarness({ boot: { main_menu_ent_first_source: true } });
    h.setPlayingSource('DAB');
    h.selectIcon('ent');
    h.setPlayingSource('BTAudio');
    h.selectIcon('ent');
    assert.deepEqual(h.sent, [
      { uiaId: 'system', eventId: 'SelectEntertainment', params: undefined },
      { uiaId: 'system', eventId: 'SelectEntertainment', params: undefined }
    ], 'when a non-AA/CP source is playing, stock SelectEntertainment opens that active source');
  }

  // 17. Entertainment coin enabled + no enabled visible source: falls back safely to stock SelectEntertainment.
  {
    const h = makeSystemHarness({ boot: { main_menu_ent_first_source: true } });
    for (const item of h.sys._masterEntertainmentDataList.items) {
      item.disabled = true;
    }
    h.selectIcon('ent');
    assert.deepEqual(h.sent, [{ uiaId: 'system', eventId: 'SelectEntertainment', params: undefined }],
      'falls back to stock SelectEntertainment when no enabled visible source exists');
  }

  // 18. Late-bound boot order for Entertainment coin + independence from com/nav settings.
  {
    const h = makeSystemHarness({ earlyInstance: true, earlyCtrl: true, boot: { main_menu_ent_first_source: true } });
    h.sys._setRemoteUIButton('androidauto', true);
    h.selectIcon('ent');
    h.selectIcon('com');
    h.selectIcon('nav');
    assert.deepEqual(h.sent, [
      { uiaId: 'system', eventId: 'SelectRadioFM', params: undefined },
      { uiaId: 'system', eventId: 'SelectCommunication', params: undefined },
      { uiaId: 'system', eventId: 'SelectNavigation', params: undefined }
    ], 'late-bound Entertainment override works without affecting com/nav when their flags are off');
  }
}

// Settings icon opens Vehicle (Fuel Economy) or DriveDash; Settings becomes the last row of Applications.
{
  // The parts of the factory framework, systemApp and MainMenuCtrl that the feature works with.
  function coinHarness(options) {
    options = options || {};
    const sent = [], logs = [], timers = {}, body = { className: 'widescreen' }, images = [];
    let nextTimer = 1, nextContext = 1, onSend = null;
    const eco = { appData: { appName: 'ecoenergy', isVisible: true, mmuiEvent: 'SelectEcoEnergy' }, text1Id: 'EcoenergyApp', disabled: true };
    function list2() {
      return {
        dataList: null, restored: [],
        setDataList(list) { this.dataList = list; }, updateItems() {},
        getContextCapture() { return { topItem: 0, focussedItem: 1, hasFocus: false }; },
        restoreContext(capture) { this.restored.push(capture); }
      };
    }
    function SystemApp() {
      this.uiaId = 'system';
      this._currentContext = null;
      this._currentContextTemplate = null;
      this._masterApplicationDataList = { items: [eco, { appData: { appName: 'warnguide', isVisible: true }, disabled: false }, { appData: { appName: 'mzd-gui-module-mzd-tweaks', isVisible: true }, disabled: false }] };
      this.handleDataMessage = msg => {
        if (msg.msgId === 'StatusMenu') { eco.disabled = msg.status !== 'Available'; }
        if (msg.msgId === 'StatusMenuVisible') { eco.appData.isVisible = msg.state === 'Visible'; }
      };
      this.templateReadyToDisplay = template => {
        this._currentContextTemplate = template;
        if (template.list2Ctrl) { template.list2Ctrl.setDataList(this._buildApplicationsDataList()); }
      };
      this.templateDisplayed = () => {};
      this.templateNoLongerDisplayed = () => {};
    }
    SystemApp.prototype.appInit = function () { this.select = this._selectCallbackHomeScreen.bind(this); };
    SystemApp.prototype._selectCallbackHomeScreen = function (ctrl, appData, params) {
      framework.sendEventToMmui(this.uiaId, { app: 'SelectApplications', nav: 'SelectNavigation', set: 'SelectSettings' }[params.icon]);
    };
    SystemApp.prototype._buildEntertainmentDataList = () => ({ items: [] });
    SystemApp.prototype._buildApplicationsDataList = function () {
      const items = this._masterApplicationDataList.items.filter(item => item.appData.isVisible);
      return { itemCountKnown: true, itemCount: items.length, items: items };
    };
    function MainMenuCtrl() {
      this.uiaId = 'system';
      this._iconNameDiv = { innerHTML: '' };
      this._coins = ['App', 'Ent', 'Com', 'Nav', 'Set'].map(key => ({ key: key, nameId: key === 'Set' ? 'Settings' : key, div: { className: '' }, highlight: { className: '' } }));
    }
    MainMenuCtrl.prototype._setHighlight = function (index) {
      this._coins.forEach((coin, i) => { coin.div.className = i === index ? 'MainMenuCtrlCoinFocus' : ''; });
      this._iconNameDiv.innerHTML = framework.localize.getLocStr('system', this._coins[index].nameId);
    };
    const framework = {
      common: {}, localize: { getLocStr: (app, id) => (id === 'Settings' ? 'Ustawienia' : id) },
      instantiateControl() {},
      getAppInstance: id => (id === 'system' ? sys : null),
      sendEventToMmui(uiaId, eventId) { sent.push(uiaId + ':' + eventId); if (onSend) { onSend(eventId); } }
    };
    let sys = null, register = null;
    const create = () => { sys = new SystemApp(); sys.appInit(); };
    if (options.early) { create(); }
    const win = {
      systemApp: SystemApp, MainMenuCtrl: MainMenuCtrl, framework: framework,
      Common: { prototype: { startTimedSbn() {}, showStateSbn() {} } },
      Image: function () { images.push(this); },
      mzdGuiRegistry: { modules: options.driveDash ? [{ id: 'mzd-tweaks' }, { id: 'drivedash' }] : [{ id: 'mzd-tweaks' }] },
      setTimeout(fn, delay) { timers[nextTimer] = { fn: fn, delay: delay }; return nextTimer++; },
      clearTimeout(id) { delete timers[id]; },
      setInterval: () => 1, clearInterval() {}, addEventListener() {},
      mzdTweaks: Object.assign({}, DEFAULTS, options.boot || {})
    };
    const head = { appendChild() {} };
    vm.runInNewContext(settingsHostSource, { window: win });
    let translated = !options.lateLanguage, languageLoaded;
    win.MzdGuiI18n = { text: (id, key, fallback) => (translated && key === 'set_opens_short_vehicle' ? 'Pojazd' : fallback) };
    win.MzdGuiResidents = { register(id, fn) { register = fn; }, log: (id, message) => logs.push(message) };
    win.document = { head: head, documentElement: head, body: body, createElement: () => ({}) };
    vm.runInNewContext(residentSource, { window: win, document: win.document });
    if (!sys) { create(); }
    let confirmed;
    win.MzdSettingsHost = { create(ctx, opts) { confirmed = opts.onConfirmed; } };
    register({ loadLanguage(fn) { languageLoaded = fn; }, log() {}, notify() {} });
    const template = (name, extra) => Object.assign({ name: name, divElt: { className: 'TemplateWithStatus', style: { visibility: '' } } }, extra);
    const h = {
      win, sys, sent, logs, body, images, eco,
      confirm: confirmed,
      loadTranslations() { translated = true; languageLoaded(); },
      coins: () => body.className.split(' ').includes('mzd-coin-vehicle'),
      timers: () => Object.keys(timers).map(id => timers[id].delay),
      expire() { Object.keys(timers).forEach(id => { const t = timers[id]; delete timers[id]; t.fn(); }); },
      onSend(fn) { onSend = fn; },
      ecoMessages(state, status) {
        sys.handleDataMessage({ msgId: 'StatusMenuVisible', state: state });
        sys.handleDataMessage({ msgId: 'StatusMenu', status: status });
      },
      home() {
        const ctrl = new MainMenuCtrl();
        h.go('HomeScreen', { mainMenuControl: ctrl }); h.shown();
        return ctrl;
      },
      // GuiFramework: a new context, its template built, and later on screen.
      go(ctxtId, extra) {
        sys._currentContext = { ctxtId: ctxtId, contextSeq: nextContext++ };
        const next = template(ctxtId, extra || { list2Ctrl: list2() });
        sys.templateReadyToDisplay(next);
        return next;
      },
      shown() { sys.templateDisplayed(sys._currentContextTemplate); },
      hidden: tmpl => tmpl.divElt.className.split(' ').includes('mzd-coin-opening'),
      rows: tmpl => tmpl.list2Ctrl.dataList.items.map(item => item.appData.appName),
      press(icon) { sys.select(null, null, { icon: icon }); }
    };
    return h;
  }
  const SETTINGS_ROW = 'mzd-tweaks-settings';

  // Default: the factory icon, action, name and Applications list.
  {
    const h = coinHarness({ driveDash: true });
    h.ecoMessages('Visible', 'Available');
    const ctrl = h.home();
    ctrl._setHighlight(4);
    h.press('set');
    assert.deepEqual(h.sent, ['system:SelectSettings'], 'the default opens Settings');
    assert.equal(h.coins(), false);
    assert.equal(ctrl._iconNameDiv.innerHTML, 'Ustawienia');
    assert.equal(h.win.mzdTweaksSettingsCoinName(), null);
    assert(!h.rows(h.go('Applications')).includes(SETTINGS_ROW), 'no second Settings row');
    assert(!h.images.some(img => /HomeVeh/.test(img.src)), 'the gauge images are not loaded');
  }

  // Vehicle: gear, name and action change together, only when the car offers Fuel Economy.
  for (const early of [true, false]) {
    const h = coinHarness({ early: early, boot: { main_menu_set_opens: 'vehicle' } });
    const ctrl = h.home();
    ctrl._setHighlight(4);
    const factory = why => {
      h.sent.length = 0;
      h.press('set');
      assert.deepEqual([h.coins(), ctrl._iconNameDiv.innerHTML, h.sent.join()], [false, 'Ustawienia', 'system:SelectSettings'], why);
    };
    factory('not available yet after startup');
    assert.equal(h.win.mzdTweaksFuelEconomyAvailable(), false);
    h.sys.handleDataMessage({ msgId: 'StatusMenuVisible', state: 'Hidden' });
    h.sys.handleDataMessage({ msgId: 'StatusMenu', status: 'Available' });
    factory('available but hidden');
    h.sys.handleDataMessage({ msgId: 'StatusMenuVisible', state: 'Visible' });
    assert.deepEqual([h.coins(), ctrl._iconNameDiv.innerHTML], [true, 'Pojazd'], 'the open main menu changes at once');
    assert.equal(h.body.className.split(' ')[0], 'widescreen', 'other body classes stay');
    assert.equal(h.win.mzdTweaksSettingsCoinName(), 'Pojazd');
    assert.equal(h.win.mzdTweaksFuelEconomyAvailable(), true);
    ctrl._setHighlight(3);
    assert.equal(ctrl._iconNameDiv.innerHTML, 'Nav', 'other icons keep their names');
    h.sys.handleDataMessage({ msgId: 'StatusMenu', status: 'Unavailable' });
    assert.equal(ctrl._iconNameDiv.innerHTML, 'Nav', 'a change does not touch the name of another icon');
    ctrl._setHighlight(4);
    factory('unavailable again');
  }

  // Translations load after the main menu is shown: the name on screen changes, but only of the Settings icon.
  {
    const h = coinHarness({ lateLanguage: true, boot: { main_menu_set_opens: 'vehicle' } });
    h.ecoMessages('Visible', 'Available');
    const ctrl = h.home();
    ctrl._setHighlight(4);
    assert.equal(ctrl._iconNameDiv.innerHTML, 'Vehicle', 'English until the translations are loaded');
    h.loadTranslations();
    assert.equal(ctrl._iconNameDiv.innerHTML, 'Pojazd', 'the highlighted icon gets its translated name');
    ctrl._setHighlight(3);
    h.loadTranslations();
    assert.equal(ctrl._iconNameDiv.innerHTML, 'Nav', 'the name of another icon stays');
  }

  // Vehicle opens in two steps, because MMUI takes SelectEcoEnergy only in Applications.
  {
    const h = coinHarness({ boot: { main_menu_set_opens: 'vehicle' } });
    h.ecoMessages('Visible', 'Available');
    h.home();
    h.press('set');
    assert.deepEqual(h.sent, ['system:SelectApplications']);
    const apps = h.go('Applications');
    assert.deepEqual(h.sent, ['system:SelectApplications', 'system:SelectEcoEnergy']);
    assert.equal(h.hidden(apps), true, 'the list is not shown on the way');
    h.shown();
    h.sys.templateNoLongerDisplayed(apps);
    assert.deepEqual(h.timers(), [], 'nothing waits after the screen opened');
    const back = h.go('Applications');
    h.shown();
    assert.equal(h.hidden(back), false, 'BACK shows the Applications list');
    assert.deepEqual(h.rows(back), ['ecoenergy', 'warnguide', 'mzd-gui-module-mzd-tweaks', SETTINGS_ROW], 'Settings is the last row');
    const row = back.list2Ctrl.dataList.items[3];
    assert.deepEqual([row.text1Id, row.appData.mmuiEvent, row.disabled, back.list2Ctrl.dataList.itemCount], ['Settings', 'SelectSettings', false, 4]);
    assert.equal(h.sent.length, 2, 'BACK does not open Fuel Economy again');
    assert(!h.rows(h.go('VehicleStatusMonitor')).includes(SETTINGS_ROW), 'the vehicle status list has no Settings row');
  }

  // A double press opens Fuel Economy once, and BACK right after it shows the list.
  {
    const h = coinHarness({ boot: { main_menu_set_opens: 'vehicle' } });
    h.ecoMessages('Visible', 'Available');
    h.press('set');
    h.press('set');
    const apps = h.go('Applications');
    h.press('set');
    assert.equal(h.hidden(apps), true, 'a press on the leaving main menu does not show the list');
    h.shown();
    h.sys.templateNoLongerDisplayed(apps);
    const back = h.go('Applications');
    h.shown();
    assert.equal(h.hidden(back), false, 'BACK shows the list after a double press');
    assert.deepEqual(h.sent, ['system:SelectApplications', 'system:SelectEcoEnergy']);
    h.press('set');
    assert.equal(h.sent.length, 3, 'the icon works again');
  }

  // The list comes back when Fuel Economy does not open.
  {
    const h = coinHarness({ boot: { main_menu_set_opens: 'vehicle' } });
    h.ecoMessages('Visible', 'Available');
    h.press('set');
    const apps = h.go('Applications');
    h.shown();
    assert.deepEqual(h.timers(), [3000]);
    h.expire();
    assert.equal(h.hidden(apps), false, 'the list is shown after the wait');
    assert(h.logs.some(line => /did not open vehicle/.test(line)), 'the failure is logged');
  }

  // A visit to Applications after the wait, after another icon or another screen is an ordinary one.
  for (const [why, between] of [
    ['too late', h => h.expire()],
    ['another icon', h => h.press('app')],
    ['another screen', h => h.go('Entertainment')],
    ['no longer available', h => h.ecoMessages('Visible', 'Unavailable')]
  ]) {
    const h = coinHarness({ boot: { main_menu_set_opens: 'vehicle' } });
    h.ecoMessages('Visible', 'Available');
    h.press('set');
    between(h);
    const apps = h.go('Applications');
    h.shown();
    assert.equal(h.hidden(apps), false, why + ': the list is visible');
    assert(!h.sent.includes('system:SelectEcoEnergy'), why + ': Fuel Economy is not opened');
  }

  // DriveDash opens over the finished Applications screen.
  {
    const h = coinHarness({ driveDash: true, boot: { main_menu_set_opens: 'drivedash' } });
    const ctrl = h.home();
    ctrl._setHighlight(4);
    assert.deepEqual([h.coins(), ctrl._iconNameDiv.innerHTML], [true, 'DriveDash'], 'Fuel Economy does not have to be available');
    h.press('set');
    const apps = h.go('Applications');
    assert.deepEqual(h.sent, ['system:SelectApplications'], 'not before the screen is finished');
    assert.equal(h.hidden(apps), true);
    let saved;
    h.onSend(() => { saved = apps.divElt.style.visibility; });
    h.shown();
    assert.deepEqual(h.sent, ['system:SelectApplications', 'system:MzdGui.Open.module.drivedash']);
    assert.equal(saved, '', 'the runtime does not save a hidden list as the state to restore');
    assert.equal(h.hidden(apps), false, 'the list shows when DriveDash closes, or if it did not open');
    assert.deepEqual(h.timers(), []);
    assert.equal(h.rows(apps).pop(), SETTINGS_ROW);
  }

  // DriveDash uninstalled later: the factory icon, and the saved choice stays.
  {
    const h = coinHarness({ boot: { main_menu_set_opens: 'drivedash' } });
    const ctrl = h.home();
    ctrl._setHighlight(4);
    h.press('set');
    assert.deepEqual([h.sent.join(), h.coins(), ctrl._iconNameDiv.innerHTML], ['system:SelectSettings', false, 'Ustawienia']);
    assert(!h.rows(h.go('Applications')).includes(SETTINGS_ROW));
    assert.equal(h.win.mzdTweaks.main_menu_set_opens, 'drivedash');
  }

  // Without settings.js (preview), the first answer of the service makes the saved style known.
  {
    const h = coinHarness();
    const sharp = () => h.images.filter(img => /\/coins\/Home(Apps|Audio|Com|Nav|Set)\.png$/.test(img.src)).length;
    assert.equal(sharp(), 0);
    h.confirm({ icon_pack: 'solid', main_menu_icons: 'line' });
    assert.equal(sharp(), 0);
    h.confirm({ icon_pack: 'stock', main_menu_icons: 'stock' });
    assert.equal(sharp(), 5);
    const defaults = coinHarness();
    defaults.confirm({});
    assert.equal(defaults.images.filter(img => /HomeApps\.png$/.test(img.src)).length, 1, 'unchanged defaults load them too');
  }

  // The setting changes in the car, with MZD Tweaks open over Applications.
  {
    const h = coinHarness({ driveDash: true });
    const apps = h.go('Applications');
    h.shown();
    h.confirm({ main_menu_set_opens: 'drivedash' });
    assert.equal(h.coins(), true);
    assert.equal(h.rows(apps).pop(), SETTINGS_ROW, 'the row is added to the open list');
    assert.equal(apps.list2Ctrl.restored.length, 1, 'the list keeps its position');
    h.confirm({ main_menu_set_opens: 'drivedash' });
    assert.equal(apps.list2Ctrl.restored.length, 1, 'an unchanged setting does not rebuild the list');
    h.confirm({ main_menu_set_opens: 'settings', theme: 'blue', icon_pack: 'solid', main_menu_icons: 'line' });
    assert.equal(h.coins(), false);
    assert(!h.rows(apps).includes(SETTINGS_ROW), 'the row is removed');
    h.confirm({ main_menu_set_opens: 'drivedash', theme: 'green' });
    assert.equal(h.coins(), true, 'a theme change keeps the gauge');
  }

  // Settings view: one row with a page; DriveDash needs the tweak.
  {
    const page = viewPage();
    const at = () => page.menu().rows.findIndex(row => row.key === 'main_menu_set_opens');
    const labels = () => page.menu().rows.map(row => row.label);
    page.respond({ main_menu_loop: false });
    assert.deepEqual([page.menu().rows[at()].detail, page.menu().rows[at()].caret], ['Settings', true], 'the default shows the short name');
    const second = () => [page.menu().rows[at()].text2, page.menu().rows[at()].itemStyle];
    assert.deepEqual(second(), [undefined, undefined], 'no second line while Settings has not moved');
    page.select(at());
    assert.equal(page.menu().title, 'Settings opens');
    assert.deepEqual(labels(), ['Settings (default)', 'Vehicle Monitor (Fuel Economy)', 'DriveDash']);
    assert.equal(page.menu().rows[1].text2, undefined, 'no second line while Fuel Economy is available');
    const marked = () => page.menu().rows.map(row => !!(row.checked || row.image1));
    assert.deepEqual(marked(), [true, false, false]);
    assert.deepEqual([page.menu().rows[2].disabled, page.menu().rows[2].text2], [true, 'Requires DriveDash']);
    page.select(2);
    assert.equal(page.sets().length, 0, 'DriveDash cannot be selected without the tweak');
    page.select(1);
    assert.deepEqual(page.sets(), [{ key: 'main_menu_set_opens', value: 'vehicle' }]);
    page.respond({ main_menu_set_opens: 'vehicle' });
    assert.equal(page.menu().title, 'MZD Tweaks', 'a choice returns to the menu');
    assert.equal(page.menu().rows[at()].detail, 'Vehicle');
    assert.deepEqual(second(), ['Moves Settings to Applications menu', 'style09'], 'the row says where Settings went');
    page.select(at());
    assert.deepEqual(marked(), [false, true, false]);
    page.select(1);
    assert.equal(page.sets().length, 1, 'the same choice is not saved again');

    // A car that does not offer Fuel Economy, or has not reported it yet.
    page.win.parent.mzdTweaksFuelEconomyAvailable = () => false;
    page.respond({ main_menu_set_opens: 'vehicle' });
    assert.deepEqual(second(), ['Not available, opens Settings', 'style09'], 'the row says why the icon is still Settings');
    page.select(at());
    assert.deepEqual([page.menu().rows[1].text2, page.menu().rows[1].disabled], ['Not available, opens Settings', false], 'Vehicle can still be selected');
    page.input('back', 'release');
    page.win.parent.mzdTweaksFuelEconomyAvailable = () => true;
    page.select(at());
    assert.equal(page.menu().rows[1].text2, undefined);
    page.input('back', 'release');

    page.respond({ main_menu_set_opens: 'drivedash' });
    assert.equal(page.menu().rows[at()].detail, 'DriveDash', 'the saved choice stays without the tweak');
    assert.deepEqual(second(), ['Requires DriveDash', 'style09']);
    page.select(at());
    assert.deepEqual(marked(), [false, false, true], 'and is still marked');
    page.input('back', 'release');
    page.win.parent.mzdGuiRegistry = { modules: [{ id: 'drivedash' }] };
    page.select(at());
    assert.deepEqual([page.menu().rows[2].disabled, page.menu().rows[2].checked, page.menu().rows[2].text2], [false, true, undefined]);
    page.input('back', 'release');

    // The icons order shows the name the icon has now.
    const order = () => page.menu().rows.findIndex(row => row.key === 'main_menu_order_menu');
    page.win.parent.mzdTweaksSettingsCoinName = () => 'DriveDash';
    page.select(order());
    assert.equal(labels().pop(), 'DriveDash');
    page.input('back', 'release');
    page.win.parent.mzdTweaksSettingsCoinName = () => null;
    page.select(order());
    assert.equal(labels().pop(), 'Settings');
  }

  // Every look has a gauge, and the stock art never covers the modern icons.
  {
    const css = name => fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css', name), 'utf8');
    const base = css('mzd-tweaks.css');
    assert(base.includes('body.mzd-coin-vehicle:not(.mzd-icons) .MainMenuCtrl .MainMenuCtrlSetNormal {\n    background-image: url(../images/coins/HomeVeh.png);'));
    assert(base.includes('body.mzd-coin-vehicle:not(.mzd-icons):not([class*="mzd-theme-"]) .MainMenuCtrl .MainMenuCtrlSetFocus {\n' +
      '    background-image: url(../images/coins/HomeVeh_Focus_base.png), -o-radial-gradient('), 'the stock theme paints its red under the base image');
    for (const file of ['HomeVeh.png', 'HomeVeh_Focus_base.png']) {
      assert(fs.existsSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/images/coins', file)));
    }
    assert(css('theme-common.css').includes('.mzd-coin-images-ready.mzd-coin-vehicle .MainMenuCtrlSetFocus:after {\n    background-image: url(../images/coins/HomeVeh_Focus_base.png);'));
    for (const [pack, style] of [['solid', 'fill'], ['light', 'line']]) {
      const scope = '.mzd-coin-vehicle.mzd-icon-pack-' + pack + ' .MainMenuCtrl .mzd-coin > .MainMenuCtrlSet';
      assert(css('icon-sets.css').includes('body.mzd-icon-pack.mzd-icons' + scope + 'Focus:after {\n    background-image: url(../images/icon-sets/' + style + '-veh.png)'));
      assert(css('icon-sets.css').includes('body.mzd-icon-pack.mzd-icons.mzd-icons-minimal' + scope + 'Normal:after {\n    background-image: url(../images/icon-sets/' + style + '-veh-dim.png)'));
    }
  }
}

// Every theme offered in the view has its stylesheet and settings swatch, and every
// picture a theme stylesheet points to ships with the tweak.
{
  const assetsDir = path.join(repo, 'usb/tweaks/mzd-tweaks/assets');
  const themesDir = path.join(assetsDir, 'css/themes');
  const swatchCss = fs.readFileSync(path.join(assetsDir, 'css/settings-view.css'), 'utf8');
  const viewThemes = [];
  const themeListStart = viewSource.indexOf('var THEMES = [');
  const themeList = viewSource.slice(themeListStart, viewSource.indexOf('];', themeListStart));
  const idRe = /\{ id: '([a-z_]+)', defaultLabel: /g;
  let m;
  while ((m = idRe.exec(themeList))) viewThemes.push(m[1]);
  assert(viewThemes.indexOf('purple') !== -1, 'view offers the purple theme');
  assert(viewThemes.indexOf('soul_red') !== -1, 'view offers the Soul Red theme');
  for (const theme of viewThemes) {
    assert(swatchCss.includes('.mzd-theme-row-' + theme + ' .line1:before'), 'settings swatch for ' + theme);
    if (theme === 'red') continue;
    assert(fs.existsSync(path.join(themesDir, 'theme-' + theme + '.css')), 'theme-' + theme + '.css exists');
  }
  for (const file of fs.readdirSync(themesDir)) {
    const css = fs.readFileSync(path.join(themesDir, file), 'utf8');
    const urlRe = /url\((\.\.\/\.\.\/images\/[^)]+)\)/g;
    while ((m = urlRe.exec(css))) {
      assert(fs.existsSync(path.join(themesDir, m[1])), file + ' points to ' + m[1] + ', which must exist');
    }
  }
}

// The i-ELOOP button keeps the factory box: with a 60px box a white shape flashed in the car.
{
  const css = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/theme-common.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = css.split('}').filter(rule => /EcoStatusCtrl_SwitchView/.test(rule.split('{')[0])).map(rule => rule.split('{'));
  for (const rule of rules) {
    assert(!/(^|[\s;])(left|top|width|height|transform)\s*:/.test(rule[1]), 'the i-ELOOP button keeps the factory position and size');
  }
  for (const button of ['EcoStatusCtrl_SwitchView', 'EcoStatusCtrl_SwitchView_Hit']) {
    const own = rules.find(rule => rule[0].split(',').some(selector => selector.trim().endsWith('div.' + button)));
    assert(own, button + ' overrides the theme files');
    for (const line of ['background-size: auto, 60px 70px', 'border: none', 'box-shadow: none']) {
      assert(own[1].includes(line + ' !important;'), button + ' has ' + line);
    }
  }
}

// The hide button of the bottom bar has a black arrow in the custom themes: a dark circle behind the factory icon.
{
  const css = fs.readFileSync(path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/theme-common.css'), 'utf8');
  const rule = css.match(/\[style\*="IcnUmpHide_En\.png"\] \{([^}]*)\}/);
  assert(rule, 'the hide icon has a rule');
  assert(/background-image: url\(\/jci\/gui\/apps\/ecoenergy\/images\/IcnUmpHide_En\.png\), radial-gradient\(/.test(rule[1]), 'the circle is painted behind the factory icon');
  assert(rule[1].includes('background-size: 42px 42px !important;'), 'the circle has the size of the icon');
}

// The buttons of the fuel economy and camera views use the same vertical gradient as the
// focused and pressed buttons of the bottom bar, in every theme.
{
  const themesDir = path.join(repo, 'usb/tweaks/mzd-tweaks/assets/css/themes');
  const BUTTONS = {
    focused: ['FuelConsumptionCtrlSwitchView', 'EcoStatusCtrl_SwitchView', 'EcoFlowCtrlShowUmp', 'switchElementBtn'],
    down: ['FuelConsumptionCtrlSwitchViewDown', 'EcoStatusCtrl_SwitchView_Hit', 'EcoFlowCtrlShowUmpHit', 'switchElementBtnHit']
  };
  for (const name of ['CtrlAdjust', 'Ctrl_Bottom_Adjust', 'Ctrl_Bottom_RHD_Adjust', 'Ctrl_Bottom_LHD_Adjust', 'CtrlRHDCVC', 'CtrlLHDCVC',
    'CtrlBack', 'CtrlSecondaryOpen', 'CtrlSecondaryClose', 'CtrlClose', 'Ctrl_Bottom_Close', 'Ctrl_Bottom_RHD_Close']) {
    BUTTONS.focused.push('ScreenSettings2' + name + 'Btn_Focused');
    BUTTONS.down.push('ScreenSettings2' + name + 'Btn_Down');
  }
  for (const file of fs.readdirSync(themesDir)) {
    const css = fs.readFileSync(path.join(themesDir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = css.split('}').map(rule => rule.split('{')).filter(rule => rule.length === 2);
    const bodyOf = end => {
      const found = rules.filter(rule => rule[0].split(',').some(selector => selector.trim().endsWith(end)));
      assert.equal(found.length, 1, file + ' has one rule for ' + end);
      return found[0][1];
    };
    for (const state of Object.keys(BUTTONS)) {
      const gradients = bodyOf('[class*="Ump3Ctrl"][class*="Button_' + state + '"]').match(/(-o-)?linear-gradient\([^)]*\)/g);
      assert.equal(gradients.length, 2, file + ' has both gradients of the bottom bar');
      for (const button of BUTTONS[state]) {
        const body = bodyOf('.' + button);
        assert.deepEqual(body.match(/(-o-)?(linear|radial)-gradient\([^)]*\)/g), gradients, file + ' .' + button + ' matches the bottom bar');
        assert(/url\([^)]*_icon\.png\), -o-linear/.test(body), file + ' .' + button + ' keeps its icon');
      }
    }
  }
}

console.log('MZD_TWEAKS_SETTINGS_PASSED: boot globals, runtime status-bar formats and AA/CarPlay fallback, date modes and sub-page, month names and orders, weekday translations without Intl, no unconfirmed state, failed save restored, USB reconnect message suppressed only when its notification is off and only for USB sources (also when already open), Home Communication/Navigation/Entertainment coins override when enabled, Settings icon opening Fuel Economy or DriveDash with the factory fallback, audio order subpage with deferred save, resort confirmation.');
