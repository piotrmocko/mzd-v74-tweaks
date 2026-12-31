-- Engine values for the control screen from the car's own data store (SMDB), read only on request:
-- coolant and intake air temperature (raw - 40 = degrees C), accelerator pedal (raw / 10 = %), engine speed (raw * 2 = rpm) and the 12 V battery charge (raw / 2 = %).
-- Temperatures and battery: same fields and valid ranges as DriveDash. One short shell call reads the fields in parallel; a missing or out-of-range
-- field is left out. Only what the screen shows is read: pedal and rpm on every request (at most every 0.4 s), the others every 2 s; answers in between
-- come from the cache, so several screens cannot multiply the reads.
local M={}
local TABLE='vdm_vdt_current_data'
-- {key, field, valid min, valid max, offset, divisor, highest, zero below}: value = raw / divisor + offset, at most highest;
-- a value under "zero below" reads 0
M.FIELDS={
    {'coolant','EngClnt_Te_Actl',1,254,-40},
    -- accelerator pedal in 0.1 % steps (the car's ApedPos_Pc_ActlArb, 0..102.3 %; measured 12. 09.: 0..548 on a drive).
    -- EngineLoad is not used: in the car it is a 0/1 flag sent with the neutral and clutch switches, not a percentage.
    -- Under 2 % reads 0: the released pedal sometimes stays at 0.5-1.4 % (shown as 1 % at a standstill, 12. 19.).
    {'pedal','AccelPedalPosition',0,1023,0,10,100,2},
    {'intake','DR_IntakeAirTemp',1,254,-40},
    -- 12 V battery charge in half-percent steps; 254/255 are not readings (as DriveDash)
    {'battery','Battery_StateOfCharge',0,200,0,2},
    -- engine speed in steps of 2 rpm (as DriveDash). The same signal on the D-Bus (EngAout_N_Actl) on the 12. 09. drive:
    -- median 338 at a standstill and 701 at 60-70 km/h, so 676 and 1402 rpm; 1:1 would be below idle.
    {'rpm','EngineSpeed',0,4000,0,0.5},
}
M.TTL=0.4                 -- seconds between two reads
M.SLOW=2                  -- seconds between two reads of the other fields
M.KEEP=5                  -- seconds a fast value stays when its reads fail
M.FAST={pedal=true,rpm=true}   -- read on every request (only the ones a gauge shows)

-- Shell code for the reads; field names are fixed above, never taken from a request.
-- want: the fields to read ({pedal=true,...}); nil reads all of them.
function M.command(want)
    local lines={'export LD_LIBRARY_PATH=/jci/lib:/usr/lib:/lib'}
    for i,f in ipairs(M.FIELDS)do if not want or want[f[1]] then
        -- a newline, not a semicolon, must follow the shell's background operator
        lines[#lines+1]="(v=$(/jci/smdb/smdb-read -n "..TABLE.." -e "..f[2].."); r=$?; case \"$v\" in ''|*[!0-9+-]*) r=1; v=;; esac; printf '"..i.."\\t%s\\t%s\\n' \"$r\" \"$v\") &"
    end end
    return table.concat(lines,'\n')..'\nwait'
end

-- Parses the reader's output into {coolant=..., pedal=..., intake=..., battery=...}; a field seen twice is dropped.
function M.parse(text)
    local out,seen={},{}
    for line in (text or ''):gmatch('[^\n]+')do
        local index,status,raw=line:match('^(%d+)\t(%d+)\t(.*)$')
        local f=M.FIELDS[tonumber(index or '')]
        if f then
            local key=f[1]
            local value=status=='0' and raw:match('^[+-]?%d+$') and tonumber(raw)
            if seen[key] or not value or value<f[3] or value>f[4] then out[key]=nil
            else
                out[key]=value/(f[6] or 1)+f[5]
                if f[7] and out[key]>f[7] then out[key]=f[7] end
                if f[8] and out[key]<f[8] then out[key]=0 end
            end
            seen[key]=true
        end
    end
    return out
end

-- deps.run(program,args,timeout) -> {started,exitCode,stdout,stdoutTruncated}; deps.now() -> seconds
function M.create(deps)
    local last,at,good,cached=nil,{},{},{}   -- at: when each field was read last, good: when it last gave an answer
    -- want: the fields the screen shows ({rpm=true}); nil reads all of them
    return {read=function(want)
        local now=deps.now()
        local due,new,slow={},false,false
        for _,f in ipairs(M.FIELDS)do
            local key=f[1]
            if not want or want[key] then
                if not at[key] then new=true end
                if M.FAST[key] then due[key]=true
                elseif not at[key] or now<at[key] or now-at[key]>=M.SLOW then due[key]=true;slow=true end
            end
        end
        if not next(due) or (last and now>=last and now-last<M.TTL and not new) then return cached end
        last=now
        local got
        if deps.run then
            local ok,result=pcall(deps.run,'/bin/sh',{'-c',M.command(due)},1)
            if ok and type(result)=='table' and result.started and not result.stdoutTruncated then got=M.parse(result.stdout)end
        end
        local out={}
        for key,value in pairs(cached)do out[key]=value end
        for key in pairs(due)do
            at[key]=now
            if got then good[key]=now end
            -- a failed read keeps the last fast values for M.KEEP, but not when a slow field was due
            if got or slow or not good[key] or now<good[key] or now-good[key]>M.KEEP then out[key]=got and got[key] or nil end
        end
        cached=out
        return cached
    end}
end
return M
