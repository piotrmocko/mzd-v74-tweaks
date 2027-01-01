/*
 * Resident of Open doors popover. It asks the service for the doors and draws the
 * popover into the main page. The Android Auto and CarPlay screens are
 * transparent there and lie below this page, so the popover is seen over them.
 *
 * The popover is shown while a door is open that was not closed with X. X hides
 * all doors that are open at that moment until the ignition comes on again. When
 * another door opens, all open doors are shown.
 */
(function (global) {
    'use strict';

    var ID = 'door-popover';
    var BASE = '/data_persist/mzd-tweaks/gui/modules/' + ID + '/assets/';
    var DOORS = ['front_left', 'front_right', 'rear_left', 'rear_right', 'trunk'];
    var POLL_MS = 1000;
    var IDLE_MS = 10000;      // while the door state is not known
    var UNKNOWN_LIMIT = 3;    // answers without doors in a row until the popover is hidden
    // The test shows these one after another.
    var TEST_STEPS = [['front_left'], ['front_left', 'trunk'], ['rear_right'], ['front_right', 'rear_left'], DOORS];
    var TEST_STEP_MS = 3000;
    var TEST_MS = 60000;

    global.MzdGuiResidents.register(ID, function (context) {
        var document = global.document;
        var root = null, closeButton = null, images = {};
        var open = {};            // doors that are open now
        var hidden = {};          // doors closed with X
        var known = false, reason = '', unknownCount = 0, starts = null;
        var timer = null, busy = false, ended = false;
        var testTimer = null, testStep = 0;

        function image(name, parent) {
            var element = document.createElement('img');
            element.src = BASE + 'images/' + name + '.png';
            element.alt = '';
            parent.appendChild(element);
            return element;
        }

        function setPressed(on) {
            closeButton.className = 'mzd-door-close' + (on ? ' mzd-door-pressed' : '');
        }

        // The page below must not react to a touch on the popover.
        function swallow(event) {
            event.stopPropagation();
            event.preventDefault();
        }

        // Built at once, so the images are loaded before the first door opens.
        function build() {
            var i;
            global.MzdGuiResidents.loadStylesheet('mzd-door-popover-css', BASE + 'door-popover.css');
            root = document.createElement('div');
            root.className = 'mzd-door-popover';
            root.style.display = 'none';
            image('car', root).className = 'mzd-door-shown';
            for (i = 0; i < DOORS.length; i += 1) { images[DOORS[i]] = image(DOORS[i], root); }
            closeButton = document.createElement('div');
            image('close', closeButton);
            setPressed(false);
            root.appendChild(closeButton);
            root.addEventListener('mousedown', swallow, false);
            root.addEventListener('mouseup', swallow, false);
            root.addEventListener('click', swallow, false);
            closeButton.addEventListener('mousedown', function () { setPressed(true); }, false);
            closeButton.addEventListener('mouseup', function () { setPressed(false); }, false);
            closeButton.addEventListener('mouseout', function () { setPressed(false); }, false);
            closeButton.addEventListener('click', dismiss, false);
            document.body.appendChild(root);
        }

        function draw(shown) {
            var i, any = false;
            for (i = 0; i < DOORS.length; i += 1) {
                images[DOORS[i]].className = shown[DOORS[i]] ? 'mzd-door-shown' : '';
                any = any || !!shown[DOORS[i]];
            }
            root.style.display = any ? 'block' : 'none';
        }

        function hasNewDoor() {
            var i;
            for (i = 0; i < DOORS.length; i += 1) {
                if (open[DOORS[i]] && !hidden[DOORS[i]]) { return true; }
            }
            return false;
        }

        function update() {
            var fresh = hasNewDoor();
            if (testTimer && fresh) { stopTest(); }
            if (!testTimer) { draw(fresh ? open : {}); }
        }

        function dismiss() {
            var i;
            if (testTimer) {
                stopTest();
            } else {
                for (i = 0; i < DOORS.length; i += 1) {
                    if (open[DOORS[i]]) { hidden[DOORS[i]] = true; }
                }
            }
            update();
        }

        // Test from the view: the popover can be looked at over any screen.
        function showTestStep() {
            var step = TEST_STEPS[testStep % TEST_STEPS.length], shown = {}, i;
            if (testStep * TEST_STEP_MS >= TEST_MS) { stopTest(); update(); return; }
            for (i = 0; i < step.length; i += 1) { shown[step[i]] = true; }
            testStep += 1;
            draw(shown);
        }

        function startTest() {
            if (testTimer || hasNewDoor()) { return; }
            testStep = 0;
            testTimer = global.setInterval(showTestStep, TEST_STEP_MS);
            showTestStep();
        }

        function stopTest() {
            if (!testTimer) { return; }
            global.clearInterval(testTimer);
            testTimer = null;
            report();
        }

        function report() {
            var view = context.view();
            if (!view || !view.source) { return; }
            try {
                view.source.postMessage({
                    type: 'mzd-module-door-popover-state',
                    token: view.token,
                    known: known,
                    testing: !!testTimer
                }, '*');
            } catch (ignore) {}
        }

        function accept(error, result) {
            var wasKnown = known, text, i;
            if (!error && result && typeof result.starts === 'number') {
                // A lower number: the service was restarted and counts from 0 again.
                if (starts !== null && result.starts > starts) { hidden = {}; }
                starts = result.starts;
            }
            if (!error && result && result.known === true && result.doors) {
                known = true;
                reason = '';
                unknownCount = 0;
                for (i = 0; i < DOORS.length; i += 1) { open[DOORS[i]] = result.doors[DOORS[i]] === true; }
            } else {
                text = String(error || (result && result.reason) || 'No door state.');
                unknownCount += 1;
                if (unknownCount >= UNKNOWN_LIMIT) { open = {}; }
                known = false;
                // The service is still starting for about a minute after a cold start.
                if (!error && text !== reason) { context.log('Doors are not known: ' + text); reason = text; }
            }
            if (known !== wasKnown) { report(); }
            update();
        }

        function schedule() {
            if (timer) { global.clearTimeout(timer); }
            timer = ended ? null : global.setTimeout(poll, unknownCount >= UNKNOWN_LIMIT ? IDLE_MS : POLL_MS);
        }

        function poll() {
            if (ended || busy) { return; }
            busy = true;
            context.service.request('get', {}, function (error, result) {
                busy = false;
                if (ended) { return; }
                accept(error, result);
                schedule();
            });
        }

        context.onMessage(function (event) {
            var view = context.view(), data = event.data;
            if (!view || event.source !== view.source || !data || data.token !== view.token ||
                    data.type !== 'mzd-module-door-popover') {
                return;
            }
            if (data.value === 'test') {
                startTest();
            } else if (data.value === 'stop') {
                stopTest();
                update();
            }
            report();
        });
        context.onServiceReady(poll);
        context.onDispose(function () {
            ended = true;
            schedule();
            if (testTimer) { global.clearInterval(testTimer); testTimer = null; }
            if (root && root.parentNode) { root.parentNode.removeChild(root); }
        });

        build();
        poll();
    });
}(window));
