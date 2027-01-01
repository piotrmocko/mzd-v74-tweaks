const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict'), test = require('node:test');
const source = fs.readFileSync(path.resolve(__dirname, '../../../tools/preview-gui-services.js'), 'utf8');

function fixture(storage, defaults) {
    const window = {
        mzdPreviewServiceDefaults: defaults || {},
        localStorage: {
            getItem(key) { return storage[key] || null; },
            setItem(key, value) { storage[key] = value; }
        },
        setTimeout(fn) { return setTimeout(fn, 0); },
        setInterval(fn) { return setInterval(fn, 0); },
        clearInterval(id) { clearInterval(id); }
    };
    const document = {
        createElement(name) {
            return {};
        }
    };
    vm.runInNewContext(source, { window: window, document: document, JSON: JSON, Array: Array, Object: Object, Error: Error, String: String });
    return { window: window, services: window.MzdGuiServices };
}

function request(services, operation, args) {
    return new Promise((resolve, reject) => {
        services.request('mzd-tweaks', operation, args, (error, result) => error ? reject(new Error(error)) : resolve(result));
    });
}

test('emulated MZD Tweaks service', async t => {
    const storage = {}, env = fixture(storage, {
        'mzd-tweaks': {
            main_menu_loop: false,
            main_menu_coins_layout: 'ellipse',
            main_menu_coins_size: 100,
            main_menu_coins_glow: true,
            main_menu_com_aa_cp: false,
            main_menu_nav_aa_cp: false,
            main_menu_ent_first_source: false,
            sharper_text: false,
            list_loop: false,
            list_beep: true,
            short_delay: false,
            statusbar_date: 'off',
            nav_notification: true,
            aa_cp_notification: true,
            bluetooth_notification: true,
            nav_sd_notification: true,
            theme: 'red'
        }
    });

    await t.test('populates window.mzdTweaks and returns default settings', async () => {
        assert.equal(env.window.mzdTweaks.main_menu_loop, false);
        assert.equal(env.window.mzdTweaks.main_menu_coins_layout, 'ellipse');
        assert.equal(env.window.mzdTweaks.main_menu_coins_size, 100);
        assert.equal(env.window.mzdTweaks.main_menu_coins_glow, true);
        assert.equal(env.window.mzdTweaks.main_menu_com_aa_cp, false);
        assert.equal(env.window.mzdTweaks.main_menu_nav_aa_cp, false);
        assert.equal(env.window.mzdTweaks.main_menu_ent_first_source, false);
        assert.equal(env.window.mzdTweaks.sharper_text, false);
        assert.equal(env.window.mzdTweaks.list_loop, false);
        assert.equal(env.window.mzdTweaks.list_beep, true);
        assert.equal(env.window.mzdTweaks.short_delay, false);
        assert.equal(env.window.mzdTweaks.statusbar_date, 'off');
        assert.equal(env.window.mzdTweaks.nav_notification, true);
        assert.equal(env.window.mzdTweaks.aa_cp_notification, true);
        assert.equal(env.window.mzdTweaks.bluetooth_notification, true);
        assert.equal(env.window.mzdTweaks.nav_sd_notification, true);
        assert.equal(env.window.mzdTweaks.theme, 'red');

        const res = await request(env.services, 'get', {});
        assert.equal(res.settings.main_menu_loop, false);
        assert.equal(res.settings.main_menu_coins_layout, 'ellipse');
        assert.equal(res.settings.main_menu_coins_size, 100);
        assert.equal(res.settings.main_menu_coins_glow, true);
        assert.equal(res.settings.main_menu_com_aa_cp, false);
        assert.equal(res.settings.main_menu_nav_aa_cp, false);
        assert.equal(res.settings.main_menu_ent_first_source, false);
        assert.equal(res.settings.sharper_text, false);
        assert.equal(res.settings.list_loop, false);
        assert.equal(res.settings.list_beep, true);
        assert.equal(res.settings.short_delay, false);
        assert.equal(res.settings.statusbar_date, 'off');
        assert.equal(res.settings.nav_notification, true);
        assert.equal(res.settings.aa_cp_notification, true);
        assert.equal(res.settings.bluetooth_notification, true);
        assert.equal(res.settings.nav_sd_notification, true);
        assert.equal(res.settings.theme, 'red');
    });

    await t.test('updates setting, applies in-flight global and persists', async () => {
        const updated = await request(env.services, 'set', { key: 'main_menu_loop', value: true });
        assert.equal(updated.settings.main_menu_loop, true);
        assert.equal(env.window.mzdTweaks.main_menu_loop, true);

        const updatedNav = await request(env.services, 'set', { key: 'nav_notification', value: false });
        assert.equal(updatedNav.settings.nav_notification, false);
        assert.equal(env.window.mzdTweaks.nav_notification, false);

        const updatedAaCp = await request(env.services, 'set', { key: 'aa_cp_notification', value: false });
        assert.equal(updatedAaCp.settings.aa_cp_notification, false);
        assert.equal(env.window.mzdTweaks.aa_cp_notification, false);

        const updatedBt = await request(env.services, 'set', { key: 'bluetooth_notification', value: false });
        assert.equal(updatedBt.settings.bluetooth_notification, false);
        assert.equal(env.window.mzdTweaks.bluetooth_notification, false);

        const updatedNavSd = await request(env.services, 'set', { key: 'nav_sd_notification', value: false });
        assert.equal(updatedNavSd.settings.nav_sd_notification, false);
        assert.equal(env.window.mzdTweaks.nav_sd_notification, false);

        const updatedMainMenuCom = await request(env.services, 'set', { key: 'main_menu_com_aa_cp', value: true });
        assert.equal(updatedMainMenuCom.settings.main_menu_com_aa_cp, true);
        assert.equal(env.window.mzdTweaks.main_menu_com_aa_cp, true);

        const updatedMainMenuNav = await request(env.services, 'set', { key: 'main_menu_nav_aa_cp', value: true });
        assert.equal(updatedMainMenuNav.settings.main_menu_nav_aa_cp, true);
        assert.equal(env.window.mzdTweaks.main_menu_nav_aa_cp, true);

        const updatedMainMenuEnt = await request(env.services, 'set', { key: 'main_menu_ent_first_source', value: true });
        assert.equal(updatedMainMenuEnt.settings.main_menu_ent_first_source, true);
        assert.equal(env.window.mzdTweaks.main_menu_ent_first_source, true);

        assert.equal(env.window.mzdTweaks.main_menu_set_opens, 'settings');
        const updatedSetOpens = await request(env.services, 'set', { key: 'main_menu_set_opens', value: 'vehicle' });
        assert.equal(updatedSetOpens.settings.main_menu_set_opens, 'vehicle');
        assert.equal(env.window.mzdTweaks.main_menu_set_opens, 'vehicle');
        await assert.rejects(request(env.services, 'set', { key: 'main_menu_set_opens', value: 'phone' }), /Invalid setting value/);

        const updatedSharperText = await request(env.services, 'set', { key: 'sharper_text', value: true });
        assert.equal(updatedSharperText.settings.sharper_text, true);
        assert.equal(env.window.mzdTweaks.sharper_text, true);

        // Verify persistence across reload
        const reloaded = fixture(storage);
        assert.equal(reloaded.window.mzdTweaks.main_menu_loop, true);
        assert.equal(reloaded.window.mzdTweaks.main_menu_com_aa_cp, true);
        assert.equal(reloaded.window.mzdTweaks.main_menu_nav_aa_cp, true);
        assert.equal(reloaded.window.mzdTweaks.main_menu_ent_first_source, true);
        assert.equal(reloaded.window.mzdTweaks.sharper_text, true);
        assert.equal(reloaded.window.mzdTweaks.main_menu_set_opens, 'vehicle');
        const fetched = await request(reloaded.services, 'get', {});
        assert.equal(fetched.settings.main_menu_loop, true);
        assert.equal(fetched.settings.main_menu_com_aa_cp, true);
        assert.equal(fetched.settings.main_menu_nav_aa_cp, true);
        assert.equal(fetched.settings.main_menu_ent_first_source, true);
        assert.equal(fetched.settings.sharper_text, true);
    });

    await t.test('status bar date is one of four modes', async () => {
        for (const mode of ['weekday', 'month_text', 'month_numeric', 'off']) {
            const updated = await request(env.services, 'set', { key: 'statusbar_date', value: mode });
            assert.equal(updated.settings.statusbar_date, mode);
            assert.equal(env.window.mzdTweaks.statusbar_date, mode);
        }
        for (const bad of [true, false, 'on', 'stacked']) {
            await assert.rejects(() => request(env.services, 'set', { key: 'statusbar_date', value: bad }), /Invalid setting/);
        }
    });

    await t.test('rejects invalid key, type, and out-of-allowlist values', async () => {
        await assert.rejects(
            () => request(env.services, 'set', { key: 'nonexistent', value: true }),
            /Invalid setting/
        );
        await assert.rejects(
            () => request(env.services, 'set', { key: 'list_loop', value: 'yes' }),
            /Invalid setting/
        );
        await assert.rejects(
            () => request(env.services, 'set', { key: 'theme', value: 123 }),
            /Invalid setting/
        );
        await assert.rejects(
            () => request(env.services, 'set', { key: 'theme', value: 'neon' }),
            /Invalid setting/
        );
        await assert.rejects(
            () => request(env.services, 'set', { key: 'main_menu_coins_layout', value: 'round' }),
            /Invalid setting/
        );
        await assert.rejects(
            () => request(env.services, 'set', { key: 'main_menu_coins_layout', value: true }),
            /Invalid setting/
        );
        await assert.rejects(
            () => request(env.services, 'set', { key: 'main_menu_icons', value: 'chrome' }),
            /Invalid setting/
        );
        await assert.rejects(
            () => request(env.services, 'set', { key: 'icon_pack', value: 'chrome' }),
            /Invalid setting/
        );
        await assert.rejects(
            () => request(env.services, 'set', { key: 'main_menu_coins_size', value: 25 }),
            /Invalid setting/
        );
        await assert.rejects(
            () => request(env.services, 'set', { key: 'main_menu_coins_size', value: '80' }),
            /Invalid setting/
        );
    });

    await t.test('updates theme, coins layout, and coins size settings and applies globals', async () => {
        const updatedTheme = await request(env.services, 'set', { key: 'theme', value: 'blue' });
        assert.equal(updatedTheme.settings.theme, 'blue');
        assert.equal(env.window.mzdTweaks.theme, 'blue');

        const soulRed = await request(env.services, 'set', { key: 'theme', value: 'soul_red' });
        assert.equal(soulRed.settings.theme, 'soul_red');

        const updatedIcons = await request(env.services, 'set', { key: 'main_menu_icons', value: 'solid' });
        assert.equal(updatedIcons.settings.main_menu_icons, 'solid');
        assert.equal(env.window.mzdTweaks.main_menu_icons, 'solid');

        const factoryIcons = await request(env.services, 'set', { key: 'main_menu_icons', value: 'stock' });
        assert.equal(factoryIcons.settings.main_menu_icons, 'stock');

        const updatedPack = await request(env.services, 'set', { key: 'icon_pack', value: 'light' });
        assert.equal(updatedPack.settings.icon_pack, 'light');
        assert.equal(env.window.mzdTweaks.icon_pack, 'light');

        const updatedLayout = await request(env.services, 'set', { key: 'main_menu_coins_layout', value: 'flat' });
        assert.equal(updatedLayout.settings.main_menu_coins_layout, 'flat');
        assert.equal(env.window.mzdTweaks.main_menu_coins_layout, 'flat');

        const updatedSize80 = await request(env.services, 'set', { key: 'main_menu_coins_size', value: 80 });
        assert.equal(updatedSize80.settings.main_menu_coins_size, 80);
        assert.equal(env.window.mzdTweaks.main_menu_coins_size, 80);

        const updatedSize60 = await request(env.services, 'set', { key: 'main_menu_coins_size', value: 60 });
        assert.equal(updatedSize60.settings.main_menu_coins_size, 60);
        assert.equal(env.window.mzdTweaks.main_menu_coins_size, 60);

        const verticalLayout = await request(env.services, 'set', { key: 'main_menu_coins_layout', value: 'vertical' });
        assert.equal(verticalLayout.settings.main_menu_coins_layout, 'vertical');
        assert.equal(verticalLayout.settings.main_menu_coins_size, 60, 'the layout does not change the saved size');

        const restoredLayout = await request(env.services, 'set', { key: 'main_menu_coins_layout', value: 'ellipse' });
        assert.equal(restoredLayout.settings.main_menu_coins_layout, 'ellipse');
        assert.equal(env.window.mzdTweaks.main_menu_coins_layout, 'ellipse');

        const updatedMainMenuCustom = await request(env.services, 'set', { key: 'main_menu_order_custom', value: true });
        assert.equal(updatedMainMenuCustom.settings.main_menu_order_custom, true);
        assert.equal(env.window.mzdTweaks.main_menu_order_custom, true);

        const updatedMainMenuOrder = await request(env.services, 'set', {
            key: 'main_menu_order',
            value: {
                main_menu_set: 0,
                main_menu_nav: 1,
                main_menu_com: 2,
                main_menu_ent: 3,
                main_menu_app: 4
            }
        });
        assert.equal(updatedMainMenuOrder.settings.main_menu_order.main_menu_set, 0);
        assert.equal(updatedMainMenuOrder.settings['main_menu_order.main_menu_set'], 0);
        assert.equal(env.window.mzdTweaks.main_menu_order.main_menu_app, 4);
    });

    await t.test('sanitizes invalid stored or initial values against allowlists', async () => {
        const badStorage = {
            'mzd-preview-mzd-tweaks': JSON.stringify({
                theme: 'neon',
                main_menu_coins_layout: 'round',
                main_menu_coins_size: 25,
                main_menu_loop: 'invalid'
            })
        };
        const sanitized = fixture(badStorage, {
            'mzd-tweaks': {
                theme: 'bogus',
                main_menu_coins_layout: 'circle',
                main_menu_coins_size: 50
            }
        });
        assert.equal(sanitized.window.mzdTweaks.theme, 'red');
        assert.equal(sanitized.window.mzdTweaks.main_menu_coins_layout, 'ellipse');
        assert.equal(sanitized.window.mzdTweaks.main_menu_coins_size, 100);
        assert.equal(sanitized.window.mzdTweaks.main_menu_loop, false);
        const res = await request(sanitized.services, 'get', {});
        assert.equal(res.settings.theme, 'red');
        assert.equal(res.settings.main_menu_coins_layout, 'ellipse');
        assert.equal(res.settings.main_menu_coins_size, 100);
    });
});

test('emulated Vehicle Monitor service keeps settings saved by an older preview', async () => {
    const storage = { 'mzd-preview-fuel-consumption-values': JSON.stringify({ button_side: 'right', gauge_1: 'oil' }) };
    const services = fixture(storage).services;
    const ask = (operation, args) => new Promise((resolve, reject) => {
        services.request('fuel-consumption-values', operation, args, (error, result) => error ? reject(new Error(error)) : resolve(result.settings));
    });
    let settings = await ask('get', {});
    assert.equal(settings.button_side, 'right'); assert.equal(settings.gauge_4, 'rpm', 'a newer key has its default');
    settings = await ask('set', { key: 'gauge_4', value: 'oil' });
    assert.equal(settings.gauge_4, 'oil'); assert.equal(JSON.parse(storage['mzd-preview-fuel-consumption-values']).gauge_4, 'oil');
});
