/*
 * Audio source at startup: the resident with fake Mazda apps, the rows in
 * Settings > Sound, the view under Applications and the translations. No CMU.
 * Run: node tests/tweaks/audio-source/resident.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');
const residentSource = read('usb/tweaks/audio-source/assets/resident.js');
const viewSource = read('usb/tweaks/audio-source/assets/view.js');
const i18nSource = read('usb/tweaks/audio-source/assets/i18n.js');
const settingsHostSource = read('usb/lib/gui-runtime/settings-host.js');
const plain = value => JSON.parse(JSON.stringify(value));
const noDocument = { getElementsByTagName: () => [{ appendChild() {} }], createElement: () => ({}) };

let dictionaries = null;
vm.runInNewContext(i18nSource, { window: { MzdGuiI18n: { register(id, value) { assert.equal(id, 'audio-source'); dictionaries = value; } } } });
const languages = dictionaries.languages;

{
  // Audio source at startup. StatusUpdateAudioSource reports the active source and StatusMenu the available ones.
  const logs = [];
  const NOW_PLAYING = 'common/images/icons/IcnListEntNowPlaying_En.png';
  // A new class for every window: the resident marks and wraps the prototype.
  function makeSourceApp() {
    function SourceSystemApp() { this.seen = []; this.uiaId = 'system'; }
    SourceSystemApp.prototype.appInit = function () {
      // baseApp.init() gives every instance its own bound handleContext.
      this.handleContext = function (contextObj) { this.shown = contextObj.ctxtId; return 'context'; }.bind(this);
      // The OEM table holds handlers bound to the instance and is rebuilt by every appInit.
      this._masterEntertainmentDataList = this._masterEntertainmentDataList || { items: [
        { appData: { appName: 'fmradio', audioSourceId: 'FMRadio', mmuiEvent: 'SelectRadioFM' }, image1: '', disabled: true },
        { appData: { appName: 'auxin', audioSourceId: 'AuxIn', mmuiEvent: 'SelectAuxIn' }, image1: '', disabled: true }
      ] };
      this._messageTable = {
        StatusUpdateAudioSource: function (msg) { this.seen.push(msg.params.payload.statusAudio.audioSource); }.bind(this),
        StatusMenu: function (msg) {
          const status = msg.params.payload.statusMenu;
          this._masterEntertainmentDataList.items.forEach(item => {
            if (item.appData.appName === status.appName) { item.disabled = status.appStatus !== 'Available'; }
          });
          return 'oem';
        }.bind(this),
        StatusPhoneCall: function (msg) { this.call = msg.params.payload.phoneCallStatus; return 'oem call'; }.bind(this)
      };
    };
    SourceSystemApp.prototype._buildEntertainmentDataList = function () { return { items: [] }; };
    return SourceSystemApp;
  }
  const status = (source, active) => ({ msgId: 'StatusUpdateAudioSource', params: { payload: { statusAudio: { audioSource: source, audioActive: active || 'Play' } } } });
  const menu = (appName, appStatus) => ({ msgId: 'StatusMenu', params: { payload: { statusMenu: { appName: appName, appStatus: appStatus } } } });
  const start = (App, running, saved) => {
    const box = { app: running, events: [] };
    const win = { systemApp: App, setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1,
      framework: { getAppInstance: id => (id === 'system' ? box.app : null), sendEventToMmui(uiaId, eventId) { box.events.push([uiaId, eventId]); return 'oem event'; } } };
    let factory = null;
    win.MzdGuiResidents = { register(id, fn) { factory = fn; }, log: (id, text) => logs.push(text) };
    vm.runInNewContext(residentSource, { window: win, document: noDocument });
    Object.assign(win.mzdAudioSource, saved || {});
    const ctx = { requests: [], view: () => null, onMessage() {}, onViewClose() {}, onDispose() {}, loadLanguage() {}, log: text => logs.push(text),
      onServiceReady(fn) { ctx.serviceReady = fn; }, notify() {}, createNativeMenu: () => ({ close() {}, check() {}, owns: () => false }),
      service: { request(op, args, cb) { ctx.requests.push({ op: op, args: args, cb: cb }); } } };
    win.MzdSettingsHost = { create: (context, options) => { ctx.onConfirmed = options.onConfirmed; } };
    return { win, ctx, box, ready: () => factory(ctx) };
  };
  const mutes = ctx => ctx.requests.filter(r => r.op === 'radio-mute' && !r.args.ask).map(r => r.args.mute);

  // mute_radio; the app is created after the resident.
  const LateApp = makeSourceApp();
  const late = start(LateApp, null, { startup_source: 'mute_radio' });
  const app = new LateApp();
  app.appInit();
  late.box.app = app;
  late.ready();
  late.ctx.onConfirmed({ startup_source: 'mute_radio' });
  // No source is known yet: the service is told once, and again after it was restarted.
  assert.deepEqual(plain(late.ctx.requests.map(r => r.args)), [{ mute: false, ask: true }], 'the service has to ask the tuner');
  late.ctx.requests[0].cb(null, { muted: false });
  late.ctx.onConfirmed({ startup_source: 'mute_radio' });
  assert.equal(late.ctx.requests.length, 1, 'told once');
  late.ctx.serviceReady();
  assert.deepEqual(plain(late.ctx.requests.map(r => r.args)).pop(), { mute: false, ask: true });
  assert.equal(late.ctx.requests.length, 2, 'a restarted service is told again');
  late.ctx.requests.splice(0).pop().cb(null, { muted: false });
  app._messageTable.StatusUpdateAudioSource(status('FMRadio'));
  assert.deepEqual(app.seen, ['FMRadio'], 'the OEM handler still runs');
  assert.deepEqual(mutes(late.ctx), [true], 'FM as the source asks for a mute');
  app._messageTable.StatusUpdateAudioSource(status('AMRadio'));
  assert.deepEqual(mutes(late.ctx), [true], 'no second request while the first is running');
  late.ctx.requests[0].cb(null, { muted: true });
  app._messageTable.StatusUpdateAudioSource(status('FMRadio'));
  assert.deepEqual(mutes(late.ctx), [true, true], 'every radio report asks again, in case something unmuted it');
  app._messageTable.StatusUpdateAudioSource(status('USB_A'));
  assert.equal(mutes(late.ctx).length, 2);
  late.ctx.requests[1].cb(null, { muted: true });
  assert.deepEqual(mutes(late.ctx), [true, true, false], 'another source, also one reported meanwhile, asks to undo the mute');
  late.ctx.requests[2].cb(null, { muted: false });
  app._messageTable.StatusUpdateAudioSource(status('BTAudio'));
  assert.equal(mutes(late.ctx).length, 3, 'a confirmed unmute is not repeated');
  assert.equal(app._messageTable.StatusMenu(menu('auxin', 'Available')), 'oem', 'the OEM StatusMenu result is kept');
  assert.deepEqual(late.box.events, [], 'mute_radio never selects a source');

  // appInit rebuilds the table; the new entries are wrapped once.
  app.appInit();
  assert.equal(app._messageTable.StatusUpdateAudioSource._mzdAudioSource, true, 'the rebuilt source entry is hooked again');
  assert.equal(app._messageTable.StatusMenu._mzdAudioSource, true, 'the rebuilt menu entry is hooked again');
  app._messageTable.StatusUpdateAudioSource(status('FMRadio'));
  assert.equal(mutes(late.ctx).pop(), true);
  late.ctx.requests.pop().cb('Tuner SetMute request failed.');
  assert(logs.some(t => /Radio mute request failed: Tuner SetMute request failed\./.test(t)), 'a failed request is logged');

  // Another choice while FM is the source undoes the mute; mute_radio again mutes.
  late.ctx.onConfirmed({ startup_source: 'stock' });
  assert.equal(mutes(late.ctx).pop(), false, 'choosing the stock behaviour undoes the mute');
  late.ctx.requests.pop().cb(null, { muted: false });
  late.ctx.onConfirmed({ startup_source: 'stock' });
  const count = mutes(late.ctx).length;
  late.ctx.onConfirmed({ startup_source: 'aux' });
  assert.equal(mutes(late.ctx).length, count, 'aux does not mute the radio');
  assert.deepEqual(late.box.events, [], 'aux chosen after the start waits for the next start');
  late.ctx.onConfirmed({ startup_source: 'mute_radio' });
  assert.equal(mutes(late.ctx).pop(), true, 'choosing mute_radio mutes the active radio');

  // The mute is undone once, for the next source; a failed request is repeated.
  late.ctx.requests[late.ctx.requests.length - 1].cb(null, { muted: true, changed: true });
  app._messageTable.StatusUpdateAudioSource(status('AuxIn'));
  let last = late.ctx.requests[late.ctx.requests.length - 1];
  assert.deepEqual(plain(last.args), { mute: false, source: 'AuxIn' }, 'the source is passed on');
  last.cb(new Error('starting'));
  const failed = late.ctx.requests.length;
  late.ctx.serviceReady();
  assert.equal(late.ctx.requests.length, failed + 1, 'asked again when the service is ready');
  last = late.ctx.requests[failed];
  assert.deepEqual(plain(last.args), { mute: false, source: 'AuxIn' }, 'so it knows the source');
  last.cb(null, { muted: false, changed: true });
  const settled = late.ctx.requests.length;
  late.ctx.serviceReady();
  app._messageTable.StatusUpdateAudioSource(status('BTAudio'));
  assert.equal(late.ctx.requests.length, settled, 'and not again once it is done');

  // mute_radio; FM is already marked as now playing when the resident loads.
  const EarlyApp = makeSourceApp();
  const early = new EarlyApp();
  early.appInit();
  early._masterEntertainmentDataList.items[0].image1 = NOW_PLAYING;
  const running = start(EarlyApp, early, { startup_source: 'mute_radio' });
  assert.equal(early._messageTable.StatusUpdateAudioSource._mzdAudioSource, true, 'a running systemApp is hooked too');
  running.ready();
  assert.deepEqual(mutes(running.ctx), [true], 'the source reported before the hook is muted once the service is ready');

  // The audio manager may undo the mute, so it is repeated while the radio is the source.
  const ColdApp = makeSourceApp();
  const coldApp = new ColdApp();
  coldApp.appInit();
  const cold = start(ColdApp, coldApp, {});
  const coldTimers = [];
  cold.win.setTimeout = (fn, delay) => { coldTimers.push({ fn: fn, delay: delay }); return coldTimers.length; };
  cold.win.clearTimeout = id => { coldTimers[id - 1].cleared = true; };
  cold.ready();
  assert.equal(coldTimers.length, 0, 'no timer while another choice is saved');
  cold.ctx.onConfirmed({ startup_source: 'mute_radio' });
  assert.deepEqual(mutes(cold.ctx), [], 'no mute for an unknown source');
  cold.ctx.requests.splice(0).pop().cb(null, { muted: false });
  assert.equal(coldTimers.length, 0, 'and no repeats');
  coldApp._messageTable.StatusUpdateAudioSource(status('FMRadio'));
  assert.deepEqual(mutes(cold.ctx), [true]);
  assert.deepEqual(coldTimers.map(t => t.delay), [400], 'the first repeat is scheduled');
  cold.ctx.requests[0].cb(null, { muted: true, changed: true });
  coldTimers[0].fn();
  assert.deepEqual(mutes(cold.ctx), [true, true], 'the mute is sent again');
  cold.ctx.requests[1].cb(null, { muted: true, changed: true });
  for (let i = 1; i < 6; i++) { coldTimers[i].fn(); }
  assert.deepEqual(coldTimers.map(t => t.delay), [400, 500, 600, 3000, 7000, 10000, 10000], 'the repeats go on slowly while the radio is the source');
  coldApp._messageTable.StatusUpdateAudioSource(status('FMRadio'));
  assert.equal(coldTimers[6].cleared, true);
  assert.equal(coldTimers[7].delay, 400, 'a new radio report starts the repeats again');
  // Finish the running request.
  for (let i = 2; i < cold.ctx.requests.length; i++) { cold.ctx.requests[i].cb(null, { muted: true, changed: true }); }
  const coldCount = mutes(cold.ctx).length;
  coldApp._messageTable.StatusUpdateAudioSource(status('USB_A'));
  assert.equal(coldTimers[7].cleared, true, 'another source cancels the pending repeat');
  assert.equal(coldTimers.length, 8, 'and schedules none');
  assert.equal(mutes(cold.ctx).pop(), false, 'the mute is undone for the other source');
  assert.equal(mutes(cold.ctx).length, coldCount + 1);

  // stock: a radio report only asks to undo an earlier own mute, once, and nothing is selected.
  const StockApp = makeSourceApp();
  const stock = start(StockApp, null, {});
  const stockApp = new StockApp();
  stockApp.appInit();
  stock.box.app = stockApp;
  stock.ready();
  stock.ctx.onConfirmed({ startup_source: 'stock' });
  stockApp._messageTable.StatusMenu(menu('auxin', 'Available'));
  stockApp._messageTable.StatusUpdateAudioSource(status('FMRadio'));
  assert.deepEqual(mutes(stock.ctx), [false], 'stock: never a mute');
  stock.ctx.requests[0].cb(null, { muted: false, changed: false });
  stockApp._messageTable.StatusUpdateAudioSource(status('FMRadio'));
  assert.deepEqual(mutes(stock.ctx), [false], 'and the undo request is not repeated');
  assert.deepEqual(stock.box.events, [], 'stock: no source is selected');

  // aux: selected once, when AUX becomes available after the settings are known.
  const AuxApp = makeSourceApp();
  const aux = start(AuxApp, null, { startup_source: 'aux' });
  const auxApp = new AuxApp();
  auxApp.appInit();
  aux.box.app = auxApp;
  auxApp._messageTable.StatusMenu(menu('auxin', 'Available'));
  assert.deepEqual(aux.box.events, [], 'nothing is selected before the saved settings are known');
  auxApp._messageTable.StatusMenu(menu('auxin', 'Unavailable'));
  aux.ready();
  aux.ctx.onConfirmed({ startup_source: 'aux' });
  assert.deepEqual(aux.box.events, [], 'AUX is not selected while it is unavailable');
  auxApp._messageTable.StatusMenu(menu('fmradio', 'Available'));
  assert.deepEqual(aux.box.events, [], 'another source becoming available changes nothing');
  auxApp._messageTable.StatusUpdateAudioSource(status('FMRadio'));
  auxApp._messageTable.StatusMenu(menu('auxin', 'Available'));
  assert.deepEqual(aux.box.events, [['system', 'SelectAuxIn']], 'AUX is selected as soon as it is available');
  auxApp._messageTable.StatusMenu(menu('auxin', 'Unavailable'));
  auxApp._messageTable.StatusMenu(menu('auxin', 'Available'));
  aux.ctx.onConfirmed({ startup_source: 'aux' });
  assert.equal(aux.box.events.length, 1, 'only once per start');
  assert.deepEqual(mutes(aux.ctx).filter(Boolean), [], 'aux never mutes the radio');

  // aux: already available when the settings arrive; nothing to do when AUX is the source already.
  const ReadyApp = makeSourceApp();
  const readyApp = new ReadyApp();
  readyApp.appInit();
  readyApp._masterEntertainmentDataList.items[1].disabled = false;
  const ready = start(ReadyApp, readyApp, { startup_source: 'aux' });
  ready.ready();
  assert.deepEqual(ready.box.events, [], 'still waiting for the saved settings');
  ready.ctx.onConfirmed({ startup_source: 'aux' });
  assert.deepEqual(ready.box.events, [['system', 'SelectAuxIn']], 'selected when the settings are confirmed');

  const PlayingApp = makeSourceApp();
  const playingApp = new PlayingApp();
  playingApp.appInit();
  playingApp._masterEntertainmentDataList.items[1].disabled = false;
  playingApp._masterEntertainmentDataList.items[1].image1 = NOW_PLAYING;
  const playing = start(PlayingApp, playingApp, { startup_source: 'aux' });
  playing.ready();
  playing.ctx.onConfirmed({ startup_source: 'aux' });
  playingApp._messageTable.StatusMenu(menu('auxin', 'Available'));
  assert.deepEqual(playing.box.events, [], 'AUX already playing: nothing is sent');

  // The choice at the start decides: stock at boot, aux chosen later, AUX plugged in later.
  const LaterApp = makeSourceApp();
  const later = start(LaterApp, null, {});
  const laterApp = new LaterApp();
  laterApp.appInit();
  later.box.app = laterApp;
  later.ready();
  later.ctx.onConfirmed({ startup_source: 'stock' });
  later.ctx.onConfirmed({ startup_source: 'aux' });
  laterApp._messageTable.StatusMenu(menu('auxin', 'Available'));
  assert.deepEqual(later.box.events, [], 'a choice made after the start applies from the next start');

  // A short stop: the page keeps running and the system app shows the standby and wake screens.
  const screen = (app, id) => app.handleContext({ uiaId: 'system', ctxtId: id });
  laterApp._messageTable.StatusUpdateAudioSource(status('CarPlay'));
  screen(laterApp, 'Entertainment');
  assert.deepEqual(later.box.events, [], 'changing the source or the screen during a drive selects nothing');
  laterApp._messageTable.StatusMenu(menu('auxin', 'Unavailable'));
  ['WaitForEnding', 'PowerDownAnimation', 'IdleStandby', 'QuickStartLoop', 'Disclaimer'].forEach(id => screen(laterApp, id));
  assert.equal(screen(laterApp, 'HomeScreen'), 'context', 'the OEM result is kept');
  assert.equal(laterApp.shown, 'HomeScreen', 'the OEM handler still runs');
  assert.deepEqual(later.box.events, [], 'after a stop AUX is awaited');
  laterApp._messageTable.StatusMenu(menu('auxin', 'Available'));
  assert.deepEqual(later.box.events, [['system', 'SelectAuxIn']], 'and selected when it is available');
  screen(laterApp, 'Entertainment');
  assert.equal(later.box.events.length, 1, 'once per start');
  ['IdleStandby', 'QuickStartLoop', 'Disclaimer', 'HomeScreen'].forEach(id => screen(stockApp, id));
  assert.deepEqual(stock.box.events, [], 'stock: nothing is selected after a stop');
  [later, stock].forEach(d => assert.equal(d.ctx.requests.filter(r => r.op !== 'radio-mute').length, 0, 'the service is not asked about the ignition'));

  // aux with a clock: timers run in order. `current` is the app on screen.
  const drive = (source) => {
    const App = makeSourceApp();
    const app = new App();
    app.appInit();
    app._masterEntertainmentDataList.items[1].disabled = false;
    const d = start(App, app, {});
    let now = 0, timers = [], serial = 0;
    d.win.setTimeout = (fn, delay) => { timers.push({ id: ++serial, at: now + delay, fn: fn }); return serial; };
    d.win.clearTimeout = id => { timers = timers.filter(t => t.id !== id); };
    d.current = 'system';
    d.win.framework.getCurrentApp = () => d.current;
    d.win.framework.getCurrCtxtId = () => app.shown;
    d.waiting = () => timers.length;
    d.run = ms => {
      const end = now + ms;
      for (;;) {
        const next = timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (!next) { break; }
        timers = timers.filter(t => t !== next);
        now = next.at;
        next.fn();
      }
      now = end;
    };
    d.report = (name, active) => app._messageTable.StatusUpdateAudioSource(status(name, active));
    d.menu = (name, state) => app._messageTable.StatusMenu(menu(name, state));
    d.show = id => { d.current = 'system'; screen(app, id); };
    d.sent = () => d.box.events.splice(0).map(e => e[1]).join(' ');
    // A short stop up to the wake screen, in the order the car shows them.
    d.stop = () => { ['WaitForEnding', 'PowerDownAnimation', 'IdleStandby'].forEach(d.show); d.run(60000); d.show('QuickStartLoop'); };
    d.wake = () => { d.stop(); d.run(1700); d.show('Disclaimer'); d.show('HomeScreen'); };
    d.ready();
    d.ctx.onConfirmed({ startup_source: 'stock' });
    d.ctx.onConfirmed({ startup_source: 'aux' });
    d.report(source);
    d.run(60000);
    assert.equal(d.sent(), '', 'nothing is selected during the drive');
    assert.equal(d.waiting(), 0, 'and no timer runs');
    return d;
  };

  // Stopped on the radio: the system wakes on the radio and reports nothing.
  const radio = drive('FMRadio');
  radio.stop();
  radio.menu('fmradio', 'Available');
  radio.run(1700);
  radio.show('Disclaimer');
  radio.run(5000);
  assert.equal(radio.sent(), '', 'MMUI ignores a selection on these screens, so none is sent');
  radio.show('HomeScreen');
  assert.equal(radio.sent(), 'SelectAuxIn', 'AUX is selected with the home screen, without any report');
  radio.report('FMRadio', 'Off');
  radio.report('AuxIn');
  radio.run(60000);
  assert.equal(radio.sent(), '', 'and not again once it plays');
  assert.equal(radio.waiting(), 0, 'no timer keeps running');
  radio.report('FMRadio');
  radio.run(60000);
  assert.equal(radio.sent(), '', 'the radio chosen later stays');

  // In standby nothing runs; an interrupted stop is no new start.
  ['WaitForEnding', 'PowerDownAnimation', 'HomeScreen'].forEach(radio.show);
  radio.run(60000);
  assert.equal(radio.sent(), '', 'ignition back on before the standby: nothing is selected');
  ['WaitForEnding', 'PowerDownAnimation', 'IdleStandby'].forEach(radio.show);
  radio.menu('auxin', 'Available');
  assert.equal(radio.waiting(), 0, 'no timer in standby');

  // The first screen after the start belongs to another app, or the camera is on.
  radio.show('QuickStartLoop');
  radio.show('Disclaimer');
  radio.current = 'fmradio';
  radio.run(1000);
  assert.equal(radio.sent(), 'SelectAuxIn', 'noticed within a second');
  radio.report('AuxIn');
  radio.report('FMRadio');
  radio.stop();
  radio.show('Disclaimer');
  radio.current = 'backupparking';
  radio.run(20000);
  assert.equal(radio.sent(), '', 'nothing is sent while the camera is on');
  radio.current = 'system';
  radio.show('HomeScreen');
  assert.equal(radio.sent(), 'SelectAuxIn');
  radio.report('AuxIn');
  radio.report('FMRadio');

  // The selection gets lost: repeated, then given up.
  radio.wake();
  assert.equal(radio.sent(), 'SelectAuxIn');
  radio.run(3000);
  assert.equal(radio.sent(), 'SelectAuxIn', 'repeated while the radio still plays');
  radio.current = 'backupparking';
  radio.run(20000);
  assert.equal(radio.sent(), '', 'the camera pauses the tries');
  radio.current = 'system';
  radio.run(1000);
  assert.equal(radio.sent(), 'SelectAuxIn');
  radio.run(60000);
  assert.equal(radio.sent(), '', 'three times at most');
  assert(logs.some(t => /AUX was selected, but FMRadio is still the source/.test(t)), 'giving up is logged');

  // Another source chosen between the tries is left alone; so is an AUX that is unplugged.
  radio.wake();
  assert.equal(radio.sent(), 'SelectAuxIn');
  radio.report('USB_A');
  radio.run(60000);
  assert.equal(radio.sent(), '', 'the source the driver chose stays');
  radio.report('FMRadio');
  radio.wake();
  assert.equal(radio.sent(), 'SelectAuxIn');
  radio.menu('auxin', 'Unavailable');
  radio.run(60000);
  assert.equal(radio.sent(), '', 'nothing is sent for an unplugged AUX');

  // Stopped on CarPlay: AUX at once. A source that follows AUX stays.
  const phone = drive('CarPlayWifi');
  phone.wake();
  assert.equal(phone.sent(), 'SelectAuxIn', 'AUX does not wait for the phone');
  phone.report('CarPlayWifi', 'Off');
  phone.report('AuxIn');
  phone.run(6000);
  phone.report('AuxIn', 'Off');
  phone.report('CarPlayWifi');
  phone.run(60000);
  assert.equal(phone.sent(), '', 'the phone chosen later stays');

  // AUX is not plugged in at the start. Later it must not replace what the driver listens to.
  phone.menu('auxin', 'Unavailable');
  phone.wake();
  phone.run(29000);
  phone.menu('fmradio', 'Available');
  assert.equal(phone.sent(), '');
  phone.menu('auxin', 'Available');
  assert.equal(phone.sent(), 'SelectAuxIn', 'available within half a minute after the start screens');
  phone.report('AuxIn');
  phone.report('CarPlayWifi');
  phone.menu('auxin', 'Unavailable');
  phone.wake();
  phone.run(15000);
  phone.menu('fmradio', 'Available');
  phone.run(15000);
  assert.equal(phone.waiting(), 0, 'then the wait is over');
  phone.menu('auxin', 'Available');
  phone.run(60000);
  assert.equal(phone.sent(), '', 'AUX plugged in later is left to the driver');

  // Cold start: another app can be shown before the first start screen, and the source is resumed meanwhile.
  phone.menu('auxin', 'Available');
  phone.wake();
  phone.report('AuxIn');
  phone.report('FMRadio');
  phone.sent();
  phone.stop();
  phone.current = 'fmradio';
  phone.run(1000);
  assert.equal(phone.sent(), 'SelectAuxIn', 'lost: the system is not ready yet');
  phone.show('IntroAnimation');
  phone.report('CarPlayWifi');
  phone.run(40000);
  phone.show('Disclaimer');
  phone.run(5000);
  assert.equal(phone.sent(), '');
  phone.show('HomeScreen');
  assert.equal(phone.sent(), 'SelectAuxIn', 'the start screens begin the wait again');
  phone.report('AuxIn');
  phone.report('CarPlayWifi');

  // The driver reverses out before AUX is available: the wait begins again after the camera.
  phone.menu('auxin', 'Unavailable');
  phone.wake();
  phone.run(5000);
  phone.current = 'backupparking';
  phone.run(45000);
  phone.current = 'system';
  phone.run(5000);
  phone.menu('auxin', 'Available');
  assert.equal(phone.sent(), 'SelectAuxIn', 'the camera does not use up the wait');
  phone.report('AuxIn');
  phone.report('CarPlayWifi');

  // The driver selects a source while AUX is awaited. One that the system resumes ends nothing.
  const tap = event => phone.win.framework.sendEventToMmui('system', event);
  phone.menu('auxin', 'Unavailable');
  phone.wake();
  phone.report('FMRadio');
  phone.report('CarPlayWifi');
  tap('SelectEntertainment');
  tap('SelectAuxIn');
  assert.equal(phone.sent(), 'SelectEntertainment SelectAuxIn');
  phone.menu('auxin', 'Available');
  assert.equal(phone.sent(), 'SelectAuxIn', 'the resumed source and other events do not count');
  phone.report('AuxIn');
  phone.report('CarPlayWifi');
  phone.menu('auxin', 'Unavailable');
  phone.wake();
  assert.equal(tap('SelectRadioFM'), 'oem event', 'the OEM result is kept');
  assert.equal(phone.sent(), 'SelectRadioFM', 'and the event is sent once');
  phone.menu('auxin', 'Available');
  phone.run(60000);
  assert.equal(phone.sent(), '', 'the source chosen before AUX was available stays');
  phone.wake();
  assert.equal(phone.sent(), 'SelectAuxIn', 'the next start selects AUX again');
  tap('SelectRadioFM');
  phone.run(60000);
  assert.equal(phone.sent(), 'SelectRadioFM', 'a choice between the tries ends them, before any report');

  // Another choice ends the wait.
  phone.stop();
  phone.ctx.onConfirmed({ startup_source: 'stock' });
  phone.show('Disclaimer');
  phone.show('HomeScreen');
  phone.run(60000);
  assert.equal(phone.sent(), '', 'stock: nothing is selected');
  assert.equal(phone.waiting(), 0, 'and no timer is left');

  // mute_radio: nothing is selected, and a source that needs no mute is reported once.
  const quiet = drive('FMRadio');
  quiet.ctx.onConfirmed({ startup_source: 'mute_radio' });
  quiet.report('CarPlayWifi');
  for (let i = 0; i < quiet.ctx.requests.length; i++) { quiet.ctx.requests[i].cb(null, { muted: false, changed: true }); }
  const before = quiet.ctx.requests.length;
  quiet.report('CarPlayWifi');
  quiet.wake();
  quiet.report('CarPlayWifi');
  assert.equal(quiet.ctx.requests.length, before, 'nothing to ask');
  assert.equal(quiet.sent(), '', 'mute_radio selects nothing');

  // An undo that fails is repeated, but not for ever.
  const undo = drive('FMRadio');
  const undoAnswer = error => { undo.ctx.requests.splice(0).forEach(r => r.cb(error, error ? null : { muted: false })); };
  const undoCount = () => undo.ctx.requests.length;
  undoAnswer('Module service is starting or unavailable. Please retry.');
  undo.run(120000);
  assert.equal(undoCount(), 0, 'no repeats when no mute was ever sent');
  undo.ctx.onConfirmed({ startup_source: 'mute_radio' });
  undoAnswer(null);
  undo.ctx.onConfirmed({ startup_source: 'stock' });
  assert.deepEqual(mutes(undo.ctx), [false]);
  undoAnswer('Tuner SetUnMute request failed.');
  undo.run(399);
  assert.equal(undoCount(), 0);
  undo.run(1);
  assert.deepEqual(mutes(undo.ctx), [false], 'asked again after the failure, without any report');
  undoAnswer('Tuner SetUnMute request failed.');
  undo.run(500);
  assert.deepEqual(mutes(undo.ctx), [false]);
  undoAnswer(null);
  undo.run(120000);
  assert.equal(undoCount(), 0, 'not again once it is done');
  assert.equal(undo.waiting(), 0);
  undo.ctx.onConfirmed({ startup_source: 'mute_radio' });
  undoAnswer(null);
  undo.report('USB_A');
  let undoTries = 0;
  for (let i = 0; i < 100; i++) { undoTries += undoCount(); undoAnswer('Tuner SetUnMute request failed.'); undo.run(5000); }
  assert.equal(undoTries, 13, 'one request and twelve repeats');
  assert.equal(undo.waiting(), 0, 'then it gives up');
  undo.report('BTAudio');
  assert.deepEqual(mutes(undo.ctx), [false], 'a new report asks again');
  undoAnswer('Tuner SetUnMute request failed.');
  undo.box.app._messageTable.StatusPhoneCall({ params: { payload: { phoneCallStatus: 'Idle' } } });
  undo.run(1500);
  assert.deepEqual(mutes(undo.ctx), [false], 'a call does not end the repeats');
  undoAnswer(null);

  // The system goes on with the radio after CarPlay read a message. The tuner still
  // reports the old source at the first request, which then mutes nothing.
  const read = drive('CarPlayWifi');
  const tuner = { params: { payload: { radioTunerStatus: { freq: 92.6 } } } };
  const radioApp = { heard: 0, _messageTable: { RadioTunerStatus: () => { radioApp.heard++; return 'oem tuner'; } } };
  const readInstance = read.win.framework.getAppInstance;
  read.win.framework.getAppInstance = id => id === 'fmradio' ? radioApp : id === 'amradio' ? null : readInstance(id);
  const readAnswer = muted => { read.ctx.requests.splice(0).forEach(r => r.cb(null, { muted: muted })); };
  read.ctx.onConfirmed({ startup_source: 'mute_radio' });
  readAnswer(false);
  read.report('FMRadio');
  assert.deepEqual(mutes(read.ctx), [true]);
  readAnswer(false);
  for (const delay of [400, 500, 600]) {
    read.run(delay);
    assert.deepEqual(mutes(read.ctx), [true], 'asked again soon');
    readAnswer(true);
  }
  // The next message is read over the silent radio: no source report, only the tuner's.
  for (let i = 0; i < 20; i++) { read.run(5000); readAnswer(true); }
  assert.equal(radioApp._messageTable.RadioTunerStatus(tuner), 'oem tuner', 'the OEM handler still runs');
  assert.equal(radioApp.heard, 1, 'hooked once');
  read.run(400);
  assert.deepEqual(mutes(read.ctx), [true], 'muted soon after the radio goes on');
  readAnswer(true);
  read.report('AMRadio');
  read.run(60000);
  read.report('CarPlayWifi');
  read.ctx.requests.splice(0).forEach(r => r.cb(null, { muted: false }));
  read.ctx.requests.splice(0).forEach(r => r.cb(null, { muted: false }));
  radioApp._messageTable.RadioTunerStatus(tuner);
  read.run(60000);
  assert.deepEqual(mutes(read.ctx), [], 'a tuner message under another source mutes nothing');
  assert.equal(read.waiting(), 0);

  // A call over the silent radio: no new source report, but the call itself is reported.
  const call = drive('FMRadio');
  const answer = result => { for (const r of call.ctx.requests) { if (r.cb) { const cb = r.cb; r.cb = null; cb(null, result); } } };
  const asked = () => { const n = call.ctx.requests.length; return ms => { call.run(ms); const sent = call.ctx.requests.length - n; answer({ muted: true, changed: true }); return sent; }; };
  const phoneCall = state => call.box.app._messageTable.StatusPhoneCall({ params: { payload: { phoneCallStatus: state } } });
  call.ctx.onConfirmed({ startup_source: 'mute_radio' });
  answer({ muted: true, changed: true });
  for (let i = 0; i < 20; i++) { asked()(5000); }
  assert.equal(asked()(9999) <= 1, true, 'one question in ten seconds');
  assert.equal(phoneCall('ActiveCall'), 'oem call', 'the OEM handler still runs');
  assert.equal(call.box.app.call, 'ActiveCall');
  call.run(1500);
  answer({ muted: false, changed: false, interrupted: true });
  phoneCall('Idle');
  assert.equal(asked()(399), 0, 'the system finishes first');
  assert.equal(asked()(1), 1, 'then the radio is muted again');
  assert.equal(call.waiting(), 1, 'one timer');
  logs.length = 0;
  asked()(3000);
  call.run(7000);
  answer({ muted: true, changed: true });
  call.run(10000);
  answer({ muted: true, changed: true });
  assert.deepEqual(logs, [], 'nothing is logged when all is well');
  // Standby: no question at all; they start again at the wake.
  ['WaitForEnding', 'PowerDownAnimation', 'IdleStandby'].forEach(call.show);
  assert.equal(call.waiting(), 0, 'no timer in standby');
  assert.equal(asked()(60000), 0);
  call.show('QuickStartLoop');
  assert.equal(asked()(1500), 1, 'muted again after the wake');
  call.report('CarPlayWifi');
  answer({ muted: false, changed: true });
  assert.equal(call.waiting(), 0, 'another source ends the repeats');
  phoneCall('ActiveCall');
  assert.equal(call.waiting(), 0, 'a call over another source starts none');
}

{
  // Settings > Sound. The fake app does what the factory one does with its list.
  function makeSoundApp() {
    function SoundApp() { this.uiaId = 'audiosettings'; }
    SoundApp.prototype.appInit = function () {
      this.clicked = [];
      this.lists = [8, 7].map(count => {
        const items = [];
        for (let i = 0; i < count; i++) { items.push({ appData: 'SetAudio' + i, itemStyle: 'style12' }); }
        return { itemCountKnown: true, itemCount: count, items: items };
      });
      this._contextTable = { SoundTab: { controlProperties: { List2Ctrl: { dataList: this.lists[0], selectCallback: this._listItemClickCallback.bind(this) } } } };
    };
    SoundApp.prototype._listItemClickCallback = function (list, appData, params) { this.clicked.push([appData, params]); return 'oem click'; };
    SoundApp.prototype._populateListCtrl = function (dataList) {
      this.counts = [dataList.items.length, dataList.itemCount];
      if (this._currentContextTemplate) { this._currentContextTemplate.list2Ctrl.dataList = dataList; }
    };
    return SoundApp;
  }
  const row = (name, visible) => ({ appData: { appName: name, isVisible: visible } });
  const start = (options) => {
    options = options || {};
    const logs = [], requests = [], timers = [], added = [], box = { sound: options.sound || null };
    const system = {
      handleContext() {}, _messageTable: {},
      _masterApplicationDataList: { items: [row('other', true), row('mzd-gui-module-audio-source', true)] }
    };
    function GuiFramework() {}
    GuiFramework.prototype.registerAppLoaded = function (id) { box.loaded = (box.loaded || []).concat(id); return 'oem loaded'; };
    const framework = new GuiFramework();
    framework.getAppInstance = id => (id === 'system' ? system : id === 'audiosettings' ? box.sound : null);
    framework.sendEventToMmui = () => {};
    const win = Object.assign({ GuiFramework, framework, systemApp: function () {}, setInterval: () => 1, clearInterval() {}, clearTimeout() {},
      setTimeout: fn => { timers.push(fn); return timers.length; } }, options.win);
    win.systemApp.prototype.appInit = function () {};
    let factory = null, language = 'en_US', whenLoaded = null;
    win.MzdGuiI18n = { text: (id, key, fallback) => (whenLoaded.done ? languages[language][key] : fallback) };
    win.MzdGuiResidents = { register(id, fn) { assert.equal(id, 'audio-source'); factory = fn; }, log: (id, text) => logs.push(text) };
    const document = { getElementsByTagName: () => [{ appendChild: node => added.push(node) }], createElement: () => ({}) };
    vm.runInNewContext(settingsHostSource, { window: win, document: document });
    vm.runInNewContext(residentSource, { window: win, document: document });
    const ctx = { view: () => null, onMessage() {}, onViewClose() {}, onDispose() {}, onServiceReady() {}, notify: text => logs.push(text),
      log: text => logs.push(text), loadLanguage(fn) { whenLoaded = () => { whenLoaded.done = true; fn(); }; },
      createNativeMenu: () => ({ close() {}, check() {}, owns: () => false }),
      service: { request(op, args, cb) { if (op !== 'radio-mute') { requests.push({ op: op, args: plain(args), cb: cb }); } } } };
    factory(ctx);
    const d = { win, box, logs, requests, added, system };
    d.answer = (error, source) => requests.splice(0).forEach(r => r.cb(error, error ? null : { settings: { startup_source: source } }));
    d.translate = code => { language = code; whenLoaded(); };
    d.appVisible = () => system._masterApplicationDataList.items.map(r => r.appData.isVisible);
    // The factory script ends with registerAppLoaded(); the instance is created after that.
    d.load = App => { win.audiosettingsApp = App; const r = framework.registerAppLoaded('audiosettings'); box.sound = new App(); box.sound.appInit(); return r; };
    d.open = which => {
      const app = box.sound;
      app._currentContext = { ctxtId: 'SoundTab' };
      app._currentContextTemplate = { list2Ctrl: { updated: [], updateItems(first, last) { this.updated.push([first, last]); } } };
      app._populateListCtrl(app.lists[which || 0]);
      return app._currentContextTemplate.list2Ctrl;
    };
    d.click = (appData, params) => box.sound._contextTable.SoundTab.controlProperties.List2Ctrl.selectCallback({}, appData, params);
    return d;
  };
  const own = list => plain(list.dataList.items.slice(-4));
  const checked = list => own(list).map(r => r.checked === true);

  const d = start();
  assert.deepEqual(d.appVisible(), [true, false], 'the setting is in the Sound tab, so its row under Applications is hidden');
  assert.equal(d.load(makeSoundApp()), 'oem loaded', 'the framework is told as before');
  assert.deepEqual(d.box.loaded, ['audiosettings']);
  let list = d.open();
  assert.deepEqual(d.box.sound.counts, [12, 12], 'the factory shows its own rows and ours');
  assert.deepEqual(list.dataList.items.slice(0, 8).map(r => r.appData), [0, 1, 2, 3, 4, 5, 6, 7].map(i => 'SetAudio' + i), 'the factory rows keep their places');
  assert.deepEqual(own(list).map(r => r.appData), ['mzdAudioSource', 'mzdAudioSource.stock', 'mzdAudioSource.aux', 'mzdAudioSource.mute_radio']);
  assert.deepEqual(own(list).map(r => r.text1), ['Audio source at startup', 'Default', 'AUX', 'Mute FM/AM radio'], 'English until the translations are loaded');
  assert.deepEqual(own(list).map(r => r.image1), [undefined, 'radio', 'radio', 'radio']);
  assert.deepEqual(own(list).map(r => r.disabled), [true, true, true, true], 'nothing can be chosen before the saved choice is known');
  assert.deepEqual(checked(list), [false, false, false, false]);
  d.click('mzdAudioSource');
  d.answer(null, 'aux');
  assert.deepEqual(list.updated, [[8, 11]], 'only our rows are drawn again');
  assert.deepEqual(own(list).map(r => r.disabled), [true, false, false, false]);
  assert.deepEqual(checked(list), [false, false, true, false]);
  assert.deepEqual(plain(d.win.mzdAudioSource), { startup_source: 'aux' });
  d.translate('de_DE');
  assert.deepEqual(own(list).map(r => r.text1), ['Audioquelle beim Start', 'Standard', 'AUX', 'FM/AM-Radio stummschalten']);

  // The other factory list, after the message about the Bose amplifier.
  list = d.open(1);
  assert.deepEqual(d.box.sound.counts, [11, 11]);
  assert.deepEqual(checked(list), [false, false, true, false]);
  list = d.open(1);
  assert.deepEqual(d.box.sound.counts, [11, 11], 'the rows are added once');

  // Clicks. The factory list moves the mark of a radio row itself.
  assert.equal(d.click('SetAudio6', { additionalData: 1 }), 'oem click', 'factory rows are left to the factory');
  assert.deepEqual(d.box.sound.clicked, [['SetAudio6', { additionalData: 1 }]]);
  d.click('mzdAudioSource.aux');
  assert.equal(d.requests.length, 0, 'the current choice is not saved again');
  d.click('mzdAudioSource.mute_radio');
  assert.deepEqual(d.requests.map(r => [r.op, r.args]), [['set', { key: 'startup_source', value: 'mute_radio' }]]);
  assert.deepEqual(checked(list), [false, false, false, true], 'shown at once');
  assert.equal(d.win.mzdAudioSource.startup_source, 'aux', 'but used only when it is saved');
  d.answer(null, 'mute_radio');
  assert.equal(d.win.mzdAudioSource.startup_source, 'mute_radio');
  d.click('mzdAudioSource.stock');
  d.answer('disk full');
  assert.deepEqual(checked(list), [false, false, false, true], 'a failed save goes back to the saved choice');
  assert.equal(d.win.mzdAudioSource.startup_source, 'mute_radio');
  assert(d.logs.includes('Failed to save settings'), 'and is shown');
  d.answer(null, 'mute_radio');

  // Another tab or app is on the screen.
  d.box.sound._currentContext = { ctxtId: 'Other' };
  const drawn = list.updated.length;
  d.click('mzdAudioSource.stock');
  assert.equal(list.updated.length, drawn, 'nothing is drawn there');
  d.answer(null, 'stock');
  assert.deepEqual(checked(d.open()), [false, true, false, false], 'the next opening shows it');

  // The factory app was loaded before the resident; its open list is left alone.
  const App = makeSoundApp(), early = new App();
  early.appInit();
  early._currentContext = { ctxtId: 'SoundTab' };
  early._currentContextTemplate = { list2Ctrl: { dataList: early.lists[0], updateItems() { throw new Error('drawn'); } } };
  const loaded = start({ win: { audiosettingsApp: makeSoundApp(), framework: undefined } });
  assert(loaded.logs.length > 0, 'a missing framework is logged');
  const late = start({ win: { audiosettingsApp: App }, sound: early });
  late.answer(null, 'aux');
  assert.equal(early.lists[0].items.length, 8, 'the list on the screen is not changed');
  assert.deepEqual(checked(late.open()), [false, false, true, false], 'the next one is');
  late.click('mzdAudioSource.stock');
  assert.equal(late.requests.length, 1, 'its clicks arrive too');

  // Another version of the factory app: the setting stays under Applications.
  const Other = makeSoundApp();
  delete Other.prototype._populateListCtrl;
  const other = start();
  other.load(Other);
  assert.deepEqual(other.appVisible(), [true, true]);
  assert(other.logs.some(t => /under Applications/.test(t)));
  assert.equal(other.click('SetAudio6'), 'oem click', 'the factory app is not touched');
  const old = start({ win: { GuiFramework: undefined } });
  assert.deepEqual(old.appVisible(), [true, true], 'no way to notice the app');

  // The saved choice is read at boot, before the service answers. The preview has none.
  assert.deepEqual(d.added.map(s => s.src), ['/tmp/mnt/data_persist/mzd-tweaks/data/audio-source/settings.js']);
  const settings = { window: {} };
  vm.runInNewContext(read('usb/tweaks/audio-source/assets/settings.js'), settings);
  assert.deepEqual(plain(settings.window), { mzdAudioSource: { startup_source: 'stock' } }, 'the shipped default');
  assert.equal(d.added[0].onerror({ preventDefault() {} }), true, 'a missing file is no error');
  assert.equal(start({ win: { mzdPreviewServiceDefaults: {} } }).added.length, 0);
}

{
  // The boot script alone decides about AUX: the service has not answered.
  const added = [], sent = [];
  const app = { uiaId: 'system', handleContext() {}, _messageTable: {}, _masterEntertainmentDataList: { items: [
    { appData: { audioSourceId: 'AuxIn', mmuiEvent: 'SelectAuxIn' }, disabled: false }] } };
  const win = { systemApp: function () {}, setTimeout: () => 1, clearTimeout() {}, MzdGuiResidents: { register() {}, log() {} },
    framework: { getAppInstance: id => (id === 'system' ? app : null), sendEventToMmui: (id, event) => sent.push(event) } };
  win.systemApp.prototype.appInit = function () {};
  vm.runInNewContext(residentSource, { window: win, document: { getElementsByTagName: () => [{ appendChild: s => added.push(s) }], createElement: () => ({}) } });
  assert.deepEqual(sent, []);
  win.mzdAudioSource = { startup_source: 'aux' };
  added[0].onload();
  assert.deepEqual(sent, ['SelectAuxIn'], 'AUX is selected as soon as settings.js is read');
}

{
  // The view under Applications has the same rows.
  let options = null;
  const saved = [];
  vm.runInNewContext(viewSource, { document: { getElementById: () => null },
    window: { MzdGuiModule: {}, MzdSettingsView: { create(sdk, value) { options = value; } } } });
  const tr = (key, fallback) => { assert.equal(languages.en_US[key], fallback, key); return fallback; };
  assert.equal(options.prefix, 'audio-source');
  assert.equal(options.title(tr), 'Audio source at startup');
  const rows = options.entries({ startup_source: 'aux' }, tr);
  assert.deepEqual(plain(rows.map(r => [r.label, r.checked, r.radio])), [['Default', false, true], ['AUX', true, true], ['Mute FM/AM radio', false, true]]);
  rows[2].select({ save: (key, value) => saved.push([key, value]) });
  assert.deepEqual(saved, [['startup_source', 'mute_radio']]);
  assert.equal(options.entries(null, tr).some(r => r.checked), false);
}

{
  const expected = 'ar_SA bg_BG cn_HK cs_CS da_DK de_DE el_GR en_AU en_UK en_US es_ES es_MX et_EE fi_FI fr_CN fr_FR he_IL hr_HR hu_HU id_ID it_IT ja_JP lt_LT lv_LV mn_TW ms_MY nl_NL no_NO pl_PL pt_BR pt_PT ro_RO ru_RU sk_SK sr_RS sv_SE th_TH tr_TR uk_UA zh_CN zh_TW';
  assert.equal(dictionaries.version, 1);
  assert.equal(Object.keys(languages).sort().join(' '), expected);
  for (const code of Object.keys(languages)) {
    assert.deepEqual(Object.keys(languages[code]), Object.keys(languages.en_US), code + ' has every key');
    for (const key of Object.keys(languages[code])) { assert(languages[code][key].trim(), code + ': ' + key); }
    if (!/^en_/.test(code)) { assert.notEqual(languages[code].title, languages.en_US.title, code + ' is translated'); }
  }
}

console.log('AUDIO_SOURCE_RESIDENT_PASSED: AUX selected once per start when available, also after a short stop, not before the start screens are gone, repeated when it gets lost, not after a source the driver chose or half a minute; FM/AM muted and unmuted, a failed unmute repeated; stock untouched; rows in Settings > Sound for both factory lists, saved, reverted after a failed save, the row under Applications only when the Sound tab cannot be used; choice read at boot; view and 41 languages.');
