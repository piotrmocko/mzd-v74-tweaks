-- Settings and tuner service of Audio source at startup.
-- settings.js is the saved source of truth. resident.js loads it at boot, so the
-- choice is known before this service runs.
--
-- stock: the system decides. aux: AUX is selected once it is available, by
-- resident.js. mute_radio: FM and AM stay muted, see below.
local KEY = 'startup_source'
local VALID = { stock = true, aux = true, mute_radio = true }

-- Muted radio (startup_source = mute_radio). FM and AM play in the separate
-- tuner/amplifier unit, which the factory audio manager mutes through the
-- xsesvc2dbus gateway with SetMute and SetUnMute (mute type 2, ramp time 0). The
-- same two calls are sent here.
--
-- After a long stop the tuner starts long before this system and forgets the
-- mute. It starts with the source the system saved with SetLastMode, a few
-- seconds after the ignition was switched off. When that is the radio,
-- CARPLAY_NOAUDIO is saved over it, which the system itself saves when CarPlay is
-- connected but silent. The tuner then starts silent and reports NONE. NONE itself
-- does not work: the tuner goes on to the last radio band half a second later.
-- The system saves the source at every stop, so the saved one needs no undoing.
local RADIO_MUTE_ARGS = '{"signature":"yy","params":[2,0]}'
local TUNER_OK = 100
local RADIO = { FM = true, AM = true }
local SILENT_START = 'CARPLAY_NOAUDIO'
-- 1 while the ignition (ACC) is on. The system keeps running for more than a
-- minute after it changes to 0 and saves the source after 4 to 6 seconds, later
-- when a call goes on. The silent start is therefore saved again every
-- SAVE_EVERY seconds, first after SAVE_FIRST.
local ACC_PATH = '/sys/class/gpio/ACC_Sense/value'
local SAVE_FIRST = 8
local SAVE_EVERY = 10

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

local function tuner_mute(mute)
    local method = mute and 'SetMute' or 'SetUnMute'
    local code = tonumber(tuner_request(method, RADIO_MUTE_ARGS):match('^%s*(%-?%d+)') or '')
    if code ~= TUNER_OK then
        error('Tuner ' .. method .. ' was refused: ' .. tostring(code), 0)
    end
end

local function active_source()
    -- results: source, interrupting source, return code
    local source, interrupt, code = tuner_request('GetActiveSource', '{"params":[]}'):match('^%s*"([%w_]+)"%s*,%s*"([%w_]+)"%s*,%s*(%-?%d+)%s*$')
    if tonumber(code or '') ~= TUNER_OK then
        error('Tuner GetActiveSource gave no source.', 0)
    end
    return source, interrupt
end

-- The mute is for everything that plays: calls, prompts, announcements and any
-- other source as well. It is therefore sent only while nothing but the radio is
-- active, and undone when something else is. NONE is reported around a stop.
-- Directions (NAVI) are mixed over the source and are heard with the radio muted.
local function radio_only(source, interrupt)
    return (RADIO[source] or source == 'NONE') and interrupt == 'NONE'
end

local function other_heard(source, interrupt)
    return not (RADIO[source] or source == 'NONE' or source == 'NAVI') or not (interrupt == 'NONE' or interrupt == 'NAVI')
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

return function(context)
    local fs = context.files
    local settings_path = assert(type(context.config) == 'table' and context.config.settings, 'settings config path is not configured')
    local muted = false      -- by this service, so only an own mute is undone
    local radio_band = false -- FM or AM while the radio is to be silent, 'ask': the page knows no source yet, false: not
    local off_since = nil    -- when the ignition was switched off, nil: it is on
    local next_save = 0      -- seconds after that
    local asked_band = false -- what the tuner told at this stop

    local function read_source()
        local ok, content = pcall(fs.read, settings_path, 4096)
        local value = ok and content:match('^%s*window%.mzdAudioSource%s*=%s*{%s*"' .. KEY .. '"%s*:%s*"([a-z_]+)"%s*};%s*$')
        return VALID[value] and value or 'stock' -- a missing or damaged file
    end

    local function write_source(value)
        fs.write_atomic(settings_path, 'window.mzdAudioSource = {\n    "' .. KEY .. '": "' .. value .. '"\n};\n')
    end

    -- The page has seen no source, so the tuner is asked, at once: later it tells
    -- none. NONE is the state after a silent start, for which the system can save
    -- the radio.
    local function band_from_tuner()
        local source = active_source()
        if source == 'NONE' then return 'FM' end
        return RADIO[source] and source or false
    end

    -- tick() also runs after every service request, so the clock is read.
    local function watch_ignition()
        if acc_state() ~= '0' then
            off_since = nil
            return
        end
        local now = fs.now()
        if not off_since then
            off_since, next_save, asked_band = now, SAVE_FIRST, false
            if radio_band == 'ask' then asked_band = band_from_tuner() end
        end
        local band = radio_band
        if band == 'ask' then band = asked_band end
        if band and now - off_since >= next_save then
            next_save = now - off_since + SAVE_EVERY
            save_silent_start(band)
        end
    end

    return {
        request = function(operation, args)
            if operation == 'get' then
                return { settings = { [KEY] = read_source() } }
            elseif operation == 'set' then
                if type(args) ~= 'table' or args.key ~= KEY or not VALID[args.value] then
                    error('Invalid setting.', 0)
                end
                write_source(args.value)
                return { settings = { [KEY] = args.value } }
            elseif operation == 'radio-mute' then
                if type(args) ~= 'table' or type(args.mute) ~= 'boolean' then
                    error('Invalid arguments.', 0)
                end
                if args.mute then
                    radio_band = args.source == 'AMRadio' and 'AM' or 'FM'
                    local source, interrupt = active_source()
                    if radio_only(source, interrupt) then
                        muted = true -- first: a mute without an answer may still have worked
                        tuner_mute(true)
                        source, interrupt = active_source() -- a call can begin in between
                    end
                    if muted and other_heard(source, interrupt) then
                        tuner_mute(false)
                        muted = false
                    end
                else
                    radio_band = args.ask == true and 'ask' or false
                    if muted then
                        tuner_mute(false)
                        muted = false
                    end
                end
                return { muted = muted }
            else
                error('Unknown operation: ' .. tostring(operation), 0)
            end
        end,
        tick = function()
            if radio_band then watch_ignition() else off_since = nil end
        end,
        close = function()
            if muted then
                tuner_mute(false)
                muted = false
            end
        end
    }
end
