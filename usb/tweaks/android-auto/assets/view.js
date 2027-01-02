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
            channels: [12, 13]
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
            id: '5_g4',
            hintKey: 'aa_channel_5_g4_hint',
            hint: 'No radar check; not legal everywhere',
            channels: [149, 153, 157, 161, 165]
        }
    ];
    var IFACE_OPTIONS = [
        { value: 'wlan0', labelKey: 'aa_iface_wlan0', label: 'MZD built-in 2.4 GHz', text2Key: 'aa_iface_wlan0_hint', text2: 'Turn off MZD Wi-Fi and CPW. Turn on BT in one phone only', shortKey: 'aa_iface_wlan0_short', shortLabel: 'Built-in' },
        { value: 'wlan1', labelKey: 'aa_iface_wlan1', label: 'External USB 5 GHz', text2Key: 'aa_iface_wlan1_hint', text2: 'TP-Link Archer T2U requires RTL8811AU driver', shortKey: 'aa_iface_wlan1_short', shortLabel: 'USB' }
    ];
    var wirelessDraft = null;

    function getAvailableFlavors(api) {
        var lim = api && typeof api.limits === 'function' ? api.limits() : null;
        var raw = lim && lim.aa_speed_limit_flavors;
        var out = [], seen = {}, i;
        if (Object.prototype.toString.call(raw) === '[object Array]') {
            for (i = 0; i < raw.length; i += 1) {
                if (typeof raw[i] === 'string' && raw[i] !== '' && !seen[raw[i]]) {
                    seen[raw[i]] = true;
                    out.push(raw[i]);
                }
            }
        }
        return out;
    }

    function formatFlavorName(folder) {
        var parts = String(folder || '').split('_'), i, word, out = [];
        for (i = 0; i < parts.length; i += 1) {
            word = parts[i];
            if (word) {
                out.push(word.charAt(0).toUpperCase() + word.slice(1));
            }
        }
        return out.join(' ');
    }

    function resolveFlavorOrder(savedValue, available) {
        var availSet = {}, matched = [], seen = {}, remaining = [], i, parts, tok;
        for (i = 0; i < available.length; i += 1) {
            availSet[available[i]] = true;
        }
        if (typeof savedValue === 'string' && savedValue !== '') {
            parts = savedValue.split(',');
            for (i = 0; i < parts.length; i += 1) {
                tok = parts[i].replace(/^\s+|\s+$/g, '');
                if (tok && availSet[tok] && !seen[tok]) {
                    seen[tok] = true;
                    matched.push(tok);
                }
            }
        }
        if (matched.length === 0) {
            return { custom: false, order: available.slice() };
        }
        for (i = 0; i < available.length; i += 1) {
            if (!seen[available[i]]) {
                remaining.push(available[i]);
            }
        }
        return { custom: true, order: matched.concat(remaining) };
    }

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
        return tr('aa_iface_wlan0_short', 'Built-in');
    }

    function getHudDetection() {
        try {
            var fw = (window.parent && window.parent.framework) || window.framework;
            if (fw && typeof fw.getAppInstance === 'function') {
                var vehApp = fw.getAppInstance('vehsettings');
                var hudType = vehApp && typeof vehApp._HudType === 'string' ? vehApp._HudType : '';
                var hudInstalled = (vehApp && typeof vehApp._HUDInstalledStatus === 'boolean')
                    ? vehApp._HUDInstalledStatus
                    : (hudType === 'WHUD_color' || hudType === 'CHUD_color' || hudType === 'CHUD_mono');
                return {
                    hudInstalled: hudInstalled,
                    colorHud: hudInstalled && (hudType === 'WHUD_color' || hudType === 'CHUD_color'),
                    whudColor: hudInstalled && hudType === 'WHUD_color'
                };
            }
        } catch (ignore) {}
        return { hudInstalled: true, colorHud: true, whudColor: true };
    }

    function isMzdWifiNotOff() {
        try {
            var fw = (window.parent && window.parent.framework) || window.framework;
            if (!fw) { return false; }
            if (typeof fw.getAppInstance === 'function') {
                var netApp = fw.getAppInstance('netmgmt');
                if (netApp && typeof netApp._wifiMode === 'number' && netApp._wifiMode !== 0) {
                    return true;
                }
            }
            var icon = fw.common && fw.common.statusBar && fw.common.statusBar._iconDivs && fw.common.statusBar._iconDivs.WifiSignal;
            if (icon && icon._display === 'inline-block') {
                return true;
            }
        } catch (ignore) {}
        return false;
    }

    function hasMultiplePairedBtDevices() {
        try {
            var fw = (window.parent && window.parent.framework) || window.framework;
            if (fw && typeof fw.getAppInstance === 'function') {
                var btApp = fw.getAppInstance('btpairing');
                var cached = btApp && btApp._cachedBTStatusAndList;
                var list = cached && cached.listItem;
                if (list && typeof list.length === 'number') {
                    var count = 0, i;
                    for (i = 0; i < list.length; i += 1) {
                        if (list[i] && typeof list[i].itemLabel === 'string' && list[i].itemLabel !== '') {
                            count += 1;
                            if (count > 1) { return true; }
                        }
                    }
                }
            }
        } catch (ignore) {}
        return false;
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

    var TYPES = {
        // Warning row that opens a stock MZD settings screen (def.screen). The resident opens it.
        mzd_settings: {
            row: function () {
                return {
                    image1: 'common/images/icons/IcnListCarHealthAmber_Med.png',
                    background: 'grey',
                    caret: true
                };
            },
            activate: function (def, row, params, api) {
                api.request('open-mzd-settings', { screen: def.screen });
            }
        },
        forget_devices: {
            row: function () { return { itemStyle: 'style04', caret: true }; },
            activate: function (def, row, params, api) {
                api.confirm({ title: def.label, text: def.question, smallText: true }, function () {
                    api.request('forget-devices', def.results);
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
                var iface = st.aa_iface === 'wlan1' ? 'wlan1' : 'wlan0';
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
                        var curIface = cur.aa_iface === 'wlan1' ? 'wlan1' : 'wlan0';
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
                            },
                            {
                                id: 'aa_wireless_info',
                                label: tr('aa_wireless_info', 'Read more about AA Wireless'),
                                image1: 'common/images/icons/IcnUmpInfo_En.png',
                                caret: true,
                                select: function () {
                                    api.confirm({
                                        title: tr('aa_wireless_info_title', 'How to connect AA Wireless?'),
                                        text: tr(
                                            'aa_wireless_info_body',
                                            'Pair again all phones with Mazda Bluetooth. Keep Bluetooth on in only one nearby phone.\nTurn off MZD Wi-Fi and CPW to use built-in 2.4 GHz AAW and unplug any wireless dongle.\nTo use external 5 GHz Wi-Fi, install RTL8811AU driver and plug TP-Link Archer T2U into USB.'
                                        ),
                                        smallText: true,
                                        buttons: [{ value: 'ok', labelId: 'common.Ok', label: tr('ok', 'OK') }]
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
        },
        flavors_toggle: {
            row: function () {
                return { itemStyle: 'styleOnOff', checked: flavorsOrderCtrl.isCustom() };
            },
            activate: function (def, row, params, api) {
                flavorsOrderCtrl.toggleCustom(api);
            }
        }
    };

    function createFlavorsOrderPage() {
        var currentOrder = null;
        var savedOrder = null;
        var savedCustom = false;
        var isCustom = false;
        var pendingOrderSave = null;
        var activeReorderId = null;

        function hasOrderChanged() {
            if (isCustom !== savedCustom) {
                return true;
            }
            if (!isCustom) {
                return false;
            }
            if (!currentOrder || !savedOrder || currentOrder.length !== savedOrder.length) {
                return false;
            }
            for (var i = 0; i < currentOrder.length; i += 1) {
                if (currentOrder[i] !== savedOrder[i]) {
                    return true;
                }
            }
            return false;
        }

        function initCurrentOrder(state, api) {
            var available = getAvailableFlavors(api);
            var resolved = resolveFlavorOrder(state && state.aa_speed_limit_flavors, available);
            currentOrder = resolved.order.slice();
            savedOrder = resolved.order.slice();
            savedCustom = resolved.custom;
            isCustom = resolved.custom;
        }

        var page = {
            id: 'aa_speed_limit_flavors',
            index: 0,
            title: function (t) { return t('aa_speed_limit_flavors', 'Sign reader profiles'); },
            entries: function (api) {
                var state = api.state() || {};
                var t = api.t;
                if (!currentOrder) {
                    initCurrentOrder(state, api);
                }
                if (!isCustom) {
                    activeReorderId = null;
                }

                var rows = [
                    {
                        id: 'flavors_custom_enabled',
                        type: 'flavors_toggle',
                        label: t('enable_custom_order', 'Enable custom order')
                    },
                    {
                        id: 'flavors_reorder_hint',
                        type: 'hint',
                        label: t('custom_order_hint', 'Press knob and rotate to change order')
                    }
                ];

                function makeSelect(itemId) {
                    return function (a) {
                        if (!isCustom) { return; }
                        if (activeReorderId === itemId) {
                            activeReorderId = null;
                        } else {
                            activeReorderId = itemId;
                        }
                        a.render();
                    };
                }

                var displayOrder = isCustom ? currentOrder : getAvailableFlavors(api);
                for (var j = 0; j < displayOrder.length; j += 1) {
                    var itemId = displayOrder[j];
                    rows.push({
                        id: 'flavor-' + itemId,
                        label: formatFlavorName(itemId),
                        checkable: true,
                        checked: (activeReorderId === itemId),
                        disabled: !isCustom,
                        select: makeSelect(itemId)
                    });
                }

                return rows;
            },
            onLeave: function (api) {
                activeReorderId = null;
                if (!currentOrder) { return; }
                if (hasOrderChanged()) {
                    var nextVal = isCustom ? currentOrder.join(',') : '';
                    pendingOrderSave = {
                        custom: isCustom,
                        order: currentOrder.slice()
                    };
                    api.save('aa_speed_limit_flavors', nextVal);
                }
            },
            onInput: function (action, phase, api) {
                if (!isCustom) {
                    activeReorderId = null;
                    return false;
                }
                if (activeReorderId && currentOrder) {
                    var idx = -1;
                    for (var k = 0; k < currentOrder.length; k += 1) {
                        if (currentOrder[k] === activeReorderId) {
                            idx = k;
                            break;
                        }
                    }
                    if (idx < 0) {
                        activeReorderId = null;
                        return false;
                    }
                    var isDown = (action === 'rotateRight' || action === 'down');
                    var isUp = (action === 'rotateLeft' || action === 'up');
                    if (isDown || isUp) {
                        if (phase === 'step' || phase === 'press') {
                            var newIdx = idx;
                            if (isDown) {
                                if (idx < currentOrder.length - 1) {
                                    newIdx = idx + 1;
                                }
                            } else if (isUp) {
                                if (idx > 0) {
                                    newIdx = idx - 1;
                                }
                            }
                            if (newIdx !== idx) {
                                var moved = currentOrder.splice(idx, 1)[0];
                                currentOrder.splice(newIdx, 0, moved);
                                api.render(2 + newIdx);
                            }
                        }
                        return true;
                    }
                    if (action === 'back') {
                        if (phase === 'step' || phase === 'release') {
                            activeReorderId = null;
                            api.render();
                        }
                        return true;
                    }
                    return false;
                }
                return false;
            }
        };

        return {
            page: page,
            isCustom: function () { return isCustom; },
            toggleCustom: function (api) {
                isCustom = !isCustom;
                if (!isCustom) {
                    activeReorderId = null;
                }
                api.render();
            },
            reset: function () {
                currentOrder = null;
                savedOrder = null;
                savedCustom = false;
                isCustom = false;
                activeReorderId = null;
            },
            onState: function (state, data, api) {
                if (pendingOrderSave && data) {
                    var isPending = data.pending && data.pending.indexOf('aa_speed_limit_flavors') >= 0;
                    if (!data.saving && !isPending) {
                        if (!data.error) {
                            savedCustom = pendingOrderSave.custom;
                            savedOrder = pendingOrderSave.order;
                        }
                        pendingOrderSave = null;
                    }
                } else if (data && data.state && currentOrder && !activeReorderId) {
                    var resolved = resolveFlavorOrder(data.state.aa_speed_limit_flavors, getAvailableFlavors(api));
                    savedCustom = resolved.custom;
                    savedOrder = resolved.order.slice();
                }
            }
        };
    }

    var flavorsOrderCtrl = createFlavorsOrderPage();

    function ifaceOption(opt) {
        var checked = !!(wirelessDraft && wirelessDraft.aa_iface === opt.value);
        var entry = {
            id: 'iface-' + opt.value,
            label: tr(opt.labelKey, opt.label),
            select: function (api) {
                if (wirelessDraft) {
                    wirelessDraft.aa_iface = opt.value;
                    wirelessDraft.aa_channel = normalizeChannel(opt.value, wirelessDraft.aa_channel);
                }
                api.back(false);
            }
        };
        if (opt.text2) {
            entry.itemStyle = 'style04';
            entry.text2 = tr(opt.text2Key, opt.text2);
            entry.image1 = checked ? 'common/images/icons/IcnListCheckmark.png' : '';
        } else {
            entry.checkable = true;
            entry.checked = checked;
        }
        return entry;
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
        var groups = (wirelessDraft && wirelessDraft.aa_iface === 'wlan1') ? CHANNEL_GROUPS_5 : CHANNEL_GROUPS_24;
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

    function distanceOptions() {
        var list = [], i;
        for (i = 0; i < DISTANCES.length; i += 1) {
            list.push({
                id: 'dist-' + DISTANCES[i],
                value: DISTANCES[i],
                label: formatDistance(DISTANCES[i])
            });
        }
        return list;
    }

    View.create(sdk, {
        prefix: 'aa',
        statusElement: status,
        types: TYPES,
        title: function (t) { return t('title', 'Android Auto Settings'); },
        onState: function (state, data, api) {
            flavorsOrderCtrl.onState(state, data, api);
        },
        entries: function (state, t, api) {
            var hudStatus = getHudDetection();
            var hudInstalled = hudStatus.hudInstalled;
            var colorHud = hudStatus.colorHud;
            var whudColor = hudStatus.whudColor;
            var requiresWhudText = !whudColor ? t('requires_whud_color', 'Requires windshield color HUD') : undefined;
            var wlan0Active = !!(state && state.wireless === true && state.aa_iface === 'wlan0');
            var availableFlavors = getAvailableFlavors(api);
            var noFlavors = availableFlavors.length === 0;
            var flavorsResolved = resolveFlavorOrder(state && state.aa_speed_limit_flavors, availableFlavors);
            var list = [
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
                    text2: t('resolution_dpi_hint', 'Bigger value bigger buttons'),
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
                    label: t('touch', 'Touchscreen in Android Auto'),
                    text2: t('touch_hint', 'Requires Touchscreen While Driving tweak installation')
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
                }
            ];
            if (wlan0Active && isMzdWifiNotOff()) {
                list.push({
                    id: 'aa_wlan0_wifi_hint',
                    type: 'mzd_settings',
                    screen: 'wifi',
                    label: t('aa_wlan0_wifi_hint', 'Turn off MZD Wi-Fi and CPW')
                });
            }
            if (wlan0Active && hasMultiplePairedBtDevices()) {
                list.push({
                    id: 'aa_wlan0_bt_hint',
                    type: 'mzd_settings',
                    screen: 'bluetooth',
                    label: t('aa_wlan0_bt_hint', 'Turn on Bluetooth in only one nearby phone')
                });
            }
            list.push({
                key: 'aa_hub_override',
                type: 'bool',
                defaultValue: true,
                label: t('aa_hub_override', 'Enable AAW on non-AA USB hub'),
                text2: t('aa_hub_override_hint', 'Wireless only. Wired unsupported')
            });
            return list.concat([
                {
                    id: 'section_navigation',
                    type: 'section',
                    label: t('section_navigation', 'Navigation')
                },
                {
                    key: 'hud',
                    type: 'bool',
                    label: t('hud', 'Show navigation on HUD'),
                    disabled: function (st) { return !hudInstalled && !(st && st.hud); }
                },
                {
                    key: 'hud_transport',
                    type: 'enumBool',
                    trueValue: 'svcnavi',
                    falseValue: 'vbs',
                    defaultValue: 'svcnavi',
                    label: t('hud_transport', 'Show speed limit with Nav SD'),
                    disabled: !hudInstalled
                },
                {
                    key: 'use_protocol_v1_6',
                    type: 'bool',
                    label: t('use_protocol_v1_6', 'Detailed HUD turns & lanes'),
                    disabled: function (st) { return !hudInstalled && !(st && st.use_protocol_v1_6); }
                },
                {
                    key: 'force_street_name',
                    type: 'bool',
                    label: t('force_street_name', 'Show street name on HUD'),
                    text2: requiresWhudText,
                    disabled: !whudColor
                },
                {
                    key: 'roundabout_prepend_exit_number',
                    type: 'bool',
                    label: t('roundabout_prepend_exit_number', 'Show roundabout exit number'),
                    text2: requiresWhudText || t('roundabout_prepend_exit_number_hint', 'For apps like Waze that omit exit angles'),
                    disabled: !whudColor
                },
                {
                    key: 'hud_fold_latin',
                    type: 'bool',
                    label: t('hud_fold_latin', 'Fix accented HUD letters'),
                    text2: requiresWhudText,
                    disabled: !whudColor
                },
                {
                    key: 'hud_maneuver_max_distance_m',
                    type: 'choice',
                    pageId: 'distance',
                    defaultValue: 0,
                    getValue: function (st) {
                        return (st && typeof st.hud_maneuver_max_distance_m === 'number') ? st.hud_maneuver_max_distance_m : 0;
                    },
                    options: distanceOptions,
                    label: t('hud_maneuver_max_distance_m', 'Show HUD turns within'),
                    text2: function (st, trFn) {
                        return (st && typeof st.hud_maneuver_max_distance_m === 'number' && st.hud_maneuver_max_distance_m > 0)
                            ? trFn('hud_maneuver_max_distance_hint', 'Hides navigation when above distance')
                            : '';
                    },
                    disabled: !hudInstalled
                },
                {
                    key: 'compass_always_on',
                    type: 'bool',
                    label: t('compass_always_on', 'Cluster compass always on')
                },
                {
                    id: 'section_speed_limit_recognition',
                    type: 'section',
                    label: t('section_speed_limit_recognition', 'Speed Limit Recognition')
                },
                {
                    key: 'aa_speed_limit',
                    type: 'bool',
                    defaultValue: false,
                    label: t('aa_speed_limit', 'Show speed limit from AA navigation'),
                    text2: !colorHud
                        ? t('requires_color_hud', 'Requires color HUD')
                        : (noFlavors
                            ? t('aa_speed_limit_no_flavors_hint', 'No sign reader profiles found')
                            : (!(state && state.hud)
                                ? t('aa_speed_limit_enable_hud_hint', 'Enable navigation on HUD first')
                                : t('aa_speed_limit_hint', 'Overrides Nav SD limit; camera signs take priority'))),
                    disabled: function (st) {
                        return noFlavors || ((!colorHud || !(st && st.hud)) && !(st && st.aa_speed_limit));
                    }
                },
                {
                    id: 'aa_speed_limit_flavors',
                    key: 'aa_speed_limit_flavors',
                    itemStyle: 'style09',
                    label: t('aa_speed_limit_flavors', 'Sign reader profiles'),
                    text2: t('aa_speed_limit_flavors_hint', 'Set priority order for your most used nav apps'),
                    detail: flavorsResolved.custom ? t('custom', 'Custom') : t('auto', 'Auto'),
                    caret: true,
                    disabled: noFlavors || !colorHud || !(state && state.hud) || !(state && state.aa_speed_limit),
                    select: function (selApi) {
                        if (getAvailableFlavors(selApi).length === 0) { return; }
                        flavorsOrderCtrl.reset();
                        selApi.openPage(flavorsOrderCtrl.page);
                    }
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
                },
                {
                    id: 'section_bluetooth_pairing',
                    type: 'section',
                    label: t('section_bluetooth_pairing', 'Bluetooth pairing')
                },
                {
                    key: 'bt_pairing_bypass_all_devices',
                    type: 'bool',
                    label: t('bt_pairing_bypass_all_devices', 'Allow unknown wireless adapters'),
                    text2: t('bt_pairing_bypass_all_devices_hint', "Enable when wireless dongle doesn't connect")
                },
                {
                    key: 'bt_pairing_show_device_notification',
                    type: 'bool',
                    label: t('bt_pairing_show_device_notification', 'Show wireless adapter name'),
                    text2: t('bt_pairing_show_device_notification_hint', 'Enable to report unknown adapter to vendor')
                },
                {
                    id: 'forget_devices',
                    type: 'forget_devices',
                    label: t('forget_devices', 'Forget Android Auto devices'),
                    text2: t('forget_devices_hint', 'MZD asks to enable Android Auto again'),
                    question: t(
                        'forget_devices_question',
                        'Do you want to forget all phones and wireless dongles that were allowed or denied Android Auto?\nMZD asks to enable Android Auto when they connect by USB again.'
                    ),
                    results: {
                        done: t('forget_devices_done', 'Android Auto devices forgotten'),
                        failed: t('forget_devices_error', 'Could not forget devices'),
                        unsaved: t('forget_devices_unsaved', 'Turn the ignition off to save')
                    }
                }
            ]);
        }
    });
}());
