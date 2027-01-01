/*
 * mzd-emu only: emulates GUI module services, which run as Lua on the CMU.
 * tools/preview-menu.sh --emu puts this before the real boot hook. Keep each
 * module's operations and results in sync with its assets/service/entry.lua.
 */
(function () {
    'use strict';
    if (window.MzdGuiServices) { return; }
    var defaults = window.mzdPreviewServiceDefaults || {}, listeners = [];

    // Suppress Chrome passive event listener warnings in desktop browser emulator
    try {
        if (typeof EventTarget !== 'undefined' && EventTarget.prototype && EventTarget.prototype.addEventListener) {
            var origAddEventListener = EventTarget.prototype.addEventListener;
            EventTarget.prototype.addEventListener = function (type, listener, options) {
                if (type === 'touchstart' || type === 'touchmove') {
                    if (typeof options === 'boolean') {
                        options = { capture: options, passive: false };
                    } else if (typeof options === 'object' && options !== null && options.passive === undefined) {
                        options.passive = false;
                    } else if (options === undefined) {
                        options = { passive: false };
                    }
                }
                return origAddEventListener.call(this, type, listener, options);
            };
        }
    } catch (ignoreEvt) {}

    function copy(value) { return JSON.parse(JSON.stringify(value)); }
    function stored(key, fallback) {
        try { var text = window.localStorage.getItem(key); if (text) { return JSON.parse(text); } } catch (ignore) {}
        return copy(fallback);
    }

    // Android Auto: the libraries read libpatch.conf at boot. Saved settings
    // persist across page reloads, and an emulated reboot reloads the page.
    // Like entry.lua, a key's baseline is its value before its first write.
    function androidAuto() {
        var key = 'mzd-preview-android-auto', settings = stored(key, defaults['android-auto'] || {}), applied = {};
        var availableFlavors = Array.isArray(window.mzdPreviewAndroidAutoFlavors)
            ? window.mzdPreviewAndroidAutoFlavors.slice().sort()
            : ['google_maps', 'waze'];
        var CHANNELS_5GHZ = [36, 40, 44, 48, 149, 153, 157, 161, 165];
        function isValidChannel(iface, channel) {
            if (typeof channel !== 'number' || channel % 1 !== 0) { return false; }
            if (iface === 'wlan0') { return channel >= 1 && channel <= 13; }
            if (iface === 'wlan1') { return CHANNELS_5GHZ.indexOf(channel) !== -1; }
            return false;
        }
        function isValidFlavors(value) {
            var parts, seen, i, tok;
            if (typeof value !== 'string') { return false; }
            if (value === '') { return true; }
            parts = value.split(',');
            seen = {};
            for (i = 0; i < parts.length; i += 1) {
                tok = parts[i];
                if (!tok || availableFlavors.indexOf(tok) === -1 || seen[tok]) { return false; }
                seen[tok] = true;
            }
            return true;
        }
        if (typeof settings.resolution_dpi !== 'number') { settings.resolution_dpi = 141; }
        if (typeof settings.wireless !== 'boolean') { settings.wireless = false; }
        if (settings.aa_iface !== 'wlan0' && settings.aa_iface !== 'wlan1') { settings.aa_iface = 'wlan0'; }
        if (!isValidChannel(settings.aa_iface, settings.aa_channel)) {
            settings.aa_channel = settings.aa_iface === 'wlan0' ? 6 : 36;
        }
        if (typeof settings.aa_hub_override !== 'boolean') { settings.aa_hub_override = true; }
        if (typeof settings.force_street_name !== 'boolean') { settings.force_street_name = true; }
        if (typeof settings.roundabout_prepend_exit_number !== 'boolean') { settings.roundabout_prepend_exit_number = true; }
        if (typeof settings.compass_always_on !== 'boolean') { settings.compass_always_on = true; }
        if (typeof settings.aa_speed_limit !== 'boolean') { settings.aa_speed_limit = false; }
        if (typeof settings.aa_speed_limit_flavors !== 'string') { settings.aa_speed_limit_flavors = ''; }
        if (availableFlavors.length === 0) {
            settings.aa_speed_limit = false;
            settings.aa_speed_limit_flavors = '';
        }
        function remember(name) {
            if (!applied.hasOwnProperty(name)) { applied[name] = settings[name]; }
        }
        function result() {
            var name, rebootRequired = false;
            for (name in applied) { if (applied.hasOwnProperty(name) && settings[name] !== applied[name]) { rebootRequired = true; } }
            return {
                success: true,
                settings: copy(settings),
                limits: {
                    resolution_dpi: { min: 100, max: 240, step: 1 },
                    aa_speed_limit_flavors: availableFlavors.slice()
                },
                unavailable: {},
                rebootRequired: rebootRequired
            };
        }
        function valid(name, value, targetIface) {
            if (!settings.hasOwnProperty(name)) { return false; }
            if (name === 'resolution_dpi') { return typeof value === 'number' && value >= 100 && value <= 240; }
            if (name === 'hud_transport') { return value === 'svcnavi' || value === 'vbs'; }
            if (name === 'hud_maneuver_max_distance_m') { return typeof value === 'number' && value >= 0; }
            if (name === 'aa_iface') { return value === 'wlan0' || value === 'wlan1'; }
            if (name === 'aa_channel') { return isValidChannel(targetIface || settings.aa_iface, value); }
            if (name === 'aa_speed_limit_flavors') { return isValidFlavors(value); }
            return typeof value === 'boolean';
        }
        function save() { window.localStorage.setItem(key, JSON.stringify(settings)); }
        return function (operation, args) {
            var name, effIface, incoming;
            if (window.mzdPreviewFailSave && (operation === 'set' || operation === 'save')) {
                throw new Error('Simulated save failure');
            }
            if (window.mzdPreviewFailReboot && operation === 'reboot') {
                throw new Error('Simulated reboot failure');
            }
            if (operation === 'get') { return result(); }
            if (operation === 'set') {
                if (!valid(args.key, args.value)) { throw new Error('Invalid setting'); }
                remember(args.key);
                settings[args.key] = args.value;
                save();
                return result();
            }
            if (operation === 'save') {
                incoming = args.settings || {};
                effIface = incoming.aa_iface !== undefined ? incoming.aa_iface : settings.aa_iface;
                if (incoming.aa_iface !== undefined && !valid('aa_iface', incoming.aa_iface)) {
                    throw new Error('Invalid setting');
                }
                if (incoming.aa_channel !== undefined && !valid('aa_channel', incoming.aa_channel, effIface)) {
                    throw new Error('Invalid setting');
                }
                for (name in incoming) {
                    if (incoming.hasOwnProperty(name) && valid(name, incoming[name], effIface)) {
                        remember(name);
                        settings[name] = incoming[name];
                    }
                }
                save();
                return result();
            }
            if (operation === 'reboot') {
                if (!result().rebootRequired) { throw new Error('No saved changes to apply'); }
                window.setTimeout(function () { window.location.reload(); }, 1500);
                return { success: true };
            }
            throw new Error('Unknown operation: ' + operation);
        };
    }

    function wallpaperManager() {
        var key = 'mzd-preview-wallpaper-manager', palettes = [
            ['#09203f','#537895','#e8a65b','#183d58'],
            ['#16324f','#5b8c85','#f2d492','#2c5364'],
            ['#271b4a','#a64b79','#ffbd69','#45243b'],
            ['#0f2b1d','#2f6f4e','#a8e063','#183d2c'],
            ['#141e30','#355c7d','#c06c84','#1f2d46']
        ], names = [
            'Coastal dusk.png',
            'Mountain lake.png',
            'Desert evening.png',
            'Forest morning.png',
            'Alpine twilight.png'
        ];
        var sequence = 100, pending = {}, base = [], imported = [], removed = [], settings;
        function artwork(palette) {
            var canvas = document.createElement('canvas'), ctx, sky;
            canvas.width = 800; canvas.height = 480; ctx = canvas.getContext('2d');
            sky = ctx.createLinearGradient(0,0,0,480);
            sky.addColorStop(0,palette[0]); sky.addColorStop(0.65,palette[1]); sky.addColorStop(1,palette[2]);
            ctx.fillStyle = sky; ctx.fillRect(0,0,800,480);
            ctx.beginPath(); ctx.arc(620,130,54,0,Math.PI*2); ctx.fillStyle = palette[2]; ctx.fill();
            ctx.beginPath(); ctx.moveTo(0,330); ctx.lineTo(180,140); ctx.lineTo(360,330);
            ctx.lineTo(505,175); ctx.lineTo(800,365); ctx.lineTo(800,480); ctx.lineTo(0,480);
            ctx.closePath(); ctx.fillStyle = palette[3]; ctx.fill();
            ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0,390,800,90);
            return canvas.toDataURL('image/png');
        }
        function row(id,label,url) { return {id:id,label:label,url:url,bytes:url.length}; }
        function galleryRows() {
            var rows = [], all = base.concat(imported), i, j, hidden;
            for (i = 0; i < all.length; i += 1) {
                hidden = false;
                for (j = 0; j < removed.length; j += 1) { if (removed[j] === all[i].id) { hidden = true; break; } }
                if (!hidden) { rows.push(copy(all[i])); }
            }
            return rows;
        }
        function cleanSettings(value) {
            var rows = galleryRows(), ids = [], slides = [], i, j, selected = null, interval = value && value.interval;
            for (i = 0; i < rows.length; i += 1) { ids.push(rows[i].id); }
            if (value && typeof value.selected === 'string' && ids.indexOf(value.selected) >= 0) { selected = value.selected; }
            if (value && Array.isArray(value.slides)) {
                for (i = 0; i < value.slides.length; i += 1) {
                    if (ids.indexOf(value.slides[i]) >= 0 && slides.indexOf(value.slides[i]) < 0) { slides.push(value.slides[i]); }
                }
            }
            if ([5,10,30,60,120,300].indexOf(interval) < 0) { interval = 10; }
            var offscreen = !!(value && value.offscreen === true);
            return {version:1,selected:selected,enabled:!!(value && value.enabled && slides.length),interval:interval,slides:slides,offscreen:offscreen};
        }
        function persist() {
            try {
                window.localStorage.setItem(key,JSON.stringify({version:1,settings:settings,imported:imported,removed:removed}));
            } catch (error) { throw new Error('Wallpaper preview storage is unavailable: ' + String(error.message || error)); }
        }
        function result() { return {images:galleryRows(),settings:copy(settings)}; }
        function nextId() {
            sequence += 1;
            return 'img-' + ('00000000000000000000000000000000' + sequence.toString(16)).slice(-32);
        }
        var saved = stored(key,null), i;
        for (i = 0; i < palettes.length; i += 1) {
            base.push(row('img-' + ('0000000000000000000000000000000' + (i + 1).toString(16)).slice(-32),names[i],artwork(palettes[i])));
        }
        if (saved && saved.version === 1) {
            if (Array.isArray(saved.imported)) {
                imported = saved.imported.filter(function (item) {
                    return item && typeof item.id === 'string' && typeof item.label === 'string' &&
                        typeof item.url === 'string' && item.url.indexOf('data:image/png;base64,') === 0;
                }).map(function (item) { return row(item.id,item.label,item.url); });
            }
            if (Array.isArray(saved.removed)) { removed = saved.removed.filter(function (id) { return typeof id === 'string'; }); }
        }
        settings = cleanSettings(saved && saved.version === 1 ? saved.settings : null);
        function usbItems() {
            var items = [], extras = window.mzdPreviewWallpaperUsbItems, extra, i;
            for (i = 0; i < palettes.length; i += 1) {
                items.push({source:'sda1',name:'preview-' + names[i].toLowerCase().replace(/ /g,'-'),label:names[i],
                    bytes:base[i].bytes,url:base[i].url});
            }
            if (Array.isArray(extras)) {
                for (i = 0; i < extras.length; i += 1) {
                    extra = extras[i];
                    if (extra && typeof extra.name === 'string' && extra.name !== '' &&
                        typeof extra.url === 'string' && extra.url.indexOf('data:image/png;base64,') === 0) {
                        items.push({
                            source: (typeof extra.source === 'string' && extra.source !== '') ? extra.source : 'sda1',
                            name: extra.name,
                            label: (typeof extra.label === 'string' && extra.label !== '') ? extra.label : extra.name,
                            bytes: (typeof extra.bytes === 'number' && extra.bytes > 0) ? extra.bytes : extra.url.length,
                            url: extra.url
                        });
                    }
                }
            }
            return items;
        }
        return function (operation,args) {
            var items, selected, found, i;
            args = args || {};
            if (operation === 'gallery') { return result(); }
            if (operation === 'save') {
                settings = cleanSettings(args); persist(); return {settings:copy(settings)};
            }
            if (operation === 'usb') { items = usbItems(); return {status:'ready',items:items}; }
            if (operation === 'prepare') {
                items = usbItems(); selected = null;
                for (i = 0; i < items.length; i += 1) {
                    if (items[i].source === args.source && items[i].name === args.name) { selected = items[i]; }
                }
                if (!selected) { throw new Error('Preview USB image was not found.'); }
                sequence += 1;
                pending['preview-' + sequence] = selected;
                return {ticket:'preview-' + sequence,url:selected.url,width:800,height:480,bytes:selected.bytes};
            }
            if (operation === 'commit') {
                selected = pending[args.ticket];
                if (!selected) { throw new Error('Preview import has expired.'); }
                if (args.width !== 800 || args.height !== 480) { throw new Error('Required: 800 x 480 pixels.'); }
                delete pending[args.ticket];
                imported.push(row(nextId(),selected.label,selected.url));
                settings = cleanSettings(settings); persist(); return result();
            }
            if (operation === 'abort') {
                if (!pending[args.ticket]) { throw new Error('Preview import has expired.'); }
                delete pending[args.ticket]; return {aborted:true};
            }
            if (operation === 'delete') {
                items = galleryRows(); found = false;
                for (i = 0; i < items.length; i += 1) { if (items[i].id === args.id) { found = true; } }
                if (!found) { throw new Error('Preview gallery image was not found.'); }
                imported = imported.filter(function (item) { return item.id !== args.id; });
                if (base.some(function (item) { return item.id === args.id; })) { removed.push(args.id); }
                settings = cleanSettings(settings); persist(); return result();
            }
            throw new Error('Unknown operation: ' + operation);
        };
    }

    function mzdTweaks() {
        var key = 'mzd-preview-mzd-tweaks';
        var defaultAudioOrder = {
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
        var defaultMainMenuOrder = {
            main_menu_app: 0,
            main_menu_ent: 1,
            main_menu_com: 2,
            main_menu_nav: 3,
            main_menu_set: 4
        };
        var schemaDefaults = {
            main_menu_loop: false,
            main_menu_coins_layout: 'ellipse',
            main_menu_coins_size: 100,
            main_menu_icons: 'stock',
            icon_pack: 'stock',
            main_menu_coins_glow: true,
            main_menu_com_aa_cp: false,
            main_menu_nav_aa_cp: false,
            main_menu_ent_first_source: false,
            sharper_text: false,
            list_loop: false,
            list_beep: true,
            short_delay: false,
            statusbar_date: 'off',
            nav_notification: true,
            aa_cp_notification: true,
            bluetooth_notification: true,
            main_menu_order_custom: false,
            main_menu_order: defaultMainMenuOrder,
            usb_reconnect_notification: true,
            nav_sd_notification: true,
            audio_order_custom: false,
            fuel_ending_delay: 7,
            audio_order: defaultAudioOrder,
            theme: 'red'
        };
        function validDelay(value) {
            return typeof value === 'number' && Math.floor(value) === value && value >= 5 && value <= 30;
        }
        var initial = defaults['mzd-tweaks'] || schemaDefaults;
        var settings = stored(key, initial);
        var name;

        var validThemes = ['red', 'soul_red', 'blue', 'green', 'orange', 'purple', 'pink', 'silver', 'gold', 'cyan'];
        var validCoinsLayouts = ['ellipse', 'flat'];
        var validCoinsSizes = [100, 80, 60];
        function isValidTheme(v) { return typeof v === 'string' && validThemes.indexOf(v) >= 0; }
        function isValidCoinsLayout(v) { return typeof v === 'string' && validCoinsLayouts.indexOf(v) >= 0; }
        var validIconSets = ['stock', 'line', 'solid', 'tile', 'minimal'];
        function isValidIconSet(v) { return typeof v === 'string' && validIconSets.indexOf(v) >= 0; }
        var validIconPacks = ['stock', 'solid', 'light'];
        function isValidIconPack(v) { return typeof v === 'string' && validIconPacks.indexOf(v) >= 0; }
        function isValidCoinsSize(v) { return typeof v === 'number' && validCoinsSizes.indexOf(v) >= 0; }
        var validDateModes = ['off', 'weekday', 'month_text', 'month_numeric'];
        function isValidDateMode(v) { return typeof v === 'string' && validDateModes.indexOf(v) >= 0; }

        for (name in schemaDefaults) {
            if (Object.prototype.hasOwnProperty.call(schemaDefaults, name)) {
                if (name === 'audio_order' || name === 'main_menu_order') {
                    var defaultMap = (name === 'main_menu_order') ? defaultMainMenuOrder : defaultAudioOrder;
                    if (typeof settings[name] !== 'object' || settings[name] === null) {
                        settings[name] = copy(defaultMap);
                    } else {
                        for (var orderKey in defaultMap) {
                            if (settings[name][orderKey] === undefined) {
                                settings[name][orderKey] = defaultMap[orderKey];
                            }
                        }
                    }
                    for (var orderProp in settings[name]) {
                        settings[name + '.' + orderProp] = settings[name][orderProp];
                    }
                } else if (name === 'statusbar_date') {
                    if (settings[name] === true) { settings[name] = 'weekday'; }
                    if (!isValidDateMode(settings[name])) {
                        settings[name] = (initial && isValidDateMode(initial[name])) ? initial[name] : schemaDefaults[name];
                    }
                } else if (name === 'theme') {
                    if (!isValidTheme(settings[name])) {
                        settings[name] = (initial && isValidTheme(initial[name])) ? initial[name] : schemaDefaults[name];
                    }
                } else if (name === 'main_menu_coins_layout') {
                    if (!isValidCoinsLayout(settings[name])) {
                        settings[name] = (initial && isValidCoinsLayout(initial[name])) ? initial[name] : schemaDefaults[name];
                    }
                } else if (name === 'main_menu_icons') {
                    if (!isValidIconSet(settings[name])) {
                        settings[name] = (initial && isValidIconSet(initial[name])) ? initial[name] : schemaDefaults[name];
                    }
                } else if (name === 'icon_pack') {
                    if (!isValidIconPack(settings[name])) {
                        settings[name] = (initial && isValidIconPack(initial[name])) ? initial[name] : schemaDefaults[name];
                    }
                } else if (name === 'main_menu_coins_size') {
                    if (!isValidCoinsSize(settings[name])) {
                        settings[name] = (initial && isValidCoinsSize(initial[name])) ? initial[name] : schemaDefaults[name];
                    }
                } else if (name === 'fuel_ending_delay') {
                    if (!validDelay(settings[name])) {
                        settings[name] = (initial && validDelay(initial[name])) ? initial[name] : schemaDefaults[name];
                    }
                } else if (typeof settings[name] !== 'boolean') {
                    settings[name] = (initial && typeof initial[name] === 'boolean') ? initial[name] : schemaDefaults[name];
                }
            }
        }

        function applyGlobals() {
            if (!window.mzdTweaks) { window.mzdTweaks = {}; }
            if (!window.mzdTweaks.audio_order) { window.mzdTweaks.audio_order = {}; }
            if (!window.mzdTweaks.main_menu_order) { window.mzdTweaks.main_menu_order = {}; }
            for (var k in settings) {
                if (Object.prototype.hasOwnProperty.call(settings, k)) {
                    if ((k === 'audio_order' || k === 'main_menu_order') && typeof settings[k] === 'object' && settings[k] !== null) {
                        for (var sub in settings[k]) {
                            if (Object.prototype.hasOwnProperty.call(settings[k], sub)) {
                                window.mzdTweaks[k][sub] = settings[k][sub];
                            }
                        }
                    } else {
                        window.mzdTweaks[k] = settings[k];
                    }
                }
            }
            if (typeof window.mzdTweaksResortEntertainment === 'function') {
                try { window.mzdTweaksResortEntertainment(); } catch (ignore) {}
            }
            if (typeof window.mzdTweaksApplyMainMenuOrder === 'function') {
                try { window.mzdTweaksApplyMainMenuOrder(); } catch (ignore) {}
            }
        }

        function save() {
            try { window.localStorage.setItem(key, JSON.stringify(settings)); } catch (ignore) {}
        }

        applyGlobals();

        return function (operation, args) {
            args = args || {};
            if (operation === 'get') {
                applyGlobals();
                // The preview has no installed packages: always offer the Fuel ending row.
                return { settings: copy(settings), limits: { fuel_ending_delay: { min: 5, max: 30, step: 1 } } };
            }
            if (operation === 'set') {
                if (typeof args.key !== 'string') {
                    throw new Error('Invalid setting: ' + String(args.key));
                }
                if (args.key === 'audio_order' || args.key === 'main_menu_order') {
                    if (typeof args.value !== 'object' || args.value === null) {
                        throw new Error('Invalid setting value');
                    }
                    settings[args.key] = copy(args.value);
                    for (var orderKey in args.value) {
                        if (Object.prototype.hasOwnProperty.call(args.value, orderKey)) {
                            settings[args.key + '.' + orderKey] = args.value[orderKey];
                        }
                    }
                } else if (args.key === 'statusbar_date') {
                    if (!isValidDateMode(args.value)) {
                        throw new Error('Invalid setting value');
                    }
                    settings[args.key] = args.value;
                } else if (args.key === 'theme') {
                    if (!isValidTheme(args.value)) {
                        throw new Error('Invalid setting value');
                    }
                    settings[args.key] = args.value;
                } else if (args.key === 'main_menu_coins_layout') {
                    if (!isValidCoinsLayout(args.value)) {
                        throw new Error('Invalid setting value');
                    }
                    settings[args.key] = args.value;
                } else if (args.key === 'main_menu_icons') {
                    if (!isValidIconSet(args.value)) {
                        throw new Error('Invalid setting value');
                    }
                    settings[args.key] = args.value;
                } else if (args.key === 'icon_pack') {
                    if (!isValidIconPack(args.value)) {
                        throw new Error('Invalid setting value');
                    }
                    settings[args.key] = args.value;
                } else if (args.key === 'main_menu_coins_size') {
                    if (!isValidCoinsSize(args.value)) {
                        throw new Error('Invalid setting value');
                    }
                    settings[args.key] = args.value;
                } else if (args.key === 'fuel_ending_delay' && validDelay(args.value)) {
                    settings[args.key] = args.value;
                } else if (Object.prototype.hasOwnProperty.call(schemaDefaults, args.key) && typeof args.value === 'boolean') {
                    settings[args.key] = args.value;
                } else {
                    throw new Error('Invalid setting: ' + String(args.key));
                }
                save();
                applyGlobals();
                return { settings: copy(settings) };
            }
            throw new Error('Unknown operation: ' + operation);
        };
    }

    function audioSource() {
        var key = 'mzd-preview-audio-source', settings = stored(key, { startup_source: 'stock' });
        return function (operation, args) {
            if (operation === 'radio-mute') { return { muted: args.mute === true }; }
            if (operation === 'set') {
                if (args.key !== 'startup_source' || ['stock', 'aux', 'mute_radio'].indexOf(args.value) < 0) {
                    throw new Error('Invalid setting.');
                }
                settings.startup_source = args.value;
                window.localStorage.setItem(key, JSON.stringify(settings));
            } else if (operation !== 'get') {
                throw new Error('Unknown operation: ' + operation);
            }
            return { settings: copy(settings) };
        };
    }

    // Doors and ignition are switched with the buttons under the screen. The
    // backgrounds stand in for Android Auto and CarPlay, which mzd-emu does not have.
    function doorPopover() {
        var NAMES = ['front_left', 'front_right', 'rear_left', 'rear_right', 'trunk'];
        var BACKGROUNDS = ['', 'light map', 'dark map', 'white'];
        var state = { signal: true, acc: true, starts: 0, background: 0, doors: {} };
        var bar = null, screen = null;

        function map(dark) {
            var road = dark ? '#5b6b7d' : '#ffffff', svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480">' +
                '<rect width="800" height="480" fill="' + (dark ? '#1c2630' : '#e9e6dc') + '"/>' +
                '<path d="M0 350 Q200 250 330 330 T800 210 V480 H0Z" fill="' + (dark ? '#12303a' : '#a9d3e6') + '"/>' +
                '<rect x="500" y="20" width="220" height="140" fill="' + (dark ? '#1f3a2c' : '#c4e3b4') + '"/>' +
                '<g fill="none" stroke="' + road + '" stroke-width="14"><path d="M0 90 L800 170"/><path d="M160 0 L260 480"/><path d="M600 0 L470 480"/><path d="M0 260 L800 300"/></g>' +
                '<path d="M400 480 L400 250 L580 160 L600 0" fill="none" stroke="#2f7cf6" stroke-width="16"/></svg>';
            return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
        }
        function button(text, on, press) {
            var element = document.createElement('button');
            element.textContent = text;
            element.style.cssText = 'margin:0 6px 6px 0;padding:6px 10px;border:0;font:14px Arial,sans-serif;color:#fff;background:' + (on ? '#d6400f' : '#444');
            element.onclick = function () { press(); draw(); };
            bar.appendChild(element);
        }
        function door(name) {
            button(name.replace('_', ' '), state.doors[name], function () { state.doors[name] = !state.doors[name]; });
        }
        function draw() {
            var i, frame, name = BACKGROUNDS[state.background];
            if (!bar) {
                bar = document.createElement('div');
                bar.id = 'mzd-preview-doors';
                bar.style.cssText = 'position:absolute;left:0;top:490px;width:800px;z-index:2147483647;';
                // mzd-emu clips the body to the screen.
                document.documentElement.appendChild(bar);
                // Opera 12 gives the taps to the frame mzd-emu draws over the screen.
                if (/Presto/.test(navigator.userAgent)) {
                    frame = document.createElement('style');
                    frame.textContent = 'body::after { display: none !important; }';
                    document.head.appendChild(frame);
                }
                screen = document.createElement('div');
                screen.style.cssText = 'position:absolute;left:0;top:0;width:800px;height:480px;z-index:12000;';
                document.body.appendChild(screen);
            }
            bar.innerHTML = '';
            for (i = 0; i < NAMES.length; i += 1) { door(NAMES[i]); }
            button('ACC ' + (state.acc ? 'on' : 'off'), state.acc, function () {
                state.acc = !state.acc;
                if (state.acc) { state.starts += 1; }
            });
            button('signal ' + (state.signal ? 'on' : 'off'), state.signal, function () { state.signal = !state.signal; });
            button('background: ' + (name || 'none'), !!name, function () { state.background = (state.background + 1) % BACKGROUNDS.length; });
            screen.style.display = name ? 'block' : 'none';
            screen.style.background = name === 'white' ? '#fff' : (name ? map(name === 'dark map') : 'none');
        }
        return function (operation) {
            var doors = {}, i;
            if (operation !== 'get') { throw new Error('Unknown operation: ' + operation); }
            if (!bar) { draw(); }
            if (!state.signal) { return { known: false, reason: 'The door signal is not connected yet.', starts: state.starts }; }
            for (i = 0; i < NAMES.length; i += 1) { doors[NAMES[i]] = !!state.doors[NAMES[i]]; }
            return { known: true, doors: doors, starts: state.starts };
        };
    }

    var modules = {
        'android-auto': androidAuto(),
        'audio-source': audioSource(),
        'door-popover': doorPopover(),
        'mzd-tweaks': mzdTweaks()
    };
    window.MzdGuiServices = {
        request: function (module, operation, args, callback) {
            var delay = 150;
            if (module === 'android-auto' && (operation === 'set' || operation === 'save') &&
                ((args && (args.key === 'wireless' || args.key === 'aa_iface' || args.key === 'aa_channel')) ||
                 (args && args.settings && (args.settings.wireless !== undefined || args.settings.aa_iface !== undefined || args.settings.aa_channel !== undefined)))) {
                delay = 1500;
            }
            if (module === 'android-auto' && (operation === 'set' || operation === 'save') &&
                ((args && args.key === 'resolution_dpi') || (args && args.settings && args.settings.resolution_dpi !== undefined))) {
                delay = 2000;
            }
            if (module === 'mzd-tweaks' && operation === 'set' && args && (args.key === 'audio_order' || args.key === 'main_menu_order')) {
                delay = 1000;
            }
            window.setTimeout(function () {
                var value, service;
                if (module === 'wallpaper-manager' && !modules[module]) {
                    try { modules[module] = wallpaperManager(); }
                    catch (initError) { callback('Wallpaper preview unavailable: ' + String(initError.message || initError)); return; }
                }
                if (!modules[module]) { callback('Module service is unavailable.'); return; }
                service = modules[module];
                try { value = service(operation, args || {}); } catch (error) { callback(String(error.message || error)); return; }
                callback(null, value);
            }, delay);
        },
        onReady: function (fn) {
            listeners.push(fn);
            window.setTimeout(function () { if (listeners.indexOf(fn) >= 0) { fn(); } }, 50);
            return function () { var at = listeners.indexOf(fn); if (at >= 0) { listeners.splice(at, 1); } };
        },
        dispose: function () { listeners = []; }
    };
}());
