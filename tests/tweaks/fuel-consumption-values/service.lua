package.path='usb/tweaks/fuel-consumption-values/assets/service/?.lua;'..package.path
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
local factory=setfenv(assert(loadfile('usb/tweaks/fuel-consumption-values/assets/service/entry.lua')),setmetatable({io=quiet},{__index=_G}))()
assert(not pcall(factory,{files=fs,config={}}),'Missing manifest config must fail explicitly.')
local service=factory({files=fs,config={settings='/s'}})
assert(forks==0 and next(data)==nil,'Service startup must not start or write anything.')
-- Settings: defaults, damaged file, 0.1.x migration, saving one value keeps the others.
local function get()return service.request('get',{}).settings end
local d=get()
assert(d.animation==nil and d.button_side=='auto' and d.ending_delay==7 and d.page_control==true and d.page_effect==true
    and d.page_fuel==true and d.page_g==true and d.tyre_data=='off' and d.battery_soc=='off' and d.tyre_target==23 and d.tyre_map=='3412')
data['/s']='animation=false\nbutton_side=up\nending_delay=8\ntyre_data=on\ntyre_target=40\ntyre_map=1123\nnoise\n'
d=get();assert(d.animation==nil and d.button_side=='auto' and d.ending_delay==7 and d.tyre_data=='off' and d.tyre_target==23 and d.tyre_map=='3412')
-- off (no tyre pressure sensors) stays off, also from before 2.0.8; a saved obd (2.0.8, sensors) stays on
data['/s']='tyre_data=off\n';assert(get().tyre_data=='off')
data['/s']='tyre_data=obd\n';assert(get().tyre_data=='obd')
data['/s']='tyre_data=off\ntyre_target=26\n';d=get();assert(d.tyre_data=='off' and d.tyre_target==26)
data['/s']='tyre_map=0412\n';assert(get().tyre_map=='3412','a map without sensor 3 is refused')
data['/s']='tyre_map=1234\n';d=get();assert(d.tyre_map=='1234' and type(d.tyre_map)=='string','the map stays a text')
data['/s']='bar_animation=false\ndata_side=right\n';d=get()
assert(d.animation==nil and d.bar_animation==nil and d.button_side=='auto' and d.data_side==nil,'Keys of older versions are ignored.')
data['/s']=nil
service.request('set',{key='button_side',value='right'});service.request('set',{key='ending_delay',value=10})
service.request('set',{key='page_effect',value=false});service.request('set',{key='tyre_data',value='demo'})
assert(data['/s']=='button_side=right\nending_delay=10\npage_control=true\npage_effect=false\npage_fuel=true\npage_g=true\ntyre_data=demo\nbattery_soc=off\ngauge_1=coolant\ngauge_2=pedal\ngauge_3=intake\ngauge_4=rpm\ngauge_5=oil\ngauge_6=atf\ntyre_target=23\ntyre_map=3412\n')
service.request('set',{key='tyre_target',value=26});service.request('set',{key='tyre_map',value='2143'})
d=get();assert(d.tyre_target==26 and d.tyre_map=='2143');service.request('set',{key='tyre_target',value=23});service.request('set',{key='tyre_map',value='3412'})
d=get();assert(d.button_side=='right' and d.ending_delay==10 and d.page_effect==false and d.tyre_data=='demo')
for _,bad in ipairs({{key='button_side',value='up'},{key='animation',value=false},{key='ending_delay',value=8},
    {key='ending_delay',value='10'},{key='battery_soc',value='on'},{key='tyre_target',value=19},{key='tyre_target',value=36},
    {key='tyre_target',value=2.5},{key='tyre_map',value=3412},{key='tyre_map',value='3312'},{key='tyre_map',value='34125'},{key='tyre_data',value='on'},{key='data_side',value='left'},{key='other',value=true},{}})do
    assert(not pcall(service.request,'set',bad))
end
-- Gauge places: the four values or off, saved with their digit in the name; anything else is refused.
assert(d.gauge_1=='coolant' and d.gauge_2=='pedal' and d.gauge_3=='intake')
service.request('set',{key='gauge_2',value='rpm'});service.request('set',{key='gauge_3',value='off'})
d=get();assert(d.gauge_1=='coolant' and d.gauge_2=='rpm' and d.gauge_3=='off','gauge places are saved and read back')
assert(d.gauge_4=='rpm' and d.gauge_5=='oil' and d.gauge_6=='atf')
service.request('set',{key='gauge_5',value='off'});assert(get().gauge_5=='off','places of the second column too')
-- the file of an older version has no second column: its own values stay, the new places get the defaults
local saved=data['/s'];data['/s']='button_side=left\ngauge_1=oil\ngauge_2=off\ngauge_3=atf\n'
d=get();assert(d.button_side=='left' and d.gauge_1=='oil' and d.gauge_2=='off' and d.gauge_3=='atf')
assert(d.gauge_4=='rpm' and d.gauge_5=='oil' and d.gauge_6=='atf' and d.tyre_map=='3412')
data['/s']=saved
for _,bad in ipairs({{key='gauge_1',value='speed'},{key='gauge_7',value='rpm'},{key='gauge_4',value='speed'},{key='gauge_1',value=true}})do
    assert(not pcall(service.request,'set',bad))
end
assert(not pcall(service.request,'unknown',{}))
-- Engine values: without the shared process runner none, and nothing is started.
assert(next(service.request('engine',{}).engine)==nil and forks==0)
local engine=require('engine')
local e=engine.parse('1\t0\t128\n2\t0\t263\n3\t0\t52\n')
assert(e.coolant==88 and e.pedal==26.3 and e.intake==12,'raw - 40 for the temperatures, the pedal in 0.1 % steps')
e=engine.parse('2\t0\t1023\n')
assert(e.pedal==100,'the pedal reads at most 100 %')
e=engine.parse('2\t0\t1024\n')
assert(e.pedal==nil,'a pedal raw value above 1023 is no reading')
e=engine.parse('1\t0\t255\n2\t1\t\n3\t0\t52\n3\t0\t53\nnoise\n4\t0\t9\n')
assert(e.coolant==nil and e.pedal==nil and e.intake==nil,'out of range, failed and doubled fields are left out')
e=engine.parse('4\t0\t163\n')
assert(e.battery==81.5,'battery charge in half-percent steps')
e=engine.parse('4\t0\t254\n')
assert(e.battery==nil,'254/255: no battery reading')
local runs,t=0,0
local reader=engine.create({now=function()return t end,run=function(program,args,timeout)
    runs=runs+1
    assert(program=='/bin/sh' and args[1]=='-c' and timeout==1 and args[2]:find('-e EngClnt_Te_Actl',1,true) and args[2]:find('-e DR_IntakeAirTemp',1,true) and args[2]:find('-e AccelPedalPosition',1,true) and not args[2]:find('EngineLoad',1,true) and args[2]:find('-e Battery_StateOfCharge',1,true))
    return {started=true,stdout='2\t0\t40\n'}end})
assert(reader.read().pedal==4 and runs==1);t=0.3;reader.read();assert(runs==1,'cached for 0.4 s');t=0.5;reader.read();assert(runs==2)
e=engine.parse('2\t0\t19\n');assert(e.pedal==0,'under 2 % the pedal reads 0')
e=engine.parse('2\t0\t20\n');assert(e.pedal==2,'2 % reads 2 %')
-- the pedal on every read, the other fields every 2 s; a failed fast read keeps the last values
local cmds,out={},{}
reader=engine.create({now=function()return t end,run=function(program,args)cmds[#cmds+1]=args[2];return out end})
t=10;out={started=true,stdout='1\t0\t128\n2\t0\t300\n'}
e=reader.read();assert(e.coolant==88 and e.pedal==30 and cmds[1]:find('EngClnt_Te_Actl',1,true))
t=10.5;out={started=true,stdout='2\t0\t500\n'}
e=reader.read();assert(e.coolant==88 and e.pedal==50,'fast read keeps the coolant')
assert(cmds[2]:find('AccelPedalPosition',1,true) and not cmds[2]:find('EngClnt_Te_Actl',1,true) and not cmds[2]:find('Battery',1,true),'fast read: only the pedal')
t=11;out={started=false}
e=reader.read();assert(e.coolant==88 and e.pedal==50,'a failed fast read keeps the last values')
t=12;out={started=true,stdout='1\t0\t130\n2\t0\t0\n'}
e=reader.read();assert(e.coolant==90 and e.pedal==0 and cmds[4]:find('EngClnt_Te_Actl',1,true),'all fields again after 2 s')
-- fast fields alone (no slow one due): the last value for 5 s of failed reads, not for ever; a new reading starts again
t=20;out={started=true,stdout='5\t0\t400\n'};local rpm={rpm=true}
reader=engine.create({now=function()return t end,run=function()return out end});assert(reader.read(rpm).rpm==800)
out={started=false};for i=1,5 do t=20+i;assert(reader.read(rpm).rpm==800,'kept for 5 s')end
t=25.5;assert(reader.read(rpm).rpm==nil,'a value older than 5 s is dropped')
t=26;out={started=true,stdout='5\t0\t500\n'};assert(reader.read(rpm).rpm==1000)
t=30;out={started=false};assert(reader.read(rpm).rpm==1000,'4 s after the new reading')
assert(next(engine.create({now=function()return 0 end,run=function()error('x')end}).read())==nil,'a failing runner gives no values')
-- Engine speed: field 5, raw * 2 = rpm, raw at most 4000
e=engine.parse('5\t0\t338\n');assert(e.rpm==676,'idle')
e=engine.parse('5\t0\t4001\n');assert(e.rpm==nil,'above 8000 rpm is no reading')
-- want: only the fields the screen shows are read, the slow ones every 2 s; nothing shown, nothing read
t,cmds,out=0,{},'1\t0\t128\n2\t0\t300\n5\t0\t400\n'
reader=engine.create({now=function()return t end,run=function(program,args)cmds[#cmds+1]=args[2];return {started=true,stdout=out} end})
e=reader.read({rpm=true,coolant=true});assert(e.rpm==800 and e.coolant==88 and not cmds[1]:find('Battery',1,true) and not cmds[1]:find('IntakeAir',1,true) and not cmds[1]:find('AccelPedalPosition',1,true) and cmds[1]:find('EngineSpeed',1,true),'only the shown fields')
t=0.5;out='5\t0\t1250\n';e=reader.read({rpm=true,coolant=true})
assert(e.rpm==2500 and e.coolant==88 and cmds[2]:find('EngineSpeed',1,true) and not cmds[2]:find('AccelPedalPosition',1,true) and not cmds[2]:find('EngClnt',1,true),'fast read: rpm only')
t=1;e=reader.read({coolant=true});assert(#cmds==2 and e.coolant==88,'no fast gauge: no read before 2 s')
t=2.1;out='1\t0\t130\n';e=reader.read({coolant=true});assert(#cmds==3 and e.coolant==90 and not cmds[3]:find('EngineSpeed',1,true),'slow read without the fast fields')
t=2.2;out='4\t0\t120\n';e=reader.read({battery=true});assert(#cmds==4 and e.battery==60 and e.coolant==90,'a field new on the screen is read at once')
t=60;reader.read({});assert(#cmds==4,'nothing shown: nothing read')
-- the service passes only known fast field names on
local wanted
package.loaded.engine={create=function()return {read=function(w)wanted=w;return {} end} end}
local s2=setfenv(assert(loadfile('usb/tweaks/fuel-consumption-values/assets/service/entry.lua')),setmetatable({io=quiet},{__index=_G}))()({files=fs,config={settings='/s2'}})
s2.request('engine',{want={'rpm','EngClnt_Te_Actl','pedal'}});assert(wanted.rpm and wanted.pedal and wanted.EngClnt_Te_Actl==nil)
s2.request('engine',{});assert(wanted==nil,'no list: all fast fields')
-- OBD values (engine and transmission oil) from the bt-obd shared file: fresh and in range only, merged when wanted
local obd=require('obd')
local o=obd.parse('uptime=100\noil=96.5\natf=-3.25\nnoise\n',150);assert(o.oil==96.5 and o.atf==-3.25 and o.obd_age==50)
-- the tyre sensors (p1..p4 bar, t1..t4 C, sensor order) and the battery voltage: keys with digits
o=obd.parse('uptime=10.5\nvolt=12.6\np1=2.31\nt1=9\np2=2.06\np3=7\nt4=-41\np44=2\n',12.5)
assert(o.volt==12.6 and o.p1==2.31 and o.t1==9 and o.p2==2.06 and o.p3==nil and o.t4==nil and o.p44==nil and o.obd_age==2,'tyre keys, out of range left out')
-- refresh: only with bt-obd's folder; the file asks its reader for an early round
local opened
local fake={exists=function(path)return path=='/tmp/bt-obd' end}
local open=function(path,mode)opened=path..' '..mode;return {write=function(f,t)opened=opened..' '..t end,close=function()end} end
assert(obd.refresh(fake,open)==true and opened=='/tmp/bt-obd/refresh w 1\n')
opened=nil;assert(obd.refresh({exists=function()return false end},open)==false and opened==nil,'no bt-obd: nothing written')
assert(obd.refresh(fake,function()error('x')end)==false,'a failing write is no answer')
assert(obd.parse('uptime=100\noil=96\n',200).oil==96 and next(obd.parse('uptime=100\noil=96\n',201))==nil,'older than 100 s: none')
-- adapter unplugged: car.txt stays, the reader's state says it; a menu job only borrows the connection
do
    local function with(state)
        local files={['/tmp/bt-obd/car.txt']='uptime=100\noil=96\np1=2.3\n',['/tmp/bt-obd/reader.state']=state}
        return obd.read({exists=function(p)return files[p]~=nil end,read=function(p)return files[p] end,now=function()return 110 end}).oil
    end
    assert(with('status=running\nreason=\n')==96 and with(nil)==96 and with('status=waiting\nreason=menu-job\n')==96)
    for _,s in ipairs({'status=waiting\nreason=failed\n','status=backoff\nreason=\n','status=stopped\nreason=disabled\n','status=waiting\nreason=aa\n'})do
        assert(with(s)==nil,'no connection: none, '..s)
    end
end
assert(next(obd.parse('uptime=100\noil=96\n',50))==nil,'from before a restart: none')
assert(next(obd.parse('oil=96\n',50))==nil,'no time: none')
o=obd.parse('uptime=1\noil=250\natf=x\n',2);assert(o.oil==nil and o.atf==nil,'out of range or not a number')
assert(next(obd.read({exists=function()error('x')end,now=function()return 0 end}))==nil,'a failing read gives none')
package.loaded.engine={create=function()return {read=function()return {coolant=80} end} end}
package.loaded.obd={read=function()return {oil=95,atf=70} end}
local s3=setfenv(assert(loadfile('usb/tweaks/fuel-consumption-values/assets/service/entry.lua')),setmetatable({io=quiet},{__index=_G}))()({files=fs,config={settings='/s3'}})
e=s3.request('engine',{want={'oil'}}).engine;assert(e.coolant==80 and e.oil==95 and e.atf==70,'OBD values merged')
e=s3.request('engine',{want={'pedal'}}).engine;assert(e.coolant==80 and e.oil==nil,'no OBD gauge: file not read')
e=s3.request('engine',{}).engine;assert(e.oil==95,'no list: OBD values too')
e=s3.request('engine',{want={'tyres'}}).engine;assert(e.oil==95,'tyres: the OBD file is read')
package.loaded.obd={refresh=function()return true end}
s3=setfenv(assert(loadfile('usb/tweaks/fuel-consumption-values/assets/service/entry.lua')),setmetatable({io=quiet},{__index=_G}))()({files=fs,config={settings='/s3'}})
assert(s3.request('refresh',{}).asked==true,'refresh goes to obd.lua')
package.loaded.obd=obd
package.loaded.engine=engine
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
-- A car without the counter signals: after SILENT the monitor listens without a filter, and if nothing comes there either
-- it stops for good instead of reading the whole bus for ever.
local monitors=require('monitor')
queue={};local f0,k0,mclock=forks,killed,0
local m=monitors.create({now=function()return mclock end,note=function()end,feed=function()end,counter={events=0,resume=function()end}})
m.poll();assert(forks==f0+1)
mclock=120;m.poll();assert(forks==f0+2 and killed==k0+1,'unfiltered after 120 s')
mclock=419;m.poll();assert(killed==k0+1,'still listening')
mclock=420;m.poll();assert(killed==k0+2,'stopped after 300 s unfiltered')
mclock=1000;m.poll();assert(forks==f0+2,'and not started again')
print('FUEL_VALUES_SERVICE_PASSED: passive start, settings and 0.1.x migration, engine values (SMDB parse, cache, no runner, engine speed, wanted fast fields, OBD oil values), gauge places, signals, interrupted read, monitor restart and close, unfiltered monitor time limit.')
