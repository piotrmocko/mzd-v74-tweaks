-- Service and frame decoder of Open doors popover with a fake ignition input.
-- Isolated evidence only; no CMU. Run: lua5.1 service.lua <path to entry.lua>
local entry = assert(arg[1], 'usage: service.lua <entry.lua>')
local doors = assert(loadfile((entry:gsub('entry%.lua$', 'doors.lua'))))()

local acc = '1'
local function start(source)
    local env = setmetatable({
        require = function(name) assert(name == 'doors', name); return source end,
        io = { open = function(path)
            assert(path == '/sys/class/gpio/ACC_Sense/value', path)
            if not acc then return nil end
            return { read = function() return acc end, close = function() end }
        end }
    }, { __index = _G })
    return setfenv(assert(loadfile(entry)), env)()()
end

local function frame(byte)
    return { 0, 0x0a, 0xf5, 0x20, 0xc0 + byte, 0, 0x08, 0x20 }
end

-- Every bit alone, all and none. Other bits of the byte are not doors.
local BITS = { front_left = 0x20, front_right = 0x10, rear_left = 0x08, rear_right = 0x04, trunk = 0x01 }
for name, bit in pairs(BITS) do
    local state = assert(doors.decode(frame(bit)))
    for _, other in ipairs(doors.NAMES) do assert(state[other] == (other == name), name .. '/' .. other) end
end
for byte, expected in pairs({ [0] = false, [0x3d] = true }) do
    local state = doors.decode(frame(byte))
    for _, name in ipairs(doors.NAMES) do assert(state[name] == expected, name) end
end
assert(doors.decode(frame(0x02)).trunk == false)

local damaged = frame(0x20); damaged[3] = 0xf4
for _, bad in ipairs({ damaged, {}, { 0, 1, 254 }, { 0, 1, 254, 0, 256, 0, 0, 0 }, { 0, 1, 254, 0, '32', 0, 0, 0 } }) do
    local state, reason = doors.decode(bad)
    assert(state == nil and type(reason) == 'string')
end
assert(doors.decode(nil) == nil)

-- The shipped placeholder reports that nothing is known, never closed doors.
local service = start(doors)
local result = service.request('get')
assert(result.known == false and result.doors == nil and result.reason:find('not connected'), 'placeholder')
assert(not pcall(service.request, 'set'), 'unknown operation')
service.close()

-- A working source, and sources that fail.
local source = { NAMES = doors.NAMES, read = function() return doors.decode(frame(0x21)) end }
service = start(source)
result = service.request('get')
assert(result.known and result.doors.front_left and result.doors.trunk and result.doors.rear_left == false and result.reason == nil)
source.read = function() return { front_left = true } end
assert(service.request('get').known == false, 'incomplete')
source.read = function() error('broken') end
assert(service.request('get').known == false, 'failing')
source.read = function() return nil end
assert(type(service.request('get').reason) == 'string', 'no reason')

-- Each ACC off and on counts once, also between two requests. Unreadable is no change.
assert(service.request('get').starts == 0)
acc = '0'; service.tick(); acc = '1'; service.tick()
assert(service.request('get').starts == 1)
acc = nil; service.tick(); acc = '1'; service.tick()
assert(service.request('get').starts == 1)
acc = '0'; service.tick(); acc = nil; service.tick(); acc = '1'
assert(service.request('get').starts == 2)
print('DOOR_POPOVER_SERVICE_PASSED')
