-- Values the Bluetooth OBD tweak (bt-obd) reads from the car and leaves in a shared file: engine oil and transmission
-- oil temperature for the gauges, the four tyre sensors for the control screen. The file is in RAM (/tmp), one
-- key=value per line:
--   uptime=<seconds from /proc/uptime when the values were read>
--   volt=<battery voltage at the adapter>
--   p1..p4=<tyre sensor 1-4 (WU1-4) pressure, bar>  t1..t4=<its temperature, degrees C>
--     (sensor order, not wheel order: the screen's settings say which wheel each sensor is on)
--   oil=<engine oil, degrees C>
--   atf=<transmission oil, degrees C>
-- Values older than M.MAX_AGE (or from the future: a restart) are not shown; a missing file or line leaves the value out.
-- bt-obd leaves the file there when the adapter goes away, so its reader's state counts too: see M.lost.
local M={}
M.PATH='/tmp/bt-obd/car.txt'
M.DIR='/tmp/bt-obd'
M.STATE='/tmp/bt-obd/reader.state'
M.MAX_AGE=100   -- seconds: one round (30 or 60 s) and its retry
M.LIMIT=4096
-- key -> lowest and highest real reading
M.RANGE={oil={-40,200},atf={-40,200},volt={0,20},
    p1={0,6},p2={0,6},p3={0,6},p4={0,6},t1={-40,150},t2={-40,150},t3={-40,150},t4={-40,150}}

-- text of the file and the current uptime -> {oil=..., atf=..., p1=..., obd_age=...} (only the valid, fresh ones;
-- obd_age: seconds since the reading, only with at least one value)
function M.parse(text,now)
    local raw={}
    for line in tostring(text or ''):gmatch('[^\r\n]+')do
        local key,value=line:match('^([a-z][a-z0-9_]*)=(-?%d+%.?%d*)$')
        if key then raw[key]=tonumber(value)end
    end
    local out={}
    local at=raw.uptime
    if not at or type(now)~='number' or now<at or now-at>M.MAX_AGE then return out end
    for key,range in pairs(M.RANGE)do
        local v=raw[key]
        if v and v>=range[1] and v<=range[2] then out[key]=v end
    end
    if next(out)then out.obd_age=now-at end
    return out
end

-- Text of the reader's state file -> true when it has no connection any more (adapter unplugged, reader switched off).
-- A menu job only borrows the connection for a moment; no state file (an older bt-obd): only the age counts.
function M.lost(text)
    text='\n'..tostring(text or '')
    local status=text:match('\nstatus=([%w-]+)')
    return status~=nil and status~='running' and text:match('\nreason=([%w-]+)')~='menu-job'
end

-- fs: the service's files (exists, read, now); any failure gives no values
function M.read(fs,path)
    path=path or M.PATH
    local ok,result=pcall(function()
        if not fs.exists(path)then return {} end
        if fs.exists(M.STATE) and M.lost(fs.read(M.STATE,M.LIMIT))then return {} end
        return M.parse(fs.read(path,M.LIMIT),fs.now())
    end)
    return ok and result or {}
end

-- Ask the reader for an early round (it takes the file away; at most every 5 s). Only while bt-obd's folder is
-- there: no bt-obd, nothing written. open: io.open (the tests give their own). true when asked.
function M.refresh(fs,open,dir)
    dir=dir or M.DIR
    local ok,done=pcall(function()
        if not fs.exists(dir)then return false end
        local f=(open or io.open)(dir..'/refresh','w')
        if not f then return false end
        f:write('1\n');f:close()
        return true
    end)
    return ok and done or false
end

return M
