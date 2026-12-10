-- Fuel Consumption Trip service: counts in the background, answers the screen and keeps two settings.
-- Nothing is written while driving; the trip lives in memory only.
local counters=require('counter')
local monitors=require('monitor')
local json=require('cjson')
local DEFAULTS={bar_animation=true,data_side='left'}
local VALID={
    bar_animation=function(v)return type(v)=='boolean' end,
    data_side=function(v)return v=='left' or v=='right' end
}
return function(context)
    local fs,path=context.files,assert(context.config.settings)
    local notes=0
    local function note(text)
        notes=notes+1
        if notes<=40 then io.stderr:write('[fuel-consumption-trip] '..text..'\n');io.stderr:flush()end
    end
    local counter=counters.create(note)
    local monitor=monitors.create({now=fs.now,note=note,counter=counter,
        feed=function(member,value)counter.feed(member,value,fs.now())end})
    local function read()
        local out={}
        for key,value in pairs(DEFAULTS)do out[key]=value end
        if fs.exists(path)then
            for line in fs.read(path,4096):gmatch('[^\r\n]+')do
                local key,value=line:match('^([a-z_]+)=(%w+)$')
                if value=='true' then value=true elseif value=='false' then value=false end
                if key and VALID[key] and VALID[key](value)then out[key]=value end
            end
        end
        return out
    end
    return {
        request=function(operation,args)
            if operation=='trip' then
                monitor.poll()
                local trip=counter.trip(fs.now())
                return {trip=trip or json.null}
            elseif operation=='get' then
                return {settings=read()}
            elseif operation=='set' then
                assert(type(args.key)=='string' and VALID[args.key] and VALID[args.key](args.value),'Invalid setting.')
                local settings=read();settings[args.key]=args.value
                fs.write_atomic(path,'bar_animation='..tostring(settings.bar_animation)..'\ndata_side='..settings.data_side..'\n')
                return {settings=settings}
            end
            error('Unknown operation.')
        end,
        tick=monitor.poll,
        close=monitor.close
    }
end
