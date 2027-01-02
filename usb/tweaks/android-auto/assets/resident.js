/*
 * Android Auto Settings resident. The shared settings host owns the OEM List2
 * menu, the OEM Dialog3 confirmation, the save queue, status bar notifications,
 * shared settings-view CSS, and the reboot request. These texts are used until
 * the view sends localized ones.
 */
(function (global) {
    'use strict';

    var SCREEN_EVENTS = { bluetooth: 'SelectBluetooth', wifi: 'SelectNetworkManagement' };
    var DEVICES_TAB_POLL = 100;
    var DEVICES_TAB_ATTEMPTS = 50;

    // Opens a stock settings screen the way the driver would: first Settings > Devices, then its
    // Bluetooth or Network Management row. BACK from the screen therefore returns to Devices.
    function createSettingsOpener(context) {
        var timer = null;

        function cancel() {
            if (timer !== null) { global.clearTimeout(timer); }
            timer = null;
        }

        function wait(screen, attempts) {
            timer = global.setTimeout(function () {
                timer = null;
                try { advance(screen, attempts); } catch (error) { context.log('Opening MZD settings failed: ' + error); }
            }, DEVICES_TAB_POLL);
        }

        function advance(screen, attempts) {
            var fw = global.framework, contextId = fw.getCurrCtxtId();
            if (contextId === 'DevicesTab' && fw.getCurrentApp() === 'syssettings') {
                // MZD disables Network Management while driving; the driver then stays on Devices.
                if (screen === 'wifi' && fw.common.getAtSpeedValue()) { return; }
                fw.sendEventToMmui('syssettings', SCREEN_EVENTS[screen]);
                return;
            }
            // The driver went to another screen meanwhile.
            if (contextId && contextId !== 'Applications' && contextId !== 'DevicesTab') { return; }
            if (attempts <= 1) {
                context.log('MZD settings did not open in time');
                return;
            }
            wait(screen, attempts - 1);
        }

        return {
            open: function (screen) {
                if (timer !== null || !Object.prototype.hasOwnProperty.call(SCREEN_EVENTS, screen)) { return; }
                global.framework.sendEventToMmui('common', 'Global.IntentSettingsTab', { payload: { settingsTab: 'Devices' } });
                wait(screen, DEVICES_TAB_ATTEMPTS);
            },
            cancel: cancel
        };
    }

    global.MzdGuiResidents.register('android-auto', function (context) {
        if (!global.MzdSettingsHost) {
            // settings-host.js did not load. The runtime logs this and stops only this resident.
            throw new Error('Shared settings code is unavailable.');
        }
        var settingsOpener = createSettingsOpener(context);
        global.MzdSettingsHost.create(context, {
            prefix: 'aa',
            dialog: true,
            reboot: true,
            onRequest: function (action, payload) {
                if (action === 'open-mzd-settings' && payload) { settingsOpener.open(payload.screen); }
            },
            onDispose: settingsOpener.cancel,
            texts: {
                saveError: 'Failed to save settings',
                reboot: 'Reboot to apply changes',
                rebootFallback: 'Hold NAV + MUTE to reboot'
            }
        });
    });
}(window));
