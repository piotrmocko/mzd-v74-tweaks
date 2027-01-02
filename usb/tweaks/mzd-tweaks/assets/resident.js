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

    // Vertical layout: the knob is tilted along the list, and across it to Android Auto / CarPlay
    // in the status bar. The factory menu is horizontal, so each tilt is passed on as the factory
    // one with the same effect. The button hands focus back to the menu only on 'down'.
    var VERTICAL_MENU_TILT = {
        upStart: 'leftStart',
        up: 'left',
        downStart: 'rightStart',
        down: 'right',
        leftStart: 'upStart',
        left: 'up',
        rightStart: 'upStart',
        right: 'up'
    };
    var VERTICAL_BUTTON_TILT = { leftStart: 'down', rightStart: 'down' };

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
        main_menu_icons: 'stock',
        icon_pack: 'stock',
        main_menu_coins_glow: true,
        main_menu_com_aa_cp: false,
        main_menu_nav_aa_cp: false,
        main_menu_ent_first_source: false,
        main_menu_set_opens: 'settings',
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
        soul_red: true,
        blue: true,
        green: true,
        orange: true,
        purple: true,
        pink: true,
        silver: true,
        gold: true,
        cyan: true
    };
    var THEME_CLASSES = ['mzd-theme-soul_red', 'mzd-theme-blue', 'mzd-theme-green', 'mzd-theme-orange', 'mzd-theme-purple', 'mzd-theme-pink', 'mzd-theme-silver', 'mzd-theme-gold', 'mzd-theme-cyan'];
    var GLOW_CLASSES = ['mzd-coins-glow', 'mzd-no-coins-glow'];
    var LAYOUT_CLASSES = ['mzd-layout-flat', 'mzd-layout-vertical'];
    var SIZE_CLASSES = ['mzd-coins-80', 'mzd-coins-60'];
    var STATUS_BAR_HEIGHT = 64;
    var VERTICAL_LABEL_ZOOM = 1.25; // scale of the selected name in mzd-tweaks.css
    var ICON_SETS = ['line', 'solid', 'tile', 'minimal'];
    var ICON_SET_CLASSES = ['mzd-icons', 'mzd-icons-line', 'mzd-icons-solid', 'mzd-icons-tile', 'mzd-icons-minimal'];
    var ICON_GLYPHS = ['app', 'ent', 'com', 'nav', 'set'];
    // The Settings icon can show the gauge instead of the gear.
    var COIN_GLYPHS = ICON_GLYPHS.concat(['veh']);
    var ICON_SET_BASE = '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/';
    var ICON_PACKS = { solid: 'fill', light: 'line' };
    var ICON_PACK_STATUS_IMAGES = [
        'batt-00', 'batt-01', 'batt-02', 'batt-03', 'batt-04', 'batt-05',
        'signal-00', 'signal-01', 'signal-02', 'signal-03', 'signal-04', 'signal-05',
        'bluetooth', 'bluetooth-off'
    ];
    // The icon styles show these with the original package; the factory has no gauge icon.
    var STOCK_GLYPH_URLS = [
        '/jci/gui/common/images/icons/IcnSbnApps.png',
        '/jci/gui/common/images/icons/IcnSbnEnt.png',
        '/jci/gui/common/images/icons/IcnSbnComm.png',
        '/jci/gui/common/images/icons/IcnSbnMap.png',
        '/jci/gui/common/images/icons/IcnSbnSettings.png',
        ICON_SET_BASE + 'images/icon-sets/stock-veh.png'
    ];
    var ICON_PACK_CLASSES = ['mzd-icon-pack', 'mzd-icon-pack-solid', 'mzd-icon-pack-light', 'mzd-icon-pack-stock'];
    var iconSetImageCache = {};
    var SHARPER_TEXT_CLASS = 'mzd-sharper-text';
    var SHARPER_TEXT_CSS_ID = 'mzd-tweaks-sharper-text-css';
    var lastAppliedThemeState = null;
    var lastIconPack = null;
    var themeDomListenerAttached = false;
    var settingsLoaded = false; // The saved settings, or the defaults when they cannot be read.

    function themeState() {
        var t = global.mzdTweaks || {};
        return [t.theme, t.main_menu_coins_glow, t.main_menu_coins_size, t.main_menu_coins_layout, t.main_menu_icons, t.icon_pack, t.sharper_text === true].join('|');
    }
    var COIN_BASE_IMAGE_URLS = [
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeApps_Focus_base.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeAudio_Focus_base.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeCom_Focus_base.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeNav_Focus_base.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeSet_Focus_base.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeVeh_Focus_base.png'
    ];
    // Sharpened factory coins that are not selected; always used, in every theme.
    var SHARP_COINS_CLASS = 'mzd-sharp-coins';
    var SHARP_COIN_IMAGE_URLS = [
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeApps.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeAudio.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeCom.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeNav.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeSet.png'
    ];
    var VEHICLE_COIN_CLASS = 'mzd-coin-vehicle';
    var VEHICLE_COIN_IMAGE_URLS = [
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeVeh.png',
        '/data_persist/mzd-tweaks/gui/modules/mzd-tweaks/assets/images/coins/HomeVeh_Focus_base.png'
    ];
    var DRIVEDASH_ID = 'drivedash';
    var COIN_OPENING_CLASS = 'mzd-coin-opening';
    var COIN_OPENING_TIMEOUT = 3000;
    var lastSettingsCoinTarget = null;
    var coinOpening = null;
    var coinBaseImageCache = null;
    var coinBaseImagesReady = false;
    var glowImageCache = {};

    var FACTORY_GLOW_THEMES = { red: true, soul_red: true };

    function preloadGlowImage(themeName) {
        if (typeof global.Image !== 'function' || !themeName || FACTORY_GLOW_THEMES[themeName] || glowImageCache[themeName]) {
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

    function activeIconSet() {
        var value = global.mzdTweaks && global.mzdTweaks.main_menu_icons;
        return ICON_SETS.indexOf(value) !== -1 ? value : null;
    }

    // The selected modern package, or null for the original one.
    function activeIconPack() {
        var value = global.mzdTweaks && global.mzdTweaks.icon_pack;
        return (typeof value === 'string' && Object.prototype.hasOwnProperty.call(ICON_PACKS, value)) ? value : null;
    }

    // done runs once, when every image has loaded or failed; not for images requested earlier.
    // Its argument tells whether an image failed.
    function preloadIconImages(key, urls, done) {
        var i, img, remaining = urls.length, failed = false;
        if (iconSetImageCache[key] || typeof global.Image !== 'function') { return; }
        iconSetImageCache[key] = [];
        function settled() {
            this.onload = this.onerror = null;
            remaining -= 1;
            if (remaining === 0 && done) { done(failed); }
        }
        function settledWithError() {
            failed = true;
            settled.call(this);
        }
        for (i = 0; i < urls.length; i++) {
            img = new global.Image();
            iconSetImageCache[key].push(img);
            img.onload = settled;
            img.onerror = settledWithError;
            img.src = urls[i];
        }
    }

    // The factory coins stay until all sharpened ones can be drawn, so that no coin is ever empty.
    // The modern icon styles never show them, and until the saved settings are known the style is
    // not known either.
    function preloadSharpCoins() {
        if (!settingsLoaded || activeIconSet()) { return; }
        preloadIconImages('sharp-coins', SHARP_COIN_IMAGE_URLS, function (failed) {
            var body = global.document && global.document.body;
            if (failed || !body) { return; }
            setBodyClass(body, body.className ? (body.className + ' ' + SHARP_COINS_CLASS) : SHARP_COINS_CLASS);
        });
    }

    function preloadIconPack(iconPack) {
        preloadIconImages('pack-' + iconPack, iconPackImageUrls(iconPack), function () {
            if (activeIconPack() === iconPack) { repaintStatusBarIcons(); }
        });
    }

    // The CMU can keep the old status bar icons on screen after their style changes, until the
    // bar is drawn again (for example by opening a subpage). Taking each icon out of the layout
    // and back in one step makes it draw the icon again.
    function repaintStatusBarIcons() {
        var doc = global.document, names = ['StatusBarCtrlHomeBtn', 'StatusBarCtrlDomainIcon', 'StatusBarCtrlIcon'];
        var i, j, elements, style, display;
        if (!doc || typeof doc.getElementsByClassName !== 'function') { return; }
        for (i = 0; i < names.length; i++) {
            elements = doc.getElementsByClassName(names[i]);
            for (j = 0; j < elements.length; j++) {
                style = elements[j].style;
                display = style.display;
                if (display !== 'none') {
                    style.display = 'none';
                    void elements[j].offsetWidth; // Applies the change before it is undone.
                    style.display = display;
                }
            }
        }
    }

    function iconSetImageUrls(iconSet, iconPack, themeName) {
        var folder = ICON_SET_BASE + 'images/icon-sets/', urls = [], base, i;
        if (iconSet !== 'minimal') {
            urls.push(folder + 'coin-' + iconSet + '.png');
            urls.push(folder + 'coin-' + iconSet + '-' + (themeName === 'soul_red' ? 'red' : themeName) + '.png');
        }
        if (!iconPack) { return urls.concat(STOCK_GLYPH_URLS); }
        base = folder + ICON_PACKS[iconPack] + '-';
        for (i = 0; i < COIN_GLYPHS.length; i++) {
            urls.push(base + COIN_GLYPHS[i] + '.png');
            if (iconSet === 'minimal') {
                urls.push(base + COIN_GLYPHS[i] + '-dim.png');
            }
        }
        return urls;
    }

    function iconPackImageUrls(iconPack) {
        var base = ICON_SET_BASE + 'images/icon-pack/', urls = [], i;
        for (i = 0; i < ICON_GLYPHS.length; i++) {
            urls.push(base + ICON_PACKS[iconPack] + '-' + ICON_GLYPHS[i] + '.png');
        }
        urls.push(base + ICON_PACKS[iconPack] + '-home.png');
        for (i = 0; i < ICON_PACK_STATUS_IMAGES.length; i++) {
            urls.push(base + ICON_PACK_STATUS_IMAGES[i] + '.png');
        }
        return urls;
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
        var commonLinkId, commonLink, colorLinkId, colorLink, glowEnabled, iconSet, iconLink, iconPack, packLink, sharperLink;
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
        for (i = ICON_SET_CLASSES.length - 1; i >= 0; i--) {
            cls = cls.replace(new RegExp('\\b' + ICON_SET_CLASSES[i] + '\\b', 'g'), '');
        }
        for (i = ICON_PACK_CLASSES.length - 1; i >= 0; i--) {
            cls = cls.replace(new RegExp('\\b' + ICON_PACK_CLASSES[i] + '\\b', 'g'), '');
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

        preloadSharpCoins();
        glowEnabled = !global.mzdTweaks || global.mzdTweaks.main_menu_coins_glow !== false;
        cls = cls ? (cls + ' ' + (glowEnabled ? 'mzd-coins-glow' : 'mzd-no-coins-glow')) : (glowEnabled ? 'mzd-coins-glow' : 'mzd-no-coins-glow');
        if (glowEnabled) {
            preloadGlowImage(themeName);
        }

        if (global.mzdTweaks && global.mzdTweaks.main_menu_coins_layout === 'flat') {
            cls += ' mzd-layout-flat';
        } else if (verticalLayout()) {
            cls += ' mzd-layout-vertical';
        }

        // The vertical layout has one size; the saved size is for the other layouts.
        if (!verticalLayout() && global.mzdTweaks && global.mzdTweaks.main_menu_coins_size === 80) {
            cls += ' mzd-coins-80';
        } else if (!verticalLayout() && global.mzdTweaks && global.mzdTweaks.main_menu_coins_size === 60) {
            cls += ' mzd-coins-60';
        }

        iconPack = activeIconPack();
        iconSet = activeIconSet();
        iconLink = typeof doc.getElementById === 'function' ? doc.getElementById('mzd-tweaks-icon-sets-css') : null;
        if (iconSet) {
            cls += ' mzd-icons mzd-icons-' + iconSet;
            loadStylesheet('mzd-tweaks-icon-sets-css', ICON_SET_BASE + 'css/icon-sets.css');
            preloadIconImages(['set', iconSet, iconPack || 'stock', themeName].join('-'), iconSetImageUrls(iconSet, iconPack, themeName));
        } else if (iconLink && iconLink.parentNode) {
            iconLink.parentNode.removeChild(iconLink);
        }

        packLink = typeof doc.getElementById === 'function' ? doc.getElementById('mzd-tweaks-icon-pack-css') : null;
        if (iconPack) {
            cls += ' mzd-icon-pack mzd-icon-pack-' + iconPack;
            if (!packLink) {
                packLink = loadStylesheet('mzd-tweaks-icon-pack-css', ICON_SET_BASE + 'css/icon-pack.css');
                if (packLink) { packLink.onload = repaintStatusBarIcons; }
            }
            preloadIconPack(iconPack);
        } else {
            // The styles need both classes; without icon-pack.css the status bar stays original.
            if (iconSet) { cls += ' mzd-icon-pack mzd-icon-pack-stock'; }
            if (packLink && packLink.parentNode) { packLink.parentNode.removeChild(packLink); }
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

        if (setBodyClass(body, withOrderClass(cls))) {
            var liveCtrl = findLiveMainMenuCtrl();
            if (liveCtrl) {
                var focusState = captureMainMenuFocusState(liveCtrl);
                syncCoinLabels(liveCtrl);
                recomputeMainMenuHitAreas(liveCtrl);
                restoreMainMenuFocusState(liveCtrl, focusState);
            }
        }
        if (lastIconPack !== iconPack) {
            lastIconPack = iconPack;
            repaintStatusBarIcons();
        }
        lastAppliedThemeState = themeState();
        refreshSettingsCoin();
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
                settingsLoaded = true;
                backfillDefaults(global.mzdTweaks);
                applyTheme(global.mzdTweaks.theme);
                applyMainMenuOrder(null);
                refreshStatusbarDisplays(null);
                try {
                    leaveOpenReconnect();
                } catch (ignoreReconnect) {}
            };
            bootScript.onerror = function (event) {
                if (event && event.preventDefault) { event.preventDefault(); }
                settingsLoaded = true;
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
        if (!reorderDom) {
            syncCoinLabels(ctrl);
            return;
        }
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
        syncCoinLabels(ctrl);
        recomputeMainMenuHitAreas(ctrl);
    }

    function verticalLayout() {
        return !!global.mzdTweaks && global.mzdTweaks.main_menu_coins_layout === 'vertical';
    }

    // The factory menu shows only the name of the selected icon. The vertical layout shows all of
    // them, each in an element right after its icon, so that the CSS can enlarge the selected one.
    function syncCoinLabels(ctrl) {
        var loc = global.framework && global.framework.localize, i, coin, label, name, cls;
        if (!verticalLayout() || !ctrl || !ctrl._coins || !ctrl.divElt) { return; }
        for (i = 0; i < ctrl._coins.length; i++) {
            coin = ctrl._coins[i];
            if (!coin || !coin.div) { continue; }
            label = coin._mzdTweaksLabel;
            if (!label) {
                label = coin._mzdTweaksLabel = global.document.createElement('div');
            }
            cls = 'mzd-coin-label mzd-coin-label-' + (i + 1);
            if (label.className !== cls) { label.className = cls; }
            name = (coin.key === 'Set' && settingsCoinName(settingsCoinTarget(systemAppInstance()))) ||
                (loc && typeof loc.getLocStr === 'function' ? loc.getLocStr(ctrl.uiaId, coin.nameId) : '');
            if (name && coin._mzdTweaksLabelText !== name) {
                coin._mzdTweaksLabelText = name;
                label.innerHTML = name;
            }
            if (coin.div.nextSibling !== label) {
                ctrl.divElt.insertBefore(label, coin.div.nextSibling);
            }
        }
    }

    // In the vertical layout the icon and its name are one row to touch. The factory circles are
    // larger than a row, so they would overlap. Measured on touch, when the CSS is in place;
    // null while it is not.
    function verticalHitIndex(ctrl, x, y) {
        var coins = ctrl._coins, first = coins[0].div, last = coins[coins.length - 1].div, i, div, label, center, half;
        half = (last.offsetTop - first.offsetTop) / (coins.length - 1) / 2;
        if (!(half > 0)) { return null; }
        for (i = 0; i < coins.length; i++) {
            div = coins[i].div;
            label = coins[i]._mzdTweaksLabel;
            center = div.offsetTop + div.offsetHeight / 2 + STATUS_BAR_HEIGHT;
            if (y >= center - half && y < center + half && x >= div.offsetLeft &&
                x <= (label ? label.offsetLeft + label.offsetWidth * VERTICAL_LABEL_ZOOM : div.offsetLeft + div.offsetWidth)) {
                return i;
            }
        }
        return -1;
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

    // The custom order class places the icons on the arc; the vertical layout has its own places.
    function withOrderClass(className) {
        var cls = (className || '').replace(/\bmzd-main-menu-custom\b/g, '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
        if (global.mzdTweaks && global.mzdTweaks.main_menu_order_custom && !verticalLayout()) {
            cls = cls ? (cls + ' mzd-main-menu-custom') : 'mzd-main-menu-custom';
        }
        return cls;
    }

    function applyMainMenuOrder(ctrl) {
        var doc = global.document, body, targetCtrl, focusState, orderKey;
        if (!doc) { return; }
        body = doc.body;
        if (body) { setBodyClass(body, withOrderClass(body.className)); }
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
        var proto, origCreateStructure, origSetHighlight, origHitTest, origOffsetFocus, firstInstall = false;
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

            origSetHighlight = proto._setHighlight;
            if (typeof origSetHighlight === 'function') {
                proto._setHighlight = function (index) {
                    var res = origSetHighlight.apply(this, arguments);
                    var coin = this._coins && this._coins[index];
                    if (coin && coin.key === 'Set' && settingsCoinTarget(systemAppInstance())) {
                        showSettingsCoinName(this);
                    }
                    // Also covers a menu built before the settings loaded, and a changed language.
                    syncCoinLabels(this);
                    return res;
                };
            }

            origHitTest = proto._hitTestEvent;
            if (typeof origHitTest === 'function') {
                proto._hitTestEvent = function (evt) {
                    var index = verticalLayout() && this._coins && evt ? verticalHitIndex(this, evt.pageX, evt.pageY) : null;
                    return index === null ? origHitTest.apply(this, arguments) : index;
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
        var projection, target;
        // A second press while the screen is opening must not start over: BACK would then open it again.
        if (icon === 'set' && coinOpening) { return true; }
        // Any other choice replaces a screen that the Settings icon is still opening.
        endCoinOpening();
        if (icon === 'set') {
            target = settingsCoinTarget(sysApp);
            return target ? openFromSettingsCoin(sysApp, target) : false;
        }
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
                    global.MzdGuiResidents.log('mzd-tweaks', 'Home screen icon handler failed: ' + (error && error.message ? error.message : error));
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
                            global.MzdGuiResidents.log('mzd-tweaks', 'Home screen icon handler failed: ' + (error && error.message ? error.message : error));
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

    // The Settings icon can open Fuel Economy (vehicle) or DriveDash instead of Settings, which
    // then becomes the last row of Applications. The coin keeps its factory key, classes and
    // place; a body class changes its images.
    function logCoin(message) {
        if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
            global.MzdGuiResidents.log('mzd-tweaks', message);
        }
    }

    function systemAppInstance() {
        return global.framework && typeof global.framework.getAppInstance === 'function' ? global.framework.getAppInstance('system') : null;
    }

    // Fuel Economy is in the menu and can be opened. The car reports both after startup.
    function fuelEconomyAvailable(sysApp) {
        var items = sysApp && sysApp._masterApplicationDataList && sysApp._masterApplicationDataList.items, i;
        for (i = 0; items && i < items.length; i++) {
            if (items[i] && items[i].appData && items[i].appData.appName === 'ecoenergy') {
                return items[i].appData.isVisible === true && items[i].disabled === false;
            }
        }
        return false;
    }

    function driveDashInstalled() {
        var modules = global.mzdGuiRegistry && global.mzdGuiRegistry.modules, i;
        for (i = 0; modules && i < modules.length; i++) {
            if (modules[i] && modules[i].id === DRIVEDASH_ID) { return true; }
        }
        return false;
    }

    // What the Settings icon opens now: 'vehicle', 'drivedash', or null for the factory Settings,
    // also while the chosen screen is not available. The saved choice stays.
    function settingsCoinTarget(sysApp) {
        var value = global.mzdTweaks && global.mzdTweaks.main_menu_set_opens;
        if (value === 'vehicle' && fuelEconomyAvailable(sysApp)) { return value; }
        if (value === 'drivedash' && driveDashInstalled()) { return value; }
        return null;
    }

    function settingsCoinName(target) {
        if (target === 'drivedash') { return 'DriveDash'; }
        if (target === 'vehicle') {
            return global.MzdGuiI18n && typeof global.MzdGuiI18n.text === 'function' ?
                global.MzdGuiI18n.text('mzd-tweaks', 'set_opens_short_vehicle', 'Vehicle') : 'Vehicle';
        }
        return null;
    }

    // The settings view shows this name in the icons order; null means the factory name.
    global.mzdTweaksSettingsCoinName = function () {
        return settingsCoinName(settingsCoinTarget(systemAppInstance()));
    };

    // The settings view explains with this why the icon still opens Settings.
    global.mzdTweaksFuelEconomyAvailable = function () {
        return fuelEconomyAvailable(systemAppInstance());
    };

    function showSettingsCoinName(ctrl) {
        var name = settingsCoinName(settingsCoinTarget(systemAppInstance()));
        if (!ctrl || !ctrl._iconNameDiv) { return; }
        if (name === null && global.framework && global.framework.localize) {
            name = global.framework.localize.getLocStr(ctrl.uiaId, 'Settings');
        }
        if (name) { ctrl._iconNameDiv.innerHTML = name; }
    }

    // Changes the name on screen only while the Settings icon is the highlighted one.
    function updateSettingsCoinName() {
        var ctrl = findLiveMainMenuCtrl(), coins = ctrl && ctrl._coins, i;
        syncCoinLabels(ctrl);
        for (i = 0; coins && i < coins.length; i++) {
            if (coins[i] && coins[i].key === 'Set' && coins[i].div && typeof coins[i].div.className === 'string' &&
                coins[i].div.className.indexOf('MainMenuCtrlCoinFocus') !== -1) {
                showSettingsCoinName(ctrl);
            }
        }
    }

    // Adds or removes the Settings row when Applications is open, also under an open tweak.
    function refreshApplicationsList(sysApp) {
        var list = sysApp && sysApp._currentContext && sysApp._currentContext.ctxtId === 'Applications' &&
            sysApp._currentContextTemplate && sysApp._currentContextTemplate.list2Ctrl;
        var dataList, position;
        if (!list || typeof sysApp._buildApplicationsDataList !== 'function') { return; }
        position = typeof list.getContextCapture === 'function' ? list.getContextCapture() : null;
        dataList = sysApp._buildApplicationsDataList();
        list.setDataList(dataList);
        list.updateItems(0, dataList.items.length - 1);
        if (position && position.focussedItem < dataList.items.length && typeof list.restoreContext === 'function') {
            list.restoreContext(position);
        }
    }

    // Makes the icon, its name and the Applications row follow the setting and what is available.
    function refreshSettingsCoin() {
        var body = global.document && global.document.body, sysApp = systemAppInstance();
        var target = settingsCoinTarget(sysApp), cls;
        if (!body) { return; }
        cls = (body.className || '').replace(/(^|\s)mzd-coin-vehicle(?=\s|$)/g, '$1').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
        if (target) {
            preloadIconImages('coin-vehicle', VEHICLE_COIN_IMAGE_URLS);
            cls = cls ? (cls + ' ' + VEHICLE_COIN_CLASS) : VEHICLE_COIN_CLASS;
        }
        setBodyClass(body, cls);
        if (target === lastSettingsCoinTarget) { return; }
        lastSettingsCoinTarget = target;
        updateSettingsCoinName();
        try {
            refreshApplicationsList(sysApp);
        } catch (error) {
            logCoin('Applications list refresh failed: ' + (error && error.message ? error.message : error));
        }
    }

    function showCoinTemplate(template) {
        var el = template && template.divElt;
        if (el && typeof el.className === 'string') {
            el.className = el.className.replace(/(^|\s)mzd-coin-opening(?=\s|$)/g, '$1').replace(/\s+$/, '');
        }
    }

    function endCoinOpening() {
        var opening = coinOpening;
        if (!opening) { return; }
        coinOpening = null;
        global.clearTimeout(opening.timer);
        showCoinTemplate(opening.template);
    }

    // MMUI opens Fuel Economy only from Applications, and DriveDash is shown over Applications, so
    // that menu opens first, with its list hidden. BACK from either screen returns to it. The list
    // is shown again if the screen does not open in time.
    function openFromSettingsCoin(sysApp, target) {
        if (!global.framework || typeof global.framework.sendEventToMmui !== 'function') { return false; }
        coinOpening = { target: target, template: null, sent: false, timer: null };
        waitForCoinOpening();
        global.framework.sendEventToMmui((sysApp && sysApp.uiaId) || 'system', 'SelectApplications');
        return true;
    }

    function waitForCoinOpening() {
        var opening = coinOpening;
        global.clearTimeout(opening.timer);
        opening.timer = global.setTimeout(function () {
            if (coinOpening !== opening) { return; }
            logCoin('The Settings icon did not open ' + opening.target + ' in time');
            endCoinOpening();
        }, COIN_OPENING_TIMEOUT);
    }

    // The Applications screen is built and MMUI is in it, but it is not on screen yet.
    function coinTemplateReady(app) {
        var opening = coinOpening, template = app._currentContextTemplate;
        if (!opening) { return; }
        if (opening.sent || !app._currentContext || app._currentContext.ctxtId !== 'Applications' ||
            !template || !template.divElt || settingsCoinTarget(app) !== opening.target) {
            endCoinOpening();
            return;
        }
        opening.template = template;
        template.divElt.className = (template.divElt.className || '') + ' ' + COIN_OPENING_CLASS;
        if (opening.target === 'vehicle') {
            opening.sent = true;
            waitForCoinOpening();
            global.framework.sendEventToMmui(app.uiaId || 'system', 'SelectEcoEnergy');
        }
    }

    // The runtime opens a tweak only over a finished Applications screen, and hides the list itself.
    function coinTemplateDisplayed(app) {
        var opening = coinOpening;
        if (!opening || opening.target !== 'drivedash' || !opening.template || opening.template !== app._currentContextTemplate) { return; }
        try {
            global.framework.sendEventToMmui('system', 'MzdGui.Open.module.' + DRIVEDASH_ID);
        } finally {
            endCoinOpening();
        }
    }

    function hookSettingsCoinInstance(app) {
        function after(method, run) {
            var orig = app[method];
            if (typeof orig !== 'function') { return; }
            app[method] = function () {
                var res = orig.apply(this, arguments);
                try {
                    run.apply(null, arguments);
                } catch (error) {
                    logCoin('Settings icon handler failed: ' + (error && error.message ? error.message : error));
                    endCoinOpening();
                }
                return res;
            };
        }
        if (!app || app._mzdTweaksCoinWrapped) { return; }
        app._mzdTweaksCoinWrapped = true;
        after('handleDataMessage', function (msg) {
            // The car changes whether Fuel Economy is in the menu and can be opened.
            if (msg && (msg.msgId === 'StatusMenu' || msg.msgId === 'StatusMenuVisible')) { refreshSettingsCoin(); }
        });
        after('templateReadyToDisplay', function () { coinTemplateReady(app); });
        after('templateDisplayed', function () { coinTemplateDisplayed(app); });
        after('templateNoLongerDisplayed', function (template) {
            if (coinOpening && coinOpening.sent && coinOpening.template === template) { endCoinOpening(); }
        });
        refreshSettingsCoin();
    }

    function hookSettingsCoin() {
        var proto = global.systemApp && global.systemApp.prototype, origBuild, origAppInit;
        if (proto && !proto._mzdTweaksCoinHooked) {
            proto._mzdTweaksCoinHooked = true;
            origBuild = proto._buildApplicationsDataList;
            if (typeof origBuild === 'function') {
                proto._buildApplicationsDataList = function () {
                    var dataList = origBuild.apply(this, arguments);
                    if (dataList && dataList.items && this._currentContext && this._currentContext.ctxtId === 'Applications' &&
                        settingsCoinTarget(this)) {
                        dataList.items.push({
                            appData: { appName: 'mzd-tweaks-settings', isVisible: true, audioSourceId: 'None', mmuiEvent: 'SelectSettings' },
                            text1Id: 'Settings', disabled: false, itemStyle: 'style01', hasCaret: false
                        });
                        dataList.itemCount = dataList.items.length;
                    }
                    return dataList;
                };
            }
            origAppInit = proto.appInit;
            if (typeof origAppInit === 'function') {
                proto.appInit = function () {
                    var res = origAppInit.apply(this, arguments);
                    hookSettingsCoinInstance(this);
                    return res;
                };
            }
        }
        hookSettingsCoinInstance(systemAppInstance());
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
            return origHandleContext.apply(this, arguments);
        };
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
                return res;
            };
        }
        if (global.framework && typeof global.framework.getAppInstance === 'function') {
            hookReconnectInstance(global.framework.getAppInstance('system'));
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

    function navSdNotificationEnabled() {
        return !global.mzdTweaks || global.mzdTweaks.nav_sd_notification !== false;
    }

    function isNavSdNotificationSbn(methodName, uiaId, sbnId, properties) {
        return methodName === 'startTimedSbn' &&
            uiaId === 'emnavi' &&
            sbnId === 'emnaviSDCardSbn' &&
            !!(properties && properties.text1Id === 'SDCradInserted');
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

    // Common routes the events to the menu or to the status bar button, so it is the one place that
    // knows which of them has the focus. Every other screen and layout gets the factory events.
    function verticalMenuEvent(common, eventId) {
        var button, tilt;
        if (!verticalLayout() || !common._cachedTemplate || !common._cachedTemplate.mainMenuControl) { return eventId; }
        button = common.statusBar && common.statusBar.remoteUiBtn;
        tilt = button && button.hasFocus ? VERTICAL_BUTTON_TILT : VERTICAL_MENU_TILT;
        return Object.prototype.hasOwnProperty.call(tilt, eventId) ? tilt[eventId] : eventId;
    }

    function wrapControllerEvents(target) {
        var original = target.handleControllerEvent;
        if (typeof original !== 'function') { return; }
        target.handleControllerEvent = function (eventId, firstEvent) {
            return original.call(this, verticalMenuEvent(this, eventId), firstEvent);
        };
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
                if (!navSdNotificationEnabled() && isNavSdNotificationSbn(methodName, uiaId, sbnId, properties)) {
                    if (global.MzdGuiResidents && global.MzdGuiResidents.log) {
                        global.MzdGuiResidents.log('mzd-tweaks', 'Suppressed SD card SBN (' + methodName + '): ' + uiaId + ' ' + sbnId);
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
            wrapControllerEvents(proto);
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
        hookSettingsCoin();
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
                hookSettingsCoin();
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
            settingsLoaded = true;
            if (lastAppliedThemeState !== themeState()) {
                applyTheme(global.mzdTweaks.theme);
            }
            preloadSharpCoins();
            refreshSettingsCoin();
            if (before.menuOrder !== menuOrderState()) {
                applyMainMenuOrder(null);
            }
            if (lastRenderedDateMode !== statusbarDateMode()) {
                refreshStatusbarDisplays(context.log);
            }
            try {
                leaveOpenReconnect();
            } catch (ignoreReconnect) {}
            if (before.audioOrder !== audioOrderState() && typeof global.mzdTweaksResortEntertainment === 'function') {
                try {
                    global.mzdTweaksResortEntertainment();
                } catch (error) {
                    context.log('Failed to resort entertainment list: ' + (error && error.message ? error.message : error));
                    context.notify('Failed to save settings. Please retry.', true);
                }
            }
        }

        // Translations load after the resident starts; redraw the date and the name of the
        // Settings icon once they are ready.
        context.loadLanguage(function () {
            refreshStatusbarDisplays(context.log);
            updateSettingsCoinName();
        });

        global.MzdSettingsHost.create(context, {
            prefix: 'mzd-tweaks',
            syncOnStart: true,
            onRequest: function () {
                if (typeof context.view === 'function' && context.view()) {
                    ensureSettingsViewStylesheet();
                }
            },
            onConfirmed: function (settings) {
                var pack;
                applyGlobals(settings);
                if (typeof context.view === 'function' && context.view()) {
                    // Ready before one is selected, so the status bar icons change without a gap.
                    for (pack in ICON_PACKS) {
                        if (Object.prototype.hasOwnProperty.call(ICON_PACKS, pack)) { preloadIconPack(pack); }
                    }
                }
            }
        });
    });
}(window));
