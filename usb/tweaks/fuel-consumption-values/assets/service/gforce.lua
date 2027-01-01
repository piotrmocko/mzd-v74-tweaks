-- Acceleration samples from the car's own D-Bus signals (about 10 per second), read only while a screen asks.
-- Self-contained, so another module's service can use it unchanged: create({now=,note=}) -> read(after), tick(), close().
-- One dbus-monitor child starts with the first read() and ends IDLE seconds after the last one.
local p=require('posix')
local M={}
-- The match rules are passed as "$@"; exec keeps the pid of the child.
local COMMAND='LD_LIBRARY_PATH=/jci/lib:/usr/lib:/lib exec /usr/bin/dbus-monitor --address unix:path=/tmp/dbus_service_socket "$@"'
local MEMBERS={
    Lateral_Acceleration='vdt',VehLong_A_Actl='vdt',ApedPos_Pc_ActlArb='vdt',EngAout_N_Actl='vdt',
    CarSpeedResp='bcm',BrakePedalDepressedStatus='bcm'
}
M.IDLE=5      -- seconds without a read before the monitor stops
M.RETRY=5     -- seconds between restarts of a failed monitor
M.STALE=2     -- seconds without a sample before the data counts as missing
M.KEEP=40     -- samples kept for a screen that asks late

-- (raw - 4000) * 0.01 m/s2, + forward and + to the left (checked against the wheel speeds of a drive).
-- Anything beyond 2 g is not a reading.
function M.g(raw)
    local value=(raw-4000)*0.01/9.80665
    if value<-2 or value>2 then return nil end
    return math.floor(value*10000+0.5)/10000
end

-- Feeds complete lines; a signal is a header line followed by its value, like "   uint16 4036".
function M.parser(feed)
    local rest,member='',nil
    return function(data)
        rest=rest..data
        local at=1
        while true do
            local stop=rest:find('\n',at,true)
            if not stop then break end
            local line=rest:sub(at,stop-1);at=stop+1
            if line:sub(1,6)=='signal' then
                local group,name=line:match('interface=com%.jci%.vbs%.(%a+); member=([%w_]+)')
                member=name and MEMBERS[name]==group and name or nil
            elseif member then
                local value=line:match('^%s+%w+ (%d+)%s*$')
                if value then feed(member,tonumber(value))end
                member=nil
            end
        end
        rest=rest:sub(at)
        if #rest>4096 then rest='' end
    end
end

function M.create(options)
    local now,note=options.now,options.note or function()end
    local pid,fd,parse,started,asked
    local samples,sequence={},0
    local forward,gas,brake,speed,speedAt,sampleAt,rpm,rpmAt
    local self={}
    local function forget()samples={};forward,gas,brake,speed,speedAt,sampleAt,rpm,rpmAt=nil,nil,nil,nil,nil,nil,nil,nil end
    local function feed(member,value)
        if member=='VehLong_A_Actl' then forward=M.g(value)
        elseif member=='ApedPos_Pc_ActlArb' then gas=math.min(1,value/1000)   -- 0.1 % steps
        elseif member=='BrakePedalDepressedStatus' then brake=value==2        -- 1 released, 2 pressed; sent on a change only
        elseif member=='CarSpeedResp' then speed,speedAt=value,now()          -- 10000 = standing, 0.01 km/h steps
        elseif member=='EngAout_N_Actl' then rpm,rpmAt=value<=4000 and value*2 or nil,now()   -- steps of 2 rpm
        elseif member=='Lateral_Acceleration' then
            local left=M.g(value)
            if not left or not forward then return end
            sequence=sequence+1;sampleAt=now()
            -- the speed in m/s, -1 when the car does not send it
            local moving=speedAt and sampleAt-speedAt<=M.STALE and speed>=10000 and speed<=50000
            samples[#samples+1]={sequence,forward,left,gas or 0,brake and 1 or 0,moving and math.floor((speed-10000)/0.36+0.5)/1000 or -1}
            if #samples>M.KEEP then table.remove(samples,1)end
        end
    end
    local function rules()
        local out={}
        for name,group in pairs(MEMBERS)do out[#out+1]="type='signal',interface='com.jci.vbs."..group.."',member='"..name.."'" end
        table.sort(out)
        return out
    end
    local function spawn()
        started=now()
        local reader,writer=p.pipe();assert(reader,'Cannot create the monitor pipe.')
        -- Later children of the shared service must not keep this pipe open.
        p.fcntl(reader,p.F_SETFD,1)
        local child=p.fork()
        if not child then p.close(reader);p.close(writer);error('Cannot start the monitor.')end
        if child==0 then
            -- The child must never return into the shared service loop.
            pcall(function()
                local null=assert(p.open('/dev/null',{'rdwr'}))
                assert(p.dup2(null,0) and p.dup2(writer,1) and p.dup2(null,2))
                if null>2 then p.close(null)end
                if writer>2 then p.close(writer)end
                -- The service ignores SIGPIPE; the monitor must end when the service is gone.
                pcall(p.signal,p.SIGPIPE,'SIG_DFL')
                p.exec('/bin/sh','-c',COMMAND,'sh',unpack(rules()))
            end)
            p._exit(127)
        end
        p.close(writer);pid,fd,parse=child,reader,M.parser(feed)
    end
    local function stop()
        if fd then p.close(fd);fd=nil end
        if pid then p.kill(pid,p.SIGKILL);p.wait(pid,0);pid=nil end
        forget()
    end
    local function drain()
        for _=1,64 do
            local count=p.poll({[fd]={events={IN=true}}},0)
            if not count or count<1 then return end
            local data,_,errno=p.read(fd,4096)
            if not data and errno==4 then return end
            if not data or data=='' then note('dbus-monitor ended');stop();return end
            parse(data)
        end
    end
    -- after: the last sequence number the screen has; nil asks only for the current one.
    function self.read(after)
        asked=now()
        if not fd and (not started or asked<started or asked-started>=M.RETRY)then spawn()end
        if fd then drain()end
        local live=sampleAt~=nil and asked-sampleAt<=M.STALE
        local out={}
        if type(after)=='number' and live then
            if after>sequence then after=0 end   -- the service restarted
            for _,sample in ipairs(samples)do if sample[1]>after then out[#out+1]=sample end end
        end
        return {sequence=sequence,live=live,samples=out,rpm=rpmAt and asked-rpmAt<=M.STALE and rpm or nil}
    end
    function self.tick()
        if not fd then return end
        local time=now()
        if time<asked or time-asked>=M.IDLE then stop();started=nil else drain()end
    end
    self.close=stop
    return self
end
return M
