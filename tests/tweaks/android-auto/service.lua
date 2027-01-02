-- forget-devices of the Android Auto service (usb/tweaks/android-auto/assets/service/entry.lua)
-- with a fake MZD settings service. Isolated evidence only; no CMU.
-- Run: lua5.1 tests/tweaks/android-auto/service.lua <path to entry.lua>
local entry = assert(arg[1], 'usage: service.lua <entry.lua>')
package.preload.lfs = package.preload.lfs or function() return {} end
local service = assert(loadfile(entry))()({ files = {}, config = { libpatch = '/data/libpatch.conf' } })

local EMPTY = ',0000,0000,0000,0000,,0000,0000,0000,0000,,0000,0000,0000,0000,,0000,0000,0000,0000,,0000,0000,0000,0000,'
    .. ',0000,0000,0000,0000,,0000,0000,0000,0000,,0000,0000,0000,0000,,0000,0000,0000,0000,,0000,0000,0000,0000,'
local STORED = 'SERIAL12345,0011,0002,0000,0000,' .. EMPTY:sub(22)
local ENV = '/usr/bin/env LD_LIBRARY_PATH=/jci/lib:/usr/lib:/lib '
local DBUS = ENV .. '/usr/bin/dbus-send --print-reply --reply-timeout=2000 --address=unix:path=/tmp/dbus_service_socket '
    .. '--type=method_call --dest=com.jci.settings /com/jci/settings com.jci.settings.'
local KEY = '_Settings_BLM_Settings_pChar string:com/jci/blm/settings string:AndroidAuto string:SerialID_AA '
local SET = DBUS .. 'Set' .. KEY .. 'string:' .. EMPTY .. ' uint32:0 uint32:12517889'
local GET = DBUS .. 'Get' .. KEY .. 'uint32:0 uint32:12517889'
local FLUSH = ENV .. '/jci/settings/settings --uri=tcpip:// --method=flush'

local function output(text) return { started = true, exitCode = 0, stdout = text, stderr = '' } end
local function reply(value, status)
    return output('method return sender=:1.9 -> dest=:1.80 reply_serial=2\n   string "' .. value
        .. '"\n   uint32 0\n   uint32 ' .. (status or 100) .. '\n')
end

local calls, stored, override
package.loaded.process = { run = function(program, args, inherited, trace, timeout)
    local line = program .. ' ' .. table.concat(args, ' ')
    assert(type(timeout) == 'number' and timeout <= 5, 'every call is bounded')
    local name = line == SET and 'set' or line == GET and 'get' or line == FLUSH and 'flush'
    assert(name, 'unexpected command: ' .. line)
    calls[#calls + 1] = name
    if override[name] ~= nil then return override[name] end
    if name == 'set' then stored = EMPTY end
    return name == 'flush' and output('') or reply(stored)
end }

local function forget(replies)
    calls, stored, override = {}, STORED, replies or {}
    local ok, value = pcall(service.request, 'forget-devices', {})
    return ok, value, table.concat(calls, ' ')
end

local ok, value, order = forget()
assert(ok and value.success == true and value.saved == true, 'cleared and saved: ' .. tostring(value))
assert(order == 'set get flush' and stored == EMPTY, 'cleared, checked, then saved: ' .. order)

-- The list is cleared, but only in memory.
local timed_out = { started = true, exitCode = 1, stdout = '', stderr = 'timed out' }
for _, bad in ipairs({ timed_out, output('Failed to flush with exception: "closed"'), { started = false, stdout = '' } }) do
    ok, value = forget({ flush = bad })
    assert(ok and value.success == true and value.saved == false, 'a failed save is reported')
end

-- Anything but a confirmed empty list is an error, and nothing is saved then.
for _, case in ipairs({
    { { set = timed_out }, 'did not answer %(Set%)', 'set' },
    { { set = reply(EMPTY, 34) }, 'refused the request %(Set, 34%)', 'set' },
    { { set = output('') }, 'refused the request %(Set, nil%)', 'set' },
    { { get = timed_out }, 'did not answer %(Get%)', 'set get' },
    { { get = reply(EMPTY, 34) }, 'refused the request %(Get, 34%)', 'set get' },
    { { get = reply(STORED) }, 'still has stored', 'set get' },
    { { get = reply('') }, 'still has stored', 'set get' },
}) do
    ok, value, order = forget(case[1])
    assert(not ok and tostring(value):match(case[2]), 'expected ' .. case[2] .. ', got ' .. tostring(value))
    assert(order == case[3], 'stops after the failure: ' .. order)
    assert(not tostring(value):find('SERIAL', 1, true), 'no serial number in the error')
end

package.loaded.process = nil
ok, value = pcall(service.request, 'forget-devices', {})
assert(not ok and tostring(value):match('process runner is unavailable'), 'missing runner is reported')

print('ANDROID_AUTO_SERVICE_PASSED')
