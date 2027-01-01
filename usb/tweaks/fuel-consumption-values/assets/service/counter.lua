-- Fuel and distance of the current trip from the two wrapping 8-bit counters on the
-- service bus (com.jci.vbs.vdt): FuelPulse and OdoCount. Pure logic, no I/O.
local M={}
-- Calibrated on a 2019 Mazda 6 2.5 (18.3 km, checked against Trip A and the stock average).
M.LITRES=0.0002      -- per FuelPulse step
M.KM=1/5019.6        -- per OdoCount step
local STILL=5        -- seconds without an OdoCount step: the car stands
local JUMP=24        -- steps; a standing car never moves a counter this far in one signal
local KEEP=60        -- full minutes kept for the graph
function M.create(note)
    note=note or function()end
    local fuel,odo                    -- last raw values
    local litres,km,minutes           -- steps since the start of the trip; list of {fuel,odo} steps
    local first,last                  -- times of the first and the last counted step: the driving time
    local minuteFuel,minuteOdo,minuteEnd
    local began,moved,firstFuel       -- firstFuel: counter value that may belong to this trip
    local since                       -- fuel steps since FuelPulse restarted, else nil
    local over,expect=false,false     -- OdoCount restarted; FuelPulse may follow
    local gap={}                      -- members whose next value follows a hole in the data
    local self={events=0}
    local function start(now)
        litres,km,minutes,first,last=0,0,{},nil,nil
        minuteFuel,minuteOdo,minuteEnd=0,0,now+60
    end
    local function roll(now)
        while now>=minuteEnd do
            minutes[#minutes+1]={minuteFuel,minuteOdo}
            if #minutes>KEEP then table.remove(minutes,1)end
            minuteFuel,minuteOdo,minuteEnd=0,0,minuteEnd+60
        end
    end
    -- The time runs while a counter moves (idling burns fuel too) and stops with the engine.
    local function add(f,o,now)
        if f+o>0 then first=first or now;last=now end
        litres,km=litres+f,km+o
        minuteFuel,minuteOdo=minuteFuel+f,minuteOdo+o
    end
    -- Both counters seem to restart from 0 with the ignition, also while the head unit stays
    -- on. Only OdoCount decides: an engine restart (i-stop) alone must not start a new trip.
    -- The finished trip stays until something is counted again, for the ending screen.
    local function begin(now)
        note(string.format('new trip after %.3f L, %.2f km',litres*M.LITRES,km*M.KM))
        start(now);add(since or 0,0,now);over,since=false,nil
    end
    -- The monitor was restarted: signals are missing, so a large step means nothing.
    function self.resume()gap={FuelPulse=true,OdoCount=true}end
    function self.feed(member,value,now)
        if member~='FuelPulse' and member~='OdoCount' or value<0 or value>255 then return end
        self.events=self.events+1
        if not began then start(now);began,moved=now,now end
        roll(now)
        local standing=now-moved>=STILL and not gap[member]
        gap[member]=nil
        if member=='FuelPulse' then
            if not fuel then
                note('first FuelPulse '..value..' at '..now)
                fuel=value
                -- OdoCount was already seen at 0 and has not moved: see below.
                if odo==0 and km==0 then add(value,0,now)elseif not odo then firstFuel=value end
                return
            end
            local step=(value-fuel)%256
            if step>JUMP and (standing or expect)then
                note('FuelPulse restarted: '..fuel..' to '..value)
                step,since=value,0
            end
            fuel,expect=value,false
            if over and step>0 then begin(now)end
            add(step,0,now)
            if since then since=since+step end
        else
            if not odo then
                note('first OdoCount '..value..' at '..now)
                odo,moved=value,now
                -- The car stood until now and the counter is still near 0: this is the first
                -- metre since the ignition, so the fuel burnt before the service started
                -- (at most one turn of the counter) belongs to the trip as well.
                if firstFuel and (value==0 or now-began>=3 and value<=8)then add(firstFuel,value,now)end
                firstFuel=nil
                return
            end
            local step=(value-odo)%256
            if standing and (step>JUMP or since and value<=8)then
                note('OdoCount restarted: '..odo..' to '..value)
                step,over,expect=value,true,not since
            end
            odo=value
            if over and (step>0 or since and since>0)then begin(now)end
            if step>0 then moved,since=now,nil;add(0,step,now)end
        end
    end
    -- nil until the first signal: the screen then keeps the stock values.
    function self.trip(now)
        if not began then return nil end
        roll(now)
        local list={}
        for i,m in ipairs(minutes)do list[i]={m[1]*M.LITRES,m[2]*M.KM}end
        return {litres=litres*M.LITRES,km=km*M.KM,minutes=list,seconds=first and last-first or 0}
    end
    return self
end
return M
