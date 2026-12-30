/*
 * Audio source at startup resident. It hooks systemApp for the start itself and
 * audiosettingsApp for the setting in Settings > Sound, at runtime without
 * modifying OEM files.
 *
 * window.mzdAudioSource holds the saved choice. It is set by settings.js, which the
 * service writes and which is loaded here at boot, about 50 seconds before the
 * service of a cold start answers, and later through onConfirmed.
 */
(function (global) {
    'use strict';

    var ID = 'audio-source';
    var KEY = 'startup_source';
    var NOW_PLAYING_ICON = 'common/images/icons/IcnListEntNowPlaying_En.png';

    global.mzdAudioSource = { startup_source: 'stock' };

    // Audio source at startup (systemApp hooks)
    // stock: nothing is done, the system resumes the last source and falls back
    // to the radio when that source does not come back.
    // aux: AUX is selected once after the start, as soon as it is available.
    // mute_radio: FM and AM stay muted, so a radio the system started by
    // itself is not heard. After a long stop the tuner plays before this system
    // runs, so the service also saves a silent start when the radio was playing.
    // MMUI reports the active source with StatusUpdateAudioSource and the
    // available ones with StatusMenu; both are only listened to.
    var RADIO_SOURCES = { FMRadio: true, AMRadio: true };
    var activeAudioSource = null;  // audioSourceId last reported, null: not reported yet
    var systemScreen = null;       // last screen of the system app, null: not seen yet
    var startupSettingsKnown = false;
    // After a short stop the system wakes and this page keeps running. The
    // system app then shows IdleStandby at the stop and QuickStartLoop at the
    // wake. After a long stop IntroAnimation is its first screen, but another app
    // can be shown before it. Each one is the beginning of a new start.
    var NEW_START_SCREENS = { IdleStandby: true, QuickStartLoop: true, IntroAnimation: true };
    // MMUI ignores a selection while it shows one of these or the camera, so
    // AUX waits until they are gone. The next screen can belong to another app,
    // which reports nothing here; the wait is therefore checked by a timer.
    var START_SCREENS = { IdleStandby: true, QuickStartLoop: true, IntroAnimation: true, Disclaimer: true,
        WaitForEnding: true, PowerDownAnimation: true };
    var CAMERA_APP = 'backupparking';
    var SCREEN_WAIT_MS = 1000;
    // A selection can still get lost, so it is repeated while the source stays the same.
    var AUX_TRIES = 3;
    var AUX_RETRY_MS = 3000;
    // AUX is awaited this long after the start screens. Later it would replace
    // what the driver listens to.
    var AUX_WAIT_MS = 30000;
    var auxTriesLeft = AUX_TRIES;
    var auxTimer = null;
    var auxDeadline = null;
    var startupAuxDone = false;
    // The audio manager uses the same mute for its own source changes and
    // undoes it when it is done, for example while it sets up the audio after
    // a start, for a call, or when it goes on with the radio after CarPlay. The
    // tuner can also still report the source before the radio, and is then not
    // muted yet. The mute is therefore sent again: milliseconds to wait before each
    // repeat, quickly at first, because the radio is heard until then. The last one
    // is for as long as the silent radio is the source.
    var RADIO_MUTE_REPEATS = [400, 500, 600, 3000, 7000, 10000];
    var RADIO_APPS = { FMRadio: 'fmradio', AMRadio: 'amradio' };
    var radioMuteSend = null;      // set when the resident's service is ready
    var radioMuteBusy = false;
    var radioMuteDone = null;      // wish the service confirmed last
    // A failed undo would leave the radio silent, so it is repeated as well.
    var RADIO_UNDO_TRIES = 12;
    var radioMuteSent = false;     // a mute was asked for and not undone yet
    var radioUndoFails = 0;
    var radioMuteTimer = null;
    var radioMuteStep = 0;

    function startupSource() {
        return global.mzdAudioSource ? global.mzdAudioSource.startup_source : null;
    }

    function log(error) {
        if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
            global.MzdGuiResidents.log(ID, error && error.message ? error.message : error);
        }
    }

    function startupTimer(fn, delay) {
        var setT = global.setTimeout || (typeof setTimeout !== 'undefined' ? setTimeout : null);
        return setT ? setT(function () {
            try {
                fn();
            } catch (error) {
                log(error);
            }
        }, delay) : null;
    }

    function clearStartupTimer(id) {
        var clearT = global.clearTimeout || (typeof clearTimeout !== 'undefined' ? clearTimeout : null);
        if (id !== null && clearT) {
            clearT(id);
        }
        return null;
    }

    // FM and AM play in the separate tuner/amplifier unit. While mute_radio is
    // chosen and the source is FM or AM, the service is asked to mute the tuner;
    // any other source or choice asks it to undo that mute. The service undoes
    // only a mute it sent itself.
    // ask: no source is known yet, for example after a silent start. The service
    // then asks the tuner when the ignition is switched off.
    function radioMuteWish() {
        if (startupSource() !== 'mute_radio') {
            return 'off';
        }
        if (activeAudioSource === null) {
            return 'ask';
        }
        return RADIO_SOURCES[activeAudioSource] === true ? 'mute' : 'off';
    }

    // The radio goes on after a call or a spoken message without a new source
    // report, but its own app is then told about the tuner.
    function listenToRadio() {
        var fw = global.framework;
        var app = fw && typeof fw.getAppInstance === 'function' ? fw.getAppInstance(RADIO_APPS[activeAudioSource]) : null;
        listenToMessage(app, 'RadioTunerStatus', function () { repeatRadioMute(true); });
    }

    function syncRadioMute() {
        var wish = radioMuteWish();
        if (wish === 'mute') {
            listenToRadio();
        }
        if (!radioMuteSend || radioMuteBusy || (wish !== 'mute' && wish === radioMuteDone) ||
            (wish === 'off' && activeAudioSource === null && radioMuteDone === null)) {
            return;
        }
        radioMuteBusy = true;
        radioMuteSent = radioMuteSent || wish === 'mute';
        radioMuteSend(wish, function (failed) {
            radioMuteBusy = false;
            radioMuteDone = failed ? null : wish;
            radioMuteSent = radioMuteSent && (failed || wish !== 'off');
            radioUndoFails = failed && wish === 'off' && radioMuteSent ? radioUndoFails + 1 : 0;
            if (wish !== radioMuteWish()) {
                syncRadioMute();
            }
            repeatRadioMute(radioUndoFails === 1);
        });
    }

    function radioMuteRepeats() {
        return radioMuteWish() === 'mute' || (radioUndoFails > 0 && radioUndoFails <= RADIO_UNDO_TRIES);
    }

    // restart: begin the repeats again, after a new report, a wake, a call or a
    // message about the tuner.
    // Nothing is repeated in standby.
    function repeatRadioMute(restart) {
        if (restart) {
            radioMuteTimer = clearStartupTimer(radioMuteTimer);
            radioMuteStep = 0;
            radioUndoFails = Math.min(radioUndoFails, 1);
        }
        if (radioMuteTimer !== null || systemScreen === 'IdleStandby' || !radioMuteRepeats()) {
            return;
        }
        radioMuteTimer = startupTimer(function () {
            radioMuteTimer = null;
            radioMuteStep = Math.min(radioMuteStep + 1, RADIO_MUTE_REPEATS.length - 1);
            if (radioMuteRepeats()) {
                syncRadioMute();
                repeatRadioMute(false);
            }
        }, RADIO_MUTE_REPEATS[radioMuteStep]);
    }

    function auxAvailable(app) {
        var items = app && app._masterEntertainmentDataList && app._masterEntertainmentDataList.items, i;
        if (!items) {
            return false;
        }
        for (i = 0; i < items.length; i++) {
            if (items[i] && items[i].appData && items[i].appData.audioSourceId === 'AuxIn') {
                return items[i].disabled === false;
            }
        }
        return false;
    }

    function startScreenShown() {
        var fw = global.framework;
        var current = fw && typeof fw.getCurrentApp === 'function' ? fw.getCurrentApp() : null;
        var screen = systemScreen;
        if (current === CAMERA_APP) {
            return true;
        }
        if (current && current !== 'system') {
            return false;
        }
        if (screen === null && current && typeof fw.getCurrCtxtId === 'function') {
            screen = fw.getCurrCtxtId();
        }
        return START_SCREENS[screen] === true;
    }

    function endStartupAux() {
        startupAuxDone = true;
        auxTimer = clearStartupTimer(auxTimer);
        auxDeadline = clearStartupTimer(auxDeadline);
    }

    // Runs until AUX plays, once per start: the choice saved at boot decides. A
    // choice made later applies from the next start; any other choice than aux
    // ends the wait. Sends the event of the AUX row in the Entertainment list.
    function tryStartupAux() {
        var fw = global.framework;
        var app = fw && typeof fw.getAppInstance === 'function' ? fw.getAppInstance('system') : null;
        function wait(delay) {
            auxTimer = startupTimer(function () {
                auxTimer = null;
                tryStartupAux();
            }, delay);
        }
        if (startupAuxDone || !startupSettingsKnown || (auxTimer !== null && auxTriesLeft < AUX_TRIES)) {
            return;
        }
        auxTimer = clearStartupTimer(auxTimer);
        if (startupSource() !== 'aux') {
            endStartupAux();
            return;
        }
        if (startScreenShown()) {
            if (systemScreen !== 'IdleStandby') {
                wait(SCREEN_WAIT_MS);
            }
            return;
        }
        if (activeAudioSource === 'AuxIn') {
            endStartupAux();
            return;
        }
        if (auxDeadline === null) {
            auxDeadline = startupTimer(function () {
                auxDeadline = null;
                if (startScreenShown()) { // the camera: the wait begins again after it
                    tryStartupAux();
                } else {
                    endStartupAux();
                }
            }, AUX_WAIT_MS);
        }
        if (!auxAvailable(app)) {
            return;
        }
        if (auxTriesLeft === 0) {
            endStartupAux();
            log('AUX was selected, but ' + activeAudioSource + ' is still the source');
            return;
        }
        auxTriesLeft--;
        fw.sendEventToMmui(app.uiaId || 'system', 'SelectAuxIn');
        wait(AUX_RETRY_MS);
    }

    // Every screen of the system app, after the OEM handler has taken it.
    function noteSystemScreen(screen) {
        if (typeof screen !== 'string') {
            return;
        }
        systemScreen = screen;
        if (NEW_START_SCREENS[screen] === true) {
            startupAuxDone = false;
            auxTriesLeft = AUX_TRIES;
            auxTimer = clearStartupTimer(auxTimer);
            auxDeadline = clearStartupTimer(auxDeadline);
        }
        repeatRadioMute(NEW_START_SCREENS[screen] === true);
        tryStartupAux();
    }

    function noteAudioSource(source) {
        var before = activeAudioSource;
        if (typeof source !== 'string' || source === '') {
            return;
        }
        activeAudioSource = source;
        syncRadioMute();
        repeatRadioMute(true);
        // A new source after a selection is AUX, or one the driver chose.
        if (auxTriesLeft < AUX_TRIES && source !== before && (before !== null || source === 'AuxIn')) {
            endStartupAux();
        }
        tryStartupAux();
    }

    function startupSettingsReady() {
        startupSettingsKnown = true;
        tryStartupAux();
        syncRadioMute();
        repeatRadioMute(false);
    }

    // appInit builds a new message table, so the entries themselves carry the mark.
    // The OEM handler runs first: it marks a source available in the list.
    function listenToMessage(app, name, note) {
        var table = app && app._messageTable;
        var orig = table && table[name];
        if (typeof orig !== 'function' || orig._mzdAudioSource) {
            return;
        }
        table[name] = function (msg) {
            var res = orig.apply(this, arguments);
            try {
                note(msg);
            } catch (error) {
                log(error);
            }
            return res;
        };
        table[name]._mzdAudioSource = true;
    }

    // The driver selects another source in the Entertainment list. Until AUX is
    // available, a source report does not tell that from one the system resumes.
    function noteSelection(app, event) {
        var items = app && app._masterEntertainmentDataList && app._masterEntertainmentDataList.items, i, data;
        for (i = 0; items && !startupAuxDone && i < items.length; i++) {
            data = items[i] && items[i].appData;
            if (data && data.mmuiEvent === event && data.audioSourceId !== 'AuxIn') {
                endStartupAux();
            }
        }
    }

    // Also BACK, which leaves only the page while that is open.
    function listenToEvents() {
        var fw = global.framework;
        var orig = fw && fw.sendEventToMmui;
        if (typeof orig !== 'function' || fw._mzdAudioSource) {
            return;
        }
        fw._mzdAudioSource = true;
        fw.sendEventToMmui = function (uiaId, event) {
            try {
                if (page && event === 'Global.GoBack') {
                    closePage(true);
                    return undefined;
                }
                noteSelection(fw.getAppInstance('system'), event);
            } catch (error) {
                log(error);
            }
            return orig.apply(this, arguments);
        };
    }

    // The source reported before the hooks were in place has the now-playing icon
    // in the Entertainment list.
    function nowPlaying(app) {
        var items = app && app._masterEntertainmentDataList && app._masterEntertainmentDataList.items, i;
        for (i = 0; items && i < items.length; i++) {
            if (items[i] && items[i].image1 === NOW_PLAYING_ICON && items[i].appData) {
                return items[i].appData.audioSourceId;
            }
        }
        return null;
    }

    function hookSystemInstance(app) {
        var handle = app && app.handleContext;
        if (typeof handle !== 'function') {
            return;
        }
        if (!handle._mzdAudioSource) {
            app.handleContext = function (contextObj) {
                var res = handle.apply(this, arguments);
                try {
                    noteSystemScreen(contextObj && contextObj.ctxtId);
                } catch (error) {
                    log(error);
                }
                return res;
            };
            app.handleContext._mzdAudioSource = true;
        }
        listenToEvents();
        listenToMessage(app, 'StatusUpdateAudioSource', function (msg) {
            var audio = msg && msg.params && msg.params.payload ? msg.params.payload.statusAudio : null;
            // A source that ends is reported too; only the one that starts counts.
            if (audio && audio.audioActive !== 'Off') {
                noteAudioSource(audio.audioSource);
            }
        });
        listenToMessage(app, 'StatusMenu', tryStartupAux);
        // Sent when a call begins and when it ends. The service sends no mute
        // while the call is heard.
        listenToMessage(app, 'StatusPhoneCall', function () { repeatRadioMute(true); });
        if (activeAudioSource === null) {
            noteAudioSource(nowPlaying(app));
        }
        tryStartupAux();
        if (soundTabUsable) {
            showInApplications(app, false);
        }
    }

    // Setting in Settings > Sound (audiosettingsApp hooks)
    // The factory updates its own rows by their index, so ours is added at the
    // end. It shows the choice and opens a page with all of them.
    var CHOICES = [['stock', 'Default'], ['aux', 'AUX'], ['mute_radio', 'Mute FM/AM radio']];
    var ROW = 'mzdAudioSource';
    var host = null;               // shared settings host, set by the resident
    var soundTabUsable = true;     // until the factory app turns out to be another one
    var shownSource = null;        // choice in the rows, null: the service has not answered yet
    var page = null;               // the open page: { template, list, hooked, timer }

    function text(key, fallback) {
        return global.MzdGuiI18n ? global.MzdGuiI18n.text(ID, key, fallback) : fallback;
    }

    function name() {
        return text('title', 'Audio source at startup');
    }

    function title() { // of the page, as on the factory's own pages under Settings
        return { titleStyle: 'style02', text1: name() };
    }

    // Index of our row in a list of the Sound tab, or the length of the list.
    function rowIndex(items) {
        var i = 0;
        while (i < items.length && items[i].appData !== ROW) {
            i++;
        }
        return i;
    }

    // The factory has three widths for the value at the end of a row; the title gets
    // the rest: 316, 386 or 456 px. Takes the widest value that leaves the title whole.
    function valueWidth(rowTitle) {
        var context = document.createElement('canvas').getContext('2d'), width;
        context.font = '28px Tipperary, Arial, Helvetica, sans-serif'; // as in List2Ctrl.css
        width = context.measureText(rowTitle).width;
        return width <= 316 ? 'wide2' : width <= 386 ? 'wide' : 'normal';
    }

    // Adds the row to a list of the Sound tab, or updates it.
    function updateRow(dataList) {
        var items = dataList.items, index = rowIndex(items), i;
        if (index === items.length) {
            items.push({ appData: ROW, itemStyle: 'style06', hasCaret: true, text1Id: null, label1Id: null });
            dataList.itemCount = items.length;
        }
        items[index].text1 = name();
        items[index].label1 = '';
        items[index].disabled = shownSource === null;
        for (i = 0; i < CHOICES.length; i++) {
            if (CHOICES[i][0] === shownSource) {
                items[index].label1 = text(CHOICES[i][0], CHOICES[i][1]);
            }
        }
        items[index].labelWidth = valueWidth(name());
    }

    function updateChoices(items) {
        CHOICES.forEach(function (choice, i) {
            items[i] = items[i] || { appData: choice[0], itemStyle: 'style03', image1: 'radio', hasCaret: false, text1Id: null };
            items[i].text1 = text(choice[0], choice[1]);
            items[i].checked = choice[0] === shownSource;
            items[i].disabled = shownSource === null;
        });
        return items;
    }

    function soundTabTemplate() {
        var fw = global.framework;
        var app = fw && typeof fw.getAppInstance === 'function' ? fw.getAppInstance('audiosettings') : null;
        return app && app._currentContext && app._currentContext.ctxtId === 'SoundTab' ? app._currentContextTemplate : null;
    }

    // Shows a change while the Sound tab or the page is open.
    function refreshSoundTab() {
        var template = soundTabTemplate(), list = template && template.list2Ctrl, index;
        if (list && list.dataList && list.dataList.items) {
            index = rowIndex(list.dataList.items);
            if (index < list.dataList.items.length) {
                updateRow(list.dataList);
                list.updateItems(index, index);
            }
        }
        if (page) {
            updateChoices(page.list.dataList.items);
            page.list.updateItems(0, CHOICES.length - 1);
            page.list.setTitle(title());
        }
    }

    // What the framework does with a list after a change of screen. The knob or
    // touch may have been used last.
    function giveFocus(list, index) {
        var fw = global.framework, back = fw.common.leftBtn;
        if (back && back.btnInstance && back.btnInstance.hasFocus) {
            back.handleControllerEvent('lostFocus');
        }
        list.properties.focussedItem = index;
        list.handleControllerEvent('acceptFocusInit');
        list.handleControllerEvent(fw.multicontroller.getMode());
    }

    // The page is a second list in the template of the Sound tab. The factory list
    // stays below it, clipped to nothing, so the factory goes on updating its own
    // rows. Its scroll bar would show through visibility: hidden.
    function openPage() {
        var fw = global.framework, template = soundTabTemplate(), items = updateChoices([]), selected = 0, opened;
        if (page || !template) {
            return;
        }
        items.forEach(function (item, i) {
            selected = item.checked ? i : selected;
        });
        opened = { template: template, hooked: {}, timer: null };
        opened.list = fw.instantiateControl('audiosettings', template.divElt, 'List2Ctrl', {
            titleConfiguration: 'listTitle',
            title: title(),
            numberedList: false,
            smallItemText: true,
            focussedItem: selected,
            dataList: { itemCountKnown: true, itemCount: items.length, items: items, vuiSupport: false },
            selectCallback: function (list, value) {
                if (page !== opened || opened.timer !== null) {
                    return;
                }
                if (host && value !== shownSource) {
                    host.save(KEY, value);
                }
                // The list still works on the selection and is removed after that.
                opened.timer = startupTimer(function () { closePage(true); }, 0);
            }
        });
        function hook(name, fn) {
            opened.hooked[name] = template[name];
            template[name] = fn;
        }
        hook('handleControllerEvent', function (event) { return opened.list.handleControllerEvent(event); });
        // One of these is called for every other screen: another tab, a call, the camera, Home.
        ['finishPartialActivity', 'cleanUp'].forEach(function (name) {
            hook(name, function () {
                closePage(false);
                return template[name].apply(template, arguments);
            });
        });
        page = opened;
        template.list2Ctrl.divElt.style.clip = 'rect(0px,0px,0px,0px)';
        giveFocus(opened.list, selected);
    }

    // back: to the Sound tab. Otherwise another screen follows.
    function closePage(back) {
        var closed = page, list, key;
        if (!closed) {
            return;
        }
        page = null;
        clearStartupTimer(closed.timer);
        for (key in closed.hooked) {
            if (closed.hooked.hasOwnProperty(key)) {
                closed.template[key] = closed.hooked[key];
            }
        }
        list = closed.template.list2Ctrl;
        list.divElt.style.clip = 'auto';
        global.framework.destroyControl(closed.list);
        if (back) {
            // The factory may have filled its list again meanwhile, which scrolls it to the top.
            list.topItem = rowIndex(list.dataList.items);
            giveFocus(list, rowIndex(list.dataList.items));
        }
    }

    function hookSoundTab() {
        var proto = global.audiosettingsApp && global.audiosettingsApp.prototype, populate, click, bound;
        if (!proto) {
            return;
        }
        populate = proto._populateListCtrl;
        click = proto._listItemClickCallback;
        if (typeof populate !== 'function' || typeof click !== 'function') {
            soundTabUsable = false;
            showInApplications(global.framework.getAppInstance('system'), true);
            log('The Sound tab is not the expected one; the setting is under Applications.');
            return;
        }
        proto._populateListCtrl = function (dataList) {
            try {
                updateRow(dataList);
            } catch (error) {
                log(error);
            }
            return populate.apply(this, arguments);
        };
        proto._listItemClickCallback = function (list, appData) {
            if (appData !== ROW) {
                return click.apply(this, arguments);
            }
            try {
                openPage();
            } catch (error) {
                log(error);
            }
            return undefined;
        };
        bound = global.framework.getAppInstance('audiosettings');
        if (bound) { // its table holds the factory function
            bound._contextTable.SoundTab.controlProperties.List2Ctrl.selectCallback = proto._listItemClickCallback.bind(bound);
        }
    }

    // The factory loads the app when Settings > Sound is opened first and creates
    // it after this call.
    function watchSoundTab() {
        var proto = global.GuiFramework && global.GuiFramework.prototype;
        var register = proto && proto.registerAppLoaded;
        if (typeof register !== 'function') {
            soundTabUsable = false;
            return;
        }
        proto.registerAppLoaded = function (uiaId) {
            if (uiaId === 'audiosettings') {
                try {
                    hookSoundTab();
                } catch (error) {
                    log(error);
                }
            }
            return register.apply(this, arguments);
        };
        // Already loaded: only a list opened from now on has the row.
        if (global.audiosettingsApp) {
            hookSoundTab();
        }
    }

    // The row under Applications is needed only when the Sound tab cannot be used.
    function showInApplications(app, visible) {
        var items = app && app._masterApplicationDataList && app._masterApplicationDataList.items, i;
        for (i = 0; items && i < items.length; i++) {
            if (items[i].appData && items[i].appData.appName === 'mzd-gui-module-' + ID) {
                items[i].appData.isVisible = visible;
            }
        }
    }

    function hookSystemApp() {
        var proto = global.systemApp && global.systemApp.prototype;
        var init = proto && proto.appInit;
        if (typeof init !== 'function') {
            return;
        }
        proto.appInit = function () {
            var res = init.apply(this, arguments);
            hookSystemInstance(this);
            return res;
        };
        hookSystemInstance(global.framework.getAppInstance('system'));
    }

    // The preview has no saved settings; its service has the values.
    function inPreview() {
        try {
            return !!(global.mzdPreviewServiceDefaults || (global.parent && global.parent.mzdPreviewServiceDefaults));
        } catch (ignore) {
            return false; // Cross-origin parent: not the preview.
        }
    }

    function loadSavedChoice() {
        var script;
        if (inPreview()) {
            return;
        }
        script = document.createElement('script');
        script.type = 'text/javascript';
        script.src = '/tmp/mnt/data_persist/mzd-tweaks/data/audio-source/settings.js';
        script.onload = startupSettingsReady;
        script.onerror = function (event) { // the service reports the choice later
            if (event && event.preventDefault) { event.preventDefault(); }
            return true;
        };
        document.getElementsByTagName('head')[0].appendChild(script);
    }

    [watchSoundTab, hookSystemApp, loadSavedChoice].forEach(function (hook) {
        try {
            hook();
        } catch (error) {
            log(error);
        }
    });

    global.MzdGuiResidents.register(ID, function (context) {
        if (!global.MzdSettingsHost) {
            // settings-host.js did not load. The runtime logs this and stops only this resident.
            throw new Error('Shared settings code is unavailable.');
        }
        radioMuteSend = function (wish, done) {
            var args = wish === 'ask' ? { mute: false, ask: true } : { mute: wish === 'mute', source: activeAudioSource };
            context.service.request('radio-mute', args, function (error) {
                if (error) {
                    context.log('Radio mute request failed: ' + (error.message || error));
                }
                done(!!error);
            });
        };
        // A source reported before the service runs would otherwise stay unknown to it.
        context.onServiceReady(function () {
            if (radioMuteDone === 'ask') {
                radioMuteDone = null;
            }
            syncRadioMute();
        });
        context.onDispose(function () {
            radioMuteSend = null;
            host = null;
            closePage(true);
        });
        syncRadioMute();
        repeatRadioMute(true);

        context.loadLanguage(refreshSoundTab);
        host = global.MzdSettingsHost.create(context, {
            prefix: ID,
            syncOnStart: true,
            onState: function (settings) {
                shownSource = settings[KEY] || null;
                refreshSoundTab();
            },
            onConfirmed: function (settings) {
                global.mzdAudioSource = { startup_source: settings[KEY] };
                startupSettingsReady();
            }
        });
    });
}(window));
