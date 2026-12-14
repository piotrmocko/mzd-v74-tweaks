(function () {
    'use strict';
    var sdk = window.MzdGuiModule, model = window.DriveDashModel, skins = window.DriveDashSkins;
    var session = window.DriveDashData.createSession();
    var needle = new window.DriveDashNeedle(), needleTimer = null;
    var source, data = null, ended = false, suspended = false, initialized = false, page = 'gauge', focus = 0, skinRoute = '';
    var storageKey = 'mzd-drivedash-design-preview-v1', language = 'en_US', context = document.getElementById('gauge').getContext('2d');
    var token = (sdk && sdk.token) ? sdk.token : ((/(?:^|[&#])mzdgui=([a-zA-Z0-9-]+)(?:&|$)/.exec(window.location.hash) || ['',''])[1]);
    var live = window.location.protocol === 'file:' || /[?&]data=cmu(?:&|$)/.test(window.location.search);
    var loadingPreferences = live, preferencesLoaded = !live, preferenceError = '', preferenceAttempt = 0, preferenceTimer = null;
    var preferences = new window.DriveDashPreferences(function (args, callback) {
        if (sdk && sdk.request) {
            sdk.request('preferences', args, callback, 10000);
        } else {
            callback('Preferences service unavailable.');
        }
    });
    var system = {language:'en_US'}, systemPending = false, systemRead = false, systemTimer = null;
    var nativeMenu = !!token, config, stored = null, languageMatch = /[?&]lang=([a-zA-Z_]+)/.exec(window.location.search);
    source = live ? new window.DriveDashLive(function (callback) {
        if (sdk && sdk.request) {
            sdk.request('sample', {}, callback, 5000);
        } else {
            callback('Data reader unavailable.');
        }
    }) : new window.DriveDashDemo();
    var dictionary = window.DriveDashLanguages.en_US;
    function dictionaryFor(code) {
        var all = window.DriveDashLanguages, names, base, i;
        code = code.replace('-', '_');
        if (all[code]) { return all[code]; }
        base = code.split('_')[0]; names = Object.keys(all);
        for (i = 0; i < names.length; i += 1) {
            if (names[i].split('_')[0] === base) { return all[names[i]]; }
        }
        return all.en_US;
    }
    function t(key) { return dictionary[key] || window.DriveDashLanguages.en_US[key] || key; }
    function post(value) { value.token = token; window.parent.postMessage(value,'*'); }
    function designIds() { return skins.list().map(function (skin) { return skin.id; }); }
    try { if (!live) { stored = JSON.parse(window.localStorage.getItem(storageKey) || 'null'); } } catch (ignore) {}
    config = model.settings(stored,designIds(),Object.keys(window.DriveDashLanguages));
    function applyLanguage() {
        language = config.language === 'auto' ? system.language : config.language;
        dictionary = dictionaryFor(language);
        document.documentElement.lang = language.replace('_','-');
        document.documentElement.dir = /^(ar|he)(_|$)/.test(language) ? 'rtl' : 'ltr';
    }
    applyLanguage();
    function applyUnits(units) {
        if (units) {
            if (units.speedUnit === 'kmh' || units.speedUnit === 'mph') { system.speedUnit = units.speedUnit; }
            if (units.tempUnit === 'C' || units.tempUnit === 'F') { system.tempUnit = units.tempUnit; }
            if (typeof units.language === 'string' && /^[a-z]{2,3}(_[a-zA-Z]{2})?$/.test(units.language)) { system.language = units.language; }
        }
    }
    function finishStartup() {
        if (ended || suspended || initialized || loadingPreferences || systemPending) { return; }
        applyLanguage(); initialized = true;
        document.getElementById('stage').style.visibility = 'visible';
        start();
    }
    function requestSystem() {
        var needs = config.language === 'auto' || config.speedUnit === 'auto' || config.tempUnit === 'auto';
        if (!token || systemPending || systemRead || !needs) { return; }
        systemPending = true;
        systemTimer = window.setTimeout(function () {
            if (ended) { return; }
            systemPending = false; systemRead = true; finishStartup();
        }, 5000);
        if (sdk && sdk.getUnits) {
            sdk.getUnits(function (units) {
                if (ended || !systemPending) { return; }
                window.clearTimeout(systemTimer); systemTimer = null;
                systemPending = false; systemRead = true;
                applyUnits(units);
                applyLanguage(); finishStartup();
                if (page === 'gauge') { renderGauge(); } else { renderMenu(); }
            });
        } else {
            window.clearTimeout(systemTimer); systemTimer = null;
            systemPending = false; systemRead = true; finishStartup();
        }
    }
    function save() {
        if (live) {
            if (!preferencesLoaded) { return; }
            preferences.save(config,function (error) {
                preferenceError = error ? 'settingsNotSaved' : '';
                if (!ended && page !== 'gauge') { renderMenu(); }
            });
        } else { try { window.localStorage.setItem(storageKey,JSON.stringify(config)); } catch (ignore) {} }
    }
    function fit() {
        var scale = Math.min(1,(window.innerWidth || 800)/800,(window.innerHeight || 416)/416), stage = document.getElementById('stage');
        stage.style.transform = scale === 1 ? 'none' : 'scale('+scale+')'; stage.style.OTransform = stage.style.transform;
        stage.style.left = Math.max(0,((window.innerWidth || 800)-800*scale)/2)+'px'; stage.style.top = Math.max(0,((window.innerHeight || 416)-416*scale)/2)+'px';
    }
    function renderGauge() {
        if (ended || suspended || !initialized || page !== 'gauge') { return; }
        document.getElementById('settings').style.display = 'block';
        document.getElementById('settings').title = t('settings');
        document.getElementById('settings').setAttribute('aria-label',t('settings'));
        var now = new Date().getTime(), display = model.display(data,config,t,system);
        display.rpm = needle.value(now); display.locale = language;
        skins.get(config.design).draw(context,display,t);
        if (needle.moving(now) && needleTimer === null) {
            needleTimer = window.setTimeout(function () { needleTimer = null; renderGauge(); },33);
        }
        document.getElementById('settings').textContent = t('settings'); document.getElementById('demo').textContent = t(loadingPreferences ? 'loadingSettings' : live ? data && data.available ? 'live' : 'unavailable' : 'demo');
        document.getElementById('gauge').setAttribute('aria-label',t('title')+' - '+t(live ? 'live' : 'demo'));
    }
    function stopNeedle() { window.clearTimeout(needleTimer); needleTimer = null; needle.reset(); }
    function start() { source.start(function (value) {
        data = session.update(value); needle.set(data && data.rpm,new Date().getTime()); renderGauge();
    },config.animated); }
    function rows() {
        var result = [], values, i;
        if (page === 'settings') {
            var settings = [{id:'design',label:t('design'),detail:t(skins.get(config.design).labelKey),caret:true},
                {id:'speed',label:t('speedUnits'),detail:t(config.speedUnit),caret:true},
                {id:'temperature',label:t('temperatureUnits'),detail:config.tempUnit === 'auto' ? t('auto') : t(config.tempUnit === 'F' ? 'fahrenheit' : 'celsius'),caret:true},
                {id:'language',label:t('language'),detail:config.language === 'auto' ? t('auto') : window.DriveDashLanguageNames[config.language],caret:true}];
            if (!preferencesLoaded) { for (i = 0; i < settings.length; i += 1) { settings[i].disabled = true; } }
            if (preferenceError) { settings.splice(0,0,{id:'settingsError',label:t(preferenceError),disabled:true}); }
            if (!live) { settings.splice(4,0,{id:'animated',label:t('animate'),detail:t(config.animated ? 'on' : 'off')}); }
            var skin = skins.get(config.design);
            if (skin.configMenu) { settings.push({id:'skinOptions',label:t('original.options'),caret:true,disabled:!preferencesLoaded}); }
            settings.push({id:'exit',label:t('exit')});
            return settings;
        }
        if (page === 'skinOptions') { return skins.get(config.design).configMenu(skinRoute,config,t).rows;
        } else if (page === 'language') {
            values = ['auto'].concat(Object.keys(window.DriveDashLanguages));
            for (i = 0; i < values.length; i += 1) { result.push({id:values[i],label:(values[i] === 'auto' ? t('auto') : window.DriveDashLanguageNames[values[i]]),radio:true,checkable:true,checked:config.language === values[i]}); }
        } else if (page === 'design') {
            values = skins.list(); for (i = 0; i < values.length; i += 1) { result.push({id:values[i].id,label:t(values[i].labelKey),radio:true,checkable:true,checked:config.design === values[i].id}); }
        } else {
            values = page === 'speed' ? ['auto','kmh','mph'] : ['auto','C','F'];
            for (i = 0; i < values.length; i += 1) { result.push({id:values[i],label:t(values[i] === 'C' ? 'celsius' : values[i] === 'F' ? 'fahrenheit' : values[i]),radio:true,checkable:true,checked:(page === 'speed' ? config.speedUnit : config.tempUnit) === values[i]}); }
        }
        return result;
    }
    function renderMenu() {
        if (ended || suspended) { return; }
        var list = rows(), title = t(page === 'settings' ? 'settings' : page === 'speed' ? 'speedUnits' : page === 'temperature' ? 'temperatureUnits' : page === 'language' ? 'language' : page === 'skinOptions' ? 'original.options' : 'design');
        if (page === 'skinOptions') { title=skins.get(config.design).configMenu(skinRoute,config,t).title; }
        var root = document.getElementById('menu-rows'), i, row, label, detail;
        document.getElementById('settings').textContent = t('settings');
        if (focus >= list.length) { focus = 0; }
        if (nativeMenu) { post({type:'drivedash-native-render',menu:{page:page,title:title,rows:list,index:focus}}); return; }
        document.getElementById('fallback-menu').style.display = 'block'; document.getElementById('menu-title').textContent = title;
        document.getElementById('menu-back').textContent = t('back'); root.innerHTML = '';
        for (i = 0; i < list.length; i += 1) {
            row = document.createElement('div'); row.className = 'menu-row'+(i === focus ? ' selected' : ''); row.setAttribute('role','button');
            label = document.createElement('span'); label.textContent = (list[i].checkable && list[i].checked ? '\u2713 ' : '')+list[i].label; row.appendChild(label);
            detail = document.createElement('span'); detail.className = 'menu-detail'; detail.textContent = list[i].detail || ''; row.appendChild(detail);
            row.onclick = (function (position) { return function () { choose(position); }; }(i)); root.appendChild(row);
        }
    }
    function open(next) { document.getElementById('settings').style.display = 'none'; source.stop(); stopNeedle(); session.pause(); page = next; focus = 0; renderMenu(); }
    function resume() {
        if (nativeMenu) { post({type:'drivedash-native-release'}); }
        if (sdk && sdk.setLayout) { sdk.setLayout('with-status-bar'); }
        document.getElementById('fallback-menu').style.display = 'none'; page = 'gauge'; start();
    }
    function back() { if (page === 'skinOptions') { var previous=skins.get(config.design).configBack(skinRoute);if(previous!==null) { skinRoute=previous;focus=0;renderMenu();return true; } } if (page === 'gauge') { return false; } if (page === 'settings') { resume(); } else { open('settings'); } return true; }
    function choose(position) {
        var row = rows()[position]; if (!row || row.disabled || ended) { return; }
        if (page === 'settings' && row.id === 'exit') { dispose(); if (sdk && sdk.close) { sdk.close(); } return; }
        if (!preferencesLoaded) { return; } focus = position;
        if (page === 'settings') {
            if (row.id === 'animated') { config.animated = !config.animated; save(); renderMenu(); return; }
            if (row.id === 'skinOptions') { skinRoute=''; }
            open(row.id); return;
        }
        if (page === 'skinOptions') { var oldRoute=skinRoute,change=skins.get(config.design).configure(skinRoute,row.id,config);skinRoute=change.route;if(change.changed) { save(); }if(oldRoute!==skinRoute) { focus=0; }renderMenu();return; }
        if (page === 'language') { config.language = row.id; applyLanguage(); } else if (page === 'design') { config.design = row.id; } else if (page === 'speed') { config.speedUnit = row.id; } else { config.tempUnit = row.id; }
        save(); requestSystem(); renderMenu();
    }
    function input(action, phase) {
        if (ended || suspended) { return false; }
        if (!initialized) { return action !== 'back'; }
        if (action === 'back') { return phase === 'press' ? page !== 'gauge' : back(); }
        if (page === 'gauge') { var activeSkin = skins.get(config.design); if (activeSkin.input) { var oldOptions=JSON.stringify(config);if(activeSkin.input(action,phase,config)) { if(oldOptions!==JSON.stringify(config)) { save(); }renderGauge();return true; } } if (action === 'select' && phase !== 'press') { open('settings'); } return true; }
        if (nativeMenu) { post({type:'drivedash-native-input',action:action,phase:phase}); return true; }
        if (phase === 'press') { return true; }
        if (action === 'select') { choose(focus); }
        else if (['up','down','rotateLeft','rotateRight'].indexOf(action) >= 0) { focus = (focus + (action === 'up' || action === 'rotateLeft' ? -1 : 1)+rows().length)%rows().length; renderMenu(); }
        return true;
    }
    function receive(event) {
        var value = event.data;
        if (event.source !== window.parent || !value || value.token !== token || ended) { return; }
        if (value.type === 'drivedash-native-error') { nativeMenu = false; renderMenu(); }
        if (value.type === 'drivedash-native-select') { choose(value.index); }
        if (value.type === 'drivedash-native-focus') { focus = value.index; }
    }
    function dispose() {
        if (ended) { return; } source.stop(); stopNeedle(); session.pause(); window.clearTimeout(systemTimer); window.clearTimeout(preferenceTimer); skins.onInvalidate(null);
        if (nativeMenu) { post({type:'drivedash-native-release'}); } ended = true;
        window.removeEventListener('message',receive,false); window.removeEventListener('resize',fit,false);
    }
    document.getElementById('settings').onclick = function () { if (!ended && !suspended && initialized && page === 'gauge') { open('settings'); } };
    document.getElementById('menu-back').onclick = back;
    window.addEventListener('message',receive,false); window.addEventListener('resize',fit,false); window.addEventListener('unload',dispose,false);
    if (sdk && sdk.setLayout) { sdk.setLayout('with-status-bar'); }
    if (sdk && sdk.onSuspend && sdk.onResume) {
        sdk.onSuspend(function () { suspended = true; source.stop(); stopNeedle(); session.pause(); });
        sdk.onResume(function () {
            if (ended) { return; } suspended = false;
            if (sdk.setLayout) { sdk.setLayout('with-status-bar'); }
            if (!initialized) { finishStartup(); }
            else if (page === 'gauge') { start(); } else { renderMenu(); }
        });
    }
    if (sdk) { sdk.onInput(input); sdk.onDispose(dispose); sdk.ready(); }
    if (document.fonts && document.fonts.ready) { document.fonts.ready.then(function () { renderGauge(); }); }
    fit();
    if (!token && languageMatch) { system.language = languageMatch[1]; applyLanguage(); }
    skins.onInvalidate(function (id) { if (config.design === id) { renderGauge(); } });
    function loadPreferences() {
        if (ended) { return; }
        preferenceAttempt += 1;
        preferences.load(function (error,value) {
            if (ended) { return; }
            if (error && preferenceAttempt < 3) {
                preferenceTimer = window.setTimeout(loadPreferences,preferenceAttempt * 2000);
                return;
            }
            loadingPreferences = false; preferencesLoaded = !error; preferenceError = error ? 'settingsLoadFailed' : '';
            if (!error) { config = model.settings(value,designIds(),Object.keys(window.DriveDashLanguages)); }
            applyLanguage(); requestSystem(); finishStartup();
        });
    }
    if (live) { loadPreferences(); } else { requestSystem(); finishStartup(); }
}());
