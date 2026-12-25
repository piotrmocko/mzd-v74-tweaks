-- Runtime settings manager for MZD Tweaks.
-- settings.js is the saved source of truth. resident.js loads it at boot so
-- runtime hooks have the saved values before this service is running.
local BOOL_DEFAULTS = {
    main_menu_loop = false,
    main_menu_coins_glow = true,
    main_menu_com_aa_cp = false,
    main_menu_nav_aa_cp = false,
    main_menu_ent_first_source = false,
    list_loop = false,
    list_beep = true,
    short_delay = false,
    nav_notification = true,
    aa_cp_notification = true,
    bluetooth_notification = true,
    main_menu_order_custom = false,
    usb_reconnect_notification = true,
    audio_order_custom = false,
    sharper_text = false
}

local BOOL_KEYS = {
    'main_menu_loop',
    'main_menu_coins_glow',
    'main_menu_com_aa_cp',
    'main_menu_nav_aa_cp',
    'main_menu_ent_first_source',
    'list_loop',
    'list_beep',
    'short_delay',
    'nav_notification',
    'aa_cp_notification',
    'bluetooth_notification',
    'main_menu_order_custom',
    'usb_reconnect_notification',
    'audio_order_custom',
    'sharper_text'
}

-- Status bar date: off, weekday (Mon 15), month_text (Nov 15) or month_numeric
-- (11/15). true and false from older settings.js files read as weekday and off.
local VALID_DATE_MODES = {
    off = true,
    weekday = true,
    month_text = true,
    month_numeric = true
}

-- Audio source at startup: stock (the system decides), aux (AUX is selected
-- once it is available) or mute_radio (FM and AM stay muted, see below).
local VALID_STARTUP_SOURCES = {
    stock = true,
    aux = true,
    mute_radio = true
}

local VALID_THEMES = {
    red = true,
    blue = true,
    green = true,
    orange = true,
    purple = true,
    pink = true,
    silver = true,
    gold = true,
    cyan = true
}

local VALID_COINS_SIZES = {
    [100] = true,
    [80] = true,
    [60] = true
}

local VALID_COINS_LAYOUTS = {
    ellipse = true,
    flat = true
}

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

local AUDIO_DEFAULTS = {}
for i, k in ipairs(AUDIO_KEYS) do
    AUDIO_DEFAULTS[k] = i - 1
end

-- Seconds the Fuel Consumption Ending Screen stays on. The value is read by
-- that tweak's ecoenergyApp.js patch; the row is offered only while a version
-- of the tweak that reads it is installed.
local FUEL_KEY = 'fuel_ending_delay'
local FUEL_DEFAULT, FUEL_MIN, FUEL_MAX = 7, 5, 30
local FUEL_PACKAGE = '/tmp/mnt/data_persist/mzd-tweaks/installed/fuel-consumption-ending'
local FUEL_MIN_VERSION = { 1, 1, 0 }

local function valid_delay(v)
    return type(v) == 'number' and v == v and math.floor(v) == v and v >= FUEL_MIN and v <= FUEL_MAX
end

-- Muted radio (audio_startup_source = mute_radio). FM and AM play in the separate
-- tuner/amplifier unit, which the factory audio manager mutes through the
-- xsesvc2dbus gateway with SetMute and SetUnMute (mute type 2, ramp time 0). The
-- same two calls are sent here. A marker file records a mute sent by this
-- service, so only that mute is undone, also after a restart.
--
-- After a long stop the tuner starts long before this system and forgets the
-- mute. It starts with the source the system saved with SetLastMode, a few
-- seconds after the ignition was switched off. When that is the radio,
-- CARPLAY_NOAUDIO is saved over it, which the system itself saves when CarPlay is
-- connected but silent. The tuner then starts silent and reports NONE. NONE itself
-- does not work: the tuner goes on to the last radio band half a second later.
-- A tuner that is still on the radio may put it back, so it is switched to CMUMEDIA
-- first, the input for the phone and USB, as the factory audio manager does when
-- the radio ends without a successor.
-- The system saves the source at every stop, so the saved one needs no undoing.
local RADIO_MUTE_ARGS = '{"signature":"yy","params":[2,0]}'
local TUNER_OK = 100
local SOURCE_GET_ARGS = '{"params":[]}'
-- The new source, two for the other channels, the source that ends, two for the system's own channels.
local SOURCE_SELECT_ARGS = '{"signature":"ssssss","params":["%s","NONE","NONE","%s","NONE","NONE"]}'
local RADIO = { FM = true, AM = true }
local SILENT_START = 'CARPLAY_NOAUDIO'
-- Calls, prompts, directions and traffic announcements. The mute is for
-- everything that plays, so it is never sent while one of these is heard.
local SPEECH = { BTHF = true, RINGTONE_PROMPT = true, RINGTONE = true, NAVI = true, TA = true }
-- 1 while the ignition (ACC) is on. The system keeps running for more than a
-- minute after it changes to 0 and saves the source after 4 to 6 seconds, later
-- when a call goes on. The silent start is therefore saved more than once. In service ticks,
-- about a second each:
local ACC_PATH = '/sys/class/gpio/ACC_Sense/value'
local SAVE_FIRST = 8
local SAVE_EVERY = 10
local SAVE_LAST = 118

local function dbus_send(what, args)
    local process = package.loaded.process
    if type(process) ~= 'table' or type(process.run) ~= 'function' then
        error('Shared process runner is unavailable.', 0)
    end
    local command = { 'LD_LIBRARY_PATH=/jci/lib:/usr/lib:/lib', '/usr/bin/dbus-send', '--print-reply',
        '--reply-timeout=1000', '--address=unix:path=/tmp/dbus_service_socket', '--type=method_call' }
    for _, arg in ipairs(args) do command[#command + 1] = arg end
    local result = process.run('/usr/bin/env', command, nil, nil, 2)
    if type(result) ~= 'table' or not result.started or result.exitCode ~= 0 or result.signal then
        local detail = type(result) == 'table' and (result.stderr or result.startError) or nil
        detail = tostring(detail or ''):gsub('%s+', ' '):sub(1, 160)
        error('Tuner ' .. what .. ' request failed' .. (detail ~= '' and (': ' .. detail) or '.'), 0)
    end
    return tostring(result.stdout or '')
end

-- Returns the text between the brackets of the reply's results array.
local function tuner_request(method, payload)
    return dbus_send(method, { '--dest=com.xsembedded.service.xsesvc2dbus', '/com/xse/service/xsesvc2dbus',
        'com.xsembedded.ServiceProvider.Request', 'string:' .. method, 'string:' .. payload
    }):match('results[^%[]*%[(.-)%]') or ''
end

local function tuner_command(method, payload)
    local code = tonumber(tuner_request(method, payload):match('^%s*(%-?%d+)') or '')
    if code and code ~= TUNER_OK then
        error('Tuner ' .. method .. ' was refused: ' .. tostring(code), 0)
    end
end

local function tuner_mute(mute)
    tuner_command(mute and 'SetMute' or 'SetUnMute', RADIO_MUTE_ARGS)
end

local function active_source()
    -- results: source, interrupting source, return code
    local source, interrupt, code = tuner_request('GetActiveSource', SOURCE_GET_ARGS):match('^%s*"([%w_]+)"%s*,%s*"([%w_]+)"%s*,%s*(%-?%d+)%s*$')
    if tonumber(code or '') ~= TUNER_OK then
        error('Tuner GetActiveSource gave no source.', 0)
    end
    return source, interrupt
end

local function speech_active(source, interrupt)
    return interrupt ~= 'NONE' or SPEECH[source] == true
end

local function select_source(source, before)
    tuner_command('SourceSelect', SOURCE_SELECT_ARGS:format(source, before))
end

-- The source the tuner starts with, the one before it and the last radio band.
-- The gateway does not offer this call, so it goes to the tuner service itself.
local function save_silent_start(band)
    local reply = dbus_send('SetLastMode', { '--dest=com.jci.vbs.am', '/com/jci/vbs/am', 'com.jci.vbs.am.SetLastMode',
        'string:' .. SILENT_START, 'string:' .. band, 'string:' .. band })
    local code = tonumber(reply:match('byte%s+(%d+)') or '')
    if code ~= TUNER_OK then
        error('Tuner SetLastMode was refused: ' .. tostring(code), 0)
    end
end

local function acc_state()
    local file = io.open(ACC_PATH, 'r')
    if not file then return nil end
    local value = file:read(1)
    file:close()
    return value
end

local MAIN_MENU_KEYS = {
    'main_menu_app',
    'main_menu_ent',
    'main_menu_com',
    'main_menu_nav',
    'main_menu_set'
}

local MAIN_MENU_DEFAULTS = {}
for i, k in ipairs(MAIN_MENU_KEYS) do
    MAIN_MENU_DEFAULTS[k] = i - 1
end

return function(context)
    local fs = context.files
    local settings_path = assert(type(context.config) == 'table' and context.config.settings or context.config, 'settings config path is not configured')
    local dir = settings_path:match('^(.*)/[^/]+$')
    local radio_marker = dir .. '/radio-muted'
    local mute_radio = nil   -- the choice is mute_radio, nil: not read yet
    local radio_band = nil   -- FM or AM, false: another source plays, nil: none reported yet
    local ticks_off = 0      -- since the ignition was switched off
    local band_at_stop = false
    local left_band = nil    -- the band this service switched the tuner away from

    local function read_settings()
        local settings = {}
        local audio_order = {}
        local main_menu_order = {}
        for _, k in ipairs(BOOL_KEYS) do
            settings[k] = BOOL_DEFAULTS[k]
        end
        settings.statusbar_date = 'off'
        settings.theme = 'red'
        settings.audio_startup_source = 'stock'
        settings.main_menu_coins_size = 100
        settings.main_menu_coins_layout = 'ellipse'
        for _, k in ipairs(MAIN_MENU_KEYS) do
            local default_val = MAIN_MENU_DEFAULTS[k]
            settings['main_menu_order.' .. k] = default_val
            main_menu_order[k] = default_val
        end
        settings.main_menu_order = main_menu_order

        for _, k in ipairs(AUDIO_KEYS) do
            local default_val = AUDIO_DEFAULTS[k]
            settings['audio_order.' .. k] = default_val
            audio_order[k] = default_val
        end
        settings.audio_order = audio_order
        settings[FUEL_KEY] = FUEL_DEFAULT

        if not fs.exists(settings_path) then
            return settings, true
        end

        local ok, content = pcall(fs.read, settings_path, 65536)
        if not ok or not content or not content:find('window%.mzdTweaks%s*=') or not content:find('};%s*$') then
            return settings, false
        end

        for _, k in ipairs(BOOL_KEYS) do
            local val = content:match('"' .. k .. '"%s*:%s*([a-z]+)')
            if val == 'true' then
                settings[k] = true
            elseif val == 'false' then
                settings[k] = false
            end
        end

        local date_val = content:match('"statusbar_date"%s*:%s*"([a-z_]+)"')
        if date_val and VALID_DATE_MODES[date_val] then
            settings.statusbar_date = date_val
        else
            local date_bool = content:match('"statusbar_date"%s*:%s*([a-z]+)')
            if date_bool == 'true' then
                settings.statusbar_date = 'weekday'
            end
        end

        local startup_val = content:match('"audio_startup_source"%s*:%s*"([a-z_]+)"')
        if startup_val and VALID_STARTUP_SOURCES[startup_val] then
            settings.audio_startup_source = startup_val
        end

        local theme_val = content:match('"theme"%s*:%s*"([a-z]+)"')
        if theme_val and VALID_THEMES[theme_val] then
            settings.theme = theme_val
        end

        local coins_size_val = content:match('"main_menu_coins_size"%s*:%s*(%d+)')
        if coins_size_val then
            local num = tonumber(coins_size_val)
            if num and VALID_COINS_SIZES[num] then
                settings.main_menu_coins_size = num
            end
        end

        local coins_layout_val = content:match('"main_menu_coins_layout"%s*:%s*"([a-z]+)"')
        if coins_layout_val and VALID_COINS_LAYOUTS[coins_layout_val] then
            settings.main_menu_coins_layout = coins_layout_val
        end

        local delay = tonumber(content:match('"' .. FUEL_KEY .. '"%s*:%s*(%d+)') or '')
        if valid_delay(delay) then
            settings[FUEL_KEY] = delay
        end

        for _, k in ipairs(MAIN_MENU_KEYS) do
            local val = content:match('"' .. k .. '"%s*:%s*(%d+)')
            if val then
                local num = tonumber(val)
                settings['main_menu_order.' .. k] = num
                main_menu_order[k] = num
            end
        end

        for _, k in ipairs(AUDIO_KEYS) do
            local val = content:match('"' .. k .. '"%s*:%s*(%d+)')
            if val then
                local num = tonumber(val)
                settings['audio_order.' .. k] = num
                audio_order[k] = num
            end
        end

        return settings, true
    end

    local function serialize_js(settings)
        local lines = { 'window.mzdTweaks = {' }
        for _, k in ipairs(BOOL_KEYS) do
            local val = settings[k]
            if val == nil then val = BOOL_DEFAULTS[k] end
            lines[#lines + 1] = '    "' .. k .. '": ' .. (val and 'true' or 'false') .. ','
        end

        local date_mode = settings.statusbar_date
        if not VALID_DATE_MODES[date_mode] then date_mode = 'off' end
        lines[#lines + 1] = '    "statusbar_date": "' .. date_mode .. '",'

        local coins_layout = settings.main_menu_coins_layout
        if not VALID_COINS_LAYOUTS[coins_layout] then coins_layout = 'ellipse' end
        lines[#lines + 1] = '    "main_menu_coins_layout": "' .. coins_layout .. '",'

        local coins_size = settings.main_menu_coins_size
        if not VALID_COINS_SIZES[coins_size] then coins_size = 100 end
        lines[#lines + 1] = '    "main_menu_coins_size": ' .. tostring(coins_size) .. ','

        local theme = settings.theme
        if not VALID_THEMES[theme] then theme = 'red' end
        lines[#lines + 1] = '    "theme": "' .. theme .. '",'
        local startup = settings.audio_startup_source
        if not VALID_STARTUP_SOURCES[startup] then startup = 'stock' end
        lines[#lines + 1] = '    "audio_startup_source": "' .. startup .. '",'
        local delay = settings[FUEL_KEY]
        if not valid_delay(delay) then delay = FUEL_DEFAULT end
        lines[#lines + 1] = '    "' .. FUEL_KEY .. '": ' .. tostring(delay) .. ','
        lines[#lines + 1] = '    "main_menu_order": {'
        for i, k in ipairs(MAIN_MENU_KEYS) do
            local dot_k = 'main_menu_order.' .. k
            local val = settings[dot_k]
            if val == nil and type(settings.main_menu_order) == 'table' then
                val = settings.main_menu_order[k]
            end
            if val == nil then val = MAIN_MENU_DEFAULTS[k] end
            local comma = (i < #MAIN_MENU_KEYS) and ',' or ''
            lines[#lines + 1] = '        "' .. k .. '": ' .. tostring(val) .. comma
        end
        lines[#lines + 1] = '    },'
        lines[#lines + 1] = '    "audio_order": {'
        for i, k in ipairs(AUDIO_KEYS) do
            local dot_k = 'audio_order.' .. k
            local val = settings[dot_k]
            if val == nil and type(settings.audio_order) == 'table' then
                val = settings.audio_order[k]
            end
            if val == nil then val = AUDIO_DEFAULTS[k] end
            local comma = (i < #AUDIO_KEYS) and ',' or ''
            lines[#lines + 1] = '        "' .. k .. '": ' .. tostring(val) .. comma
        end
        lines[#lines + 1] = '    }'
        lines[#lines + 1] = '};'
        return table.concat(lines, '\n') .. '\n'
    end

    -- Read only on a full read (boot and every time the view opens).
    local function fuel_ending_installed()
        local ok, result = pcall(function()
            local state = fs.read(FUEL_PACKAGE .. '/state.conf', 4096)
            if not ('\n' .. state):find('\nstate=installed\n', 1, true) then return false end
            local manifest = fs.read(FUEL_PACKAGE .. '/package/tweaks/fuel-consumption-ending/manifest.conf', 65536)
            local a, b, c = ('\n' .. manifest):match('\nversion=(%d+)%.(%d+)%.(%d+)')
            if not a then return false end
            local version = { tonumber(a), tonumber(b), tonumber(c) }
            for i = 1, 3 do
                if version[i] ~= FUEL_MIN_VERSION[i] then return version[i] > FUEL_MIN_VERSION[i] end
            end
            return true
        end)
        return ok and result == true
    end

    local function write_settings(settings)
        fs.write_atomic(settings_path, serialize_js(settings))
    end

    -- Without a report the tuner is asked, at once: later it tells no source. NONE
    -- is the state after a silent start, for which the system can save the radio.
    local function band_unreported()
        local source = active_source()
        if source == 'NONE' then return 'FM' end
        return RADIO[source] and source or false
    end

    local function leave_radio()
        local source, interrupt = active_source()
        if RADIO[source] and interrupt == 'NONE' then
            select_source('CMUMEDIA', source)
            left_band = source
        end
    end

    -- After a short stop the system still takes the radio for the source and does
    -- not select it again. While the radio is to be silent, that is welcome.
    local function return_to_radio()
        if left_band and active_source() == 'CMUMEDIA' then select_source(left_band, 'CMUMEDIA') end
        left_band = nil
    end

    local function watch_ignition()
        if acc_state() ~= '0' then
            ticks_off = 0
            return
        end
        ticks_off = ticks_off + 1
        if ticks_off == 1 then
            band_at_stop = false
            if radio_band == nil then band_at_stop = band_unreported() end
        elseif ticks_off >= SAVE_FIRST and ticks_off <= SAVE_LAST and (ticks_off - SAVE_FIRST) % SAVE_EVERY == 0 then
            local band = band_at_stop
            if radio_band ~= nil then band = radio_band end
            if band then
                -- Either one is tried when the other fails.
                local left, leave_error = pcall(leave_radio)
                save_silent_start(band)
                if not left then error(leave_error, 0) end
            end
        end
    end

    return {
        request = function(operation, args)
            if operation == 'get' then
                local settings, valid = read_settings()
                if not fs.exists(settings_path) or not valid then
                    write_settings(settings)
                end
                local limits = {}
                if fuel_ending_installed() then
                    limits[FUEL_KEY] = { min = FUEL_MIN, max = FUEL_MAX, step = 1 }
                end
                return { settings = settings, limits = limits }
            elseif operation == 'set' then
                assert(type(args) == 'table', 'Invalid arguments.')
                if type(args.key) ~= 'string' then
                    error('Unknown setting: ' .. tostring(args.key), 0)
                end
                if args.key == 'statusbar_date' then
                    if type(args.value) ~= 'string' or not VALID_DATE_MODES[args.value] then
                        error('Invalid setting value.', 0)
                    end
                    local settings, valid = read_settings()
                    if not valid then error('Cannot read saved settings.', 0) end
                    settings.statusbar_date = args.value
                    write_settings(settings)
                    return { settings = settings }
                elseif args.key == 'audio_startup_source' then
                    if type(args.value) ~= 'string' or not VALID_STARTUP_SOURCES[args.value] then
                        error('Invalid setting value.', 0)
                    end
                    local settings, valid = read_settings()
                    if not valid then error('Cannot read saved settings.', 0) end
                    settings.audio_startup_source = args.value
                    write_settings(settings)
                    mute_radio = args.value == 'mute_radio'
                    return { settings = settings }
                elseif args.key == 'theme' then
                    if type(args.value) ~= 'string' or not VALID_THEMES[args.value] then
                        error('Invalid setting value.', 0)
                    end
                    local settings, valid = read_settings()
                    if not valid then error('Cannot read saved settings.', 0) end
                    settings.theme = args.value
                    write_settings(settings)
                    return { settings = settings }
                elseif args.key == 'main_menu_coins_size' then
                    if type(args.value) ~= 'number' or not VALID_COINS_SIZES[args.value] then
                        error('Invalid setting value.', 0)
                    end
                    local settings, valid = read_settings()
                    if not valid then error('Cannot read saved settings.', 0) end
                    settings.main_menu_coins_size = args.value
                    write_settings(settings)
                    return { settings = settings }
                elseif args.key == 'main_menu_coins_layout' then
                    if type(args.value) ~= 'string' or not VALID_COINS_LAYOUTS[args.value] then
                        error('Invalid setting value.', 0)
                    end
                    local settings, valid = read_settings()
                    if not valid then error('Cannot read saved settings.', 0) end
                    settings.main_menu_coins_layout = args.value
                    write_settings(settings)
                    return { settings = settings }
                elseif args.key == 'main_menu_order' then
                    if type(args.value) ~= 'table' then
                        error('Invalid setting value.', 0)
                    end
                    local order_map = {}
                    for _, k in ipairs(MAIN_MENU_KEYS) do
                        local v = args.value[k]
                        if v == nil then v = args.value['main_menu_order.' .. k] end
                        if type(v) ~= 'number' or v ~= v or v < 0 or v > (#MAIN_MENU_KEYS - 1) or math.floor(v) ~= v or v == math.huge or v == -math.huge then
                            error('Invalid setting value.', 0)
                        end
                        order_map[k] = v
                    end
                    local settings, valid = read_settings()
                    if not valid then error('Cannot read saved settings.', 0) end
                    for _, k in ipairs(MAIN_MENU_KEYS) do
                        settings['main_menu_order.' .. k] = order_map[k]
                        settings.main_menu_order[k] = order_map[k]
                    end
                    write_settings(settings)
                    return { settings = settings }
                elseif args.key == 'audio_order' then
                    if type(args.value) ~= 'table' then
                        error('Invalid setting value.', 0)
                    end
                    local order_map = {}
                    for _, k in ipairs(AUDIO_KEYS) do
                        local v = args.value[k]
                        if v == nil then v = args.value['audio_order.' .. k] end
                        if type(v) ~= 'number' or v ~= v or v < 0 or v > (#AUDIO_KEYS - 1) or math.floor(v) ~= v or v == math.huge or v == -math.huge then
                            error('Invalid setting value.', 0)
                        end
                        order_map[k] = v
                    end
                    local settings, valid = read_settings()
                    if not valid then error('Cannot read saved settings.', 0) end
                    for _, k in ipairs(AUDIO_KEYS) do
                        settings['audio_order.' .. k] = order_map[k]
                        settings.audio_order[k] = order_map[k]
                    end
                    write_settings(settings)
                    return { settings = settings }
                elseif args.key == FUEL_KEY then
                    if not valid_delay(args.value) then
                        error('Invalid setting value.', 0)
                    end
                    local settings, valid = read_settings()
                    if not valid then error('Cannot read saved settings.', 0) end
                    settings[FUEL_KEY] = args.value
                    write_settings(settings)
                    return { settings = settings }
                elseif BOOL_DEFAULTS[args.key] ~= nil then
                    if type(args.value) ~= 'boolean' then
                        error('Invalid setting value.', 0)
                    end
                    local settings, valid = read_settings()
                    if not valid then error('Cannot read saved settings.', 0) end
                    settings[args.key] = args.value
                    write_settings(settings)
                    return { settings = settings }
                else
                    error('Unknown setting: ' .. tostring(args.key), 0)
                end
            elseif operation == 'radio-mute' then
                if type(args) ~= 'table' or type(args.mute) ~= 'boolean' or
                    (args.source ~= nil and (type(args.source) ~= 'string' or #args.source > 32)) then
                    error('Invalid arguments.', 0)
                end
                if args.mute then
                    radio_band = args.source == 'AMRadio' and 'AM' or 'FM'
                    if speech_active(active_source()) then
                        return { muted = false, changed = false, interrupted = true }
                    end
                    -- Marker first: a mute without a marker would never be undone.
                    local marked = fs.exists(radio_marker)
                    if not marked then fs.write_atomic(radio_marker, 'muted\n') end
                    local muted, mute_error = pcall(tuner_mute, true)
                    if not muted then
                        if not marked then pcall(fs.remove_if_exists, radio_marker) end
                        error(mute_error, 0)
                    end
                    return { muted = true, changed = true }
                end
                radio_band = false
                if args.source == 'FMRadio' or args.source == 'AMRadio' then return_to_radio() else left_band = nil end
                if not fs.exists(radio_marker) then return { muted = false, changed = false } end
                tuner_mute(false)
                fs.remove_if_exists(radio_marker)
                return { muted = false, changed = true }
            else
                error('Unknown operation: ' .. tostring(operation), 0)
            end
        end,
        tick = function()
            if mute_radio == nil then
                mute_radio = false
                mute_radio = read_settings().audio_startup_source == 'mute_radio'
            end
            if mute_radio then watch_ignition() end
        end
    }
end
