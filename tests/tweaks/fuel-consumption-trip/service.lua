package.path='usb/tweaks/fuel-consumption-trip/assets/service/?.lua;'..package.path
-- A scripted monitor: fork gives a pid, read gives the queued text.
local queue,forks,killed={},0,0
package.loaded.posix={F_SETFD=2,SIGKILL=9,SIGPIPE=13,pipe=function()return 10,11 end,fcntl=function()return 0 end,
    fork=function()forks=forks+1;return 100+forks end,close=function()end,wait=function()end,kill=function()killed=killed+1 end,
    poll=function()return #queue>0 and 1 or 0 end,read=function()local item=table.remove(queue,1);if item=='EINTR' then return nil,'interrupted',4 end;return item end}
package.loaded.cjson={null='NULL'}
local data,clock={},0
local fs={now=function()return clock end,exists=function(path)return data[path]~=nil end,read=function(path)return assert(data[path])end,
    write_atomic=function(path,text)data[path]=text end}
local quiet={stderr={write=function()end,flush=function()end}};setmetatable(quiet,{__index=io})
local factory=setfenv(assert(loadfile('usb/tweaks/fuel-consumption-trip/assets/service/entry.lua')),setmetatable({io=quiet},{__index=_G}))()
assert(not pcall(factory,{files=fs,config={}}),'Missing manifest config must fail explicitly.')
local service=factory({files=fs,config={settings='/s'}})
assert(forks==0 and next(data)==nil,'Service startup must not start or write anything.')
-- Settings: defaults, damaged file, saving one value keeps the other.
local function get()return service.request('get',{}).settings end
assert(get().bar_animation==true and get().data_side=='left')
data['/s']='bar_animation=maybe\ndata_side=up\nnoise\n';assert(get().bar_animation==true and get().data_side=='left')
service.request('set',{key='data_side',value='right'});service.request('set',{key='bar_animation',value=false})
assert(data['/s']=='bar_animation=false\ndata_side=right\n' and get().bar_animation==false and get().data_side=='right')
for _,bad in ipairs({{key='data_side',value='up'},{key='bar_animation',value='true'},{key='other',value=true},{}})do
    assert(not pcall(service.request,'set',bad))
end
assert(not pcall(service.request,'unknown',{}))
-- Trip: no signal means no trip, not zero litres.
assert(service.request('trip',{}).trip=='NULL' and forks==1)
local function signal(member,value)queue[#queue+1]='signal sender=:1.18 path=/com/jci/vbs/vdt; interface=com.jci.vbs.vdt; member='..member..'\n   byte '..value..'\n' end
signal('FuelPulse',250);signal('OdoCount',100);queue[#queue+1]='EINTR';service.tick()
clock=1;signal('FuelPulse',4);signal('OdoCount',110);service.tick()
local trip=service.request('trip',{}).trip
assert(math.abs(trip.litres-0.002)<1e-9 and math.abs(trip.km-10/5019.6)<1e-9 and #trip.minutes==0 and forks==1)
-- The monitor ends: the trip stays, a new monitor starts after the pause.
queue[1]='';service.tick();assert(killed==1);service.tick();assert(forks==1)
clock=12;service.tick();assert(forks==2 and math.abs(service.request('trip',{}).trip.litres-0.002)<1e-9)
service.close();assert(killed==2);clock=60;service.tick();assert(forks==2,'Closed service must stay closed.')
print('FUEL_TRIP_SERVICE_PASSED: passive start, settings, signals, interrupted read, monitor restart and close.')
