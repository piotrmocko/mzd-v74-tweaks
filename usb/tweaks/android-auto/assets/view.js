/*
 * Android Auto Settings view. The shared settings view renders the OEM list;
 * this file declares the rows and the Android Auto row types: the HUD
 * distance sub-page and the HUD transport.
 */
(function () {
    'use strict';
    var sdk = window.MzdGuiModule, View = window.MzdSettingsView, status = document.getElementById('status');
    if (!sdk) {
        if (status) { status.textContent = 'Open through Applications.'; }
        return;
    }
    if (!View) {
        // settings-view.js did not load: say so and let the driver go back.
        if (status) { status.textContent = sdk.t('menuError', 'The Mazda menu could not be opened. Please reopen the app.'); }
        sdk.ready();
        return;
    }
    var tr = sdk.t;
    var DISTANCES = [0, 500, 1000, 1500, 2000, 3000, 5000, 7500, 10000, 20000];
    var CHANNEL_GROUPS_24 = [
        {
            id: '24_std',
            hintKey: 'aa_channel_24_std_hint',
            hint: 'Standard; works everywhere (1, 6, 11 best)',
            channels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
        },
        {
            id: '24_ext',
            hintKey: 'aa_channel_24_ext_hint',
            hint: 'EU/Japan only; not allowed in US',
            channels: [12, 13, 14]
        }
    ];
    var CHANNEL_GROUPS_5 = [
        {
            id: '5_g1',
            hintKey: 'aa_channel_5_g1_hint',
            hint: 'Best compatibility; works everywhere',
            channels: [36, 40, 44, 48]
        },
        {
            id: '5_g2',
            hintKey: 'aa_channel_5_g2_hint',
            hint: 'Radar check; connection may pause',
            channels: [52, 56, 60, 64]
        },
        {
            id: '5_g3',
            hintKey: 'aa_channel_5_g3_hint',
            hint: 'Radar check; avoid near airports',
            channels: [100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144]
        },
        {
            id: '5_g4',
            hintKey: 'aa_channel_5_g4_hint',
            hint: 'No radar check; not legal everywhere',
            channels: [149, 153, 157, 161, 165]
        },
        {
            id: '5_g5',
            hintKey: 'aa_channel_5_g5_hint',
            hint: 'US only; not allowed in EU',
            channels: [169, 173, 177]
        }
    ];
    var IFACE_OPTIONS = [
        { value: 'wlan0', labelKey: 'aa_iface_wlan0', label: 'Built-in 2.4 GHz', shortKey: 'aa_iface_wlan0_short', shortLabel: 'Built-in' },
        { value: 'wlan1', labelKey: 'aa_iface_wlan1', label: 'External USB 5 GHz', shortKey: 'aa_iface_wlan1_short', shortLabel: 'USB' }
    ];
    var wirelessDraft = null;

    function isValidChannel(iface, channel) {
        var groups = iface === 'wlan0' ? CHANNEL_GROUPS_24 : (iface === 'wlan1' ? CHANNEL_GROUPS_5 : null);
        var i;
        if (!groups) { return false; }
        for (i = 0; i < groups.length; i += 1) {
            if (groups[i].channels.indexOf(channel) !== -1) {
                return true;
            }
        }
        return false;
    }

    function defaultChannel(iface) {
        return iface === 'wlan0' ? 6 : 36;
    }

    function normalizeChannel(iface, channel) {
        return isValidChannel(iface, channel) ? channel : defaultChannel(iface);
    }

    function ifaceShortLabel(iface) {
        var i;
        for (i = 0; i < IFACE_OPTIONS.length; i += 1) {
            if (IFACE_OPTIONS[i].value === iface) {
                return tr(IFACE_OPTIONS[i].shortKey, IFACE_OPTIONS[i].shortLabel);
            }
        }
        return tr('aa_iface_wlan1_short', 'USB');
    }

    function isWhudColorDetected() {
        try {
            var fw = (window.parent && window.parent.framework) || window.framework;
            if (fw && typeof fw.getAppInstance === 'function') {
                var vehApp = fw.getAppInstance('vehsettings');
                if (vehApp && typeof vehApp._HudType === 'string') {
                    return vehApp._HudType === 'WHUD_color';
                }
                return false;
            }
        } catch (ignore) {}
        return true;
    }

    function formatDistance(meters) {
        var m = Number(meters) || 0;
        if (!m) {
            return tr('always', 'Always');
        }
        if (m >= 1000) {
            return (m / 1000) + ' km';
        }
        return m + ' m';
    }

    function distance(api, key) {
        var state = api.state();
        return (state && typeof state[key] === 'number') ? state[key] : 0;
    }

    var TYPES = {
        section: {
            row: function () {
                return {
                    itemStyle: 'style01',
                    disabled: true,
                    background: 'lightGrey',
                    disabledStyleMod: 'white'
                };
            }
        },
        // HUD over SvcNavi (on) or VBS (off).
        transport: {
            row: function (def, api) {
                var state = api.state();
                return { itemStyle: 'styleOnOff', checked: !!(state && state[def.key] === 'svcnavi') };
            },
            activate: function (def, row, params, api) {
                api.save(def.key, row.checked ? 'vbs' : 'svcnavi');
            }
        },
        // Shows the current distance and opens a radio list of distances.
        distance: {
            row: function (def, api) {
                return { detail: formatDistance(distance(api, def.key)), caret: true };
            },
            activate: function (def, row, params, api) {
                var current = distance(api, def.key);
                api.openPage({
                    id: 'distance',
                    title: def.label,
                    index: Math.max(0, DISTANCES.indexOf(current)),
                    entries: function () {
                        var list = [], i;
                        for (i = 0; i < DISTANCES.length; i += 1) {
                            list.push(distanceOption(def.key, DISTANCES[i], distance(api, def.key)));
                        }
                        return list;
                    }
                });
            }
        },
        wireless: {
            row: function (def, api) {
                var state = api.state();
                var on = !!(state && state.wireless);
                return { detail: on ? tr('on', 'On') : tr('off', 'Off'), caret: true };
            },
            activate: function (def, row, params, api) {
                var st = api.state() || {};
                var iface = st.aa_iface === 'wlan0' ? 'wlan0' : 'wlan1';
                wirelessDraft = {
                    wireless: !!st.wireless,
                    aa_iface: iface,
                    aa_channel: normalizeChannel(iface, Number(st.aa_channel))
                };
                api.openPage({
                    id: 'wireless',
                    title: def.label,
                    index: 0,
                    onLeave: function (leaveApi) {
                        var cur = leaveApi.state() || {};
                        var curWireless = !!cur.wireless;
                        var curIface = cur.aa_iface === 'wlan0' ? 'wlan0' : 'wlan1';
                        var curChannel = Number(cur.aa_channel);
                        if (!wirelessDraft) { return; }
                        if (wirelessDraft.wireless !== curWireless ||
                                wirelessDraft.aa_iface !== curIface ||
                                wirelessDraft.aa_channel !== curChannel) {
                            cur.wireless = wirelessDraft.wireless;
                            cur.aa_iface = wirelessDraft.aa_iface;
                            cur.aa_channel = wirelessDraft.aa_channel;
                            leaveApi.request('save', {
                                key: 'wireless',
                                settings: {
                                    wireless: wirelessDraft.wireless,
                                    aa_iface: wirelessDraft.aa_iface,
                                    aa_channel: wirelessDraft.aa_channel
                                }
                            });
                        }
                        wirelessDraft = null;
                    },
                    entries: function () {
                        var draft = wirelessDraft || api.state() || {};
                        var disabled = !draft.wireless;
                        return [
                            {
                                id: 'wireless_enabled',
                                label: tr('aa_wireless', 'Android Auto Wireless'),
                                type: 'wireless_toggle'
                            },
                            {
                                id: 'aa_iface',
                                label: tr('aa_iface', 'Wi-Fi adapter'),
                                detail: ifaceShortLabel(draft.aa_iface),
                                caret: true,
                                disabled: disabled,
                                select: function () {
                                    var selectedIndex = draft.aa_iface === 'wlan0' ? 0 : 1;
                                    api.openPage({
                                        id: 'aa_iface',
                                        title: tr('aa_iface', 'Wi-Fi adapter'),
                                        index: selectedIndex,
                                        entries: function () {
                                            var list = [], i;
                                            for (i = 0; i < IFACE_OPTIONS.length; i += 1) {
                                                list.push(ifaceOption(IFACE_OPTIONS[i]));
                                            }
                                            return list;
                                        }
                                    });
                                }
                            },
                            {
                                id: 'aa_channel',
                                label: tr('aa_channel', 'Wi-Fi channel'),
                                detail: String(draft.aa_channel != null ? draft.aa_channel : defaultChannel(draft.aa_iface)),
                                caret: true,
                                disabled: disabled,
                                select: function () {
                                    api.openPage({
                                        id: 'aa_channel',
                                        title: tr('aa_channel', 'Wi-Fi channel'),
                                        entries: channelEntries
                                    });
                                }
                            }
                        ];
                    }
                });
            }
        },
        wireless_toggle: {
            row: function () {
                return { itemStyle: 'styleOnOff', checked: !!(wirelessDraft && wirelessDraft.wireless) };
            },
            activate: function (def, row, params, api) {
                if (!wirelessDraft) { return; }
                wirelessDraft.wireless = !row.checked;
                api.render();
            }
        }
    };

    function ifaceOption(opt) {
        return {
            id: 'iface-' + opt.value,
            label: tr(opt.labelKey, opt.label),
            checkable: true,
            radio: true,
            checked: wirelessDraft && wirelessDraft.aa_iface === opt.value,
            select: function (api) {
                if (wirelessDraft) {
                    wirelessDraft.aa_iface = opt.value;
                    wirelessDraft.aa_channel = normalizeChannel(opt.value, wirelessDraft.aa_channel);
                }
                api.back(false);
            }
        };
    }

    function channelOption(ch) {
        return {
            id: 'ch-' + ch,
            label: String(ch),
            checkable: true,
            radio: true,
            checked: wirelessDraft && wirelessDraft.aa_channel === ch,
            select: function (api) {
                if (wirelessDraft) {
                    wirelessDraft.aa_channel = ch;
                }
                api.back(false);
            }
        };
    }

    function channelEntries() {
        var list = [
            {
                id: 'aa_channel_regulations_hint',
                type: 'hint',
                label: tr('aa_channel_regulations_hint', 'Check local Wi-Fi laws before changing')
            }
        ];
        var groups = (wirelessDraft && wirelessDraft.aa_iface === 'wlan0') ? CHANNEL_GROUPS_24 : CHANNEL_GROUPS_5;
        var i, g, group;
        for (g = 0; g < groups.length; g += 1) {
            group = groups[g];
            list.push({
                id: 'aa_channel_hint_' + group.id,
                type: 'hint',
                label: tr(group.hintKey, group.hint)
            });
            for (i = 0; i < group.channels.length; i += 1) {
                list.push(channelOption(group.channels[i]));
            }
        }
        return list;
    }

    function distanceOption(key, meters, current) {
        return {
            id: 'dist-' + meters,
            label: formatDistance(meters),
            checkable: true,
            checked: current === meters,
            select: function (api) {
                api.back(true);
                if (distance(api, key) !== meters) {
                    api.save(key, meters);
                } else {
                    api.render();
                }
            }
        };
    }

    View.create(sdk, {
        prefix: 'aa',
        statusElement: status,
        types: TYPES,
        title: function (t) { return t('title', 'Android Auto Settings'); },
        entries: function (state, t) {
            var whudColor = isWhudColorDetected();
            return [
                {
                    type: 'reboot',
                    id: 'reboot',
                    label: t('reboot', 'Reboot to apply changes'),
                    question: t('rebootQuestion', 'Do you want to reboot MZD to apply Android Auto settings?')
                },
                {
                    id: 'section_display',
                    type: 'section',
                    label: t('section_display', 'Display')
                },
                {
                    key: 'resolution_dpi',
                    type: 'step',
                    label: t('resolution_dpi', 'Resolution DPI'),
                    defaultValue: 141,
                    min: 100,
                    max: 240,
                    increment: 1,
                    savingSpinner: true,
                    savingDisabled: true,
                    busyDisabled: true
                },
                {
                    key: 'touch',
                    type: 'bool',
                    label: t('touch', 'Touchscreen in Android Auto')
                },
                {
                    id: 'section_wireless',
                    type: 'section',
                    label: t('section_wireless', 'Wireless connection')
                },
                {
                    key: 'wireless',
                    type: 'wireless',
                    label: t('aa_wireless', 'Android Auto Wireless'),
                    savingSpinner: true,
                    savingDisabled: true,
                    busyDisabled: true
                },
                {
                    id: 'section_navigation',
                    type: 'section',
                    label: t('section_navigation', 'Navigation')
                },
                {
                    key: 'hud',
                    type: 'bool',
                    label: t('hud', 'Show navigation on HUD')
                },
                {
                    key: 'hud_transport',
                    type: 'transport',
                    label: t('hud_transport', 'Show speed limit with Nav SD')
                },
                {
                    key: 'force_street_name',
                    type: 'bool',
                    label: t('force_street_name', 'Show street name on HUD'),
                    disabled: !whudColor
                },
                {
                    key: 'hud_fold_latin',
                    type: 'bool',
                    label: t('hud_fold_latin', 'Fix accented HUD letters'),
                    disabled: !whudColor
                },
                {
                    key: 'use_protocol_v1_6',
                    type: 'bool',
                    label: t('use_protocol_v1_6', 'Detailed HUD turns & lanes')
                },
                {
                    key: 'roundabout_prepend_exit_number',
                    type: 'bool',
                    label: t('roundabout_prepend_exit_number', 'Show roundabout exit number')
                },
                {
                    key: 'hud_maneuver_max_distance_m',
                    type: 'distance',
                    label: t('hud_maneuver_max_distance_m', 'Show HUD turns within')
                },
                {
                    key: 'compass_always_on',
                    type: 'bool',
                    label: t('compass_always_on', 'Cluster compass always on')
                },
                {
                    id: 'section_bluetooth_pairing',
                    type: 'section',
                    label: t('section_bluetooth_pairing', 'Bluetooth pairing')
                },
                {
                    key: 'bt_pairing_bypass_all_devices',
                    type: 'bool',
                    label: t('bt_pairing_bypass_all_devices', 'Allow unknown wireless adapters')
                },
                {
                    key: 'bt_pairing_show_device_notification',
                    type: 'bool',
                    label: t('bt_pairing_show_device_notification', 'Show wireless adapter name')
                },
                {
                    id: 'section_audio',
                    type: 'section',
                    label: t('section_audio', 'Audio')
                },
                {
                    key: 'mute_pauses_phone',
                    type: 'bool',
                    label: t('mute_pauses_phone', 'Pause media when muted')
                },
                {
                    key: 'unmute_starts_playback',
                    type: 'bool',
                    label: t('unmute_starts_playback', 'Force play on unmute')
                },
                {
                    key: 'block_headunit_media_play',
                    type: 'bool',
                    label: t('block_headunit_media_play', 'Prevent car media auto-play')
                },
                {
                    key: 'aa_audio_low_latency',
                    type: 'bool',
                    label: t('aa_audio_low_latency', 'Fix cut-off navigation voice')
                }
            ];
        }
    });
}());
