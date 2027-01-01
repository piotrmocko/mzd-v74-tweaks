-- Service of Open doors popover. It only reads: doors.lua gives the doors, and
-- ACC_PATH is 1 while the ignition (ACC) is on.
local doors = require('doors')
local ACC_PATH = '/sys/class/gpio/ACC_Sense/value'

local function read_acc()
    local file = io.open(ACC_PATH, 'r')
    if not file then return nil end
    local value = file:read(1)
    file:close()
    if value == '1' then return true end
    if value == '0' then return false end
    return nil
end

-- starts goes up each time ACC comes on, so a short ACC off is not missed when
-- it falls between two requests.
local last_acc, starts = nil, 0
local function watch_acc()
    local acc = read_acc()
    if acc == nil then return end
    if acc and last_acc == false then starts = starts + 1 end
    last_acc = acc
end

local function read_doors()
    local ok, state, reason = pcall(doors.read)
    if not ok then return nil, tostring(state) end
    if type(state) ~= 'table' then return nil, tostring(reason or 'Unknown door state.') end
    local result = {}
    for _, name in ipairs(doors.NAMES) do
        if type(state[name]) ~= 'boolean' then return nil, 'Incomplete door state.' end
        result[name] = state[name]
    end
    return result
end

return function()
    watch_acc()
    return {
        request = function(operation)
            if operation ~= 'get' then error('Unknown operation: ' .. tostring(operation), 0) end
            watch_acc()
            local state, reason = read_doors()
            if not state then return { known = false, reason = reason:sub(1, 160), starts = starts } end
            return { known = true, doors = state, starts = starts }
        end,
        tick = watch_acc,
        close = function() end
    }
end
