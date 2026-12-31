/*
 * Shared settings view (GUI API level 2). Strictly ES5.
 *
 * MzdSettingsView runs in a view: declarative rows rendered as an OEM List2
 * menu, sub-pages, confirmation dialogs and per-row saving feedback. Only
 * common patterns live here; tweak-specific row behaviour is added by the
 * tweak through MzdSettingsView.create(sdk, {types: {...}}). A view loads this
 * file itself (view.html): it runs in its own iframe, a separate window from
 * the one where the hook and the residents run. The matching resident half is
 * settings-host.js.
 */
(function (global) {
    'use strict';

    var has = Object.prototype.hasOwnProperty;
    var REBOOT_ICON = 'common/images/icons/IcnListSynchronize_En.png';
    var REBOOT_ICON_DISABLED = 'common/images/icons/IcnListSynchronize_Ds.png';
    var DEFAULT_TEXTS = {
        saveError: 'Failed to save settings',
        reboot: 'Reboot to apply changes',
        rebootFallback: 'Hold NAV + MUTE to reboot'
    };

    function copy(target, source) {
        var key;
        if (source) {
            for (key in source) {
                if (has.call(source, key)) { target[key] = source[key]; }
            }
        }
        return target;
    }

    // --- View side -------------------------------------------------------

    function isFinalAdjustment(params) {
        return !!params && (params.final === true || params.finalAdjust === true || params.finalAdjustment === true);
    }

    // Value chosen on an OEM styleStep row, or null when missing or out of range.
    function stepValue(row, params) {
        var value = (params && typeof params.value === 'number') ? params.value : (typeof params === 'number' ? params : null);
        if (value == null || value < row.min || value > row.max) { return null; }
        return value;
    }

    function stateValue(def, api) {
        var state = api.state();
        return (state && state[def.key] != null) ? state[def.key] : def.defaultValue;
    }

    function createStepType() {
        var committed = {}, pending = {}, secondary = {};

        function commit(def, api) {
            var value;
            if (!has.call(pending, def.key)) { return; }
            value = pending[def.key];
            delete pending[def.key];
            committed[def.key] = value;
            api.save(def.key, value);
        }

        return {
            row: function (def, api) {
                var limit = api.limits()[def.key] || {};
                var min = typeof limit.min === 'number' ? limit.min : (typeof def.min === 'number' ? def.min : 0);
                var max = typeof limit.max === 'number' ? limit.max : (typeof def.max === 'number' ? def.max : 100);
                var increment = limit.step || limit.increment || def.increment || 1;
                var value = stateValue(def, api);
                return {
                    itemStyle: 'styleStep',
                    value: typeof value === 'number' ? value : min,
                    min: min,
                    max: max,
                    increment: increment
                };
            },
            activate: function (def, row, params, api) {
                var value = stepValue(row, params);
                secondary[def.key] = true;
                if (value === null) { return; }
                api.state()[def.key] = value;
                if (value !== committed[def.key]) {
                    pending[def.key] = value;
                } else {
                    delete pending[def.key];
                }
                if (isFinalAdjustment(params)) { commit(def, api); }
            },
            focus: function (def, info, api) {
                var was = secondary[def.key];
                secondary[def.key] = info.index === info.previous && info.secondary;
                if (info.index !== info.previous || (was && !secondary[def.key])) { commit(def, api); }
            },
            flush: commit,
            response: function (def, data, api) {
                var state = api.state();
                if (data.error) { delete pending[def.key]; }
                if (typeof state[def.key] === 'number' && !api.pending(def.key) && !has.call(pending, def.key)) {
                    committed[def.key] = state[def.key];
                }
            }
        };
    }

    var TYPES = {
        // On/Off row. defaultValue applies while the setting is absent.
        bool: {
            row: function (def, api) {
                var checked = !!stateValue(def, api);
                if (def.text2) {
                    return {
                        itemStyle: 'style05',
                        checked: checked,
                        text2: def.text2,
                        image2: checked
                            ? 'common/controls/List2/images/IcnListCheck_Checked_En.png'
                            : 'common/controls/List2/images/IcnListCheck_Unchecked_En.png'
                    };
                }
                return { itemStyle: 'styleOnOff', checked: checked };
            },
            activate: function (def, row, params, api) {
                api.save(def.key, !row.checked);
            }
        },
        // On/Off row backed by two non-boolean values (trueValue / falseValue).
        enumBool: {
            row: function (def, api) {
                return { itemStyle: 'styleOnOff', checked: stateValue(def, api) === def.trueValue };
            },
            activate: function (def, row, params, api) {
                api.save(def.key, row.checked ? def.falseValue : def.trueValue);
            }
        },
        // Non-selectable section header row styled by settings-view.css.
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
        // Single-choice row showing the active short label and opening a checkable sub-page.
        choice: {
            row: function (def, api) {
                var state = api.state() || {};
                var current = typeof def.getValue === 'function' ? def.getValue(state, api) : stateValue(def, api);
                var opts = typeof def.options === 'function' ? (def.options(state, api.t, api) || []) : (def.options || []);
                var detail, i, text2, row;
                if (typeof def.formatDetail === 'function') {
                    detail = def.formatDetail(current, opts, api.t, api);
                } else {
                    for (i = 0; i < opts.length; i += 1) {
                        if (opts[i].value === current) {
                            detail = opts[i].shortLabel != null ? opts[i].shortLabel : opts[i].label;
                            break;
                        }
                    }
                    if (detail == null && opts.length > 0) {
                        detail = opts[0].shortLabel != null ? opts[0].shortLabel : opts[0].label;
                    }
                }
                text2 = typeof def.text2 === 'function' ? def.text2(state, api.t, api) : def.text2;
                row = { detail: detail != null ? String(detail) : '', caret: true };
                if (text2) {
                    row.itemStyle = 'style09';
                    row.text2 = String(text2);
                }
                return row;
            },
            activate: function (def, row, params, api) {
                var state = api.state() || {};
                var current = typeof def.getValue === 'function' ? def.getValue(state, api) : stateValue(def, api);
                var initialOpts = typeof def.options === 'function' ? (def.options(state, api.t, api) || []) : (def.options || []);
                var focusIdx = 0, i;
                for (i = 0; i < initialOpts.length; i += 1) {
                    if (initialOpts[i].value === current) { focusIdx = i; break; }
                }
                api.openPage({
                    id: def.pageId || def.key || def.id || 'choice',
                    title: def.pageTitle || row.label,
                    index: focusIdx,
                    entries: function (pageApi) {
                        var pageState = pageApi.state() || {};
                        var pageCurrent = typeof def.getValue === 'function' ? def.getValue(pageState, pageApi) : stateValue(def, pageApi);
                        var opts = typeof def.options === 'function' ? (def.options(pageState, pageApi.t, pageApi) || []) : (def.options || []);
                        var list = [], j, entry;
                        function makeSelect(opt) {
                            return function (selApi) {
                                var latest = typeof def.getValue === 'function' ? def.getValue(selApi.state() || {}, selApi) : stateValue(def, selApi);
                                selApi.back(true);
                                if (latest !== opt.value) {
                                    selApi.save(def.key, opt.value);
                                } else {
                                    selApi.render();
                                }
                            };
                        }
                        for (j = 0; j < opts.length; j += 1) {
                            entry = {
                                id: opts[j].id != null ? opts[j].id : ((def.pageId || def.key || 'choice') + '-' + j),
                                label: opts[j].label,
                                checkable: true,
                                radio: def.radio === true,
                                checked: pageCurrent === opts[j].value,
                                select: makeSelect(opts[j])
                            };
                            if (opts[j].key != null) { entry.key = opts[j].key; }
                            list.push(entry);
                        }
                        return list;
                    }
                });
            }
        },
        // OEM stepper. Limits come from the service (limits[key]) or the row.
        // Saved once adjustment is finished, focus leaves the row or on flush.
        step: createStepType(),
        // Button row sending <prefix>-request {action}. confirm: {text, buttons}
        // asks first; the default buttons are No (focused) and Yes.
        action: {
            row: function () { return {}; },
            activate: function (def, row, params, api) {
                if (def.confirm) {
                    api.confirm(def.confirm, function () { api.request(def.action); });
                } else {
                    api.request(def.action);
                }
            }
        },
        // Non-selectable informational hint row with OEM light-grey background and white text.
        hint: {
            row: function () {
                return {
                    styleMod: 'hint',
                    image1: 'common/images/icons/IcnUmpInfo_En.png',
                    disabled: true,
                    background: 'lightGrey',
                    disabledStyleMod: 'white'
                };
            }
        },
        // Reboot to apply saved settings. Enabled only when the service reports
        // rebootRequired and no save is running; always confirmed, default No.
        reboot: {
            row: function (def, api) {
                var disabled = api.saving() || !api.rebootRequired();
                return { image1: disabled ? REBOOT_ICON_DISABLED : REBOOT_ICON, disabled: disabled };
            },
            activate: function (def, row, params, api) {
                api.confirm({
                    text: def.question || api.t('rebootQuestion', 'Do you want to reboot MZD to apply settings?'),
                    fallback: def.fallback || api.t('rebootFallback', DEFAULT_TEXTS.rebootFallback)
                }, function () { api.request('reboot'); });
            }
        }
    };

    function createView(sdk, options) {
        options = options || {};
        var prefix = options.prefix || 'mzd';
        var token = sdk.token;
        var tr = sdk.t;
        var status = options.statusElement || document.getElementById('status');
        var builtInTypes = copy({}, TYPES);
        builtInTypes.step = createStepType();
        var types = copy(builtInTypes, options.types);
        var rowDefaults = options.rowDefaults || {};
        var ended = false, state = null, limits = {}, unavailable = {}, rebootRequired = false, saving = false;
        var pending = {}, notice = '', dialog = null;
        var home = { id: 'home' }, pages = [home], index = 0, positions = { home: 0 };
        var api;

        function post(data) {
            if (ended) { return; }
            data.token = token;
            try { window.parent.postMessage(data, '*'); } catch (ignore) {}
        }

        function request(action, payload) {
            var data = { type: prefix + '-request', action: action };
            if (payload !== undefined) { data.payload = payload; }
            post(data);
        }

        // The resident shows save and reboot notifications, including after
        // this view closes, so it keeps its own copy of the localized texts.
        function sendTexts() {
            var payload = {}, all = copy(copy({}, DEFAULT_TEXTS), options.texts), key;
            for (key in all) {
                if (has.call(all, key)) { payload[key] = tr(key, all[key]); }
            }
            request('texts', payload);
        }

        function page() {
            return pages[pages.length - 1];
        }

        function definitions(target) {
            target = target || page();
            if (target === home) {
                return typeof options.entries === 'function' ? (options.entries(state, tr, api) || []) : (options.entries || []);
            }
            return typeof target.entries === 'function' ? (target.entries(api) || []) : (target.entries || []);
        }

        function typeOf(def) {
            return (def && has.call(types, def.type)) ? types[def.type] : (def && def.action ? types.action : null);
        }

        function flag(def, name) {
            if (typeof def[name] === 'boolean') { return def[name]; }
            return rowDefaults[name] === true;
        }

        // Shared row properties apply to every type, including custom ones:
        // disabled (bool or function(state, api)), image1, savingSpinner,
        // savingDisabled (own save pending) and busyDisabled (any save running).
        function buildRow(def) {
            var type = typeOf(def), row = {}, own, resolvedText2;
            copy(row, type && typeof type.row === 'function' ? type.row(def, api) : null);
            row.id = def.id || def.key || def.action || def.type || '';
            if (def.key != null) { row.key = def.key; }
            if (def.type) { row.type = def.type; }
            if (def.action) { row.action = def.action; }
            if (row.label == null) { row.label = def.label != null ? def.label : tr(row.id, row.id); }
            if (def.itemStyle && row.itemStyle == null) { row.itemStyle = def.itemStyle; }
            if (def.text2 != null && row.text2 == null) {
                resolvedText2 = typeof def.text2 === 'function' ? def.text2(state, tr, api) : def.text2;
                if (resolvedText2) { row.text2 = String(resolvedText2); }
            }
            if (def.image1) { row.image1 = def.image1; }
            if (def.image2) { row.image2 = def.image2; }
            if (def.rightSpinner != null) { row.rightSpinner = def.rightSpinner === true; }
            if (def.detail != null && row.detail == null) { row.detail = def.detail; }
            if (def.checkable) { row.checkable = true; row.checked = def.checked === true; }
            if (def.radio) { row.radio = true; }
            if (def.caret) { row.caret = true; }
            own = def.key != null && pending[def.key] === true;
            row.spinner = row.spinner === true || (own && flag(def, 'savingSpinner'));
            row.disabled = row.disabled === true ||
                (typeof def.disabled === 'function' ? !!def.disabled(state, api) : def.disabled === true) ||
                (def.key != null && !!unavailable[def.key]) ||
                (own && flag(def, 'savingDisabled')) ||
                (saving && flag(def, 'busyDisabled'));
            return row;
        }

        function rows(defs) {
            var list = [], i;
            for (i = 0; i < defs.length; i += 1) { list.push(buildRow(defs[i])); }
            return list;
        }

        // Lets deferred custom types commit before anything else happens.
        function flush(except) {
            var p, defs, i, type;
            if (!state) { return; }
            for (p = 0; p < pages.length; p += 1) {
                defs = definitions(pages[p]);
                for (i = 0; i < defs.length; i += 1) {
                    type = typeOf(defs[i]);
                    if (type && typeof type.flush === 'function' &&
                            !(except && defs[i].key != null && defs[i].key === except.key)) {
                        type.flush(defs[i], api);
                    }
                }
            }
        }

        function leavePages(targetDepth) {
            var p;
            for (p = pages.length - 1; p >= (targetDepth || 0); p -= 1) {
                if (pages[p] && typeof pages[p].onLeave === 'function') {
                    try { pages[p].onLeave(api); } catch (ignore) {}
                }
            }
        }

        function render(newIndex) {
            var current, list, heading;
            if (ended || !state || dialog) { return; }
            if (typeof newIndex === 'number' && newIndex >= 0) { index = newIndex; }
            current = page();
            list = rows(definitions(current));
            if (index >= list.length) { index = 0; }
            heading = current === home ? options.title : current.title;
            if (typeof heading === 'function') { heading = heading(tr, state); }
            post({
                type: prefix + '-native-render',
                menu: {
                    page: current.id,
                    title: notice || heading || tr('title', 'Settings'),
                    rows: list,
                    index: index
                }
            });
        }

        function save(key, value) {
            if (!state) { state = {}; }
            state[key] = value;
            pending[key] = true;
            saving = true;
            render();
            request('set', { key: key, value: value });
        }

        // Opens a sub-page: {id, title, entries: function(api) | Array, index}.
        function openPage(next) {
            positions[page().id] = index;
            pages.push(next);
            index = typeof next.index === 'number' ? next.index : (positions[next.id] || 0);
            positions[next.id] = index;
            render();
        }

        // Leaves the current sub-page. silent skips the render, for callers
        // that render through save() right after.
        function back(silent) {
            var leaving = page();
            if (pages.length >= 2 && leaving && typeof leaving.onLeave === 'function') {
                try { leaving.onLeave(api); } catch (ignore) {}
            }
            flush(null);
            notice = '';
            if (!state || pages.length < 2) { return false; }
            pages.pop();
            index = positions[page().id] || 0;
            if (!silent) { render(); }
            return true;
        }

        function confirm(config, onConfirm) {
            var payload = {
                text: config.text,
                buttons: config.buttons || [
                    { value: 'no', labelId: 'common.No' },
                    { value: 'yes', labelId: 'common.Yes' }
                ]
            };
            if (config.title) { payload.title = config.title; }
            if (config.smallText) { payload.smallText = true; }
            flush(null);
            dialog = { onConfirm: onConfirm, fallback: config.fallback || '' };
            post({
                type: prefix + '-native-dialog',
                dialog: payload
            });
        }

        function closeDialog() {
            dialog = null;
            post({ type: prefix + '-native-dialog', dialog: null });
            render();
        }

        function activate(position, params) {
            var defs, def, row, type;
            if (ended || !state || dialog) { return; }
            notice = '';
            index = position;
            defs = definitions();
            def = defs[index];
            if (!def) { return; }
            row = buildRow(def);
            if (row.disabled) { return; }
            positions[page().id] = index;
            flush(def);
            type = typeOf(def);
            if (typeof def.select === 'function') {
                def.select(api, row, params);
            } else if (type && typeof type.activate === 'function') {
                type.activate(def, row, params, api);
            }
        }

        function focus(data) {
            var previous = index, def, type;
            if (typeof data.index !== 'number' || data.index < 0) { return; }
            if (data.page && data.page !== page().id) { return; }
            index = data.index;
            positions[page().id] = index;
            def = definitions()[previous];
            type = typeOf(def);
            if (type && typeof type.focus === 'function') {
                type.focus(def, { index: index, previous: previous, secondary: data.secondary === true }, api);
            }
        }

        function showStatus(text) {
            if (!status) { return; }
            status.style.display = text ? 'block' : 'none';
            status.textContent = text;
        }

        function firstActiveIndex(list) {
            var i;
            for (i = 0; i < list.length; i += 1) {
                if (list[i] && !list[i].disabled) { return i; }
            }
            return 0;
        }

        function respond(data) {
            var i, p, defs, type, wasEmpty = !state;
            saving = data.saving === true;
            pending = {};
            for (i = 0; i < data.pending.length; i += 1) { pending[data.pending[i]] = true; }
            if (data.state) {
                state = data.state;
                limits = data.limits;
                unavailable = data.unavailable;
                rebootRequired = data.rebootRequired === true || data.restart_required === true;
                if (wasEmpty) {
                    index = firstActiveIndex(rows(definitions(home)));
                    positions[home.id] = index;
                }
            }
            if (state) {
                for (p = 0; p < pages.length; p += 1) {
                    defs = definitions(pages[p]);
                    for (i = 0; i < defs.length; i += 1) {
                        type = typeOf(defs[i]);
                        if (type && typeof type.response === 'function') { type.response(defs[i], data, api); }
                    }
                }
                if (typeof options.onState === 'function') {
                    try { options.onState(state, data, api); } catch (ignore) {}
                }
            }
            if (data.error && !state) {
                showStatus(tr('serviceUnavailable', 'Service unavailable. Please retry.'));
            } else if (!data.error) {
                showStatus('');
            }
            render();
        }

        function receive(event) {
            var data = event.data, confirmed, open;
            if (ended || event.source !== window.parent || !data || data.token !== token) { return; }
            if (data.type === prefix + '-native-select') {
                activate(data.index, data.params);
            } else if (data.type === prefix + '-native-focus') {
                focus(data);
            } else if (data.type === prefix + '-native-dialog-select') {
                if (!dialog) { return; }
                confirmed = data.value === 'yes';
                open = dialog;
                closeDialog();
                if (confirmed && typeof open.onConfirm === 'function') { open.onConfirm(); }
            } else if (data.type === prefix + '-native-error') {
                if (data.scope === 'dialog') {
                    // The resident already removed the dialog and restored list focus.
                    notice = dialog ? dialog.fallback : '';
                    dialog = null;
                    render();
                } else {
                    showStatus(tr('menuError', 'The Mazda menu could not be opened. Please reopen the app.'));
                }
            } else if (data.type === prefix + '-response') {
                respond(data);
            }
        }

        function input(action, phase) {
            var current;
            if (ended) { return false; }
            if (dialog) {
                if (action === 'back' || action === 'home') {
                    if (phase === 'press') { return true; }
                    closeDialog();
                    return true;
                }
                if (state) { post({ type: prefix + '-native-input', action: action, phase: phase }); }
                return true;
            }
            current = page();
            if (current && typeof current.onInput === 'function') {
                try {
                    if (current.onInput(action, phase, api)) {
                        return true;
                    }
                } catch (ignore) {}
            }
            if (action === 'back') {
                if (phase === 'press') { return true; }
                return back(false);
            }
            if (action === 'home') {
                if (phase === 'press') { return true; }
                leavePages(0);
                flush(null);
                pages = [home];
                index = positions[home.id] || 0;
                return false;
            }
            if (state) { post({ type: prefix + '-native-input', action: action, phase: phase }); }
            return true;
        }

        function dispose() {
            if (ended) { return; }
            leavePages(0);
            flush(null);
            post({ type: prefix + '-native-release' });
            ended = true;
            window.removeEventListener('message', receive, false);
        }

        api = {
            t: tr,
            state: function () { return state; },
            limits: function () { return limits; },
            unavailable: function () { return unavailable; },
            saving: function () { return saving; },
            pending: function (key) { return pending[key] === true; },
            rebootRequired: function () { return rebootRequired; },
            save: save,
            request: request,
            render: render,
            openPage: openPage,
            back: back,
            home: function () {
                leavePages(0);
                flush(null);
                pages = [home];
                index = positions[home.id] || 0;
                if (sdk && typeof sdk.send === 'function') {
                    sdk.send('home');
                } else {
                    post({ type: prefix + '-native-home' });
                }
            },
            confirm: confirm,
            flush: function () { flush(null); },
            stepValue: stepValue,
            isFinalAdjustment: isFinalAdjustment
        };

        window.addEventListener('message', receive, false);
        sdk.onInput(input);
        sdk.onDispose(dispose);
        sdk.ready();
        sdk.loadLanguage(function (language, direction) {
            document.documentElement.lang = language.replace('_', '-');
            if (status) { status.dir = direction; }
            sendTexts();
            if (state) {
                render();
            } else if (status) {
                status.textContent = tr('loading', 'Loading settings...');
            }
        });
        request('get');
        return api;
    }

    global.MzdSettingsView = { create: createView, types: TYPES, stepValue: stepValue, isFinalAdjustment: isFinalAdjustment };
}(window));
