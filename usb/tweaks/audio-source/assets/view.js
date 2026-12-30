/* Settings view under Applications. Normally hidden: a row in Settings > Sound opens the same choices (resident.js). */
(function () {
    'use strict';
    var sdk = window.MzdGuiModule, View = window.MzdSettingsView, status = document.getElementById('status');
    var KEY = 'startup_source';
    if (!sdk) { if (status) { status.textContent = 'Open through Applications.'; } return; }
    if (!View) {
        if (status) { status.textContent = sdk.t('menuError', 'The Mazda menu could not be opened. Please reopen the app.'); }
        sdk.ready();
        return;
    }

    View.create(sdk, {
        prefix: 'audio-source',
        statusElement: status,
        title: function (tr) { return tr('title', 'Audio source at startup'); },
        entries: function (state, tr) {
            function row(value, label) {
                return {
                    id: value,
                    label: tr(value, label),
                    checkable: true,
                    radio: true,
                    checked: !!state && state[KEY] === value,
                    select: function (api) { api.save(KEY, value); }
                };
            }
            return [row('stock', 'Default'), row('aux', 'AUX'), row('mute_radio', 'Mute FM/AM radio')];
        }
    });
}());
