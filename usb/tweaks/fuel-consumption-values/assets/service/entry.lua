-- Fuel Consumption service: counts in the background, answers the screens and keeps the settings.
-- Engine values (coolant, pedal, intake air, engine speed) are read from the SMDB only when the control screen asks;
-- engine and transmission oil and the tyre sensors come from the Bluetooth OBD tweak's shared file (obd.lua), also only
-- on request; 'refresh' asks that tweak for an early reading.
-- The G Monitor view asks for acceleration samples (gforce.lua, read only while it asks) and three temperatures.
-- Nothing is written while driving; the trip and the highest forces live in memory only.
local counters=require('counter')
local monitors=require('monitor')
local engines=require('engine')
local obds=require('obd')
local gforces=require('gforce')
local json=require('cjson')
-- Keys in file order. Keys of older versions (animation, bar_animation, data_side) are ignored.
local KEYS={'button_side','ending_delay','page_control','page_effect','page_fuel','page_g','tyre_data','battery_soc','gauge_1','gauge_2','gauge_3',
    'gauge_4','gauge_5','gauge_6','tyre_target','tyre_map'}
-- tyre_target: bar x 10; tyre_map: the sensor (1-4) on the front left, front right, rear left and rear right wheel
-- (default: this car's WU1-4 = rear left, rear right, front left, front right, measured)
local DEFAULTS={button_side='auto',ending_delay=7,page_control=true,page_effect=true,page_fuel=true,page_g=true,
    tyre_data='off',battery_soc='off',gauge_1='coolant',gauge_2='pedal',gauge_3='intake',
    gauge_4='rpm',gauge_5='oil',gauge_6='atf',tyre_target=23,tyre_map='3412'}
local function bool(v)return type(v)=='boolean' end
-- what a gauge place on the control screen shows (4-6: the second column, only with the Widescreen tweak)
local function gauge(v)return v=='coolant' or v=='pedal' or v=='intake' or v=='rpm' or v=='oil' or v=='atf' or v=='off' end
local VALID={
    page_control=bool,page_effect=bool,page_fuel=bool,page_g=bool,
    button_side=function(v)return v=='auto' or v=='left' or v=='right' end,
    ending_delay=function(v)return v==3 or v==5 or v==7 or v==10 or v==15 end,
    -- off (default): no tyre pressure sensors, nothing read; obd: from the Bluetooth OBD tweak when it reads the car (else nothing shown); demo shows sample values for screen tests
    tyre_data=function(v)return v=='off' or v=='obd' or v=='demo' end,
    tyre_target=function(v)return type(v)=='number' and v%1==0 and v>=20 and v<=35 end,
    -- each sensor once
    tyre_map=function(v)
        if type(v)~='string' or #v~=4 then return false end
        for n=1,4 do if not v:find(tostring(n),1,true)then return false end end
        return true
    end,
    battery_soc=function(v)return v=='off' or v=='demo' end,
    gauge_1=gauge,gauge_2=gauge,gauge_3=gauge,gauge_4=gauge,gauge_5=gauge,gauge_6=gauge
}
return function(context)
    local fs,path=context.files,assert(context.config.settings)
    local notes=0
    local function note(text)
        notes=notes+1
        if notes<=40 then io.stderr:write('[fuel-consumption-values] '..text..'\n');io.stderr:flush()end
    end
    local counter=counters.create(note)
    local monitor=monitors.create({now=fs.now,note=note,counter=counter,
        feed=function(member,value)counter.feed(member,value,fs.now())end})
    -- The shared host's process runner (as DriveDash uses it); without it the engine values stay empty.
    local process=package.loaded.process
    local engine=engines.create({now=fs.now,run=process and function(program,args,timeout)return process.run(program,args,nil,nil,timeout)end})
    local gforce,kept=gforces.create({now=fs.now,note=note}),nil
    local function read()
        local out={}
        for key,value in pairs(DEFAULTS)do out[key]=value end
        if fs.exists(path)then
            for line in fs.read(path,4096):gmatch('[^\r\n]+')do
                local key,value=line:match('^([a-z_][a-z_%d]*)=(%w+)$')
                local text=value
                if value=='true' then value=true elseif value=='false' then value=false
                elseif value and value:match('^%d+$')then value=tonumber(value)end
                if key=='tyre_map' then value=text end   -- digits, but a text
                if key and VALID[key] and VALID[key](value)then out[key]=value end
            end
        end
        return out
    end
    local function write(settings)
        local lines={}
        for _,key in ipairs(KEYS)do lines[#lines+1]=key..'='..tostring(settings[key])end
        fs.write_atomic(path,table.concat(lines,'\n')..'\n')
    end
    return {
        request=function(operation,args)
            if operation=='trip' then
                monitor.poll()
                local trip=counter.trip(fs.now())
                return {trip=trip or json.null}
            elseif operation=='engine' then
                -- want: the fields and OBD values the screen shows; anything else in the list is ignored
                local want,obd
                if type(args)=='table' and type(args.want)=='table' then
                    want={};obd=false
                    for _,key in ipairs(args.want)do
                        if key=='pedal' or key=='rpm' or key=='coolant' or key=='intake' or key=='battery' then want[key]=true elseif key=='oil' or key=='atf' or key=='tyres' then obd=true end
                    end
                end
                local values=engine.read(want)
                if obd~=false then
                    local extra=obds.read(fs)
                    if next(extra)then
                        local out={}
                        for key,value in pairs(values)do out[key]=value end
                        for key,value in pairs(extra)do out[key]=value end
                        values=out
                    end
                end
                return {engine=values}
            elseif operation=='sample' then
                return gforce.read(type(args)=='table' and args.after or nil)
            elseif operation=='values' then
                -- want: the rings on the screen; the coolant and the intake air from the car, the oils from bt-obd's file
                local want={coolant=true,intake=true,oil=true,atf=true}
                if type(args)=='table' and type(args.want)=='table' then want={};for _,key in ipairs(args.want)do want[key]=true end end
                local slow=(want.coolant or want.intake) and engine.read({coolant=want.coolant,intake=want.intake}) or {}
                local oil=(want.oil or want.atf) and obds.read(fs) or {}
                return {values={coolant=slow.coolant,intake=slow.intake,oil=oil.oil,atf=oil.atf}}
            elseif operation=='keep' then
                -- the highest forces and the side zero point, for the next opening of the view
                assert(type(args)=='table' and type(args.state)=='table' and type(args.state.points)=='table' and #args.state.points<=400,'Invalid state.')
                kept=args.state
                return {kept=true}
            elseif operation=='kept' then
                return {state=kept or json.null}
            elseif operation=='refresh' then
                return {asked=obds.refresh(fs)}
            elseif operation=='get' then
                return {settings=read()}
            elseif operation=='set' then
                assert(type(args.key)=='string' and VALID[args.key] and VALID[args.key](args.value),'Invalid setting.')
                local settings=read();settings[args.key]=args.value
                write(settings)
                return {settings=settings}
            end
            error('Unknown operation.')
        end,
        tick=function()monitor.poll();gforce.tick()end,
        close=function()gforce.close();monitor.close()end
    }
end
