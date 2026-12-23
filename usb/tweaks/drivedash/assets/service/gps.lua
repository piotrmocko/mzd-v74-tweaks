-- One bounded, read-only Mazda LDS query. No socket or background polling loop.
local M={}
function M.parse(text)
    -- Factory libjcilds-dbus GetPosition returns nine top-level arguments,
    -- not a struct: accuracy, UTC, latitude, longitude, altitude, heading,
    -- velocity, horizontal DOP and vertical DOP. Altitude is int32, not double.
    local types={'int32','uint64','double','double','int32','double','double','double','double'}
    local values,header={},false
    for line in (text..'\n'):gmatch('([^\n]*)\n')do
        if line:match('^method return%s')then
            if header or #values>0 then return nil end
            header=true
        elseif not line:match('^%s*$')then
            if not header then return nil end
            local kind,token=line:match('^%s*(%w+)%s+([^%s]+)%s*$')
            if not kind or kind~=types[#values+1] then return nil end
            if kind~='double' and not token:match('^%-?%d+$')then return nil end
            local number=tonumber(token)
            if not number or number~=number or number==math.huge or number==-math.huge then return nil end
            values[#values+1]=number
        end
    end
    if #values~=9 then return nil end
    local accuracy,utc,lat,lon,alt,heading,speed=unpack(values)
    if accuracy<1 or accuracy>3 or utc<=0 then return nil end
    if lat < -90 or lat > 90 or lon < -180 or lon > 180 then return nil end
    -- Unavailable auxiliary readings must not discard a valid position/altitude.
    if heading < 0 or heading > 360 then heading=nil end
    if speed < 0 or speed > 500 then speed=nil end
    -- A 2D or dead-reckoned position does not establish a valid GPS altitude.
    if accuracy~=1 or alt < -1000 or alt > 20000 then alt=nil end
    -- OEM heading is exposed unchanged; reference direction is not yet verified.
    return {gpsLatitudeDeg=lat,gpsLongitudeDeg=lon,gpsAltitudeM=alt,gpsHeadingDeg=heading,gpsSpeedKph=speed}
end
function M.read(run)
    local result=run('/usr/bin/env',{'LD_LIBRARY_PATH=/jci/lib:/usr/lib:/lib','/usr/bin/dbus-send',
        '--print-reply','--reply-timeout=1000','--address=unix:path=/tmp/dbus_service_socket',
        '--type=method_call','--dest=com.jci.lds.data','/com/jci/lds/data','com.jci.lds.data.GetPosition'},1)
    if not result or not result.started or result.exitCode~=0 or result.signal or result.stdoutTruncated or result.stderrTruncated then return nil end
    return M.parse(result.stdout or '')
end
return M
