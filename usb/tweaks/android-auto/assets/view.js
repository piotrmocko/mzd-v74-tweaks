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
        }
    };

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
