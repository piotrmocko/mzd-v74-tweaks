-- One dbus-monitor child on the service bus, read without blocking the shared service.
-- The pipe and the bus queue signals while another module is busy, so no step is lost.
local p=require('posix')
local M={}
-- The match rules are passed as "$@"; exec keeps the pid of the child.
local COMMAND='LD_LIBRARY_PATH=/jci/lib:/usr/lib:/lib exec /usr/bin/dbus-monitor --address unix:path=/tmp/dbus_service_socket "$@"'
local NARROW={"type='signal',interface='com.jci.vbs.vdt',member='FuelPulse'","type='signal',interface='com.jci.vbs.vdt',member='OdoCount'",
    -- Sent every second, also with the engine off: shows that the filter works.
    "type='signal',interface='com.jci.vbs.vdt',member='GlobalRealTime'"}
local WIDE={"type='signal'"}
local RETRY=10       -- seconds between restarts of a failed monitor
local SILENT=120     -- seconds without any filtered signal before the unfiltered fallback
local WIDE_LIMIT=300 -- seconds of the unfiltered fallback without a counter signal before the monitor stops

-- Feeds complete lines; a signal is a header line followed by "   byte N".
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
                member=line:match('interface=com%.jci%.vbs%.vdt; member=(%a+)')
            elseif member then
                local value=line:match('^%s+byte (%d+)%s*$')
                if value then feed(member,tonumber(value))end
                member=nil
            end
        end
        rest=rest:sub(at)
        if #rest>4096 then rest='' end
    end
end

function M.create(options)
    local now,feed,note,counter=options.now,options.feed,options.note,options.counter
    local command=options.command or COMMAND
    local pid,fd,parse,started,wide,ended,alive=nil,nil,nil,nil,false,false,false
    local self={}
    local function spawn()
        if started then counter.resume()end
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
                p.exec('/bin/sh','-c',command,'sh',unpack(wide and WIDE or NARROW))
            end)
            p._exit(127)
        end
        p.close(writer);pid,fd,parse=child,reader,M.parser(feed)
    end
    local function stop()
        if fd then p.close(fd);fd=nil end
        if pid then p.kill(pid,p.SIGKILL);p.wait(pid,0);pid=nil end
    end
    function self.poll()
        if ended then return end
        if not fd then
            if started and now()-started<RETRY then return end
            spawn()
        end
        for _=1,64 do
            local streams={[fd]={events={IN=true}}}
            local count=p.poll(streams,0)
            if not count or count<1 then break end
            local data,_,errno=p.read(fd,4096)
            if not data and errno==4 then break end
            if not data or data=='' then note('dbus-monitor ended');stop();return end
            if not alive and data:find('member=GlobalRealTime',1,true)then alive=true end
            parse(data)
        end
        if not wide and not alive and counter.events==0 and now()-started>=SILENT then
            note('no counter signal yet, trying without a filter');wide=true;stop();spawn()
        elseif wide and counter.events==0 and now()-started>=WIDE_LIMIT then
            -- this car has no such counters: reading the whole bus for ever would only cost CPU
            note('no counter signal without a filter either, monitor stopped');self.close()
        end
    end
    function self.close()ended=true;stop()end
    return self
end
return M
