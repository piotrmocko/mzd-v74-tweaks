(function () {
    'use strict';
    var sdk = window.MzdGuiModule, View = window.MzdSettingsView, status = document.getElementById('status');
    if (!sdk) { if (status) { status.textContent = 'Open through Applications.'; } return; }
    if (!View) {
        if (status) { status.textContent = sdk.t('menuError', 'The Mazda menu could not be opened. Please reopen the app.'); }
        sdk.ready();
        return;
    }
    View.create(sdk, {
        prefix: 'fuel-trip',
        statusElement: status,
        title: function (tr) { return tr('title', 'Fuel Screen Settings'); },
        entries: function (state, tr) {
            return [
                { key: 'bar_animation', type: 'bool', label: tr('bar_animation', 'Bar animation'), defaultValue: true },
                {
                    key: 'data_side',
                    type: 'choice',
                    defaultValue: 'left',
                    label: tr('data_side', 'Trip data position'),
                    options: [
                        { id: 'side-left', value: 'left', label: tr('left', 'Left') },
                        { id: 'side-right', value: 'right', label: tr('right', 'Right') }
                    ]
                }
            ];
        }
    });
}());
