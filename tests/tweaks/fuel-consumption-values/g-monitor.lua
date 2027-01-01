package.path='usb/tweaks/fuel-consumption-values/assets/service/?.lua;'..package.path
local queue,forks,killed={},0,0
package.loaded.posix={F_SETFD=2,SIGKILL=9,SIGPIPE=13,pipe=function()return 10,11 end,fcntl=function()return 0 end,
    fork=function()forks=forks+1;return 100+forks end,close=function()end,wait=function()end,kill=function()killed=killed+1 end,
    poll=function()return #queue>0 and 1 or 0 end,read=function()local item=table.remove(queue,1);if item=='EINTR' then return nil,'interrupted',4 end;return item end}
package.loaded.cjson={null='NULL'}
local data,clock={},0
local fs={now=function()return clock end,exists=function(path)return data[path]~=nil end,read=function(path)return assert(data[path])end,
    write_atomic=function(path,text)data[path]=text end}
local source=require('gforce').create({now=fs.now})
local service={tick=source.tick,close=source.close,request=function(operation,args)assert(operation=='sample');return source.read(args.after)end}
service.tick();assert(forks==0 and next(data)==nil,'Nothing runs before a screen asks.')
local function signal(group,name,kind,value)
    return 'signal sender=:1.18 -> dest=(null destination) serial=1 path=/com/jci/vbs/'..group..'; interface=com.jci.vbs.'..group..'; member='..name..'\n   '..kind..' '..value..'\n'
end
local function near(a,b)return math.abs(a-b)<0.0002 end
local function sample(after)return service.request('sample',{after=after})end
local first=sample();assert(forks==1 and first.sequence==0 and not first.live and #first.samples==0)
-- lateral without a longitudinal value gives no sample; a line cut in two reads is joined
local text=signal('vdt','VehLong_A_Actl','uint16',4098)
queue={signal('vdt','Lateral_Acceleration','uint16',4000),text:sub(1,40),'EINTR'};sample(0)
queue={text:sub(41)..signal('bcm','CarSpeedResp','uint32',10000)..signal('vdt','Lateral_Acceleration','uint16',3902)}
local r=sample(0);assert(r.live and r.sequence==1 and #r.samples==1)
assert(near(r.samples[1][2],0.0999) and near(r.samples[1][3],-0.0999) and r.samples[1][4]==0 and r.samples[1][5]==0 and r.samples[1][6]==0)
assert(r.rpm==nil)
queue={signal('vdt','EngAout_N_Actl','uint16',420)..signal('vdt','ApedPos_Pc_ActlArb','uint16',500)..signal('bcm','BrakePedalDepressedStatus','byte',2)..signal('bcm','CarSpeedResp','uint32',10350)
    ..signal('eem','Lateral_Acceleration','uint16',4500)..signal('vdt','Lateral_Acceleration','uint16',65535)..signal('vdt','Lateral_Acceleration','uint16',4000)}
r=sample(1);assert(#r.samples==1 and r.sequence==2 and r.samples[1][4]==0.5 and r.samples[1][5]==1 and r.samples[1][3]==0 and near(r.samples[1][6],0.972) and r.rpm==840)
assert(#sample(2).samples==0 and #sample(99).samples==2,'a restarted service sends what it has')
-- tick reads for a slow screen, at most 40 samples are kept
for _=1,60 do queue[#queue+1]=signal('vdt','Lateral_Acceleration','uint16',4000)end
service.tick();r=sample(0);assert(r.sequence==62 and #r.samples==40 and r.samples[40][1]==62)
clock=3;r=sample(0);assert(not r.live and #r.samples==0,'old data is not shown')
clock=9;service.tick();assert(killed==1,'the monitor ends after the last request');service.tick();assert(killed==1)
sample();assert(forks==2,'reopening starts it at once')
queue={''};sample(0);assert(killed==2);sample(0);assert(forks==2,'no restart loop');clock=15;sample(0);assert(forks==3)
service.close();assert(killed==3)
assert(next(data)==nil,'nothing is saved')
-- The service: samples, temperatures (coolant from the engine values, oils from bt-obd's file), the kept forces.
local runs=0
package.loaded.process={run=function()runs=runs+1;return {started=true,exitCode=0,stdout='1\t0\t128\n3\t0\t52\n'}end}
local quiet=setmetatable({stderr={write=function()end,flush=function()end}},{__index=io})
service=setfenv(assert(loadfile('usb/tweaks/fuel-consumption-values/assets/service/entry.lua')),setmetatable({io=quiet},{__index=_G}))()({files=fs,config={settings='/s'}})
forks,killed,queue,clock=0,0,{},100
local v=service.request('values',{}).values;assert(v.coolant==88 and v.intake==12 and v.oil==nil and v.atf==nil and runs==1 and forks==0)
data['/tmp/bt-obd/car.txt']='uptime=90\noil=94\natf=76\n'
v=service.request('values',{}).values;assert(v.coolant==88 and v.oil==94 and v.atf==76 and runs==1,'not read again at once')
v=service.request('values',{want={'atf'}}).values;assert(v.atf==76 and v.oil==94 and v.coolant==nil and runs==1,'only the shown rings')
clock=200;service.request('values',{want={'oil'}});assert(runs==1,'no ring from the car: no read');clock=100
assert(service.request('kept',{}).state=='NULL')
local state={points={{0,0},{0.1,0.2}},limit=0.5,left=0,count=3}
service.request('keep',{state=state});assert(service.request('kept',{}).state==state)
for _,bad in ipairs({{},{state=1},{state={}}})do assert(not pcall(service.request,'keep',bad))end
assert(service.request('kept',{}).state==state and data['/s']==nil,'kept in memory only')
assert(not service.request('sample',{}).live and forks==1)
service.tick();assert(forks==2,'the counter has its own monitor')
clock=110;service.tick();assert(killed>=1,'the samples end without a request')
service.close();assert(killed==2)
print('g-monitor service: ok')
