-- Door source of Open doors popover.
--
-- PLACEHOLDER: read_frame() below is the only part that is missing. It has to
-- return the 8 data bytes of the newest CAN frame 0x43E as a table of numbers
-- (frame[1] is the first byte), or nil and a reason. It runs inside the service
-- that all tweaks share, about once a second, so it must return at once: keep
-- the last frame instead of waiting for the next one, which comes every 0.5 s,
-- and return nil when that frame is older than a few seconds.
local M = {}

M.NAMES = { 'front_left', 'front_right', 'rear_left', 'rear_right', 'trunk' }

-- Bits of the fifth byte, from the community file mazda_2017.dbc of
-- commaai/opendbc. Logs from one Mazda 6 have this frame with all of them 0
-- while driving. A frame with an open door has not been seen yet.
local BITS = { trunk = 0x01, rear_right = 0x04, rear_left = 0x08, front_right = 0x10, front_left = 0x20 }

local function read_frame()
    return nil, 'The door signal is not connected yet.'
end

-- The second byte counts up and the third one is its complement.
function M.decode(frame)
    if type(frame) ~= 'table' then return nil, 'No door frame.' end
    for i = 1, 8 do
        local byte = frame[i]
        if type(byte) ~= 'number' or byte < 0 or byte > 255 or byte % 1 ~= 0 then
            return nil, 'Invalid door frame.'
        end
    end
    if frame[2] + frame[3] ~= 255 then return nil, 'Damaged door frame.' end
    local doors = {}
    for name, bit in pairs(BITS) do doors[name] = frame[5] % (2 * bit) >= bit end
    return doors
end

-- Returns a table with true (open) or false for every name in NAMES, or nil
-- and a reason while that is not known.
function M.read()
    local frame, reason = read_frame()
    if not frame then return nil, reason end
    return M.decode(frame)
end

return M
