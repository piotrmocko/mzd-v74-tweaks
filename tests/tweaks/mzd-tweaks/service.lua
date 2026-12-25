-- MZD Tweaks settings service (usb/tweaks/mzd-tweaks/assets/service/entry.lua)
-- with an in-memory files table. Isolated evidence only; no CMU.
-- Run: lua5.1 tests/tweaks/mzd-tweaks/service.lua <path to entry.lua>
local entry = assert(arg[1], 'usage: service.lua <entry.lua>')
local factory = assert(loadfile(entry))()

local SETTINGS_PATH = '/data/mzd-tweaks/settings.js'

-- others: other files by path (the installed Fuel Consumption Ending Screen package).
local function fake_files(initial, others)
    local fs = { content = initial, temp = nil, fail = nil, serial = 0, syncs = 0, others = others or {}, reads = {} }
    fs.exists = function(path)
        if fs.others[path] ~= nil then return true end
        return path:match('%.tmp$') and fs.temp ~= nil or (path == SETTINGS_PATH and fs.content ~= nil)
    end
    fs.read = function(path, limit)
        fs.reads[#fs.reads + 1] = path
        if path ~= SETTINGS_PATH then
            local other = fs.others[path]
            if other == nil then error('Missing path: ' .. path, 0) end
            assert(#other <= limit, 'File is too large.')
            return other
        end
        assert(fs.content, 'Cannot read file.')
        assert(#fs.content <= limit, 'File is too large.')
        return fs.content
    end
    fs.write_new = function(path, value)
        if fs.fail == 'write_new' then error('Injected write_new failure', 0) end
        assert(fs.temp == nil, 'Temp file already exists.')
        fs.temp = value
    end
    fs.rename = function(source, target)
        if fs.fail == 'rename' then error('Injected rename failure', 0) end
        assert(fs.temp, 'Cannot publish file.')
        fs.content = fs.temp
        fs.temp = nil
    end
    fs.remove_if_exists = function(path)
        if path:match('%.tmp$') then fs.temp = nil else fs.content = nil end
    end
    fs.sync_directory = function() fs.syncs = fs.syncs + 1 end
    fs.random = function() fs.serial = fs.serial + 1; return 'r' .. fs.serial end
    fs.write_atomic = function(target, value, staging_dir)
        local tmp = (staging_dir and fs.exists(staging_dir) and (staging_dir .. '/settings.' .. fs.random() .. '.tmp'))
            or (target .. '.' .. fs.random() .. '.tmp')
        local ok, err = pcall(function()
            fs.write_new(tmp, value)
            fs.rename(tmp, target)
        end)
        if not ok then
            pcall(fs.remove_if_exists, tmp)
            error(err, 0)
        end
        fs.sync_directory(target:match('^(.*)/[^/]+$'))
    end
    return fs
end

local function service(fs)
    return factory({ files = fs, config = SETTINGS_PATH })
end

local function same(actual, expected, message)
    for k, v in pairs(expected) do
        if type(v) == 'table' then
            if type(actual[k]) ~= 'table' then error(message .. ': ' .. k .. ' is not a table', 2) end
            same(actual[k], v, message .. '.' .. k)
        elseif actual[k] ~= v then
            error(message .. ': ' .. k .. ' is ' .. tostring(actual[k]), 2)
        end
    end
    for k in pairs(actual) do
        if expected[k] == nil then error(message .. ': unexpected ' .. k, 2) end
    end
end

local AUDIO_KEYS = {
    'audio_traffic_info',
    'audio_fm_radio',
    'audio_am_radio',
    'audio_dab',
    'audio_sat_radio',
    'audio_xm_audio',
    'audio_aha_radio',
    'audio_pandora',
    'audio_stitcher',
    'audio_bt_audio',
    'audio_car_play_wifi',
    'audio_car_play',
    'audio_android_auto',
    'audio_usb_a',
    'audio_usb_b',
    'audio_cd',
    'audio_aux_in',
    'audio_dvd',
    'audio_tv'
}

local MAIN_MENU_KEYS = {
    'main_menu_app',
    'main_menu_ent',
    'main_menu_com',
    'main_menu_nav',
    'main_menu_set'
}

local DEFAULTS = {
    main_menu_loop = false,
    main_menu_coins_layout = 'ellipse',
    main_menu_coins_size = 100,
    main_menu_coins_glow = true,
    main_menu_com_aa_cp = false,
    main_menu_nav_aa_cp = false,
    main_menu_ent_first_source = false,
    list_loop = false,
    list_beep = true,
    short_delay = false,
    statusbar_date = 'off',
    nav_notification = true,
    aa_cp_notification = true,
    bluetooth_notification = true,
    theme = 'red',
    audio_startup_source = 'stock',
    main_menu_order_custom = false,
    usb_reconnect_notification = true,
    audio_order_custom = false,
    sharper_text = false,
    fuel_ending_delay = 7
}
local DEFAULT_MAIN_MENU_ORDER = {}
for i, k in ipairs(MAIN_MENU_KEYS) do
    DEFAULTS['main_menu_order.' .. k] = i - 1
    DEFAULT_MAIN_MENU_ORDER[k] = i - 1
end
DEFAULTS.main_menu_order = DEFAULT_MAIN_MENU_ORDER
local DEFAULT_AUDIO_ORDER = {}
for i, k in ipairs(AUDIO_KEYS) do
    DEFAULTS['audio_order.' .. k] = i - 1
    DEFAULT_AUDIO_ORDER[k] = i - 1
end
DEFAULTS.audio_order = DEFAULT_AUDIO_ORDER

local function js(a, b, c, d, custom, audio_table, statusbar_date, theme, main_menu_coins_glow, coins_size, coins_layout, bluetooth_notification, main_menu_custom, main_menu_table, fuel_delay, nav_notification, aa_cp_notification, usb_notification, main_menu_com_aa_cp, main_menu_nav_aa_cp, main_menu_ent_first_source, sharper_text)
    usb_notification = usb_notification or 'true'
    main_menu_coins_glow = main_menu_coins_glow or 'true'
    main_menu_com_aa_cp = main_menu_com_aa_cp or 'false'
    main_menu_nav_aa_cp = main_menu_nav_aa_cp or 'false'
    main_menu_ent_first_source = main_menu_ent_first_source or 'false'
    sharper_text = sharper_text or 'false'
    custom = custom or 'false'
    main_menu_custom = main_menu_custom or 'false'
    theme = theme or 'red'
    coins_size = coins_size or 100
    coins_layout = coins_layout or 'ellipse'
    nav_notification = nav_notification or 'true'
    aa_cp_notification = aa_cp_notification or 'true'
    bluetooth_notification = bluetooth_notification or 'true'
    local lines = {
        'window.mzdTweaks = {',
        '    "main_menu_loop": ' .. a .. ',',
        '    "main_menu_coins_glow": ' .. main_menu_coins_glow .. ',',
        '    "main_menu_com_aa_cp": ' .. main_menu_com_aa_cp .. ',',
        '    "main_menu_nav_aa_cp": ' .. main_menu_nav_aa_cp .. ',',
        '    "main_menu_ent_first_source": ' .. main_menu_ent_first_source .. ',',
        '    "list_loop": ' .. b .. ',',
        '    "list_beep": ' .. c .. ',',
        '    "short_delay": ' .. d .. ',',
        '    "nav_notification": ' .. nav_notification .. ',',
        '    "aa_cp_notification": ' .. aa_cp_notification .. ',',
        '    "bluetooth_notification": ' .. bluetooth_notification .. ',',
        '    "main_menu_order_custom": ' .. main_menu_custom .. ',',
        '    "usb_reconnect_notification": ' .. usb_notification .. ',',
        '    "audio_order_custom": ' .. custom .. ',',
        '    "sharper_text": ' .. sharper_text .. ',',
        '    "statusbar_date": "' .. (statusbar_date or 'off') .. '",',
        '    "main_menu_coins_layout": "' .. coins_layout .. '",',
        '    "main_menu_coins_size": ' .. tostring(coins_size) .. ',',
        '    "theme": "' .. theme .. '",',
        '    "audio_startup_source": "stock",',
        '    "fuel_ending_delay": ' .. tostring(fuel_delay or 7) .. ',',
        '    "main_menu_order": {'
    }
    for i, k in ipairs(MAIN_MENU_KEYS) do
        local val = (main_menu_table and main_menu_table[k] ~= nil) and main_menu_table[k] or (i - 1)
        local comma = (i < #MAIN_MENU_KEYS) and ',' or ''
        lines[#lines + 1] = '        "' .. k .. '": ' .. tostring(val) .. comma
    end
    lines[#lines + 1] = '    },'
    lines[#lines + 1] = '    "audio_order": {'
    for i, k in ipairs(AUDIO_KEYS) do
        local val = (audio_table and audio_table[k] ~= nil) and audio_table[k] or (i - 1)
        local comma = (i < #AUDIO_KEYS) and ',' or ''
        lines[#lines + 1] = '        "' .. k .. '": ' .. tostring(val) .. comma
    end
    lines[#lines + 1] = '    }'
    lines[#lines + 1] = '};'
    return table.concat(lines, '\n') .. '\n'
end

-- Defaults without a file; get writes settings.js so the next boot has it.
do
    local fs = fake_files()
    same(service(fs).request('get').settings, DEFAULTS, 'defaults')
    assert(fs.content == js('false', 'false', 'true', 'false'), 'get creates settings.js')
    assert(fs.temp == nil)
end

-- Parsing boolean values and audio order from JS object.
do
    local custom_audio = {}
    for i, k in ipairs(AUDIO_KEYS) do
        custom_audio[k] = #AUDIO_KEYS - i
    end
    local custom_js = js('true', 'false', 'false', 'true', 'true', custom_audio, nil, nil, 'false', nil, nil, nil, nil, nil, nil, nil, nil, 'false', 'true', 'true', 'true')
    local expected = {
        main_menu_loop = true,
        main_menu_coins_layout = 'ellipse',
        main_menu_coins_size = 100,
        main_menu_coins_glow = false,
        main_menu_com_aa_cp = true,
        main_menu_nav_aa_cp = true,
        main_menu_ent_first_source = true,
        list_loop = false,
        list_beep = false,
        short_delay = true,
        statusbar_date = 'off',
        nav_notification = true,
        aa_cp_notification = true,
        bluetooth_notification = true,
        theme = 'red',
        audio_startup_source = 'stock',
        main_menu_order_custom = false,
        main_menu_order = DEFAULT_MAIN_MENU_ORDER,
        usb_reconnect_notification = false,
        audio_order_custom = true,
        sharper_text = false,
        fuel_ending_delay = 7,
        audio_order = custom_audio
    }
    for i, k in ipairs(MAIN_MENU_KEYS) do
        expected['main_menu_order.' .. k] = i - 1
    end
    for _, k in ipairs(AUDIO_KEYS) do
        expected['audio_order.' .. k] = custom_audio[k]
    end
    same(service(fake_files(custom_js)).request('get').settings, expected, 'parsed')
end

-- Corrupt settings file auto-heals to defaults and writes valid defaults back to file
do
    local corrupt_js = 'window.mzdTweaks = { corrupt syntax ...'
    local fs = fake_files(corrupt_js)
    local svc = service(fs)
    local res = svc.request('get')
    same(res.settings, DEFAULTS, 'corrupt file heals to defaults')
    assert(fs.content:match('"main_menu_loop"%s*:%s*false'), 'valid defaults rewritten to disk')
end

-- Validating audio_order values: accept only integers from 0 to #AUDIO_KEYS - 1
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)

    -- Non-integer refused
    local ok, err = pcall(svc.request, 'set', { key = 'audio_order', value = { audio_fm_radio = 1.5 } })
    assert(not ok and tostring(err):match('Invalid setting value'), 'fractional value refused: ' .. tostring(err))

    -- Negative number refused
    ok, err = pcall(svc.request, 'set', { key = 'audio_order', value = { audio_fm_radio = -1 } })
    assert(not ok and tostring(err):match('Invalid setting value'), 'negative index refused: ' .. tostring(err))

    -- Out of bounds (> #AUDIO_KEYS - 1) refused
    ok, err = pcall(svc.request, 'set', { key = 'audio_order', value = { audio_fm_radio = #AUDIO_KEYS } })
    assert(not ok and tostring(err):match('Invalid setting value'), 'out of range index refused: ' .. tostring(err))

    -- Unknown audio source key refused
    ok, err = pcall(svc.request, 'set', { key = 'audio_order', value = { audio_unknown_src = 0 } })
    assert(not ok and tostring(err):match('Invalid setting value'), 'unknown audio source key refused: ' .. tostring(err))
end

-- set writes settings.js in the format resident.js expects.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local expected = {}
    for k, v in pairs(DEFAULTS) do expected[k] = v end
    expected.list_loop = true
    same(svc.request('set', { key = 'list_loop', value = true }).settings, expected, 'set result')
    assert(fs.content == js('false', 'true', 'true', 'false'), 'js written')
    assert(fs.syncs > 0, 'the directory is synced')
    assert(fs.temp == nil, 'no temp file remains')
    same(service(fs).request('get').settings, expected, 'a fresh service reads it back')
end

-- set main_menu_coins_glow toggles main menu icon glow.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local res = svc.request('set', { key = 'main_menu_coins_glow', value = false })
    assert(res.settings.main_menu_coins_glow == false)
    assert(fs.content:match('"main_menu_coins_glow"%s*:%s*false'))
end

-- set audio_order_custom toggles feature flag.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local res = svc.request('set', { key = 'audio_order_custom', value = true })
    assert(res.settings.audio_order_custom == true)
    assert(fs.content:match('"audio_order_custom"%s*:%s*true'))
end

-- set nav_notification toggles current street notification.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local res = svc.request('set', { key = 'nav_notification', value = false })
    assert(res.settings.nav_notification == false)
    assert(fs.content:match('"nav_notification"%s*:%s*false'))
end

-- set aa_cp_notification toggles AA/CP connection notification.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local res = svc.request('set', { key = 'aa_cp_notification', value = false })
    assert(res.settings.aa_cp_notification == false)
    assert(fs.content:match('"aa_cp_notification"%s*:%s*false'))
end

-- set bluetooth_notification toggles bluetooth connection notification.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local res = svc.request('set', { key = 'bluetooth_notification', value = false })
    assert(res.settings.bluetooth_notification == false)
    assert(fs.content:match('"bluetooth_notification"%s*:%s*false'))
end

-- set audio_order updates the reordered items.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local full_order = {}
    for i, k in ipairs(AUDIO_KEYS) do
        full_order[k] = i - 1
    end
    full_order.audio_fm_radio = 5
    full_order.audio_am_radio = 0
    local res = svc.request('set', { key = 'audio_order', value = full_order })
    assert(res.settings['audio_order.audio_fm_radio'] == 5)
    assert(res.settings['audio_order.audio_am_radio'] == 0)
    assert(res.settings.audio_order.audio_fm_radio == 5)
    assert(res.settings.audio_order.audio_am_radio == 0)

    -- Partial order missing required keys is refused
    local ok, err = pcall(svc.request, 'set', { key = 'audio_order', value = { audio_fm_radio = 5 } })
    assert(not ok and tostring(err):match('Invalid setting value'), 'partial order refused: ' .. tostring(err))
end

-- set main_menu_order saves and rejects invalid/partial orders.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local res = svc.request('set', { key = 'main_menu_order_custom', value = true })
    assert(res.settings.main_menu_order_custom == true)

    local new_order = {
        main_menu_app = 4,
        main_menu_ent = 3,
        main_menu_com = 2,
        main_menu_nav = 1,
        main_menu_set = 0
    }
    res = svc.request('set', { key = 'main_menu_order', value = new_order })
    assert(res.settings.main_menu_order.main_menu_set == 0)
    assert(res.settings['main_menu_order.main_menu_app'] == 4)

    local ok, err = pcall(svc.request, 'set', { key = 'main_menu_order', value = { main_menu_app = 0 } })
    assert(not ok and tostring(err):match('Invalid setting value'), 'partial main_menu_order refused: ' .. tostring(err))

    ok, err = pcall(svc.request, 'set', { key = 'main_menu_order', value = {
        main_menu_app = 5, main_menu_ent = 1, main_menu_com = 2, main_menu_nav = 3, main_menu_set = 4
    } })
    assert(not ok and tostring(err):match('Invalid setting value'), 'out-of-range main_menu_order refused: ' .. tostring(err))
end

-- Unknown keys, bad values and unknown operations are refused; nothing changes.
do
    local initial = js('false', 'false', 'true', 'false')
    local fs = fake_files(initial)
    local svc = service(fs)
    local ok, err = pcall(svc.request, 'set', { key = 'list_lop', value = true })
    assert(not ok and tostring(err):match('Unknown setting: list_lop'), 'unknown key refused: ' .. tostring(err))
    ok, err = pcall(svc.request, 'set', { value = true })
    assert(not ok and tostring(err):match('Unknown setting'), 'missing key refused')
    ok, err = pcall(svc.request, 'set', { key = 'list_loop', value = 'true' })
    assert(not ok and tostring(err):match('Invalid setting value'), 'non-boolean refused')
    ok, err = pcall(svc.request, 'set', { key = 'audio_order', value = 'not-a-table' })
    assert(not ok and tostring(err):match('Invalid setting value'), 'non-table audio_order refused')
    ok = pcall(svc.request, 'set', 'list_loop')
    assert(not ok, 'non-table arguments refused')
    ok, err = pcall(svc.request, 'drop', {})
    assert(not ok and tostring(err):match('Unknown operation: drop'), 'unknown operation refused')
    assert(fs.content == initial, 'file unchanged')
end

-- set theme saves valid theme and rejects invalid theme.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local expected = {}
    for k, v in pairs(DEFAULTS) do expected[k] = v end
    expected.theme = 'blue'
    same(svc.request('set', { key = 'theme', value = 'blue' }).settings, expected, 'theme set to blue')
    assert(fs.content == js('false', 'false', 'true', 'false', 'false', nil, nil, 'blue'), 'theme blue written')

    -- Invalid theme string refused
    local ok, err = pcall(svc.request, 'set', { key = 'theme', value = 'neon' })
    assert(not ok and tostring(err):match('Invalid setting value'), 'invalid theme refused: ' .. tostring(err))

    -- Non-string refused
    ok, err = pcall(svc.request, 'set', { key = 'theme', value = 123 })
    assert(not ok and tostring(err):match('Invalid setting value'), 'numeric theme refused')
end

-- set main_menu_coins_size saves valid size and rejects invalid size.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local expected = {}
    for k, v in pairs(DEFAULTS) do expected[k] = v end
    expected.main_menu_coins_size = 80
    same(svc.request('set', { key = 'main_menu_coins_size', value = 80 }).settings, expected, 'coins size set to 80')
    assert(fs.content == js('false', 'false', 'true', 'false', 'false', nil, nil, 'red', 'true', 80), 'coins size 80 written')

    expected.main_menu_coins_size = 60
    same(svc.request('set', { key = 'main_menu_coins_size', value = 60 }).settings, expected, 'coins size set to 60')
    assert(fs.content == js('false', 'false', 'true', 'false', 'false', nil, nil, 'red', 'true', 60), 'coins size 60 written')

    -- Invalid coins size refused
    local ok, err = pcall(svc.request, 'set', { key = 'main_menu_coins_size', value = 25 })
    assert(not ok and tostring(err):match('Invalid setting value'), 'invalid coins size refused: ' .. tostring(err))

    -- Non-number (string) refused
    ok, err = pcall(svc.request, 'set', { key = 'main_menu_coins_size', value = '80' })
    assert(not ok and tostring(err):match('Invalid setting value'), 'string coins size refused')
end

-- set main_menu_coins_layout saves valid layout and rejects invalid layout.
do
    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local expected = {}
    for k, v in pairs(DEFAULTS) do expected[k] = v end
    expected.main_menu_coins_layout = 'flat'
    same(svc.request('set', { key = 'main_menu_coins_layout', value = 'flat' }).settings, expected, 'coins layout set to flat')
    assert(fs.content == js('false', 'false', 'true', 'false', 'false', nil, nil, 'red', 'true', 100, 'flat'), 'coins layout flat written')

    -- Invalid layout refused
    local ok, err = pcall(svc.request, 'set', { key = 'main_menu_coins_layout', value = 'round' })
    assert(not ok and tostring(err):match('Invalid setting value'), 'invalid coins layout refused: ' .. tostring(err))

    -- Non-string refused
    ok, err = pcall(svc.request, 'set', { key = 'main_menu_coins_layout', value = true })
    assert(not ok and tostring(err):match('Invalid setting value'), 'boolean coins layout refused')
end

-- A failed write of the temp file leaves the saved file untouched.
do
    local initial = js('false', 'false', 'true', 'false')
    local fs = fake_files(initial)
    fs.fail = 'write_new'
    local ok = pcall(service(fs).request, 'set', { key = 'short_delay', value = true })
    assert(not ok, 'the save fails')
    assert(fs.content == initial, 'js untouched')
    assert(fs.temp == nil, 'the temp file is removed')
end

-- A failed publish of settings.js leaves the saved file untouched.
do
    local initial = js('false', 'false', 'true', 'false')
    local fs = fake_files(initial)
    fs.fail = 'rename'
    local ok, err = pcall(service(fs).request, 'set', { key = 'main_menu_loop', value = true })
    assert(not ok and tostring(err):match('Injected rename failure'), 'the original error is raised: ' .. tostring(err))
    assert(fs.content == initial, 'js untouched')
    assert(fs.temp == nil, 'the temp file is removed')
end

-- set refuses when existing settings.js is unreadable or malformed, leaving it untouched.
do
    local corrupt_js = 'window.mzdTweaks = { corrupt syntax ...'
    local fs = fake_files(corrupt_js)
    local svc = service(fs)
    for _, req in ipairs({
        { key = 'main_menu_loop', value = true },
        { key = 'theme', value = 'blue' },
        { key = 'main_menu_coins_size', value = 80 },
        { key = 'main_menu_coins_layout', value = 'flat' },
        { key = 'statusbar_date', value = 'weekday' },
        { key = 'fuel_ending_delay', value = 10 }
    }) do
        local ok, err = pcall(svc.request, 'set', req)
        assert(not ok and tostring(err):match('Cannot read saved settings'), 'malformed file refuses set for ' .. req.key)
    end
    local valid_order = {}
    for i, k in ipairs(AUDIO_KEYS) do valid_order[k] = i - 1 end
    local ok_audio, err_audio = pcall(svc.request, 'set', { key = 'audio_order', value = valid_order })
    assert(not ok_audio and tostring(err_audio):match('Cannot read saved settings'), 'malformed file refuses set for audio_order')
    assert(fs.content == corrupt_js, 'malformed file left untouched by set')

    local saved_js = js('true', 'false', 'true', 'false')
    local fs_io = fake_files(saved_js)
    fs_io.read = function() error('Injected I/O read failure', 0) end
    local svc_io = service(fs_io)
    local ok, err = pcall(svc_io.request, 'set', { key = 'theme', value = 'blue' })
    assert(not ok and tostring(err):match('Cannot read saved settings'), 'unreadable file refuses set')
    assert(fs_io.content == saved_js, 'unreadable file left untouched by set')
end

-- Status bar date: four modes; true/false from older files read as weekday/off.
do
    local function read(content)
        return service(fake_files(content)).request('get').settings.statusbar_date
    end
    for _, mode in ipairs({ 'off', 'weekday', 'month_text', 'month_numeric' }) do
        assert(read(js('false', 'false', 'true', 'false', nil, nil, mode)) == mode, 'reads ' .. mode)
    end
    local plain = js('false', 'false', 'true', 'false')
    local old_true = plain:gsub('"statusbar_date": "off"', '"statusbar_date": true')
    local old_false = plain:gsub('"statusbar_date": "off"', '"statusbar_date": false')
    local unknown = plain:gsub('"statusbar_date": "off"', '"statusbar_date": "stacked"')
    local missing = plain:gsub('    "statusbar_date": "off",\n', '')
    assert(read(old_true) == 'weekday', 'old true reads weekday')
    assert(read(old_false) == 'off', 'old false reads off')
    assert(read(unknown) == 'off', 'unknown mode reads off')
    assert(not missing:find('statusbar_date') and read(missing) == 'off', 'missing key reads off')

    local fs = fake_files(old_true)
    local svc = service(fs)
    local res = svc.request('set', { key = 'statusbar_date', value = 'month_text' })
    assert(res.settings.statusbar_date == 'month_text' and res.settings.list_beep == true, 'set month_text keeps other values')
    assert(fs.content == js('false', 'false', 'true', 'false', nil, nil, 'month_text'), 'js written with month_text')
    svc.request('set', { key = 'statusbar_date', value = 'month_numeric' })
    assert(service(fs).request('get').settings.statusbar_date == 'month_numeric', 'a fresh service reads month_numeric back')
    local saved = fs.content
    for _, bad in ipairs({ true, false, 'on', 'month', 'Weekday', 1 }) do
        local ok, err = pcall(svc.request, 'set', { key = 'statusbar_date', value = bad })
        assert(not ok and tostring(err):match('Invalid setting value'), 'refused ' .. tostring(bad) .. ': ' .. tostring(err))
    end
    assert(fs.content == saved, 'refused values change nothing')
    svc.request('set', { key = 'list_loop', value = true })
    assert(fs.content == js('false', 'true', 'true', 'false', nil, nil, 'month_numeric'), 'mode kept on other saves')
end

-- Fuel ending screen time: read, defaults for missing or bad values, saved within 5-30 s.
do
    -- settings.js from MZD Tweaks 1.0.x has no fuel_ending_delay: 7 s.
    local old = js('false', 'false', 'true', 'false'):gsub('    "fuel_ending_delay": 7,\n', '')
    assert(not old:find('fuel_ending_delay'), 'old file without the key')
    assert(service(fake_files(old)).request('get').settings.fuel_ending_delay == 7, 'missing key reads 7')
    assert(service(fake_files(js('false', 'false', 'true', 'false', nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 12))).request('get').settings.fuel_ending_delay == 12, 'saved 12 is read')
    for _, bad in ipairs({ '4', '31', '0', '999' }) do
        local content = js('false', 'false', 'true', 'false'):gsub('"fuel_ending_delay": 7', '"fuel_ending_delay": ' .. bad)
        assert(service(fake_files(content)).request('get').settings.fuel_ending_delay == 7, 'out of range ' .. bad .. ' reads 7')
    end

    local fs = fake_files(js('false', 'false', 'true', 'false'))
    local svc = service(fs)
    local res = svc.request('set', { key = 'fuel_ending_delay', value = 5 })
    assert(res.settings.fuel_ending_delay == 5 and res.settings.list_beep == true, 'set 5 keeps other values')
    assert(fs.content == js('false', 'false', 'true', 'false', nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 5), 'js written with 5')
    svc.request('set', { key = 'fuel_ending_delay', value = 30 })
    assert(fs.content == js('false', 'false', 'true', 'false', nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 30), 'js written with 30')
    assert(service(fs).request('get').settings.fuel_ending_delay == 30, 'a fresh service reads 30 back')
    local saved = fs.content
    for _, bad in ipairs({ 4, 31, 7.5, -1, 0 / 0, math.huge, '10', true }) do
        local ok, err = pcall(svc.request, 'set', { key = 'fuel_ending_delay', value = bad })
        assert(not ok and tostring(err):match('Invalid setting value'), 'refused ' .. tostring(bad) .. ': ' .. tostring(err))
    end
    assert(fs.content == saved, 'refused values change nothing')
    -- A boolean setting saved later keeps the time.
    svc.request('set', { key = 'list_loop', value = true })
    assert(fs.content == js('false', 'true', 'true', 'false', nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 30), 'time kept on other saves')
end

-- The row is offered (limits) only while Fuel Consumption Ending Screen 1.1.0 or later is installed.
do
    local PKG = '/tmp/mnt/data_persist/mzd-tweaks/installed/fuel-consumption-ending'
    local STATE, MANIFEST = PKG .. '/state.conf', PKG .. '/package/tweaks/fuel-consumption-ending/manifest.conf'
    local INSTALLED = 'format=1\nstate=installed\n'
    local function manifest(version)
        return 'contract_version=1\nid=fuel-consumption-ending\nname=Fuel Consumption Ending Screen\nversion=' .. version .. '\ntype=files\n'
    end
    local function limits(others)
        local res = service(fake_files(js('false', 'false', 'true', 'false'), others)).request('get')
        return res.limits and res.limits.fuel_ending_delay
    end
    local l = limits({ [STATE] = INSTALLED, [MANIFEST] = manifest('1.1.0') })
    assert(l and l.min == 5 and l.max == 30 and l.step == 1, 'installed 1.1.0 offers 5-30 s')
    assert(limits({ [STATE] = INSTALLED, [MANIFEST] = manifest('1.10.2') }), 'later minor version')
    assert(limits({ [STATE] = INSTALLED, [MANIFEST] = manifest('2.0.0') }), 'later major version')
    assert(not limits({}), 'not installed: no row')
    assert(not limits({ [STATE] = INSTALLED, [MANIFEST] = manifest('1.0.0') }), '1.0.0 does not read the time: no row')
    assert(not limits({ [STATE] = INSTALLED, [MANIFEST] = manifest('0.9.9') }), 'older version: no row')
    for _, state in ipairs({ 'prepared', 'installing', 'uninstalling', 'restoring', 'failed' }) do
        assert(not limits({ [STATE] = 'format=1\nstate=' .. state .. '\n', [MANIFEST] = manifest('1.1.0') }), state .. ': no row')
    end
    assert(not limits({ [STATE] = INSTALLED }), 'missing manifest: no row')
    assert(not limits({ [STATE] = INSTALLED, [MANIFEST] = 'id=fuel-consumption-ending\n' }), 'no version: no row')
    assert(not limits({ [STATE] = 'format=1\nxstate=installed\n', [MANIFEST] = manifest('1.1.0') }), 'only a whole state line counts')
    -- The package is read on get only; a save does not read it.
    local fs = fake_files(js('false', 'false', 'true', 'false'), { [STATE] = INSTALLED, [MANIFEST] = manifest('1.1.0') })
    local svc = service(fs)
    fs.reads = {}
    local res = svc.request('set', { key = 'fuel_ending_delay', value = 9 })
    assert(res.limits == nil, 'set returns no limits; the host keeps the last ones')
    for _, path in ipairs(fs.reads) do assert(path == SETTINGS_PATH, 'set read ' .. path) end
end

-- A settings.js saved before usb_reconnect_notification existed keeps its values; the new key is on.
do
    local old_js = js('true', 'true', 'false', 'true'):gsub('    "usb_reconnect_notification": true,\n', '')
    assert(not old_js:find('usb_reconnect_notification'), 'old format has no usb_reconnect_notification line')
    local fs = fake_files(old_js)
    local settings = service(fs).request('get').settings
    assert(settings.usb_reconnect_notification == true, 'missing usb_reconnect_notification reads as true')
    assert(settings.main_menu_loop == true and settings.list_loop == true and settings.short_delay == true, 'old values kept')
    local res = service(fs).request('set', { key = 'usb_reconnect_notification', value = false })
    assert(res.settings.usb_reconnect_notification == false and res.settings.main_menu_loop == true, 'set keeps the other values')
    assert(fs.content == js('true', 'true', 'false', 'true', 'false', nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 'false'), 'usb_reconnect_notification written')
    local ok, err = pcall(service(fs).request, 'set', { key = 'usb_reconnect_notification', value = 1 })
    assert(not ok and tostring(err):match('Invalid setting value'), 'non-boolean usb_reconnect_notification refused')
end

-- A settings.js saved before main_menu_com_aa_cp existed keeps its values; the new key is off.
do
    local old_js = js('true', 'true', 'false', 'true'):gsub('    "main_menu_com_aa_cp": false,\n', '')
    assert(not old_js:find('main_menu_com_aa_cp'), 'old format has no main_menu_com_aa_cp line')
    local fs = fake_files(old_js)
    local settings = service(fs).request('get').settings
    assert(settings.main_menu_com_aa_cp == false, 'missing main_menu_com_aa_cp reads as false')
    assert(settings.main_menu_loop == true and settings.list_loop == true and settings.short_delay == true, 'old values kept')
    local res = service(fs).request('set', { key = 'main_menu_com_aa_cp', value = true })
    assert(res.settings.main_menu_com_aa_cp == true and res.settings.main_menu_loop == true, 'set keeps the other values')
    assert(fs.content == js('true', 'true', 'false', 'true', 'false', nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 'true'), 'main_menu_com_aa_cp written')
    local ok, err = pcall(service(fs).request, 'set', { key = 'main_menu_com_aa_cp', value = 1 })
    assert(not ok and tostring(err):match('Invalid setting value'), 'non-boolean main_menu_com_aa_cp refused')
end

-- A settings.js saved before main_menu_nav_aa_cp existed keeps its values; the new key is off.
do
    local old_js = js('true', 'true', 'false', 'true'):gsub('    "main_menu_nav_aa_cp": false,\n', '')
    assert(not old_js:find('main_menu_nav_aa_cp'), 'old format has no main_menu_nav_aa_cp line')
    local fs = fake_files(old_js)
    local settings = service(fs).request('get').settings
    assert(settings.main_menu_nav_aa_cp == false, 'missing main_menu_nav_aa_cp reads as false')
    assert(settings.main_menu_loop == true and settings.list_loop == true and settings.short_delay == true, 'old values kept')
    local res = service(fs).request('set', { key = 'main_menu_nav_aa_cp', value = true })
    assert(res.settings.main_menu_nav_aa_cp == true and res.settings.main_menu_loop == true, 'set keeps the other values')
    assert(fs.content == js('true', 'true', 'false', 'true', 'false', nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 'true'), 'main_menu_nav_aa_cp written')
    local ok, err = pcall(service(fs).request, 'set', { key = 'main_menu_nav_aa_cp', value = 1 })
    assert(not ok and tostring(err):match('Invalid setting value'), 'non-boolean main_menu_nav_aa_cp refused')
end

-- A settings.js saved before main_menu_ent_first_source existed keeps its values; the new key is off.
do
    local old_js = js('true', 'true', 'false', 'true'):gsub('    "main_menu_ent_first_source": false,\n', '')
    assert(not old_js:find('main_menu_ent_first_source'), 'old format has no main_menu_ent_first_source line')
    local fs = fake_files(old_js)
    local settings = service(fs).request('get').settings
    assert(settings.main_menu_ent_first_source == false, 'missing main_menu_ent_first_source reads as false')
    assert(settings.main_menu_loop == true and settings.list_loop == true and settings.short_delay == true, 'old values kept')
    local res = service(fs).request('set', { key = 'main_menu_ent_first_source', value = true })
    assert(res.settings.main_menu_ent_first_source == true and res.settings.main_menu_loop == true, 'set keeps the other values')
    assert(fs.content == js('true', 'true', 'false', 'true', 'false', nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 'true'), 'main_menu_ent_first_source written')
    local ok, err = pcall(service(fs).request, 'set', { key = 'main_menu_ent_first_source', value = 1 })
    assert(not ok and tostring(err):match('Invalid setting value'), 'non-boolean main_menu_ent_first_source refused')
end

-- Audio source at startup: stock, aux or mute_radio; stock for a settings.js
-- saved before it existed. The radio-mute operation sends SetMute or SetUnMute
-- to the tuner gateway and undoes only its own mute. After ignition off a silent
-- start is saved over the radio.
do
    local STOCK_LINE = '    "audio_startup_source": "stock",\n'
    local base = js('true', 'true', 'false', 'true')
    local old_js = base:gsub(STOCK_LINE, '')
    assert(not old_js:find('audio_startup_source'), 'old format has no audio_startup_source line')
    local fs = fake_files(old_js)
    assert(service(fs).request('get').settings.audio_startup_source == 'stock', 'missing audio_startup_source reads as stock')
    for _, value in ipairs({ 'aux', 'mute_radio', 'stock' }) do
        local res = service(fs).request('set', { key = 'audio_startup_source', value = value })
        assert(res.settings.audio_startup_source == value and res.settings.main_menu_loop == true, 'set keeps the other values')
        local expected = base:gsub(STOCK_LINE, '    "audio_startup_source": "' .. value .. '",\n')
        assert(fs.content == expected, 'audio_startup_source ' .. value .. ' written')
        assert(service(fs).request('get').settings.audio_startup_source == value, value .. ' read back')
    end
    for _, bad in ipairs({ 'radio', 'AUX', '', true, 1 }) do
        local ok, err = pcall(service(fs).request, 'set', { key = 'audio_startup_source', value = bad })
        assert(not ok and tostring(err):match('Invalid setting value') and fs.content == base, 'bad audio_startup_source refused')
    end
    local unknown = base:gsub(STOCK_LINE, '    "audio_startup_source": "radio",\n')
    assert(service(fake_files(unknown)).request('get').settings.audio_startup_source == 'stock', 'unknown saved value reads as stock')

    local MARKER = '/data/mzd-tweaks/radio-muted'
    local mute_js = base:gsub(STOCK_LINE, '    "audio_startup_source": "mute_radio",\n')
    fs = fake_files(mute_js)
    -- fail: method name to a run result. start: the source saved for the next start.
    local calls, tuner = {}, { muted = false, fail = {}, source = 'FM', interrupt = 'NONE', start = 'FM' }
    local function output(text) return { started = true, exitCode = 0, stdout = text, stderr = '' } end
    local function reply(results) return output('   string "{"results":[' .. results .. ']}"\n') end
    local GATEWAY = '--dest=com.xsembedded.service.xsesvc2dbus /com/xse/service/xsesvc2dbus com.xsembedded.ServiceProvider.Request string:'
    local SERVICE = '--dest=com.jci.vbs.am /com/jci/vbs/am com.jci.vbs.am.SetLastMode '
    local saved_process, saved_open = package.loaded.process, io.open
    package.loaded.process = { run = function(program, args, inherited, trace, timeout)
        local line = table.concat(args, ' ')
        assert(program == '/usr/bin/env' and timeout == 2, 'bounded dbus-send call')
        assert(line:find('/usr/bin/dbus-send --print-reply --reply-timeout=1000 --address=unix:path=/tmp/dbus_service_socket --type=method_call ', 1, true), 'service bus')
        local save = line:find(SERVICE, 1, true)
        local method = save and 'SetLastMode' or args[#args - 1]:match('^string:(.*)')
        calls[#calls + 1] = method
        if tuner.fail[method] then return tuner.fail[method] end
        if save then
            local start, before, band = line:sub(save + #SERVICE):match('^string:([%u_]+) string:(%u+) string:(%u+)$')
            assert(start == 'CARPLAY_NOAUDIO' and before == band and (band == 'FM' or band == 'AM'), 'silent start with the radio behind it: ' .. line)
            start = 'NONE' -- as the tuner reports it
            -- A tuner that is still on the radio puts it back.
            tuner.start = (tuner.source == 'FM' or tuner.source == 'AM') and tuner.source or start
            tuner.band = band
            return output('method return sender=:1.9 -> dest=:1.80 reply_serial=2\n   byte 100\n')
        end
        assert(line:find(GATEWAY .. method, 1, true), 'tuner gateway')
        local payload = args[#args]:match('^string:(.*)')
        if method == 'GetActiveSource' then
            assert(payload == '{"params":[]}', 'source query: ' .. payload)
            return reply('"' .. tuner.source .. '","' .. tuner.interrupt .. '",100')
        end
        if method == 'SourceSelect' then
            local on, off = payload:match('^{"signature":"ssssss","params":%["(%u+)","NONE","NONE","(%u+)","NONE","NONE"%]}$')
            assert(on and off == tuner.source and tuner.interrupt == 'NONE', 'from the source that plays: ' .. payload)
            tuner.source = on
            return reply('100')
        end
        assert(method == 'SetMute' or method == 'SetUnMute', 'no other call: ' .. method)
        assert(payload == '{"signature":"yy","params":[2,0]}', 'mute type 2, no ramp')
        assert(method == 'SetUnMute' or (tuner.interrupt == 'NONE' and tuner.source ~= 'BTHF'), 'a call or a prompt is never muted')
        tuner.muted = method == 'SetMute'
        return reply('100')
    end }
    -- The marker is another file next to settings.js.
    local function own(path) assert(path == MARKER, 'only the own marker: ' .. path) end
    fs.write_atomic = function(target, value)
        if target == SETTINGS_PATH then fs.content = value else own(target); fs.others[target] = value end
    end
    fs.remove_if_exists = function(path) own(path); fs.others[path] = nil end
    local function sent() local list = table.concat(calls, ' '); calls = {}; return list end
    local svc = service(fs)
    local function ticks(n) for _ = 1, n do svc.tick() end end
    local function mute(source) return svc.request('radio-mute', { mute = true, source = source or 'FMRadio' }) end
    local function other(source) return svc.request('radio-mute', { mute = false, source = source or 'CarPlay' }) end

    same(other('USB_A'), { muted = false, changed = false }, 'nothing to undo')
    assert(sent() == '', 'no tuner call without an own change')
    same(mute(), { muted = true, changed = true }, 'mute')
    assert(sent() == 'GetActiveSource SetMute' and tuner.muted and fs.others[MARKER] ~= nil, 'muted and marked')

    -- The system undoes the mute for a call. Nothing is sent during a call or a
    -- prompt, whichever way the tuner reports it; the next request mutes again.
    tuner.muted = false
    for _, speech in ipairs({ { 'FM', 'BTHF' }, { 'FM', 'NAVI' }, { 'BTHF', 'NONE' }, { 'FM', 'RINGTONE_PROMPT' } }) do
        tuner.source, tuner.interrupt = speech[1], speech[2]
        same(mute(), { muted = false, changed = false, interrupted = true }, speech[1] .. ' ' .. speech[2])
        assert(sent() == 'GetActiveSource' and not tuner.muted, 'the call is left alone')
    end
    tuner.source, tuner.interrupt = 'FM', 'NONE'
    same(mute(), { muted = true, changed = true }, 'after the call')
    assert(tuner.muted, 'silent again after the call')
    sent()

    -- A new service (restart) undoes the mute, once.
    svc = service(fs)
    same(other(), { muted = false, changed = true }, 'unmute')
    assert(sent() == 'SetUnMute' and not tuner.muted and fs.others[MARKER] == nil, 'audible, marker removed')
    same(other(), { muted = false, changed = false }, 'nothing left to undo')
    assert(sent() == '', 'no second unmute')

    local gone = { started = true, exitCode = 1, stdout = '', stderr = 'Error org.freedesktop.DBus.Error.ServiceUnknown: no such name\n' }
    tuner.fail.SetMute = gone
    local ok, err = pcall(mute)
    assert(not ok and tostring(err):match('SetMute request failed: Error org.freedesktop'), 'failed mute reported: ' .. tostring(err))
    assert(fs.others[MARKER] == nil, 'no marker without a mute')
    tuner.fail.SetMute = reply('101')
    ok, err = pcall(mute)
    assert(not ok and tostring(err):match('SetMute was refused: 101'), 'refused mute reported: ' .. tostring(err))
    tuner.fail = { GetActiveSource = reply('"FM","NONE",7') }
    ok, err = pcall(mute)
    assert(not ok and tostring(err):match('gave no source') and not tuner.muted, 'an unknown source is not muted')
    tuner.fail = { SetUnMute = gone }
    fs.others[MARKER] = 'muted\n'
    ok = pcall(other)
    assert(not ok and fs.others[MARKER] ~= nil, 'failed unmute keeps the marker')
    tuner.fail = {}
    other()
    assert(fs.others[MARKER] == nil, 'the next try succeeds')

    -- Ignition off: the system saves the source after some seconds, the service
    -- saves the silent start after that.
    local acc = '1'
    io.open = function(path, mode)
        if path ~= '/sys/class/gpio/ACC_Sense/value' then return saved_open(path, mode) end
        if not acc then return nil end
        return { read = function() return acc end, close = function() end }
    end
    local function stop(saves, after)
        acc = '0'
        ticks(after or 6)
        tuner.start = saves
        ticks(84 - (after or 6))
        acc = '1'
        ticks(1)
        return tuner.start
    end
    sent()
    mute()
    ticks(40)
    assert(sent() == 'GetActiveSource SetMute', 'nothing while the ignition is on')
    acc = '0'; ticks(7)
    assert(sent() == '', 'the system saves first')
    ticks(1)
    assert(sent() == 'GetActiveSource SourceSelect SetLastMode' and tuner.source == 'CMUMEDIA', 'then the tuner leaves the radio')
    assert(tuner.start == 'NONE' and tuner.band == 'FM', 'and the silent start is saved')
    ticks(300)
    assert(sent() == ('GetActiveSource SetLastMode '):rep(11):sub(1, -2), 'again every ten ticks, not for ever')
    acc = '1'; ticks(40)
    assert(sent() == '', 'nothing after ignition on')
    assert(stop('FM') == 'NONE', 'every stop')
    assert(stop('FM', 30) == 'NONE', 'also when the system saves late')
    tuner.source = 'AM'
    mute('AMRadio')
    assert(stop('AM') == 'NONE' and tuner.band == 'AM', 'AM')
    sent()
    -- Short stop: ignition on before anything is saved.
    acc = '0'; ticks(5); acc = '1'; ticks(1); acc = '0'; ticks(5); acc = '1'; ticks(1)
    assert(sent() == '', 'the ticks of two stops are not added up')

    -- Any other source: the choice of the system stays.
    other('CarPlay')
    sent()
    assert(stop('CARPLAY') == 'CARPLAY' and sent() == '', 'CarPlay comes back as usual')
    -- After a short stop the tuner is still away from the radio. It goes back only when
    -- the radio may be heard again.
    tuner.source = 'FM'; mute(); stop('FM'); sent()
    mute()
    assert(sent() == 'GetActiveSource SetMute' and tuner.source == 'CMUMEDIA', 'silent: left as it is')
    other('FMRadio')
    assert(sent() == 'GetActiveSource SourceSelect SetUnMute' and tuner.source == 'FM' and not tuner.muted, 'another choice: the radio plays')
    other('FMRadio')
    assert(sent() == '', 'once')
    mute(); stop('FM'); tuner.source = 'FM'; sent()
    other('FMRadio')
    assert(sent() == 'GetActiveSource SetUnMute', 'the system selected it already')
    mute(); stop('FM'); sent()
    other('CarPlay'); other('FMRadio')
    assert(sent() == 'SetUnMute', 'another source was chosen meanwhile')
    -- A call at the stop is not cut off.
    tuner.source, tuner.interrupt = 'FM', 'BTHF'
    pcall(mute); acc = '0'; ticks(8)
    assert(tuner.source == 'FM' and not sent():find('SourceSelect'), 'the call goes on')
    tuner.interrupt = 'NONE'; ticks(10)
    assert(tuner.source == 'CMUMEDIA' and tuner.start == 'NONE', 'later, after the call')
    acc = '1'; ticks(1)
    tuner.source = 'FM'; other(); sent()
    -- The phone drops at the stop and the radio takes over.
    acc = '0'; ticks(2); mute(); tuner.start = 'FM'; ticks(20)
    assert(tuner.start == 'NONE', 'the radio that took over')
    acc = '1'; ticks(1)

    -- No source reported since the start: the tuner is asked once, at the stop.
    for _, case in ipairs({ { 'NONE', 'NONE' }, { 'FM', 'NONE' }, { 'AM', 'NONE' }, { 'CMUMEDIA', 'FM' }, { 'AUX', 'FM' } }) do
        svc = service(fs)
        tuner.source = case[1]
        sent(); ticks(5)
        assert(sent() == '', 'not asked while driving')
        assert(stop('FM') == case[2], case[1] .. ' at the stop')
        local list = sent()
        assert(list:find('^GetActiveSource') and (case[2] == 'NONE' or list == 'GetActiveSource'), 'asked at the stop: ' .. list)
    end
    svc = service(fs)
    tuner.fail = { GetActiveSource = gone }
    acc = '0'
    ok, err = pcall(svc.tick)
    assert(not ok and tostring(err):match('GetActiveSource request failed'), 'reported')
    tuner.start = 'FM'; sent(); ticks(84)
    assert(tuner.start == 'FM' and sent() == '', 'an unknown source changes nothing')
    acc = '1'; ticks(1)

    -- A refused or failed save is reported and tried again. So is a failed switch,
    -- which does not stop the save.
    tuner.source, tuner.fail = 'FM', {}
    mute()
    tuner.fail.SourceSelect = reply('101')
    acc = '0'; ticks(7); sent()
    ok, err = pcall(svc.tick)
    assert(not ok and tostring(err):match('SourceSelect was refused: 101') and sent():match('SetLastMode$'), 'reported: ' .. tostring(err))
    tuner.fail = {}; ticks(10)
    assert(tuner.start == 'NONE' and tuner.source == 'CMUMEDIA', 'the next try succeeds')
    acc = '1'; ticks(1)
    for _, bad in ipairs({ gone, output('   byte 101\n'), output('') }) do
        tuner.fail.SetLastMode = bad
        acc = '0'; ticks(7); tuner.start = 'FM'
        ok, err = pcall(svc.tick)
        assert(not ok and tostring(err):match('SetLastMode'), 'reported: ' .. tostring(err))
        tuner.fail = {}
        ticks(10)
        assert(tuner.start == 'NONE', 'the next try succeeds')
        acc = '1'; ticks(1)
    end

    -- No ignition input, or another choice: nothing is done.
    sent(); acc = nil; ticks(40)
    assert(sent() == '', 'no ignition input')
    for _, value in ipairs({ 'stock', 'aux' }) do
        svc.request('set', { key = 'audio_startup_source', value = value })
        tuner.source = 'FM'; sent()
        assert(stop('FM') == 'FM' and sent() == '', value .. ' leaves the start alone')
    end
    svc.request('set', { key = 'audio_startup_source', value = 'mute_radio' })
    mute()
    assert(stop('FM') == 'NONE', 'mute_radio applies at once')
    svc = service(fake_files(base))
    sent()
    assert(stop('FM') == 'FM' and sent() == '', 'stock is read without a request')
    svc = service(fs)
    io.open = saved_open

    for _, bad in ipairs({ false, {}, { mute = 1 }, { mute = 'true' }, { mute = true, source = 1 }, { mute = true, source = ('x'):rep(33) } }) do
        sent()
        ok, err = pcall(svc.request, 'radio-mute', bad or nil)
        assert(not ok and tostring(err):match('Invalid arguments') and sent() == '', 'bad radio-mute arguments refused')
    end
    package.loaded.process = nil
    fs.others[MARKER] = 'muted\n'
    ok, err = pcall(svc.request, 'radio-mute', { mute = false })
    assert(not ok and tostring(err):match('process runner is unavailable'), 'missing runner reported')
    package.loaded.process = saved_process
end

-- A settings.js saved before sharper_text existed keeps its values; the new key is off.
do
    local old_js = js('true', 'true', 'false', 'true'):gsub('    "sharper_text": false,\n', '')
    assert(not old_js:find('sharper_text'), 'old format has no sharper_text line')
    local fs = fake_files(old_js)
    local settings = service(fs).request('get').settings
    assert(settings.sharper_text == false, 'missing sharper_text reads as false')
    assert(settings.main_menu_loop == true and settings.list_loop == true and settings.short_delay == true, 'old values kept')
    local res = service(fs).request('set', { key = 'sharper_text', value = true })
    assert(res.settings.sharper_text == true and res.settings.main_menu_loop == true, 'set keeps the other values')
    assert(fs.content == js('true', 'true', 'false', 'true', 'false', nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, 'true'), 'sharper_text written')
    local ok, err = pcall(service(fs).request, 'set', { key = 'sharper_text', value = 'yes' })
    assert(not ok and tostring(err):match('Invalid setting value'), 'non-boolean sharper_text refused')
end

print('MZD_TWEAKS_SERVICE_PASSED: audio source at startup values and tuner SetMute/SetUnMute with own-mute marker, never during a call or prompt, silent start saved over FM/AM after ignition off and over no other source, old settings.js without sharper_text, main_menu_ent_first_source, main_menu_nav_aa_cp, main_menu_com_aa_cp and usb_reconnect_notification, fuel ending time read/saved within 5-30 s and offered only with Fuel Consumption Ending Screen 1.1.0+, status bar date modes and old true/false, defaults, parsing, audio order, js written, refusals change nothing, failed temp write and failed publish keep the saved settings.')
