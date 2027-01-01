(function () {
    'use strict';
    // The settings are in the stock Fuel Economy settings (Applications > Vehicle Monitor > Settings) only. The shared
    // GUI contract requires a menu entry, so this one just tells where they are (no second copy of the settings).
    var sdk = window.MzdGuiModule, View = window.MzdSettingsView, status = document.getElementById('status');
    if (!sdk) { if (status) { status.textContent = 'Open through Applications.'; } return; }
    if (!View) {
        if (status) { status.textContent = sdk.t('menuError', 'The Mazda menu could not be opened. Please reopen the app.'); }
        sdk.ready();
        return;
    }
    View.create(sdk, {
        prefix: 'fuel-values',
        statusElement: status,
        title: function (tr) { return tr('title', 'Fuel Screen Settings'); },
        entries: function (state, tr) {
            return [{ id: 'settings_where', type: 'hint',
                label: tr('settings_where', 'Settings: Applications > Vehicle Monitor > Settings.') }];
        }
    });
}());
