/*
 * Android Auto Settings resident. The shared settings host owns the OEM List2
 * menu, the OEM Dialog3 confirmation, the save queue, status bar notifications
 * and the reboot request. These texts are used until the view sends localized ones.
 */
(function (global) {
    'use strict';

    function loadStylesheet(id, href) {
        var doc = global.document;
        if (!doc) { return null; }
        var link = typeof doc.getElementById === 'function' ? doc.getElementById(id) : null;
        if (!link) {
            var head = doc.head || doc.getElementsByTagName('head')[0] || doc.documentElement;
            link = doc.createElement('link');
            link.id = id;
            link.rel = 'stylesheet';
            link.type = 'text/css';
            link.href = href;
            head.appendChild(link);
        }
        return link;
    }

    function ensureSettingsViewStylesheet() {
        loadStylesheet('aa-settings-view-css', '/data/integration/mzd-gui-modules/android-auto/assets/css/settings-view.css');
    }

    global.MzdGuiResidents.register('android-auto', function (context) {
        if (!global.MzdSettingsHost) {
            // settings-host.js did not load. The runtime logs this and stops only this resident.
            throw new Error('Shared settings code is unavailable.');
        }
        global.MzdSettingsHost.create(context, {
            prefix: 'aa',
            dialog: true,
            reboot: true,
            onOpen: function () {
                ensureSettingsViewStylesheet();
            },
            texts: {
                saveError: 'Failed to save settings',
                reboot: 'Reboot to apply changes',
                rebootFallback: 'Hold NAV + MUTE to reboot'
            }
        });
    });
}(window));
