/* Applications page of Open doors popover: tells whether the doors are known and starts the test. */
(function () {
    'use strict';
    var sdk = window.MzdGuiModule;
    var known = null, testing = false;

    function set(id, key, fallback) {
        document.getElementById(id).textContent = sdk.t(key, fallback);
    }

    function render() {
        set('hint', 'hint', 'The test shows the popover for one minute. Open Android Auto or CarPlay meanwhile to see it there.');
        if (known === null) {
            document.getElementById('state').textContent = '';
        } else if (known) {
            set('state', 'known', 'Door signal: connected');
        } else {
            set('state', 'unknown', 'Door signal: not available');
        }
        if (testing) { set('test', 'stop', 'Stop test'); } else { set('test', 'test', 'Start test'); }
    }

    function toggle() { sdk.send('door-popover', testing ? 'stop' : 'test'); }

    sdk.onMessage(function (data) {
        if (data.type !== 'mzd-module-door-popover-state') { return; }
        known = data.known === true;
        testing = data.testing === true;
        render();
    });
    sdk.onInput(function (action, phase) {
        if (action !== 'select') { return false; }
        if (phase !== 'press') { toggle(); }
        return true;
    });
    document.getElementById('test').addEventListener('click', toggle, false);
    sdk.loadLanguage(function (language, direction) {
        document.getElementById('page').className = direction === 'rtl' ? 'rtl' : '';
        render();
    });
    sdk.setLayout('with-status-bar');
    render();
    sdk.ready();
    sdk.send('door-popover', 'state');
}());
