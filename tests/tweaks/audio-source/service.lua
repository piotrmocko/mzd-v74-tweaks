-- Service of Audio source at startup (usb/tweaks/audio-source/assets/service/entry.lua)
-- with a fake file, tuner and ignition input. Isolated evidence only; no CMU.
-- Run: lua5.1 tests/tweaks/audio-source/service.lua <path to entry.lua>
local entry = assert(arg[1], 'usage: service.lua <entry.lua>')
local factory = assert(loadfile(entry))()

local SETTINGS_PATH = '/data/audio-source/settings.js'

local function fake_files(content)
    local fs = { content = content, reads = {}, clock = 100 } -- clock: seconds since the system started
    fs.now = function() return fs.clock end
    fs.read = function(path, limit)
        fs.reads[#fs.reads + 1] = path
        assert(path == SETTINGS_PATH and fs.content, 'Cannot read file.')
        assert(#fs.content <= limit, 'File is too large.')
        return fs.content
    end
    fs.write_atomic = function(path, value)
        assert(path == SETTINGS_PATH, 'only the own file is written')
        if fs.fail then error('No space left.', 0) end
        fs.content = value
    end
    return fs
end

local function service(fs)
    return factory({ files = fs, config = { settings = SETTINGS_PATH } })
end

local function js(value)
    return 'window.mzdAudioSource = {\n    "startup_source": "' .. value .. '"\n};\n'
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

-- The saved choice.
do
    for _, value in ipairs({ 'aux', 'mute_radio', 'stock' }) do
        local fs = fake_files(js('stock'))
        same(service(fs).request('set', { key = 'startup_source', value = value }), { settings = { startup_source = value } }, 'set')
        assert(fs.content == js(value), value .. ' written')
        same(service(fs).request('get'), { settings = { startup_source = value } }, 'read back')
    end
    for _, bad in ipairs({ '', js('radio'), js('aux'):sub(1, -4), 'x' .. js('aux'), js('aux') .. 'x' }) do
        local fs = fake_files(bad)
        same(service(fs).request('get'), { settings = { startup_source = 'stock' } }, 'damaged file')
        assert(fs.content == bad, 'reading changes nothing')
        service(fs).request('set', { key = 'startup_source', value = 'aux' })
        assert(fs.content == js('aux'), 'the next choice repairs it')
    end
    same(service(fake_files(nil)).request('get'), { settings = { startup_source = 'stock' } }, 'missing file')
    local fs = fake_files(js('aux'))
    for _, bad in ipairs({ { key = 'startup_source', value = 'radio' }, { key = 'startup_source', value = 'AUX' }, { key = 'startup_source' },
        { key = 'startup_source', value = true }, { key = 'other', value = 'aux' }, {}, 'aux' }) do
        local ok, err = pcall(service(fs).request, 'set', bad)
        assert(not ok and tostring(err):match('Invalid setting') and fs.content == js('aux'), 'bad setting refused')
    end
    fs.fail = true
    local ok, err = pcall(service(fs).request, 'set', { key = 'startup_source', value = 'stock' })
    assert(not ok and tostring(err):match('No space') and fs.content == js('aux'), 'a failed write is reported')
    ok, err = pcall(service(fs).request, 'other')
    assert(not ok and tostring(err):match('Unknown operation'), 'unknown operation refused')
end

-- The radio-mute operation sends SetMute or SetUnMute to the tuner gateway and
-- undoes only its own mute. After ignition off a silent start is saved over the
-- radio.
do
    local fs = fake_files(js('mute_radio'))
    -- fail: method name to a run result. after: what happens right after a call. start: the source saved for the next start.
    local calls, tuner = {}, { muted = false, fail = {}, after = {}, source = 'FM', interrupt = 'NONE', start = 'FM' }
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
            tuner.start, tuner.band = 'NONE', band -- as the tuner reports it
            return output('method return sender=:1.9 -> dest=:1.80 reply_serial=2\n   byte 100\n')
        end
        assert(line:find(GATEWAY .. method, 1, true), 'tuner gateway')
        local payload = args[#args]:match('^string:(.*)')
        if method == 'GetActiveSource' then
            assert(payload == '{"params":[]}', 'source query: ' .. payload)
            return reply('"' .. tuner.source .. '","' .. tuner.interrupt .. '",100')
        end
        assert(method == 'SetMute' or method == 'SetUnMute', 'no other call: ' .. method)
        assert(payload == '{"signature":"yy","params":[2,0]}', 'mute type 2, no ramp')
        assert(method == 'SetUnMute' or (tuner.interrupt == 'NONE' and tuner.source ~= 'BTHF' and tuner.source ~= 'CMUMEDIA'), 'a call or a prompt is never muted')
        tuner.muted = method == 'SetMute'
        if tuner.after[method] then tuner.after[method]() end
        return reply('100')
    end }
    local function sent() local list = table.concat(calls, ' '); calls = {}; return list end
    local svc = service(fs)
    local function ticks(n) for _ = 1, n do fs.clock = fs.clock + 1; svc.tick() end end
    local function mute(source) return svc.request('radio-mute', { mute = true, source = source or 'FMRadio' }) end
    local function other(source) return svc.request('radio-mute', { mute = false, source = source or 'CarPlay' }) end

    same(other('USB_A'), { muted = false }, 'nothing to undo')
    assert(sent() == '', 'no tuner call without an own mute')
    same(mute(), { muted = true }, 'mute')
    assert(sent() == 'GetActiveSource SetMute GetActiveSource' and tuner.muted, 'muted')

    -- The system undoes the mute for a call. Nothing is sent during a call or a
    -- prompt, whichever way the tuner reports it; the next request mutes again.
    -- An own mute that is still noted is undone once: its request can have come
    -- after the system's own. Directions are heard with the radio muted.
    for _, heard in ipairs({ { 'FM', 'BTHF', true }, { 'BTHF', 'NONE', true }, { 'FM', 'RINGTONE_PROMPT', true },
        { 'CMUMEDIA', 'NONE', true }, { 'FM', 'NAVI', false }, { 'NAVI', 'NONE', false } }) do
        tuner.source, tuner.interrupt = 'FM', 'NONE'
        mute(); sent()
        tuner.source, tuner.interrupt = heard[1], heard[2]
        mute()
        assert(sent() == 'GetActiveSource' .. (heard[3] and ' SetUnMute' or ''), heard[1] .. '/' .. heard[2] .. ' is not muted')
        mute()
        assert(sent() == 'GetActiveSource', 'left alone')
        assert(tuner.muted == not heard[3], heard[1] .. '/' .. heard[2] .. ' is heard')
    end
    tuner.source, tuner.interrupt = 'FM', 'NONE'
    mute()
    assert(tuner.muted, 'silent again after the call')
    sent()
    same(other(), { muted = false }, 'unmute')
    assert(sent() == 'SetUnMute' and not tuner.muted, 'audible')
    other()
    assert(sent() == '', 'no second unmute')

    -- Speech that begins between the check and the mute: a call or an announcement
    -- is made audible at once. Directions are heard with the radio muted, and
    -- undoing the mute would let the radio through.
    for _, case in ipairs({ { 'BTHF', 'NONE', true }, { 'FM', 'BTHF', true }, { 'FM', 'RINGTONE_PROMPT', true }, { 'FM', 'TA', true },
        { 'CMUMEDIA', 'NONE', true }, { 'NONE', 'NONE', false }, { 'FM', 'NAVI', false }, { 'NAVI', 'NONE', false } }) do
        tuner.after.SetMute = function() tuner.source, tuner.interrupt = case[1], case[2] end
        same(mute(), { muted = not case[3] }, 'speech after the check')
        assert(tuner.muted == not case[3], case[1] .. '/' .. case[2] .. ' after the check')
        assert(sent() == 'GetActiveSource SetMute GetActiveSource' .. (case[3] and ' SetUnMute' or ''), 'checked again')
        tuner.after, tuner.source, tuner.interrupt = {}, 'FM', 'NONE'
    end
    other(); sent()

    -- The mute works but its answer is lost, and a call has begun: the next request undoes it.
    tuner.after.SetMute = function() tuner.source = 'BTHF'; error('lost') end
    assert(not pcall(mute) and tuner.muted, 'no answer')
    tuner.after = {}
    same(mute(), { muted = false }, 'undone for the call')
    assert(not tuner.muted, 'the call is heard')
    tuner.source = 'FM'; sent()

    local gone = { started = true, exitCode = 1, stdout = '', stderr = 'Error org.freedesktop.DBus.Error.ServiceUnknown: no such name\n' }
    tuner.fail.SetMute = gone
    local ok, err = pcall(mute)
    assert(not ok and tostring(err):match('SetMute request failed: Error org.freedesktop'), 'failed mute reported: ' .. tostring(err))
    sent(); other()
    assert(sent() == 'SetUnMute', 'a mute without an answer may have worked, so it is undone')
    tuner.fail.SetMute = reply('101')
    ok, err = pcall(mute)
    assert(not ok and tostring(err):match('SetMute was refused: 101'), 'refused mute reported: ' .. tostring(err))
    tuner.fail = { GetActiveSource = reply('"FM","NONE",7') }
    ok, err = pcall(mute)
    assert(not ok and tostring(err):match('gave no source') and not tuner.muted, 'an unknown source is not muted')
    tuner.fail = {}
    mute()
    tuner.fail = { SetUnMute = gone }
    assert(not pcall(other) and tuner.muted, 'failed unmute reported')
    tuner.fail = {}
    other()
    assert(not tuner.muted, 'the next try succeeds')

    -- Only a reply that says 100 is a success.
    for _, unclear in ipairs({ reply(''), reply('"100"'), output(''), output('garbage') }) do
        tuner.fail = { SetMute = unclear }
        ok, err = pcall(mute)
        assert(not ok and tostring(err):match('SetMute was refused: nil'), 'unreadable mute reply: ' .. tostring(err))
        tuner.fail = {}
        mute()
        tuner.fail = { SetUnMute = unclear }
        ok, err = pcall(other)
        assert(not ok and tostring(err):match('SetUnMute was refused: nil') and tuner.muted, 'unreadable unmute reply: ' .. tostring(err))
        tuner.fail = {}
        sent(); other()
        assert(sent() == 'SetUnMute' and not tuner.muted, 'the unconfirmed unmute is sent again')
    end

    -- The service stops, for example when the tweak is removed.
    svc.close()
    assert(sent() == '', 'no own mute, nothing to undo')
    mute(); sent()
    svc.close()
    assert(sent() == 'SetUnMute' and not tuner.muted, 'the own mute does not stay behind')
    svc.close()
    assert(sent() == '', 'once')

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
    assert(sent() == 'GetActiveSource SetMute GetActiveSource', 'nothing while the ignition is on')
    acc = '0'; ticks(8)
    assert(sent() == '', 'the system saves first')
    ticks(1)
    assert(sent() == 'SetLastMode' and tuner.start == 'NONE' and tuner.band == 'FM', 'then the silent start is saved')
    ticks(75)
    assert(sent() == ('SetLastMode '):rep(7):sub(1, -2), 'again every ten seconds')
    acc = '1'; ticks(40)
    assert(sent() == '', 'nothing after ignition on')
    assert(stop('FM') == 'NONE', 'every stop')
    assert(stop('FM', 30) == 'NONE', 'also when the system saves late')
    mute('AMRadio')
    assert(stop('AM') == 'NONE' and tuner.band == 'AM', 'AM')
    sent()
    -- Short stop: ignition on before anything is saved.
    acc = '0'; ticks(5); acc = '1'; ticks(1); acc = '0'; ticks(5); acc = '1'; ticks(1)
    assert(sent() == '', 'the times of two stops are not added up')
    -- tick() also runs after every request, so many ticks are no time.
    acc = '0'
    for _ = 1, 50 do svc.tick() end
    ticks(7)
    assert(sent() == '', 'still before the system')
    ticks(2)
    assert(sent() == 'SetLastMode', 'eight seconds after the stop')
    acc = '1'; ticks(1)

    -- Any other source: the choice of the system stays.
    other('CarPlay')
    sent()
    assert(stop('CARPLAY') == 'CARPLAY' and sent() == '', 'CarPlay comes back as usual')
    -- The phone drops at the stop and the radio takes over.
    acc = '0'; ticks(2); mute(); tuner.start = 'FM'; ticks(20)
    assert(tuner.start == 'NONE', 'the radio that took over')
    acc = '1'; ticks(1)

    -- The page knows no source: the tuner is asked once, at the stop. tick()
    -- reads no file of the module.
    local function unknown() return svc.request('radio-mute', { mute = false, ask = true }) end
    for _, case in ipairs({ { 'NONE', 'NONE' }, { 'FM', 'NONE' }, { 'AM', 'NONE' }, { 'CMUMEDIA', 'FM' }, { 'AUX', 'FM' } }) do
        svc = service(fs)
        tuner.source = case[1]
        same(unknown(), { muted = false }, 'no source')
        sent(); ticks(5)
        assert(sent() == '', 'not asked while driving')
        local reads = #fs.reads
        assert(stop('FM') == case[2], case[1] .. ' at the stop')
        local list = sent()
        assert(list:find('^GetActiveSource') and (case[2] == 'NONE' or list == 'GetActiveSource'), 'asked at the stop: ' .. list)
        assert(#fs.reads == reads, 'no settings read from tick()')
    end
    svc = service(fs)
    unknown()
    tuner.fail = { GetActiveSource = gone }
    acc = '0'
    ok, err = pcall(svc.tick)
    assert(not ok and tostring(err):match('GetActiveSource request failed'), 'reported')
    tuner.start = 'FM'; sent(); ticks(84)
    assert(tuner.start == 'FM' and sent() == '', 'an unknown source changes nothing')
    acc = '1'; ticks(1)
    tuner.fail = {}; tuner.source = 'NONE'
    assert(stop('FM') == 'NONE', 'asked again at the next stop')

    -- A refused or failed save is reported and tried again.
    tuner.source, tuner.fail = 'FM', {}
    mute()
    for _, bad in ipairs({ gone, output('   byte 101\n'), output('') }) do
        tuner.fail.SetLastMode = bad
        acc = '0'; ticks(8); tuner.start = 'FM'
        fs.clock = fs.clock + 1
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
    acc = '1'
    for _, value in ipairs({ 'stock', 'aux' }) do
        svc.request('set', { key = 'startup_source', value = value })
        other('FMRadio') -- the page asks for this after every change
        sent()
        assert(stop('FM') == 'FM' and sent() == '', value .. ' leaves the start alone')
        svc = service(fs)
        assert(stop('FM') == 'FM' and sent() == '', value .. ' without a report')
    end
    io.open = saved_open

    for _, bad in ipairs({ false, {}, { mute = 1 }, { mute = 'true' } }) do
        sent()
        ok, err = pcall(svc.request, 'radio-mute', bad or nil)
        assert(not ok and tostring(err):match('Invalid arguments') and sent() == '', 'bad radio-mute arguments refused')
    end
    package.loaded.process = nil
    ok, err = pcall(svc.request, 'radio-mute', { mute = true })
    assert(not ok and tostring(err):match('process runner is unavailable'), 'missing runner reported')
    package.loaded.process = saved_process
end

print('AUDIO_SOURCE_SERVICE_PASSED: choice read and written, damaged files read as the default; tuner SetMute/SetUnMute for an own mute only, never during a call or prompt; silent start saved over FM/AM after ignition off and over no other source.')
