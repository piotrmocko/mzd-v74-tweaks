/*
 * MZD Tweaks resident. The shared settings host owns the native menu and the
 * save queue; this file keeps window.mzdTweaks in sync and hooks MainMenuCtrl,
 * List2Ctrl, StatusBarCtrl, Common and systemApp at runtime without modifying OEM files.
 *
 * Sources that populate window.mzdTweaks:
 * - Inline defaults below, so OEM code and hooks always find the object.
 * - settings.js, written by the service; loads asynchronously at boot.
 * - The service, through onConfirmed, after a successful read or save.
 */
(function (global) {
    'use strict';


    var AUDIO_ORDER_MAP = {
        'TrafficInfo': 'audio_traffic_info',
        'FMRadio': 'audio_fm_radio',
        'AMRadio': 'audio_am_radio',
        'DAB': 'audio_dab',
        'SatRadio': 'audio_sat_radio',
        'XmAudio': 'audio_xm_audio',
        'AhaRadio': 'audio_aha_radio',
        'Pandora': 'audio_pandora',
        'Stitcher': 'audio_stitcher',
        'BTAudio': 'audio_bt_audio',
        'CarPlayWifi': 'audio_car_play_wifi',
        'CarPlay': 'audio_car_play',
        'AndroidAuto': 'audio_android_auto',
        'USB_A': 'audio_usb_a',
        'USB_B': 'audio_usb_b',
        'CD': 'audio_cd',
        'AuxIn': 'audio_aux_in',
        'DVD': 'audio_dvd',
        'TV': 'audio_tv'
    };

    var DEFAULT_AUDIO_ORDER = {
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

    var MAIN_MENU_ITEMS = [
        { key: 'main_menu_app', prefix: 'App', defaultIdx: 0 },
        { key: 'main_menu_ent', prefix: 'Ent', defaultIdx: 1 },
        { key: 'main_menu_com', prefix: 'Com', defaultIdx: 2 },
        { key: 'main_menu_nav', prefix: 'Nav', defaultIdx: 3 },
        { key: 'main_menu_set', prefix: 'Set', defaultIdx: 4 }
    ];

    var MAIN_MENU_SLOTS = [
        { slot: 1, focusTranslateX: 30,  focusTranslateY: -53 },
        { slot: 2, focusTranslateX: -15, focusTranslateY: -30 },
        { slot: 3, focusTranslateX: -15, focusTranslateY: -30 },
        { slot: 4, focusTranslateX: -15, focusTranslateY: -30 },
        { slot: 5, focusTranslateX: -58, focusTranslateY: -53 }
    ];

    var MAIN_MENU_Z_ORDER = [1, 2, 3, 4, 0];

    var DEFAULT_MAIN_MENU_ORDER = {
        main_menu_app: 0,
        main_menu_ent: 1,
        main_menu_com: 2,
        main_menu_nav: 3,
        main_menu_set: 4
    };

    var DEFAULTS = {
        main_menu_loop: false,
        main_menu_coins_layout: 'ellipse',
        main_menu_coins_size: 100,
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
        audio_order_custom: false,
        audio_startup_source: 'stock',
        sharper_text: false,
        fuel_ending_delay: 7,
        audio_order: DEFAULT_AUDIO_ORDER
    };

    var EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var DATE_MODES = { off: true, weekday: true, month_text: true, month_numeric: true };
    var lastRenderedDateMode = null;
    var statusbarControls = [];

    // statusbar_date is off, weekday, month_text or month_numeric. true and false
    // from older settings.js files read as weekday and off.
    function statusbarDateMode() {
        var value = global.mzdTweaks && global.mzdTweaks.statusbar_date;
        if (value === true) { return 'weekday'; }
        return (typeof value === 'string' && Object.prototype.hasOwnProperty.call(DATE_MODES, value)) ? value : 'off';
    }

    function statusbarDateEnabled() {
        return statusbarDateMode() !== 'off';
    }

    function twoDigits(value) {
        return (value < 10 ? '0' : '') + value;
    }

    // Short date for the status bar: "Wed 18" (weekday), "Nov 18" (month_text) or
    // "11/18" (month_numeric). Names and the order come from the mzd-tweaks translations
    // (Opera on the head unit has no Intl); English is used until they are loaded.
    // The same rules are in view.js for the examples in the menu.
    function statusbarDateText(date, mode) {
        var i18n = global.MzdGuiI18n, month = date.getMonth(), day = date.getDate(), pattern;
        function t(key, fallback) {
            return (i18n && typeof i18n.text === 'function') ? i18n.text('mzd-tweaks', key, fallback) : fallback;
        }
        if (mode === 'month_numeric') {
            pattern = t('date_numeric_format', '{m}/{d}');
            if (typeof pattern !== 'string' || pattern.indexOf('{m}') < 0 || pattern.indexOf('{d}') < 0) {
                pattern = '{m}/{d}';
            }
            return pattern.replace('{m}', twoDigits(month + 1)).replace('{d}', twoDigits(day));
        }
        if (mode === 'month_text') {
            pattern = t('date_text_format', '{M} {d}');
            if (typeof pattern !== 'string' || pattern.indexOf('{d}') < 0 ||
                (pattern.indexOf('{M}') < 0 && pattern.indexOf('{n}') < 0)) {
                pattern = '{M} {d}';
            }
            return pattern.replace('{M}', t('month_' + EN_MONTHS[month].toLowerCase(), EN_MONTHS[month]))
                .replace('{n}', String(month + 1)).replace('{d}', String(day));
        }
        return t('weekday_' + EN_DAYS[date.getDay()].toLowerCase(), EN_DAYS[date.getDay()]) + ' ' + day;
    }

    function clockText(clock) {
        return clock.innerText || clock.textContent || '';
    }

    function isStatusbarAAContext() {
        var fw = global.framework, contextId;
        try {
            contextId = fw && typeof fw.getCurrCtxtId === 'function' ? fw.getCurrCtxtId() : '';
        } catch (error) {
            // Unknown context: keep the factory clock rather than risk drawing over AA/CarPlay.
            if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                global.MzdGuiResidents.log('mzd-tweaks', 'Status bar context unknown; keeping the factory clock: ' + (error && error.message ? error.message : error));
            }
            return true;
        }
        return contextId === 'AndroidAutoUI' || contextId === 'CarPlayUI';
    }

    // Puts the factory clock back: its text and the CSS-defined layout.
    function restoreClock(clock) {
        if (clock._mzdTweaksOut !== undefined && clockText(clock) === clock._mzdTweaksOut) {
            clock.innerText = clock._mzdTweaksTime;
        }
        clock._mzdTweaksOut = undefined;
        clock.style.top = '';
    }

    // The framework reports 0 until the first system time arrives; that is not a date.
    // Returns null when no real time is available yet, so the caller can skip the date.
    function statusbarDate(currentTime) {
        var ms = typeof currentTime === 'number' ? currentTime :
            (currentTime && typeof currentTime.getTime === 'function' ? currentTime.getTime() : NaN);
        return ms > 0 ? new Date(ms) : null;
    }

    // Time on the first line (smaller), short date on the second line. The clock
    // keeps its factory box, so the status bar does not grow.
    function renderClock(clock, currentTime) {
        var current, time, date, timeLine, dateLine;
        if (!statusbarDateEnabled() || isStatusbarAAContext()) {
            restoreClock(clock);
            return;
        }
        current = clockText(clock);
        // Text written here is not the factory time; keep the saved factory time.
        time = clock._mzdTweaksOut !== undefined && current === clock._mzdTweaksOut ? clock._mzdTweaksTime : current;
        if (!time) { return; }
        date = statusbarDate(currentTime);
        if (!date) {
            restoreClock(clock);
            return;
        }
        timeLine = global.document.createElement('div');
        timeLine.style.fontSize = '30px';
        timeLine.style.lineHeight = '32px';
        timeLine.style.paddingTop = '5px';
        timeLine.textContent = time;
        dateLine = global.document.createElement('div');
        dateLine.style.fontSize = '22px';
        dateLine.style.lineHeight = '22px';
        dateLine.textContent = statusbarDateText(date, statusbarDateMode());
        clock.innerText = '';
        clock.appendChild(timeLine);
        clock.appendChild(dateLine);
        clock.style.top = '0';
        clock._mzdTweaksTime = time;
        clock._mzdTweaksOut = clockText(clock);
    }

    function trackStatusbarControl(ctrl) {
        var i;
        if (!ctrl || typeof ctrl !== 'object') { return; }
        for (i = 0; i < statusbarControls.length; i++) {
            if (statusbarControls[i] === ctrl) { return; }
        }
        statusbarControls.push(ctrl);
    }

    function rememberClockTime(target, currentTime) {
        if (target && statusbarDate(currentTime)) {
            target._mzdTweaksLastTime = currentTime;
        }
    }

    // Each clock is isolated: a failure restores that clock and the others still refresh.
    function refreshStatusbarDisplays(log) {
        var fw = global.framework, doc = global.document, currentTime = null, clocks = [], domClocks, i;
        function addClock(clock) {
            var j;
            if (!clock) { return; }
            for (j = 0; j < clocks.length; j++) {
                if (clocks[j] === clock) { return; }
            }
            clocks.push(clock);
        }
        lastRenderedDateMode = statusbarDateMode();
        try {
            if (fw && fw.common && typeof fw.common.getCurrentTime === 'function') {
                currentTime = fw.common.getCurrentTime();
            }
            for (i = 0; i < statusbarControls.length; i++) {
                addClock(statusbarControls[i] && statusbarControls[i].clock);
            }
            if (fw && fw.common) {
                addClock(fw.common.statusBar && fw.common.statusBar.clock);
                addClock(fw.common._statusBar && fw.common._statusBar.clock);
            }
            if (doc && typeof doc.getElementsByClassName === 'function') {
                domClocks = doc.getElementsByClassName('StatusBarCtrlClock');
                for (i = 0; i < domClocks.length; i++) {
                    addClock(domClocks[i]);
                }
            }
        } catch (error) {
            if (typeof log === 'function') {
                log('Status bar refresh failed: ' + (error && error.message ? error.message : error));
            }
            return;
        }
        for (i = 0; i < clocks.length; i++) {
            try {
                var clockTime = (currentTime === null || currentTime === undefined) ? clocks[i]._mzdTweaksLastTime : currentTime;
                renderClock(clocks[i], clockTime);
            } catch (error) {
                try { restoreClock(clocks[i]); } catch (ignoreRestore) { /* element unusable */ }
                if (typeof log === 'function') {
                    log('Status bar refresh failed: ' + (error && error.message ? error.message : error));
                }
            }
        }
    }

    function backfillOrderDefaults(obj, propName, defaultsObj) {
        var subKey;
        if (!obj[propName]) {
            obj[propName] = {};
        }
        for (subKey in defaultsObj) {
            if (Object.prototype.hasOwnProperty.call(defaultsObj, subKey) && obj[propName][subKey] === undefined) {
                obj[propName][subKey] = defaultsObj[subKey];
            }
        }
    }

    function backfillDefaults(obj) {
        if (!obj) { return; }
        for (var k in DEFAULTS) {
            if (Object.prototype.hasOwnProperty.call(DEFAULTS, k) && obj[k] === undefined) {
                if (k === 'audio_order') {
                    obj[k] = {};
                    backfillOrderDefaults(obj, 'audio_order', DEFAULT_AUDIO_ORDER);
                } else if (k === 'main_menu_order') {
                    obj[k] = {};
                    backfillOrderDefaults(obj, 'main_menu_order', DEFAULT_MAIN_MENU_ORDER);
                } else {
                    obj[k] = DEFAULTS[k];
                }
            }
        }
        backfillOrderDefaults(obj, 'audio_order', DEFAULT_AUDIO_ORDER);
        backfillOrderDefaults(obj, 'main_menu_order', DEFAULT_MAIN_MENU_ORDER);
    }

    if (!global.mzdTweaks) {
        global.mzdTweaks = {};
    }
    backfillDefaults(global.mzdTweaks);

    var VALID_THEMES = {
        red: true,
        blue: true,
        green: true,
        orange: true,
        purple: true,
        pink: true,
        silver: true,
        gold: true,
        cyan: true
    };
    var THEME_CLASSES = ['mzd-theme-blue', 'mzd-theme-green', 'mzd-theme-orange', 'mzd-theme-purple', 'mzd-theme-pink', 'mzd-theme-silver', 'mzd-theme-gold', 'mzd-theme-cyan'];
    var GLOW_CLASSES = ['mzd-coins-glow', 'mzd-no-coins-glow'];
    var LAYOUT_CLASSES = ['mzd-layout-flat'];
    var SIZE_CLASSES = ['mzd-coins-80', 'mzd-coins-60'];
    var SHARPER_TEXT_CLASS = 'mzd-sharper-text';
    var SHARPER_TEXT_CSS_ID = 'mzd-tweaks-sharper-text-css';
    var lastAppliedThemeState = null;
    var themeDomListenerAttached = false;

    function themeState() {
        var t = global.mzdTweaks || {};
        return [t.theme, t.main_menu_coins_glow, t.main_menu_coins_size, t.main_menu_coins_layout, t.sharper_text === true].join('|');
    }
    var COIN_BASE_IMAGE_URLS = [
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeApps_Focus_base.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeAudio_Focus_base.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeCom_Focus_base.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeNav_Focus_base.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeSet_Focus_base.png'
    ];
    var coinBaseImageCache = null;
    var coinBaseImagesReady = false;
    var glowImageCache = {};

    function preloadGlowImage(themeName) {
        if (typeof global.Image !== 'function' || !themeName || themeName === 'red' || glowImageCache[themeName]) {
            return;
        }
        var img = new global.Image();
        img.src = '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/highlights/Glow_' + themeName + '.png';
        glowImageCache[themeName] = img;
    }

    function preloadCoinBaseImages() {
        var remaining, i;
        if (coinBaseImagesReady) { return true; }
        if (typeof global.Image !== 'function') {
            coinBaseImagesReady = true;
            return true;
        }
        if (coinBaseImageCache) { return false; }
        coinBaseImageCache = [];
        remaining = COIN_BASE_IMAGE_URLS.length;

        function markSettled() {
            remaining -= 1;
            if (remaining <= 0) {
                coinBaseImagesReady = true;
                var doc = global.document;
                var body = doc && doc.body;
                var activeTheme = global.mzdTweaks && global.mzdTweaks.theme;
                if (body && activeTheme && activeTheme !== 'red' &&
                    body.className.indexOf('mzd-theme-' + activeTheme) !== -1 &&
                    body.className.indexOf('mzd-coin-images-ready') === -1) {
                    var nextCls = body.className ? (body.className + ' mzd-coin-images-ready') : 'mzd-coin-images-ready';
                    setBodyClass(body, nextCls);
                }
            }
        }

        function loadOne(url) {
            var img = new global.Image();
            var done = false;
            function onDone() {
                if (done) { return; }
                done = true;
                markSettled();
            }
            coinBaseImageCache.push(img);
            img.onload = onDone;
            img.onerror = onDone;
            img.src = url;
            if (img.complete) {
                onDone();
            }
        }

        for (i = 0; i < COIN_BASE_IMAGE_URLS.length; i++) {
            loadOne(COIN_BASE_IMAGE_URLS[i]);
        }
        return coinBaseImagesReady;
    }

    function loadStylesheet(id, href) {
        if (global.MzdSettingsHost && typeof global.MzdSettingsHost.loadStylesheet === 'function') {
            return global.MzdSettingsHost.loadStylesheet(id, href);
        }
        if (global.MzdGuiResidents && typeof global.MzdGuiResidents.loadStylesheet === 'function') {
            return global.MzdGuiResidents.loadStylesheet(id, href);
        }
        return null;
    }

    function ensureBaseStylesheet() {
        loadStylesheet('mzd-tweaks-base-css', '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/css/mzd-tweaks.css');
    }

    function ensureSettingsViewStylesheet() {
        loadStylesheet('mzd-tweaks-settings-view-css', '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/css/settings-view.css');
    }

    // The class tokens in a stable order, to compare class lists regardless of their order.
    function classSet(value) {
        var tokens = (value || '').split(/\s+/), i, out = [];
        for (i = 0; i < tokens.length; i++) {
            if (tokens[i]) { out.push(tokens[i]); }
        }
        return out.sort().join(' ');
    }

    // Sets body.className only when the set of classes changes. applyTheme and
    // applyMainMenuOrder each re-append their own class at the end, so comparing the raw string
    // made every settings confirmation rewrite it twice and restyle the whole document.
    function setBodyClass(body, cls) {
        if (classSet(body.className) === classSet(cls)) { return false; }
        body.className = cls;
        return true;
    }

    function applyTheme(themeName) {
        var doc = global.document, body, i, cls, newCls;
        var commonLinkId, commonLink, colorLinkId, colorLink, glowEnabled, sharperLink;
        if (!doc) { return; }
        body = doc.body;
        if (!body) {
            if (doc.addEventListener && !themeDomListenerAttached) {
                themeDomListenerAttached = true;
                doc.addEventListener('DOMContentLoaded', function () {
                    themeDomListenerAttached = false;
                    applyTheme(global.mzdTweaks && global.mzdTweaks.theme);
                }, false);
            }
            return;
        }
        if (typeof themeName !== 'string' || !Object.prototype.hasOwnProperty.call(VALID_THEMES, themeName)) {
            themeName = 'red';
        }
        ensureBaseStylesheet();
        cls = body.className || '';
        for (i = 0; i < THEME_CLASSES.length; i++) {
            cls = cls.replace(new RegExp('\\b' + THEME_CLASSES[i] + '\\b', 'g'), '');
        }
        for (i = 0; i < GLOW_CLASSES.length; i++) {
            cls = cls.replace(new RegExp('\\b' + GLOW_CLASSES[i] + '\\b', 'g'), '');
        }
        for (i = 0; i < LAYOUT_CLASSES.length; i++) {
            cls = cls.replace(new RegExp('\\b' + LAYOUT_CLASSES[i] + '\\b', 'g'), '');
        }
        for (i = 0; i < SIZE_CLASSES.length; i++) {
            cls = cls.replace(new RegExp('\\b' + SIZE_CLASSES[i] + '\\b', 'g'), '');
        }
        cls = cls.replace(/\bmzd-coin-images-ready\b/g, '');
        cls = cls.replace(new RegExp('\\b' + SHARPER_TEXT_CLASS + '\\b', 'g'), '');
        cls = cls.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');

        commonLinkId = 'mzd-tweaks-theme-common-css';
        commonLink = typeof doc.getElementById === 'function' ? doc.getElementById(commonLinkId) : null;
        colorLinkId = 'mzd-tweaks-theme-color-css';
        colorLink = typeof doc.getElementById === 'function' ? doc.getElementById(colorLinkId) : null;

        if (themeName && themeName !== 'red') {
            newCls = 'mzd-theme-' + themeName;
            cls = cls ? (cls + ' ' + newCls) : newCls;
            if (preloadCoinBaseImages()) {
                cls += ' mzd-coin-images-ready';
            }

            loadStylesheet(commonLinkId, '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/css/theme-common.css');

            var targetHref = '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/css/themes/theme-' + themeName + '.css';
            colorLink = loadStylesheet(colorLinkId, targetHref);
            if (colorLink && colorLink.getAttribute('data-theme') !== themeName) {
                colorLink.setAttribute('data-theme', themeName);
                colorLink.href = targetHref;
            }
        } else {
            // For factory 'red', remove both theme-common.css and color theme stylesheet so OEM styles run unmodified
            if (commonLink && commonLink.parentNode) {
                commonLink.parentNode.removeChild(commonLink);
            }
            if (colorLink && colorLink.parentNode) {
                colorLink.parentNode.removeChild(colorLink);
            }
        }

        glowEnabled = !global.mzdTweaks || global.mzdTweaks.main_menu_coins_glow !== false;
        cls = cls ? (cls + ' ' + (glowEnabled ? 'mzd-coins-glow' : 'mzd-no-coins-glow')) : (glowEnabled ? 'mzd-coins-glow' : 'mzd-no-coins-glow');
        if (themeName && themeName !== 'red' && glowEnabled) {
            preloadGlowImage(themeName);
        }

        if (global.mzdTweaks && global.mzdTweaks.main_menu_coins_layout === 'flat') {
            cls += ' mzd-layout-flat';
        }

        if (global.mzdTweaks && global.mzdTweaks.main_menu_coins_size === 80) {
            cls += ' mzd-coins-80';
        } else if (global.mzdTweaks && global.mzdTweaks.main_menu_coins_size === 60) {
            cls += ' mzd-coins-60';
        }

        // Sharper text: its stylesheet is loaded only while the option is on.
        if (global.mzdTweaks && global.mzdTweaks.sharper_text === true) {
            loadStylesheet(SHARPER_TEXT_CSS_ID, '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/css/sharper-text.css');
            cls += ' ' + SHARPER_TEXT_CLASS;
        } else {
            sharperLink = typeof doc.getElementById === 'function' ? doc.getElementById(SHARPER_TEXT_CSS_ID) : null;
            if (sharperLink && sharperLink.parentNode) {
                sharperLink.parentNode.removeChild(sharperLink);
            }
        }

        if (setBodyClass(body, cls)) {
            var liveCtrl = findLiveMainMenuCtrl();
            if (liveCtrl) {
                var focusState = captureMainMenuFocusState(liveCtrl);
                recomputeMainMenuHitAreas(liveCtrl);
                restoreMainMenuFocusState(liveCtrl, focusState);
            }
        }
        lastAppliedThemeState = themeState();
    }

    applyTheme(global.mzdTweaks.theme);

    function previewServiceActive() {
        try {
            return !!(global.mzdPreviewServiceDefaults ||
                (global.parent && global.parent.mzdPreviewServiceDefaults));
        } catch (ignore) {
            return false; // Cross-origin parent: not the preview.
        }
    }

    if (!previewServiceActive()) {
        try {
            var bootScript = document.createElement('script');
            bootScript.type = 'text/javascript';
            bootScript.src = '/tmp/mnt/data_persist/mzd-tweaks/data/mzd-tweaks/settings.js';
            bootScript.onload = function () {
                backfillDefaults(global.mzdTweaks);
                applyTheme(global.mzdTweaks.theme);
                applyMainMenuOrder(null);
                refreshStatusbarDisplays(null);
                try {
                    leaveOpenReconnect();
                } catch (ignoreReconnect) {}
                try {
                    startupSettingsReady();
                } catch (ignoreStartupSource) {}
            };
            bootScript.onerror = function (event) {
                if (event && event.preventDefault) { event.preventDefault(); }
                backfillDefaults(global.mzdTweaks);
                applyTheme(global.mzdTweaks.theme);
                applyMainMenuOrder(null);
                refreshStatusbarDisplays(null);
                if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                    global.MzdGuiResidents.log('mzd-tweaks', 'settings.js could not be loaded; using defaults until the service answers.');
                }
                return true;
            };
            (document.head || document.documentElement).appendChild(bootScript);
        } catch (failure) {
            backfillDefaults(global.mzdTweaks);
            if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                global.MzdGuiResidents.log('mzd-tweaks', 'settings.js could not be added: ' + failure);
            }
        }
    }

    // --- Runtime hooks for OEM controls ---

    // 1. Main Menu Loop & Order
    function getOrderedMainMenuItems() {
        var list = MAIN_MENU_ITEMS.slice();
        var isCustom = global.mzdTweaks && global.mzdTweaks.main_menu_order_custom;
        var order = isCustom && global.mzdTweaks && global.mzdTweaks.main_menu_order;
        if (!isCustom || !order) {
            return list;
        }
        list.sort(function (a, b) {
            var va = (typeof order[a.key] === 'number') ? order[a.key] : a.defaultIdx;
            var vb = (typeof order[b.key] === 'number') ? order[b.key] : b.defaultIdx;
            if (va !== vb) { return va - vb; }
            return a.defaultIdx - b.defaultIdx;
        });
        return list;
    }

    function findLiveMainMenuCtrl() {
        var fw = global.framework || (global.parent && global.parent.framework);
        var sysApp = fw && typeof fw.getAppInstance === 'function' ? fw.getAppInstance('system') : null;
        var tmplt = sysApp && sysApp._currentContextTemplate;
        return (tmplt && (tmplt.mainMenuControl || tmplt.mainMenuCtrl)) || null;
    }

    function recomputeMainMenuHitAreas(ctrl) {
        var i;
        if (!ctrl || !ctrl._coins || typeof ctrl._computeHitAreas !== 'function') { return; }
        for (i = 0; i < ctrl._coins.length; i++) {
            ctrl._computeHitAreas(ctrl._coins[i]);
        }
    }

    function captureMainMenuFocusState(ctrl) {
        var prevFocus = -1, hadHighlight = false, i, coin;
        if (!ctrl || !ctrl._coins) {
            return { prevFocus: -1, hadHighlight: false };
        }
        if (typeof ctrl._getFocus === 'function') {
            prevFocus = ctrl._getFocus();
        }
        for (i = 0; i < ctrl._coins.length; i++) {
            coin = ctrl._coins[i];
            if (coin && coin.div && typeof coin.div.className === 'string' &&
                coin.div.className.indexOf('MainMenuCtrlCoinFocus') !== -1) {
                hadHighlight = true;
                if (prevFocus < 0) { prevFocus = i; }
            }
        }
        return { prevFocus: prevFocus, hadHighlight: hadHighlight };
    }

    function restoreMainMenuFocusState(ctrl, state) {
        if (!ctrl || !ctrl._coins || !state) { return; }
        if (state.prevFocus >= 0 && state.prevFocus < ctrl._coins.length) {
            if (typeof ctrl._setFocus === 'function') {
                ctrl._setFocus(state.prevFocus);
            }
            if (state.hadHighlight && typeof ctrl._setHighlight === 'function') {
                ctrl._fullyHighlightedIndex = null;
                ctrl._setHighlight(state.prevFocus);
            }
        }
    }

    function reorderMainMenuCoins(ctrl) {
        var ordered, byKey, i, coin, newCoins, slotMeta;
        if (!ctrl || !ctrl._coins || ctrl._coins.length !== MAIN_MENU_ITEMS.length) {
            return false;
        }
        ordered = getOrderedMainMenuItems();
        byKey = {};
        for (i = 0; i < ctrl._coins.length; i++) {
            coin = ctrl._coins[i];
            if (coin && coin.key) {
                byKey[coin.key] = coin;
            }
        }
        newCoins = [];
        for (i = 0; i < ordered.length; i++) {
            coin = byKey[ordered[i].prefix];
            if (!coin) {
                return false;
            }
            slotMeta = MAIN_MENU_SLOTS[i];
            coin.focusTranslateX = slotMeta.focusTranslateX;
            coin.focusTranslateY = slotMeta.focusTranslateY;
            newCoins.push(coin);
        }
        for (i = 0; i < newCoins.length; i++) {
            ctrl._coins[i] = newCoins[i];
        }
        return true;
    }

    function setCoinSlotClass(el, baseCls, numberedPrefix, slotNum) {
        var cls;
        if (!el || typeof el.className !== 'string') { return; }
        cls = el.className
            .replace(new RegExp('\\b' + baseCls + '\\b', 'g'), '')
            .replace(new RegExp('\\b' + numberedPrefix + '\\d+\\b', 'g'), '')
            .replace(/\s+/g, ' ')
            .replace(/^\s+|\s+$/g, '');
        cls = cls ? (cls + ' ' + baseCls + ' ' + numberedPrefix + slotNum) : (baseCls + ' ' + numberedPrefix + slotNum);
        if (el.className !== cls) {
            el.className = cls;
        }
    }

    function syncMainMenuDomOrder(ctrl, reorderDom) {
        var i, coin, root;
        if (!ctrl || !ctrl._coins || ctrl._coins.length !== MAIN_MENU_ITEMS.length) { return; }
        for (i = 0; i < ctrl._coins.length; i++) {
            coin = ctrl._coins[i];
            if (!coin) { continue; }
            setCoinSlotClass(coin.div, 'mzd-coin', 'mzd-coin-', i + 1);
            setCoinSlotClass(coin.highlight, 'mzd-coin-highlight', 'mzd-coin-highlight-', i + 1);
        }
        if (!reorderDom) { return; }
        root = ctrl.divElt;
        if (root && typeof root.appendChild === 'function') {
            for (i = 0; i < ctrl._coins.length; i++) {
                coin = ctrl._coins[i];
                if (coin && coin.div) {
                    if (coin.setHighlightEndBinder && typeof coin.div.removeEventListener === 'function') {
                        coin.div.removeEventListener('OTransitionEnd', coin.setHighlightEndBinder, false);
                    }
                    if (typeof ctrl._setHighlightEnd === 'function') {
                        coin.setHighlightEndBinder = ctrl._setHighlightEnd.bind(ctrl, i);
                        if (typeof coin.div.addEventListener === 'function') {
                            coin.div.addEventListener('OTransitionEnd', coin.setHighlightEndBinder, false);
                        }
                    }
                }
            }
            for (i = 0; i < 3; i++) {
                coin = ctrl._coins[MAIN_MENU_Z_ORDER[i]];
                if (coin && coin.highlight) { root.appendChild(coin.highlight); }
            }
            for (i = 0; i < 3; i++) {
                coin = ctrl._coins[MAIN_MENU_Z_ORDER[i]];
                if (coin && coin.div) { root.appendChild(coin.div); }
            }
            for (i = 3; i < MAIN_MENU_Z_ORDER.length; i++) {
                coin = ctrl._coins[MAIN_MENU_Z_ORDER[i]];
                if (coin && coin.highlight) { root.appendChild(coin.highlight); }
                if (coin && coin.div) { root.appendChild(coin.div); }
            }
            if (ctrl._iconNameDiv) { root.appendChild(ctrl._iconNameDiv); }
        }
        recomputeMainMenuHitAreas(ctrl);
    }

    // Identifies the coin order a control was last arranged in. applyMainMenuOrder runs on
    // every boot poll tick; rebuilding an already arranged menu re-appends the coins, which
    // cancels running CSS transitions and forces a layout, so it is skipped while this matches.
    function mainMenuOrderKey() {
        var ordered = getOrderedMainMenuItems(), keys = [], i;
        for (i = 0; i < ordered.length; i++) { keys.push(ordered[i].prefix); }
        return keys.join(',');
    }

    // True when ctrl._coins already holds the coins in the configured order.
    function mainMenuCoinsInOrder(ctrl) {
        var ordered = getOrderedMainMenuItems(), i;
        for (i = 0; i < ordered.length; i++) {
            if (!ctrl._coins[i] || ctrl._coins[i].key !== ordered[i].prefix) { return false; }
        }
        return true;
    }

    function applyMainMenuOrder(ctrl) {
        var doc = global.document, body, cls, isCustom, targetCtrl, focusState, orderKey;
        if (!doc) { return; }
        isCustom = !!(global.mzdTweaks && global.mzdTweaks.main_menu_order_custom);
        body = doc.body;
        if (body) {
            cls = (body.className || '').replace(/\bmzd-main-menu-custom\b/g, '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
            if (isCustom) {
                cls = cls ? (cls + ' mzd-main-menu-custom') : 'mzd-main-menu-custom';
            }
            setBodyClass(body, cls);
        }
        targetCtrl = ctrl || findLiveMainMenuCtrl();
        if (!targetCtrl || !targetCtrl._coins || targetCtrl._coins.length !== MAIN_MENU_ITEMS.length) {
            return;
        }
        orderKey = mainMenuOrderKey();
        if (targetCtrl._mzdTweaksOrderKey === orderKey) {
            return;
        }
        if (mainMenuCoinsInOrder(targetCtrl)) {
            // Already in the wanted order, e.g. the factory order of a menu built before the
            // hooks: nothing to move, so only stamp the slot classes the CSS relies on.
            syncMainMenuDomOrder(targetCtrl, false);
            targetCtrl._mzdTweaksOrderKey = orderKey;
            return;
        }
        focusState = captureMainMenuFocusState(targetCtrl);
        if (!reorderMainMenuCoins(targetCtrl)) {
            return;
        }
        syncMainMenuDomOrder(targetCtrl, true);
        restoreMainMenuFocusState(targetCtrl, focusState);
        targetCtrl._mzdTweaksOrderKey = orderKey;
    }

    global.mzdTweaksApplyMainMenuOrder = function () {
        applyMainMenuOrder(null);
    };

    function hookMainMenu() {
        var proto, origCreateStructure, origOffsetFocus, firstInstall = false;
        if (!global.MainMenuCtrl || !global.MainMenuCtrl.prototype) {
            return;
        }
        proto = global.MainMenuCtrl.prototype;
        if (!proto._mzdTweaksHooked) {
            proto._mzdTweaksHooked = true;
            firstInstall = true;

            origCreateStructure = proto.createStructure;
            if (typeof origCreateStructure === 'function') {
                proto.createStructure = function () {
                    var orderKey = mainMenuOrderKey();
                    var reordered = reorderMainMenuCoins(this);
                    var res = origCreateStructure.apply(this, arguments);
                    syncMainMenuDomOrder(this, false);
                    // The OEM createStructure appended the reordered coins in slot z-order.
                    if (reordered) { this._mzdTweaksOrderKey = orderKey; }
                    return res;
                };
            }

            origOffsetFocus = proto._offsetFocus;
            if (typeof origOffsetFocus === 'function') {
                proto._offsetFocus = function (direction) {
                if (!global.mzdTweaks || !global.mzdTweaks.main_menu_loop) {
                    return origOffsetFocus.apply(this, arguments);
                }
                var dir = 0;
                if (direction === -1 || direction === 'left') {
                    dir = -1;
                } else if (direction === 1 || direction === 'right') {
                    dir = 1;
                } else {
                    return origOffsetFocus.apply(this, arguments);
                }
                var current = (typeof this._getFocus === 'function') ? this._getFocus() : 0;
                if (typeof current !== 'number' || isNaN(current) || current < 0 || current > 4) {
                    return origOffsetFocus.apply(this, arguments);
                }
                var index = current + dir;
                if (index < 0) { index = 4; }
                if (index > 4) { index = 0; }
                if (index !== current) {
                    if (typeof this._setFocus === 'function') {
                        this._setFocus(index);
                    }
                    if (typeof this._setHighlight === 'function') {
                        this._setHighlight(index);
                    }
                }
            };
        }
        }

        // A menu built before these hooks is arranged once here. Controls created later are
        // arranged by the createStructure hook, so repeated calls must not touch the menu.
        if (firstInstall) {
            applyMainMenuOrder(findLiveMainMenuCtrl());
            hookHomeScreenAaCp();
        }
    }

    // 2. List Loop, List Beep, Shorter Delay
    function firstEnabled(list) {
        for (var i = 0; i < list.itemCount; i++) {
            if (list.items[i] && !list.items[i].disabled) { return i; }
        }
        return -1;
    }

    function lastEnabled(list) {
        for (var i = list.itemCount - 1; i >= 0; i--) {
            if (list.items[i] && !list.items[i].disabled) { return i; }
        }
        return -1;
    }

    // Wrap only in plain list focus mode. While OEM waits for list data
    // (_inLoading without scrollingDuringLoading) it ignores focus and scroll
    // changes, so a wrap then would leave the list half moved.
    function canWrap(control) {
        if (!global.mzdTweaks || !global.mzdTweaks.list_loop) { return false; }
        if (control._inListReorder || control._inLetterIndexMulticontroller) { return false; }
        if (control._inLoading && !(control.properties && control.properties.scrollingDuringLoading)) { return false; }
        if (!control.dataList || !control.dataList.items || !(control.dataList.itemCount > 0)) { return false; }
        if (typeof control._getFocussedIndex !== 'function') { return false; }
        var current = control._getFocussedIndex();
        return typeof current === 'number' && current >= 0;
    }

    // Top item that shows idx at the bottom of the list, like OEM scrolling down.
    function bottomTop(control, idx) {
        var count = control.dataList.itemCount;
        var vis = (control.properties && typeof control.properties.visibleItems === 'number') ? control.properties.visibleItems : 6;
        if (count <= vis || control._isScrollable === false) { return 0; }
        return Math.max(0, Math.min(count - vis, idx));
    }

    function focusListItem(control, idx, topPos) {
        if (control.scrollerAnimationEndCallback && control.scroller) {
            control.scroller.removeEventListener(control._VENDOR + 'TransitionEnd', control.scrollerAnimationEndCallback, false);
            control.scrollerAnimationEndCallback = null;
        }
        control._inScroll = false;
        control._scrollNature = null;

        if (control.properties) {
            control.properties.focussedItem = idx;
            control.properties.scrollTo = topPos;
        }
        // OEM sets _topItem from the clamped scroll position.
        if (typeof control._scrollTo === 'function') {
            control._scrollTo(topPos, 0);
        }
        // A 0 ms scroll fires no transition end; drop its listener.
        if (control.scrollerAnimationEndCallback && control.scroller) {
            control.scroller.removeEventListener(control._VENDOR + 'TransitionEnd', control.scrollerAnimationEndCallback, false);
            control.scrollerAnimationEndCallback = null;
        }
        control._inScroll = false;
        control._scrollNature = null;

        if (typeof control._showFocus === 'function') {
            control._showFocus(idx, true);
        } else if (typeof control._manageFocus === 'function') {
            control._manageFocus(idx);
        }
        control._lastItemWithFocus = idx;
        // Keep the highlight when the scroll started a real OEM data request.
        if (control.items && control.items.length) {
            for (var k = 0; k < control.items.length; k++) {
                var it = control.items[k];
                if (it && it.domElt && it.domElt.classList) {
                    if (it.ref === idx) {
                        it.domElt.classList.add('focus');
                    } else {
                        it.domElt.classList.remove('focus');
                    }
                }
            }
        }
    }

    function wrapListForward(origFn) {
        return function () {
            if (canWrap(this)) {
                var list = this.dataList, next = this._getFocussedIndex() + 1;
                while (next < list.itemCount && list.items[next] && list.items[next].disabled) {
                    next++;
                }
                if (next >= list.itemCount) {
                    var first = firstEnabled(list);
                    if (first >= 0) {
                        focusListItem(this, first, 0);
                        return 'consumed';
                    }
                }
            }
            return origFn.apply(this, arguments);
        };
    }

    function wrapListBackward(origFn) {
        return function () {
            if (canWrap(this)) {
                var list = this.dataList, prev = this._getFocussedIndex() - 1;
                while (prev >= 0 && list.items[prev] && list.items[prev].disabled) {
                    prev--;
                }
                if (prev < 0) {
                    var last = lastEnabled(list);
                    if (last >= 0) {
                        focusListItem(this, last, bottomTop(this, last));
                        return 'consumed';
                    }
                }
            }
            return origFn.apply(this, arguments);
        };
    }

    function wrapScrollDownPage(origFn) {
        return function () {
            if (!canWrap(this)) {
                return origFn.apply(this, arguments);
            }
            var pos = (typeof this._getListPosition === 'function') ? this._getListPosition() : '';
            if (pos === 'onepage') {
                return (typeof this._handleMCDown === 'function') ? this._handleMCDown() : 'consumed';
            }
            var beforeIndex = this._getFocussedIndex();
            var res = origFn.apply(this, arguments);
            if (res === 'atLimit' || pos === 'bottom' || this._getFocussedIndex() === beforeIndex) {
                var first = firstEnabled(this.dataList);
                if (first >= 0) {
                    focusListItem(this, first, 0);
                    return 'paged';
                }
            }
            return res;
        };
    }

    function wrapScrollUpPage(origFn) {
        return function () {
            if (!canWrap(this)) {
                return origFn.apply(this, arguments);
            }
            var pos = (typeof this._getListPosition === 'function') ? this._getListPosition() : '';
            if (pos === 'onepage') {
                return (typeof this._handleMCUp === 'function') ? this._handleMCUp() : 'consumed';
            }
            var beforeIndex = this._getFocussedIndex();
            var res = origFn.apply(this, arguments);
            if (res === 'atLimit' || pos === 'top' || this._getFocussedIndex() === beforeIndex) {
                var last = lastEnabled(this.dataList);
                if (last >= 0) {
                    focusListItem(this, last, bottomTop(this, last));
                    return 'paged';
                }
            }
            return res;
        };
    }

    function hookList2() {
        if (!global.List2Ctrl || !global.List2Ctrl.prototype || global.List2Ctrl.prototype._mzdTweaksHooked) {
            return;
        }
        var proto = global.List2Ctrl.prototype;
        proto._mzdTweaksHooked = true;

        // Shorter Delay getters on prototype and instances
        function defineDelayProps(target) {
            if (!target) { return; }
            try {
                Object.defineProperty(target, 'autoscrollTier1Timeout', {
                    get: function () {
                        return (global.mzdTweaks && global.mzdTweaks.short_delay) ? 500 : 1500;
                    },
                    configurable: true,
                    enumerable: true
                });
                Object.defineProperty(target, 'autoscrollTier2Timeout', {
                    get: function () {
                        return (global.mzdTweaks && global.mzdTweaks.short_delay) ? 1500 : 5000;
                    },
                    configurable: true,
                    enumerable: true
                });
                Object.defineProperty(target, 'autoscrollTier1Interval', {
                    get: function () {
                        return (global.mzdTweaks && global.mzdTweaks.short_delay) ? 300 : 500;
                    },
                    configurable: true,
                    enumerable: true
                });
                Object.defineProperty(target, 'autoscrollTier2Interval', {
                    get: function () {
                        return (global.mzdTweaks && global.mzdTweaks.short_delay) ? 500 : 1000;
                    },
                    configurable: true,
                    enumerable: true
                });
            } catch (ignoreDelay) {}
        }

        defineDelayProps(proto);
        if (proto.defaultProperties) {
            defineDelayProps(proto.defaultProperties);
        }

        // Hook init() to bind getters directly to this.properties upon creation
        var origListInit = proto.init;
        proto.init = function () {
            var res;
            if (typeof origListInit === 'function') {
                res = origListInit.apply(this, arguments);
            }
            if (this.properties) {
                defineDelayProps(this.properties);
            }
            if (proto.defaultProperties) {
                defineDelayProps(proto.defaultProperties);
            }
            return res;
        };

        // List Beep muting (default-on: mutes ONLY when explicitly false)
        var origBeep = proto._beep;
        if (typeof origBeep === 'function') {
            proto._beep = function (pressType, eventCause) {
                if (pressType === 'Long' && eventCause === 'Multicontroller' &&
                    global.mzdTweaks && global.mzdTweaks.list_beep === false) {
                    return;
                }
                return origBeep.apply(this, arguments);
            };
        }

        // Continuous tilt-and-hold autoscroll: like MainMenuCtrl, keep stepping without switching to Tier 2 page scroll
        var origHandleController = proto.handleControllerEvent;
        if (typeof origHandleController === 'function') {
            proto.handleControllerEvent = function (eventID) {
                if (!global.mzdTweaks || !global.mzdTweaks.list_loop) {
                    return origHandleController.apply(this, arguments);
                }
                var clearT = global.clearTimeout || (typeof clearTimeout !== 'undefined' ? clearTimeout : null);
                var clearI = global.clearInterval || (typeof clearInterval !== 'undefined' ? clearInterval : null);
                var setT = global.setTimeout || (typeof setTimeout !== 'undefined' ? setTimeout : null);
                var setI = global.setInterval || (typeof setInterval !== 'undefined' ? setInterval : null);

                if (eventID === 'down' || eventID === 'up' || eventID === 'lostFocus') {
                    if (clearT && this._tiltHoldTimeoutId) { clearT(this._tiltHoldTimeoutId); }
                    if (clearI && this._tiltHoldIntervalId) { clearI(this._tiltHoldIntervalId); }
                    this._tiltHoldTimeoutId = null;
                    this._tiltHoldIntervalId = null;
                    return origHandleController.apply(this, arguments);
                }
                if (eventID === 'downStart' || eventID === 'upStart') {
                    if (this._inListReorder || this._inLetterIndexMulticontroller) {
                        return origHandleController.apply(this, arguments);
                    }
                    var self = this;
                    if (clearT && this._tiltHoldTimeoutId) { clearT(this._tiltHoldTimeoutId); }
                    if (clearI && this._tiltHoldIntervalId) { clearI(this._tiltHoldIntervalId); }
                    this._tiltHoldTimeoutId = null;
                    this._tiltHoldIntervalId = null;

                    if (typeof this._itemRemoveHit === 'function') { this._itemRemoveHit(); }
                    if (typeof this._indexRemoveHit === 'function') { this._indexRemoveHit(); }

                    var isDown = (eventID === 'downStart');
                    var stepFn = isDown ? this._handleMCDown : this._handleMCUp;
                    var response = typeof stepFn === 'function' ? stepFn.call(this) : 'consumed';

                    var t1Timeout = (this.properties && typeof this.properties.autoscrollTier1Timeout === 'number') ? this.properties.autoscrollTier1Timeout : 1500;
                    var t1Interval = (this.properties && typeof this.properties.autoscrollTier1Interval === 'number') ? this.properties.autoscrollTier1Interval : 500;

                    if (setT) {
                        this._tiltHoldTimeoutId = setT(function () {
                            if (typeof self._beep === 'function') {
                                self._beep('Long', 'Multicontroller');
                            }
                            if (typeof stepFn === 'function') {
                                stepFn.call(self);
                            }
                            if (clearI && self._tiltHoldIntervalId) {
                                clearI(self._tiltHoldIntervalId);
                            }
                            if (setI) {
                                self._tiltHoldIntervalId = setI(function () {
                                    if (typeof stepFn === 'function') {
                                        stepFn.call(self);
                                    }
                                }, t1Interval);
                            }
                        }, t1Timeout);
                    }

                    this._lastControllerEvent = eventID;
                    return response;
                }
                return origHandleController.apply(this, arguments);
            };
        }

        // List Loop: Rotary CW / CCW, Tilt Down / Up, and Page Down / Up
        if (typeof proto._handleMCCW === 'function') {
            proto._handleMCCW = wrapListForward(proto._handleMCCW);
        }
        if (typeof proto._handleMCCCW === 'function') {
            proto._handleMCCCW = wrapListBackward(proto._handleMCCCW);
        }
        if (typeof proto._handleMCDown === 'function') {
            proto._handleMCDown = wrapListForward(proto._handleMCDown);
        }
        if (typeof proto._handleMCUp === 'function') {
            proto._handleMCUp = wrapListBackward(proto._handleMCUp);
        }
        if (typeof proto._scrollDownPage === 'function') {
            proto._scrollDownPage = wrapScrollDownPage(proto._scrollDownPage);
        }
        if (typeof proto._scrollUpPage === 'function') {
            proto._scrollUpPage = wrapScrollUpPage(proto._scrollUpPage);
        }

        // Swatch previews in Theme selection subpage
        function isCustomTweakMenu(ctrl) {
            return !!(ctrl && ctrl.parentDiv && typeof ctrl.parentDiv.className === 'string' &&
                ctrl.parentDiv.className.indexOf('mzd-custom-menu') !== -1);
        }
        function themeSwatchId(ctrl, idx) {
            var items, item, appData, themeId;
            if (!isCustomTweakMenu(ctrl)) { return null; }
            if (!ctrl.dataList || !ctrl.dataList.items || typeof idx !== 'number' || idx < 0) { return null; }
            items = ctrl.dataList.items;
            if (idx >= items.length) { return null; }
            item = items[idx];
            appData = item && item.appData;
            if (!appData || appData.page !== 'theme' || typeof appData.id !== 'string' || appData.id.indexOf('theme-') !== 0) {
                return null;
            }
            themeId = appData.id.substring(6);
            return Object.prototype.hasOwnProperty.call(VALID_THEMES, themeId) ? themeId : null;
        }
        function stripThemeRowClasses(el) {
            if (!el || typeof el.className !== 'string' || el.className.indexOf('mzd-theme-row') === -1) {
                return;
            }
            el.className = el.className.replace(/\bmzd-theme-row\S*/g, '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
        }
        function applyThemeSwatchClass(el, themeId) {
            var cls;
            if (!el) { return; }
            stripThemeRowClasses(el);
            if (themeId) {
                cls = typeof el.className === 'string' ? el.className : '';
                el.className = cls ? (cls + ' mzd-theme-row mzd-theme-row-' + themeId) : ('mzd-theme-row mzd-theme-row-' + themeId);
            }
        }
        var origGetListItem = proto._getListItem;
        if (typeof origGetListItem === 'function') {
            proto._getListItem = function (listItem, dataListIndex) {
                var li = origGetListItem.apply(this, arguments);
                try {
                    if (li) {
                        applyThemeSwatchClass(li, themeSwatchId(this, dataListIndex));
                    }
                } catch (errGetItem) {
                    if (global.MzdGuiResidents && typeof global.MzdGuiResidents.log === 'function') {
                        global.MzdGuiResidents.log('mzd-tweaks', 'Theme swatch update in _getListItem failed: ' + (errGetItem && errGetItem.message ? errGetItem.message : errGetItem));
                    }
                }
                return li;
            };
        }
        var origUpdateItems = proto.updateItems;
        if (typeof origUpdateItems === 'function') {
            proto.updateItems = function () {
                var res = origUpdateItems.apply(this, arguments);
                try {
                    if (isCustomTweakMenu(this)) {
                        ensureSettingsViewStylesheet();
                    }
                    if (this.items) {
                        for (var k = 0; k < this.items.length; k++) {
                            var it = this.items[k];
                            if (it && it.domElt) {
                                applyThemeSwatchClass(it.domElt, themeSwatchId(this, it.ref));
                            }
                        }
                    }
                } catch (errUpdateItems) {
                    if (global.MzdGuiResidents && typeof global.MzdGuiResidents.log === 'function') {
                        global.MzdGuiResidents.log('mzd-tweaks', 'Theme swatch update in updateItems failed: ' + (errUpdateItems && errUpdateItems.message ? errUpdateItems.message : errUpdateItems));
                    }
                }
                return res;
            };
        }
    }

    // Entertainment Audio Order (systemApp hook)
    // OEM systemApp.js accesses CarPlay and Android Auto slots relative to
    // _USB1EntIndex in _masterEntertainmentDataList.items. We must never reorder
    // _masterEntertainmentDataList.items in place, but instead sort only the
    // visible list returned by _buildEntertainmentDataList().
    function sortEntertainmentItems(items) {
        if (!items || !items.length) {
            return;
        }
        var isCustom = global.mzdTweaks && global.mzdTweaks.audio_order_custom;
        var audioOrder = (isCustom && global.mzdTweaks && global.mzdTweaks.audio_order) ? global.mzdTweaks.audio_order : {};

        for (var i = 0; i < items.length; i++) {
            var srcId = items[i].appData && items[i].appData.audioSourceId;
            var key = AUDIO_ORDER_MAP[srcId];
            var defIdx = (key && DEFAULT_AUDIO_ORDER[key] !== undefined) ? DEFAULT_AUDIO_ORDER[key] : i;
            if (items[i].defaultIndex === undefined) {
                items[i].defaultIndex = defIdx;
            }
            if (isCustom && key && audioOrder[key] !== undefined) {
                items[i].index = audioOrder[key];
            } else {
                items[i].index = items[i].defaultIndex;
            }
        }

        items.sort(function (a, b) {
            var diff = (a.index || 0) - (b.index || 0);
            if (diff !== 0) {
                return diff;
            }
            return (a.defaultIndex || 0) - (b.defaultIndex || 0);
        });
    }

    // 3. Home screen Communication/Navigation/Entertainment coin overrides
    var carplayPickUpTimer = null;
    var NOW_PLAYING_ICON = 'common/images/icons/IcnListEntNowPlaying_En.png';
    var AA_CP_AUDIO_SOURCES = { CarPlay: true, CarPlayWifi: true, AndroidAuto: true };

    function projectionFromRemoteBtn(btn) {
        if (!btn) { return null; }
        if (btn.appName === 'carplay' || btn.appData === 'SelectCarPlay') {
            return 'carplay';
        }
        if (btn.appName === 'androidauto' || btn.appData === 'SelectAndroidAuto') {
            return 'androidauto';
        }
        return null;
    }

    function getActiveProjection(sysApp) {
        var fw = global.framework;
        var remoteBtns = fw && fw.common && fw.common._remoteUiBtns;
        var remoteBtn, items, i, item;

        if (remoteBtns && Object.prototype.hasOwnProperty.call(remoteBtns, 'system')) {
            remoteBtn = remoteBtns.system;
            if (remoteBtn) {
                return projectionFromRemoteBtn(remoteBtn);
            }
            if (remoteBtn === null) {
                return null;
            }
        }

        if (sysApp) {
            if (sysApp._mzdTweaksActiveRemoteUi === 'carplay' || sysApp._mzdTweaksActiveRemoteUi === 'androidauto') {
                return sysApp._mzdTweaksActiveRemoteUi;
            }
            if (sysApp._mzdTweaksActiveRemoteUi === null) {
                return null;
            }
            if (sysApp._masterApplicationDataList && sysApp._masterApplicationDataList.items) {
                items = sysApp._masterApplicationDataList.items;
                for (i = 0; i < items.length; i++) {
                    item = items[i];
                    if (item && item.disabled === false && item.appData &&
                        (item.appData.appName === 'carplay' || item.appData.appName === 'androidauto')) {
                        return item.appData.appName;
                    }
                }
            }
        }
        return null;
    }

    function triggerAaCpPhone(sysApp, projection) {
        var fw = global.framework;
        var uiaId, setT;
        if (!fw || typeof fw.sendEventToMmui !== 'function') {
            return false;
        }
        if (projection === 'androidauto') {
            fw.sendEventToMmui('common', 'Global.IntentPickUp');
            return true;
        }
        if (projection === 'carplay') {
            if (carplayPickUpTimer !== null) {
                return true;
            }
            uiaId = (sysApp && sysApp.uiaId) ? sysApp.uiaId : 'system';
            setT = global.setTimeout || (typeof setTimeout !== 'undefined' ? setTimeout : null);
            // UIA_COMMON_StrToBool in libjciuiasystem.so requires capitalized "True"/"False" strings.
            fw.sendEventToMmui(uiaId, 'PressReleasePickUpButton', { payload: { isPressed: 'True' } });
            if (setT) {
                carplayPickUpTimer = setT(function () {
                    carplayPickUpTimer = null;
                    try {
                        if (global.framework && typeof global.framework.sendEventToMmui === 'function') {
                            global.framework.sendEventToMmui(uiaId, 'PressReleasePickUpButton', { payload: { isPressed: 'False' } });
                        }
                    } catch (ignoreRelease) {}
                }, 50);
            } else {
                fw.sendEventToMmui(uiaId, 'PressReleasePickUpButton', { payload: { isPressed: 'False' } });
            }
            return true;
        }
        return false;
    }

    function triggerAaCpNav(projection) {
        var fw = global.framework;
        if (!fw || typeof fw.sendEventToMmui !== 'function') {
            return false;
        }
        if (projection === 'androidauto') {
            fw.sendEventToMmui('common', 'Global.IntentAndroidAutoNavi');
            return true;
        }
        if (projection === 'carplay') {
            fw.sendEventToMmui('common', 'Global.IntentCarPlayNavi');
            return true;
        }
        return false;
    }

    function getActiveAudioSource(sysApp) {
        var items = sysApp && sysApp._masterEntertainmentDataList && sysApp._masterEntertainmentDataList.items;
        var i, item;
        if (!items) {
            return null;
        }
        for (i = 0; i < items.length; i++) {
            item = items[i];
            if (item && item.image1 === NOW_PLAYING_ICON && item.appData && item.appData.audioSourceId) {
                return item.appData.audioSourceId;
            }
        }
        return null;
    }

    function findFirstEntertainmentEvent(sysApp) {
        var dataList, items, i, item;
        if (!sysApp || typeof sysApp._buildEntertainmentDataList !== 'function') {
            return null;
        }
        dataList = sysApp._buildEntertainmentDataList();
        items = dataList && dataList.items;
        if (!items) {
            return null;
        }
        for (i = 0; i < items.length; i++) {
            item = items[i];
            if (item && item.disabled === false && item.appData &&
                typeof item.appData.mmuiEvent === 'string' && item.appData.mmuiEvent) {
                return item.appData.mmuiEvent;
            }
        }
        return null;
    }

    function triggerFirstEntertainmentSource(sysApp) {
        var fw = global.framework;
        var activeSource, mmuiEvent, uiaId;
        if (!fw || typeof fw.sendEventToMmui !== 'function') {
            return false;
        }
        activeSource = getActiveAudioSource(sysApp);
        if (activeSource && !AA_CP_AUDIO_SOURCES[activeSource]) {
            return false;
        }
        mmuiEvent = findFirstEntertainmentEvent(sysApp);
        if (!mmuiEvent) {
            return false;
        }
        uiaId = (sysApp && sysApp.uiaId) ? sysApp.uiaId : 'system';
        fw.sendEventToMmui(uiaId, mmuiEvent);
        return true;
    }

    function handleHomeScreenSelect(sysApp, params) {
        var icon = params && params.icon;
        var projection;
        if (icon === 'com') {
            if (!global.mzdTweaks || global.mzdTweaks.main_menu_com_aa_cp !== true) {
                return false;
            }
            projection = getActiveProjection(sysApp);
            if (!projection) {
                return false;
            }
            return triggerAaCpPhone(sysApp, projection);
        }
        if (icon === 'nav') {
            if (!global.mzdTweaks || global.mzdTweaks.main_menu_nav_aa_cp !== true) {
                return false;
            }
            projection = getActiveProjection(sysApp);
            if (!projection) {
                return false;
            }
            return triggerAaCpNav(projection);
        }
        if (icon === 'ent') {
            if (!global.mzdTweaks || global.mzdTweaks.main_menu_ent_first_source !== true) {
                return false;
            }
            return triggerFirstEntertainmentSource(sysApp);
        }
        return false;
    }

    function wrapHomeScreenSelectCallback(sysApp, origCb) {
        var wrapped = function (mainMenuCtrlObj, appData, params) {
            var handled = false;
            try {
                handled = handleHomeScreenSelect(sysApp || this, params);
            } catch (error) {
                if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                    global.MzdGuiResidents.log('mzd-tweaks', 'Home screen AA/CP handler failed: ' + (error && error.message ? error.message : error));
                }
            }
            if (handled) {
                return;
            }
            return origCb.apply(this, arguments);
        };
        wrapped._mzdTweaksHomeSelectWrapped = true;
        return wrapped;
    }

    function hookHomeScreenAaCp() {
        var proto = global.systemApp && global.systemApp.prototype;
        var origSetRemote, origSelectHome, origAppInit, sysApp, homeProps, liveCtrl;

        if (proto && !proto._mzdTweaksHomeAaCpHooked) {
            proto._mzdTweaksHomeAaCpHooked = true;

            origSetRemote = proto._setRemoteUIButton;
            if (typeof origSetRemote === 'function') {
                proto._setRemoteUIButton = function (appName, enabled) {
                    if (enabled && (appName === 'carplay' || appName === 'androidauto')) {
                        this._mzdTweaksActiveRemoteUi = appName;
                    } else if (!enabled && (!this._mzdTweaksActiveRemoteUi || this._mzdTweaksActiveRemoteUi === appName)) {
                        this._mzdTweaksActiveRemoteUi = null;
                    }
                    return origSetRemote.apply(this, arguments);
                };
            }

            origSelectHome = proto._selectCallbackHomeScreen;
            if (typeof origSelectHome === 'function') {
                proto._selectCallbackHomeScreen = function (mainMenuCtrlObj, appData, params) {
                    var handled = false;
                    try {
                        handled = handleHomeScreenSelect(this, params);
                    } catch (error) {
                        if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                            global.MzdGuiResidents.log('mzd-tweaks', 'Home screen AA/CP handler failed: ' + (error && error.message ? error.message : error));
                        }
                    }
                    if (handled) {
                        return;
                    }
                    return origSelectHome.apply(this, arguments);
                };
            }

            origAppInit = proto.appInit;
            if (typeof origAppInit === 'function') {
                proto.appInit = function () {
                    var res = origAppInit.apply(this, arguments);
                    this._mzdTweaksHomeSelectBound = true;
                    return res;
                };
            }
        }

        sysApp = global.framework && typeof global.framework.getAppInstance === 'function' ? global.framework.getAppInstance('system') : null;
        if (sysApp && !sysApp._mzdTweaksHomeSelectBound) {
            homeProps = sysApp._contextTable &&
                sysApp._contextTable.HomeScreen &&
                sysApp._contextTable.HomeScreen.controlProperties &&
                sysApp._contextTable.HomeScreen.controlProperties.MainMenuCtrl;
            if (homeProps && typeof homeProps.selectCallback === 'function') {
                if (!homeProps.selectCallback._mzdTweaksHomeSelectWrapped) {
                    homeProps.selectCallback = wrapHomeScreenSelectCallback(sysApp, homeProps.selectCallback);
                }
                sysApp._mzdTweaksHomeSelectBound = true;
            }
        }

        liveCtrl = findLiveMainMenuCtrl();
        if (liveCtrl && !liveCtrl._mzdTweaksHomeSelectBound && liveCtrl.properties &&
            typeof liveCtrl.properties.selectCallback === 'function' &&
            !liveCtrl.properties.selectCallback._mzdTweaksHomeSelectWrapped) {
            liveCtrl.properties.selectCallback = wrapHomeScreenSelectCallback(sysApp, liveCtrl.properties.selectCallback);
            liveCtrl._mzdTweaksHomeSelectBound = true;
        }
    }

    function hookSystemApp() {
        if (!global.systemApp || !global.systemApp.prototype || global.systemApp.prototype._mzdTweaksHooked) {
            return;
        }
        var proto = global.systemApp.prototype;
        if (typeof proto._buildEntertainmentDataList !== 'function') {
            return;
        }
        proto._mzdTweaksHooked = true;

        var origBuildEnt = proto._buildEntertainmentDataList;
        proto._buildEntertainmentDataList = function () {
            var dataList = origBuildEnt.apply(this, arguments);
            if (dataList && dataList.items) {
                sortEntertainmentItems(dataList.items);
            }
            return dataList;
        };

        if (global.framework && typeof global.framework.getAppInstance === 'function') {
            var currentApp = global.framework.getAppInstance('system');
            if (currentApp && currentApp._currentContext && currentApp._currentContext.ctxtId === 'Entertainment' &&
                currentApp._currentContextTemplate && currentApp._currentContextTemplate.list2Ctrl) {
                var list = currentApp._buildEntertainmentDataList();
                if (list && list.items) {
                    currentApp._currentContextTemplate.list2Ctrl.setDataList(list);
                    currentApp._currentContextTemplate.list2Ctrl.updateItems(0, list.items.length - 1);
                }
            }
        }
    }

    // USB reconnect notification (systemApp hook; false skips the message)
    // At startup MMUI opens SourceReconnect ("Reconnecting USB device to resume")
    // and, if that fails, SourceReconnectFailed for the last USB source. When the
    // setting is on, these two contexts get an empty transparent template that
    // asks MMUI for the home screen. The OEM entry is put back for every other
    // source and whenever the setting is off, so the choice is made each time the
    // context opens and no reboot is needed.
    var RECONNECT_CONTEXTS = { SourceReconnect: true, SourceReconnectFailed: true };
    var RECONNECT_SOURCES = { AndroidAuto: true, USB_A: true, USB_B: true, USBAudio: true };

    function skipReconnectEntry() {
        return {
            template: 'NoCtrlTmplt',
            properties: { customBgImage: 'common/images/FullTransparent.png' },
            readyFunction: function () {
                var fw = global.framework;
                if (fw && typeof fw.sendEventToMmui === 'function') {
                    fw.sendEventToMmui('common', 'Global.IntentHome');
                }
            }
        };
    }

    function chooseReconnectEntry(app, contextObj) {
        var ctxtId = contextObj && contextObj.ctxtId;
        if (!RECONNECT_CONTEXTS[ctxtId] || !app._contextTable) {
            return;
        }
        if (!app._mzdTweaksReconnectStock) {
            app._mzdTweaksReconnectStock = {};
        }
        var stock = app._mzdTweaksReconnectStock;
        var current = app._contextTable[ctxtId];
        if (current && !current._mzdTweaksSkip) {
            stock[ctxtId] = current;
        }
        if (!stock[ctxtId]) {
            return;
        }
        var payload = contextObj.params && contextObj.params.payload;
        var source = payload ? payload.audioSource : null;
        if (global.mzdTweaks && global.mzdTweaks.usb_reconnect_notification === false && RECONNECT_SOURCES[source] === true) {
            var entry = skipReconnectEntry();
            entry._mzdTweaksSkip = true;
            app._contextTable[ctxtId] = entry;
        } else {
            app._contextTable[ctxtId] = stock[ctxtId];
        }
    }

    // The resident and settings.js load asynchronously at boot. If the OEM
    // reconnect message is already on screen by then, leave it once.
    function leaveOpenReconnect() {
        var fw = global.framework;
        var app = fw && typeof fw.getAppInstance === 'function' ? fw.getAppInstance('system') : null;
        var contextObj = app && app._currentContext;
        if (!contextObj || !RECONNECT_CONTEXTS[contextObj.ctxtId] || !app._contextTable) {
            return;
        }
        var entry = app._contextTable[contextObj.ctxtId];
        if (entry && entry._mzdTweaksSkip) {
            return;
        }
        var payload = contextObj.params && contextObj.params.payload;
        var source = payload ? payload.audioSource : null;
        if (global.mzdTweaks && global.mzdTweaks.usb_reconnect_notification === false && RECONNECT_SOURCES[source] === true &&
                app._mzdTweaksReconnectLeft !== contextObj && typeof fw.sendEventToMmui === 'function') {
            app._mzdTweaksReconnectLeft = contextObj;
            fw.sendEventToMmui('common', 'Global.IntentHome');
        }
    }

    function hookReconnectInstance(app) {
        if (!app || Object.prototype.hasOwnProperty.call(app, '_mzdTweaksReconnectWrapped') || typeof app.handleContext !== 'function') {
            return;
        }
        app._mzdTweaksReconnectWrapped = true;
        var origHandleContext = app.handleContext;
        app.handleContext = function (contextObj) {
            try {
                chooseReconnectEntry(app, contextObj);
            } catch (error) {
                if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                    global.MzdGuiResidents.log('mzd-tweaks', 'USB reconnect check failed: ' + (error && error.message ? error.message : error));
                }
            }
            var res = origHandleContext.apply(this, arguments);
            try {
                noteSystemScreen(contextObj && contextObj.ctxtId);
            } catch (startupError) {
                logStartupSource(startupError);
            }
            return res;
        };
    }

    // Audio source at startup (systemApp hooks; audio_startup_source)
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
    var radioMuteConfirmed = null; // last request the service confirmed
    var radioMuteBusy = false;
    var radioMuteAgain = false;
    var radioMuteSend = null;      // set when the resident's service is ready
    var startupSettingsKnown = false;
    var startupAuxDone = false;
    // After a short stop the system wakes and this page keeps running. The
    // system app then shows IdleStandby at the stop and QuickStartLoop at the
    // wake, so either one is the beginning of a new start.
    var SLEEP_SCREENS = { IdleStandby: true, QuickStartLoop: true };
    // MMUI ignores a selection while it shows one of these or the camera, so
    // AUX waits until they are gone. The next screen can belong to another app,
    // which reports nothing here; the wait is therefore checked by a timer.
    var START_SCREENS = { IdleStandby: true, QuickStartLoop: true, IntroAnimation: true, Disclaimer: true,
        WaitForEnding: true, PowerDownAnimation: true };
    var CAMERA_APP = 'backupparking';
    var SCREEN_WAIT_MS = 1000;
    var systemScreen = null;       // last screen of the system app, null: not seen yet
    var screenTimer = null;
    var startupWoke = false;       // this start is a wake, not a restart
    // A phone that reconnects shortly after a wake can take the audio back from
    // AUX. AUX is then selected once more, but only for the source that played
    // before the stop: any other one was chosen by the driver.
    var AUX_RETURN_MS = 10000;
    var auxReturn = null;
    var auxReturnTimer = null;
    // A selection can still get lost, so it is repeated while the source stays
    // the same.
    var AUX_TRIES = 3;
    var AUX_RETRY_MS = 3000;
    var AUX_HOME_MS = 1000;
    var auxTriesLeft = 0;
    var auxFrom = null;            // source at the first try, null: not reported yet
    var auxRetryTimer = null;
    // The audio manager uses the same mute for its own source changes and
    // undoes it when it is done, for example while it sets up the audio after
    // a start, or for a call. After a call the radio goes on without a new
    // report. The mute is therefore sent again: milliseconds to wait before each
    // repeat, the last one for as long as the silent radio is the source.
    var RADIO_MUTE_REPEATS = [1500, 3000, 7000, 10000];
    var radioMuteRepeatTimer = null;
    var radioMuteRepeatStep = 0;
    // A start can report the source before the hooks are in place and before
    // the Entertainment list exists; the list is then read again for a while.
    var SOURCE_POLL_MS = 2000;
    var sourcePollLeft = 45;
    var sourcePollTimer = null;

    function startupSource() {
        return global.mzdTweaks ? global.mzdTweaks.audio_startup_source : null;
    }

    // FM and AM play in the separate tuner/amplifier unit. While mute_radio is
    // chosen and the source is FM or AM, the service is asked to mute the tuner;
    // any other source or choice asks it to undo that mute. The service undoes
    // only a mute it sent itself.
    function radioMuteWanted() {
        return RADIO_SOURCES[activeAudioSource] === true && startupSource() === 'mute_radio';
    }

    function startupTimer(fn, delay) {
        var setT = global.setTimeout || (typeof setTimeout !== 'undefined' ? setTimeout : null);
        return setT ? setT(fn, delay) : null;
    }

    function clearStartupTimer(id) {
        var clearT = global.clearTimeout || (typeof clearTimeout !== 'undefined' ? clearTimeout : null);
        if (id !== null && clearT) {
            clearT(id);
        }
        return null;
    }

    function syncRadioMute() {
        var want;
        if (!radioMuteSend || activeAudioSource === null) {
            return;
        }
        want = radioMuteWanted();
        if (!want && radioMuteConfirmed === false) {
            return;
        }
        if (radioMuteBusy) {
            radioMuteAgain = true;
            return;
        }
        radioMuteBusy = true;
        radioMuteSend(want, function (failed) {
            radioMuteBusy = false;
            radioMuteConfirmed = failed ? null : want;
            if (radioMuteAgain) {
                radioMuteAgain = false;
                syncRadioMute();
            }
        });
    }

    // restart: begin the repeats again, after a new radio report or a call.
    // Nothing is repeated in standby.
    function repeatRadioMute(restart) {
        if (restart) {
            radioMuteRepeatTimer = clearStartupTimer(radioMuteRepeatTimer);
            radioMuteRepeatStep = 0;
        }
        if (radioMuteRepeatTimer !== null || systemScreen === 'IdleStandby' || !radioMuteWanted()) {
            return;
        }
        radioMuteRepeatTimer = startupTimer(function () {
            radioMuteRepeatTimer = null;
            radioMuteRepeatStep = Math.min(radioMuteRepeatStep + 1, RADIO_MUTE_REPEATS.length - 1);
            try {
                if (radioMuteWanted()) {
                    syncRadioMute();
                    repeatRadioMute(false);
                }
            } catch (error) {
                logStartupSource(error);
            }
        }, RADIO_MUTE_REPEATS[radioMuteRepeatStep]);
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

    function endAuxReturn() {
        auxReturn = null;
        auxReturnTimer = clearStartupTimer(auxReturnTimer);
    }

    function watchAuxReturn() {
        endAuxReturn();
        if (activeAudioSource === null || activeAudioSource === 'AuxIn' || RADIO_SOURCES[activeAudioSource] === true) {
            return;
        }
        auxReturn = activeAudioSource;
        auxReturnTimer = startupTimer(endAuxReturn, AUX_RETURN_MS);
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

    function waitForScreen() {
        if (screenTimer !== null || systemScreen === 'IdleStandby') {
            return;
        }
        screenTimer = startupTimer(function () {
            screenTimer = null;
            try {
                tryStartupAux();
            } catch (error) {
                logStartupSource(error);
            }
        }, SCREEN_WAIT_MS);
    }

    // Every screen of the system app, after the OEM handler has taken it.
    function noteSystemScreen(screen) {
        if (typeof screen !== 'string') {
            return;
        }
        systemScreen = screen;
        if (SLEEP_SCREENS[screen] === true) {
            startupAuxDone = false;
            startupWoke = true;
            endAuxReturn();
            auxRetryTimer = clearStartupTimer(auxRetryTimer);
            screenTimer = clearStartupTimer(screenTimer);
        }
        repeatRadioMute(SLEEP_SCREENS[screen] === true);
        tryStartupAux();
    }

    // Sends the event of the AUX row in the Entertainment list, and again when
    // nothing came of it. Any other source reported meanwhile ends this: AUX
    // itself, or one the driver chose. The last try is made from the home
    // screen, in case the open screen does not take the event.
    function selectAux(home) {
        var fw = global.framework;
        var app = fw && typeof fw.getAppInstance === 'function' ? fw.getAppInstance('system') : null;
        auxRetryTimer = null;
        if (auxFrom === null) {
            auxFrom = activeAudioSource;
        }
        if (activeAudioSource === 'AuxIn' || activeAudioSource !== auxFrom || startupSource() !== 'aux' ||
            !app || !auxAvailable(app)) {
            return;
        }
        if (startScreenShown()) {
            retryAux(home, SCREEN_WAIT_MS);
            return;
        }
        if (auxTriesLeft <= 0) {
            logStartupSource('AUX was selected, but ' + activeAudioSource + ' is still the source');
            return;
        }
        if (auxTriesLeft === 1 && !home) {
            fw.sendEventToMmui('common', 'Global.IntentHome');
            retryAux(true, AUX_HOME_MS);
            return;
        }
        auxTriesLeft--;
        fw.sendEventToMmui(app.uiaId || 'system', 'SelectAuxIn');
        retryAux(false, AUX_RETRY_MS);
    }

    function retryAux(home, delay) {
        auxRetryTimer = startupTimer(function () {
            try {
                selectAux(home);
            } catch (error) {
                logStartupSource(error);
            }
        }, delay);
    }

    // Runs once per start: the choice saved at boot decides. A choice made
    // later applies from the next start; any other choice than aux ends the wait.
    function tryStartupAux() {
        var fw = global.framework;
        var app;
        if (startupAuxDone || !startupSettingsKnown) {
            return;
        }
        if (startupSource() !== 'aux') {
            startupAuxDone = true;
            startupWoke = false;
            return;
        }
        if (startScreenShown()) {
            waitForScreen();
            return;
        }
        app = fw && typeof fw.getAppInstance === 'function' ? fw.getAppInstance('system') : null;
        if (!app || typeof fw.sendEventToMmui !== 'function' || !auxAvailable(app)) {
            return;
        }
        startupAuxDone = true;
        auxRetryTimer = clearStartupTimer(auxRetryTimer);
        auxTriesLeft = AUX_TRIES;
        auxFrom = activeAudioSource;
        if (startupWoke) {
            startupWoke = false;
            watchAuxReturn();
        }
        selectAux(false);
    }

    function noteAudioSource(source) {
        var before = activeAudioSource;
        if (typeof source !== 'string' || source === '') {
            return;
        }
        activeAudioSource = source;
        syncRadioMute();
        repeatRadioMute(true);
        if (source === 'AuxIn') {
            // It worked: a source chosen from now on is the driver's.
            auxRetryTimer = clearStartupTimer(auxRetryTimer);
        } else if (before === 'AuxIn' && source === auxReturn) {
            endAuxReturn();
            startupAuxDone = false;
        }
        tryStartupAux();
    }

    // Only mute_radio needs the source; it is read until it is known.
    function pollAudioSource() {
        var fw = global.framework;
        var known;
        if (activeAudioSource !== null || startupSource() !== 'mute_radio') {
            return;
        }
        known = getActiveAudioSource(fw && typeof fw.getAppInstance === 'function' ? fw.getAppInstance('system') : null);
        if (known) {
            noteAudioSource(known);
            return;
        }
        if (sourcePollTimer !== null || sourcePollLeft <= 0) {
            return;
        }
        sourcePollLeft--;
        sourcePollTimer = startupTimer(function () {
            sourcePollTimer = null;
            try {
                pollAudioSource();
            } catch (error) {
                logStartupSource(error);
            }
        }, SOURCE_POLL_MS);
    }

    function startupSettingsReady() {
        startupSettingsKnown = true;
        tryStartupAux();
        syncRadioMute();
        repeatRadioMute(false);
        pollAudioSource();
    }

    function logStartupSource(error) {
        if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
            global.MzdGuiResidents.log('mzd-tweaks', 'Audio source at startup check failed: ' + (error && error.message ? error.message : error));
        }
    }

    // appInit builds a new message table, so the entries themselves carry the mark.
    function hookStartupSourceInstance(app) {
        var table = app && app._messageTable;
        var origSource = table && table.StatusUpdateAudioSource;
        var origMenu = table && table.StatusMenu;
        var origCall = table && table.StatusPhoneCall;
        var wrapped, known;
        function reported(msg) {
            var audio = msg && msg.params && msg.params.payload ? msg.params.payload.statusAudio : null;
            // A source that ends is reported too; only the one that starts counts.
            return audio && audio.audioActive !== 'Off' ? audio.audioSource : null;
        }
        if (typeof origSource === 'function' && !origSource._mzdTweaksStartupSource) {
            wrapped = function (msg) {
                try {
                    noteAudioSource(reported(msg));
                } catch (error) {
                    logStartupSource(error);
                }
                return origSource.apply(this, arguments);
            };
            wrapped._mzdTweaksStartupSource = true;
            table.StatusUpdateAudioSource = wrapped;
        }
        if (typeof origMenu === 'function' && !origMenu._mzdTweaksStartupSource) {
            wrapped = function () {
                // The OEM handler first: it marks the source available in the list.
                var res = origMenu.apply(this, arguments);
                try {
                    tryStartupAux();
                } catch (error) {
                    logStartupSource(error);
                }
                return res;
            };
            wrapped._mzdTweaksStartupSource = true;
            table.StatusMenu = wrapped;
        }
        if (typeof origCall === 'function' && !origCall._mzdTweaksStartupSource) {
            wrapped = function () {
                // Sent when a call begins and when it ends. The service sends
                // no mute while the call is heard.
                var res = origCall.apply(this, arguments);
                try {
                    repeatRadioMute(true);
                } catch (error) {
                    logStartupSource(error);
                }
                return res;
            };
            wrapped._mzdTweaksStartupSource = true;
            table.StatusPhoneCall = wrapped;
        }
        if (!table) {
            return;
        }
        // Both may have been reported before the hooks were in place; the
        // Entertainment list keeps the now-playing icon and the availability.
        if (activeAudioSource === null) {
            known = getActiveAudioSource(app);
            if (known) {
                noteAudioSource(known);
            }
        }
        tryStartupAux();
        pollAudioSource();
    }

    function hookUsbReconnect() {
        if (!global.systemApp || !global.systemApp.prototype || typeof global.systemApp.prototype.appInit !== 'function') {
            return;
        }
        var proto = global.systemApp.prototype;
        if (!proto._mzdTweaksReconnectHooked) {
            proto._mzdTweaksReconnectHooked = true;
            var origAppInit = proto.appInit;
            proto.appInit = function () {
                var res = origAppInit.apply(this, arguments);
                hookReconnectInstance(this);
                hookStartupSourceInstance(this);
                return res;
            };
        }
        if (global.framework && typeof global.framework.getAppInstance === 'function') {
            hookReconnectInstance(global.framework.getAppInstance('system'));
            hookStartupSourceInstance(global.framework.getAppInstance('system'));
        }
    }

    // Expose global resort function
    global.mzdTweaksResortEntertainment = function () {
        var fw = (global.parent && global.parent.framework) || global.framework;
        var sysApp = fw && typeof fw.getAppInstance === 'function' ? fw.getAppInstance('system') : null;
        if (sysApp && typeof sysApp._buildEntertainmentDataList === 'function') {
            var dataList = sysApp._buildEntertainmentDataList();
            if (sysApp._currentContext && sysApp._currentContext.ctxtId === 'Entertainment' &&
                sysApp._currentContextTemplate && sysApp._currentContextTemplate.list2Ctrl &&
                dataList && dataList.items) {
                sysApp._currentContextTemplate.list2Ctrl.setDataList(dataList);
                sysApp._currentContextTemplate.list2Ctrl.updateItems(0, dataList.items.length - 1);
            }
            return dataList;
        }
    };

    function navNotificationEnabled() {
        return !global.mzdTweaks || global.mzdTweaks.nav_notification !== false;
    }

    function isNavStreetNotificationSbn(methodName, uiaId, sbnId, properties) {
        return methodName === 'showStateSbn' &&
            uiaId === 'emnavi' &&
            sbnId === 'emnaviTurnByTurnStateSbn' &&
            !(properties && (properties.hasManeuverIcon || properties.hasManeuverDistance));
    }

    function aaCpNotificationEnabled() {
        return !global.mzdTweaks || global.mzdTweaks.aa_cp_notification !== false;
    }

    function isAaCpNotificationSbn(methodName, uiaId, sbnId) {
        if (methodName !== 'startTimedSbn') { return false; }
        return (uiaId === 'androidauto' && sbnId === 'AndroidAutoConnected') ||
            (uiaId === 'carplay' && sbnId === 'CarPlay_ConnectionStatus_Sbn');
    }

    function bluetoothNotificationEnabled() {
        return !global.mzdTweaks || global.mzdTweaks.bluetooth_notification !== false;
    }

    function isBtNotificationSbn(methodName, uiaId, sbnId, properties) {
        if (uiaId === 'btpairing') {
            return sbnId === 'PhoneConnectionStatus' || sbnId === 'AudioConnectionStatus';
        }
        if (uiaId === 'contacts' && sbnId === 'ImportedContactsStatus') {
            if (methodName === 'startTimedSbn') {
                return !(properties && properties.text1Id === 'ImportFailureSbn');
            }
            return true;
        }
        return false;
    }

    function hookCommon() {
        var proto = (global.Common && global.Common.prototype && typeof global.Common.prototype.startTimedSbn === 'function')
            ? global.Common.prototype
            : (global.framework && global.framework.common && Object.getPrototypeOf(global.framework.common));

        function wrapSbnMethod(target, methodName, flagName) {
            var origMethod = target[methodName];
            if (typeof origMethod !== 'function') { return; }
            target[flagName] = true;
            target[methodName] = function (uiaId, sbnId, type, properties) {
                if (!navNotificationEnabled() && isNavStreetNotificationSbn(methodName, uiaId, sbnId, properties)) {
                    if (typeof this.endStateSbn === 'function') {
                        this.endStateSbn(uiaId, sbnId, type);
                    }
                    if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                        global.MzdGuiResidents.log('mzd-tweaks', 'Suppressed navigation street SBN (' + methodName + '): ' + uiaId + ' ' + sbnId);
                    }
                    return;
                }
                if (!aaCpNotificationEnabled() && isAaCpNotificationSbn(methodName, uiaId, sbnId)) {
                    if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                        global.MzdGuiResidents.log('mzd-tweaks', 'Suppressed AA/CP connection SBN (' + methodName + '): ' + uiaId + ' ' + sbnId);
                    }
                    return;
                }
                if (!bluetoothNotificationEnabled() && isBtNotificationSbn(methodName, uiaId, sbnId, properties)) {
                    if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                        global.MzdGuiResidents.log('mzd-tweaks', 'Suppressed Bluetooth notification SBN (' + methodName + '): ' + uiaId + ' ' + sbnId);
                    }
                    return;
                }
                return origMethod.apply(this, arguments);
            };
        }

        function wrapSbnMethods(target) {
            target._mzdTweaksBtHooked = true;
            wrapSbnMethod(target, 'startTimedSbn', '_mzdTweaksStartTimedSbnHooked');
            wrapSbnMethod(target, 'showStateSbn', '_mzdTweaksShowStateSbnHooked');
        }

        if (proto && !proto._mzdTweaksBtHooked &&
            (typeof proto.startTimedSbn === 'function' || typeof proto.showStateSbn === 'function')) {
            wrapSbnMethods(proto);
        }

        if (global.framework && global.framework.common) {
            var fwCommon = global.framework.common;
            var hasOwnStart = Object.prototype.hasOwnProperty.call(fwCommon, 'startTimedSbn') &&
                typeof fwCommon.startTimedSbn === 'function' &&
                !Object.prototype.hasOwnProperty.call(fwCommon, '_mzdTweaksStartTimedSbnHooked');
            var hasOwnShow = Object.prototype.hasOwnProperty.call(fwCommon, 'showStateSbn') &&
                typeof fwCommon.showStateSbn === 'function' &&
                !Object.prototype.hasOwnProperty.call(fwCommon, '_mzdTweaksShowStateSbnHooked');
            if (hasOwnStart || hasOwnShow) {
                fwCommon._mzdTweaksBtHooked = true;
                if (hasOwnStart) { wrapSbnMethod(fwCommon, 'startTimedSbn', '_mzdTweaksStartTimedSbnHooked'); }
                if (hasOwnShow) { wrapSbnMethod(fwCommon, 'showStateSbn', '_mzdTweaksShowStateSbnHooked'); }
            }
        }
    }

    function hookStatusbar() {
        var proto = global.StatusBarCtrl && global.StatusBarCtrl.prototype;
        if (!proto || proto._mzdTweaksDateHooked) { return; }
        if (typeof proto.updateClock !== 'function' && typeof proto._updateClock !== 'function') {
            // The boot poll calls this every 100 ms; report the missing method only once.
            if (!proto._mzdTweaksDateUnavailableLogged && global.MzdGuiResidents && global.MzdGuiResidents.log) {
                proto._mzdTweaksDateUnavailableLogged = true;
                global.MzdGuiResidents.log('mzd-tweaks', 'StatusBarCtrl has no updateClock method; date in status bar is unavailable');
            }
            return;
        }

        function wrapClockMethod(name) {
            var original = proto[name];
            if (typeof original !== 'function') { return; }
            proto[name] = function () {
                var result = original.apply(this, arguments);
                var timeArg = arguments.length ? arguments[0] : null;
                trackStatusbarControl(this);
                rememberClockTime(this, timeArg);
                try {
                    if (this.clock) {
                        rememberClockTime(this.clock, timeArg);
                        renderClock(this.clock, timeArg);
                    }
                } catch (error) {
                    if (this.clock) { restoreClock(this.clock); }
                    if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                        global.MzdGuiResidents.log('mzd-tweaks', 'Status bar date display failed: ' + (error && error.message ? error.message : error));
                    }
                }
                return result;
            };
        }

        proto._mzdTweaksDateHooked = true;
        wrapClockMethod('updateClock');
        wrapClockMethod('_updateClock');
    }

    function hookFramework() {
        if (global.framework && typeof global.framework.instantiateControl === 'function' && !global.framework._mzdTweaksInstantiateHooked) {
            global.framework._mzdTweaksInstantiateHooked = true;
            var origInstantiate = global.framework.instantiateControl;
            global.framework.instantiateControl = function (uia, parent, type, props) {
                if (type === 'List2Ctrl') {
                    hookList2();
                } else if (type === 'MainMenuCtrl') {
                    hookMainMenu();
                } else if (type === 'StatusBarCtrl') {
                    hookStatusbar();
                }
                var result = origInstantiate.apply(this, arguments);
                if (type === 'StatusBarCtrl') {
                    trackStatusbarControl(result);
                }
                return result;
            };
        }
    }

    function initHooks() {
        hookMainMenu();
        hookList2();
        hookSystemApp();
        hookHomeScreenAaCp();
        hookStatusbar();
        hookCommon();
        hookUsbReconnect();
        hookFramework();

        // MainMenuCtrl, List2Ctrl and StatusBarCtrl are hooked by the framework.instantiateControl
        // wrapper right before they are created (or above, when their class is already loaded), so
        // they are not waited for. Only the wrapper, systemApp and Common can still be missing when
        // the resident loads. When they are all hooked in the first pass no timer is started;
        // otherwise they are retried with a growing delay for a short time and a missing hook is logged.
        var scheduleTimeout = global.setTimeout || (typeof setTimeout !== 'undefined' ? setTimeout : null);
        var missingHooks = function () {
            var missing = [];
            if (!(global.framework && global.framework._mzdTweaksInstantiateHooked)) { missing.push('framework.instantiateControl'); }
            if (!(global.systemApp && global.systemApp.prototype && global.systemApp.prototype._mzdTweaksHooked)) { missing.push('systemApp'); }
            if (!((global.Common && global.Common.prototype && global.Common.prototype._mzdTweaksBtHooked) ||
                  (global.framework && global.framework.common && global.framework.common._mzdTweaksBtHooked))) { missing.push('Common'); }
            return missing;
        };
        var isHooked = function () { return missingHooks().length === 0; };
        if (scheduleTimeout && !isHooked()) {
            var maxWait = 15000;
            var attempt = 1;
            var waited = 0;
            // 100 ms, 200 ms, 300 ms ... up to 1 s between retries.
            var retryDelay = function (n) { return Math.min(100 * n, 1000); };
            var retryHooks = function () {
                var missing;
                waited += retryDelay(attempt);
                hookMainMenu();
                hookList2();
                hookSystemApp();
                hookHomeScreenAaCp();
                hookStatusbar();
                hookCommon();
                hookUsbReconnect();
                hookFramework();
                missing = missingHooks();
                if (missing.length === 0) { return; }
                attempt++;
                if (waited + retryDelay(attempt) > maxWait) {
                    if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                        global.MzdGuiResidents.log('mzd-tweaks', 'Hooks not ready after ' + Math.round(waited / 1000) + ' s: ' + missing.join(', '));
                    }
                    return;
                }
                scheduleTimeout(retryHooks, retryDelay(attempt));
            };
            scheduleTimeout(retryHooks, retryDelay(attempt));
        }
    }

    initHooks();

    global.MzdGuiResidents.register('mzd-tweaks', function (context) {
        if (!global.MzdSettingsHost) {
            // settings-host.js did not load. The runtime logs this and stops only this resident.
            throw new Error('Shared settings code is unavailable.');
        }
        // What each runtime hook reads, as strings, so applyGlobals can tell what a confirmation
        // really changed. The service confirms the full settings on every read and save.
        function menuOrderState() {
            var t = global.mzdTweaks || {}, o = t.main_menu_order || {}, parts = [t.main_menu_order_custom === true], i;
            for (i = 0; i < MAIN_MENU_ITEMS.length; i++) { parts.push(o[MAIN_MENU_ITEMS[i].key]); }
            return parts.join('|');
        }
        function audioOrderState() {
            var t = global.mzdTweaks || {}, o = t.audio_order || {}, parts = [t.audio_order_custom === true], name;
            for (name in AUDIO_ORDER_MAP) {
                if (Object.prototype.hasOwnProperty.call(AUDIO_ORDER_MAP, name)) { parts.push(o[AUDIO_ORDER_MAP[name]]); }
            }
            return parts.join('|');
        }

        function applyGlobals(settings) {
            var k, subKey, before;
            if (!global.mzdTweaks) { global.mzdTweaks = {}; }
            if (!global.mzdTweaks.audio_order) { global.mzdTweaks.audio_order = {}; }
            if (!global.mzdTweaks.main_menu_order) { global.mzdTweaks.main_menu_order = {}; }
            before = {
                menuOrder: menuOrderState(),
                audioOrder: audioOrderState()
            };
            for (k in settings) {
                if (Object.prototype.hasOwnProperty.call(settings, k)) {
                    if (k.indexOf('audio_order.') === 0) {
                        subKey = k.substring(12);
                        global.mzdTweaks.audio_order[subKey] = settings[k];
                    } else if (k === 'audio_order' && typeof settings[k] === 'object' && settings[k] !== null) {
                        for (subKey in settings[k]) {
                            if (Object.prototype.hasOwnProperty.call(settings[k], subKey)) {
                                global.mzdTweaks.audio_order[subKey] = settings[k][subKey];
                            }
                        }
                    } else if (k.indexOf('main_menu_order.') === 0) {
                        subKey = k.substring(16);
                        global.mzdTweaks.main_menu_order[subKey] = settings[k];
                    } else if (k === 'main_menu_order' && typeof settings[k] === 'object' && settings[k] !== null) {
                        for (subKey in settings[k]) {
                            if (Object.prototype.hasOwnProperty.call(settings[k], subKey)) {
                                global.mzdTweaks.main_menu_order[subKey] = settings[k][subKey];
                            }
                        }
                    } else {
                        global.mzdTweaks[k] = settings[k];
                    }
                }
            }
            backfillDefaults(global.mzdTweaks);
            if (lastAppliedThemeState !== themeState()) {
                applyTheme(global.mzdTweaks.theme);
            }
            if (before.menuOrder !== menuOrderState()) {
                applyMainMenuOrder(null);
            }
            if (lastRenderedDateMode !== statusbarDateMode()) {
                refreshStatusbarDisplays(context.log);
            }
            try {
                leaveOpenReconnect();
            } catch (ignoreReconnect) {}
            try {
                startupSettingsReady();
            } catch (ignoreStartupSource) {}
            if (before.audioOrder !== audioOrderState() && typeof global.mzdTweaksResortEntertainment === 'function') {
                try {
                    global.mzdTweaksResortEntertainment();
                } catch (error) {
                    context.log('Failed to resort entertainment list: ' + (error && error.message ? error.message : error));
                    context.notify('Failed to save settings. Please retry.', true);
                }
            }
        }

        radioMuteSend = function (mute, done) {
            context.service.request('radio-mute', { mute: mute, source: activeAudioSource }, function (error) {
                if (error) {
                    context.log('Radio mute request failed: ' + (error && error.message ? error.message : error));
                }
                done(!!error);
            });
        };
        // A source reported before the service runs would otherwise stay unknown to it.
        context.onServiceReady(syncRadioMute);
        syncRadioMute();
        repeatRadioMute(true);

        // Translations load after the resident starts; redraw the date once they are ready.
        context.loadLanguage(function () { refreshStatusbarDisplays(context.log); });

        global.MzdSettingsHost.create(context, {
            prefix: 'mzd-tweaks',
            syncOnStart: true,
            onRequest: function () {
                if (typeof context.view === 'function' && context.view()) {
                    ensureSettingsViewStylesheet();
                }
            },
            onConfirmed: applyGlobals
        });
    });
}(window));
