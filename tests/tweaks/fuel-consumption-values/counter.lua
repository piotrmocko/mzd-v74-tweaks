package.path='usb/tweaks/fuel-consumption-values/assets/service/?.lua;'..package.path
package.loaded.posix=package.loaded.posix or {}
local counters=require('counter')
local monitors=require('monitor')
local function near(a,b,message)assert(math.abs(a-b)<1e-9,(message or 'value')..': '..tostring(a)..' instead of '..tostring(b))end
local function fuel(trip)return trip.litres/counters.LITRES end
local function odo(trip)return trip.km/counters.KM end
-- Drives a counter pair: raw values wrap at 256 like the ones on the bus.
local function car(f,o)
    local c=counters.create();local self={c=c,f=f,o=o,t=1000}
    function self.burn(n)self.f=(self.f+n)%256;c.feed('FuelPulse',self.f,self.t)end
    function self.move(n)self.o=(self.o+n)%256;c.feed('OdoCount',self.o,self.t)end
    function self.trip()return c.trip(self.t)end
    return self
end

assert(counters.create().trip(0)==nil,'No signal, no trip.')

-- Wrapping sums, and minutes that add up to the total.
local a=car(250,100);a.burn(0);a.move(0)
for second=1,600 do a.t=a.t+1;a.burn(3);for _=1,10 do a.move(14)end end
near(fuel(a.trip()),1800,'fuel');near(odo(a.trip()),84000,'distance')
near(a.trip().seconds,599,'driving time: first to last counted step')
assert(#a.trip().minutes==10)
local sumF,sumO=0,0
a.t=a.t+60
for _,m in ipairs(a.trip().minutes)do sumF=sumF+m[1]/counters.LITRES;sumO=sumO+m[2]/counters.KM end
near(sumF,1800,'minutes fuel');near(sumO,84000,'minutes distance')
a.t=a.t+7200;assert(#a.trip().minutes==60,'At most an hour is kept.')
near(a.trip().seconds,599,'standing with the engine off does not count')

-- Fuel burnt before the service started counts if the car has not moved since the ignition.
local b=car(209,0);b.burn(0);for _=1,20 do b.t=b.t+1;b.burn(2)end;b.move(1)
near(fuel(b.trip()),249,'cold start');near(odo(b.trip()),1)
b=car(209,0);b.move(0);b.burn(0);near(fuel(b.trip()),209,'odometer seen first')
b=car(209,0);b.burn(0);b.move(0);near(fuel(b.trip()),209,'odometer sent at 0')
b=car(209,59);b.burn(0);for _=1,20 do b.t=b.t+1;b.burn(2)end;b.move(1)
near(fuel(b.trip()),40,'moving car: no guess')

-- A long stop is not a new trip.
local function drive()
    local c=car(0,100);c.burn(0);c.move(0)
    for _=1,10 do c.t=c.t+1;c.burn(5);c.move(12)end
    return c
end
local s=drive();for _=1,300 do s.t=s.t+1;s.burn(1)end;s.move(3)
near(fuel(s.trip()),350,'idling');near(odo(s.trip()),123);near(s.trip().seconds,309,'idling counts')
-- i-stop, and an engine restart that resets only the fuel counter: same trip.
s=drive();s.t=s.t+60;s.f=0;s.burn(2);for _=1,10 do s.t=s.t+1;s.burn(1)end;s.move(5)
near(fuel(s.trip()),62,'engine restart');near(odo(s.trip()),125)
-- Ignition off and on: both counters restart, in either order.
s=drive();s.t=s.t+60;s.o=0;s.move(0);s.f=0;s.burn(2);s.t=s.t+9;s.move(1)
near(fuel(s.trip()),2,'restart, distance first');near(odo(s.trip()),1)
assert(#s.trip().minutes==0)
-- Counters at 0 after ignition off: the ending screen still shows the finished trip.
for _,first in ipairs({'fuel','odo'})do
    s=drive();s.t=s.t+60;s.f,s.o=0,0
    if first=='fuel' then s.burn(0);s.move(0)else s.move(0);s.burn(0)end
    near(fuel(s.trip()),50,'ending, '..first);near(odo(s.trip()),120);near(s.trip().seconds,9,'ending time, '..first)
    s.t=s.t+30;s.burn(3);near(fuel(s.trip()),3,'next trip, '..first);near(odo(s.trip()),0)
    s.t=s.t+30;s.burn(4);s.move(2);s.move(9);near(fuel(s.trip()),7);near(odo(s.trip()),11);near(s.trip().seconds,30,'next trip time')
end
-- The first signal after the restart comes when the car already rolls.
s=drive();s.t=s.t+60;s.o=0;s.move(3);s.f=0;s.burn(30);near(fuel(s.trip()),30,'rolling');near(odo(s.trip()),3)
s=drive();s.t=s.t+60;s.f=0;s.burn(2);s.t=s.t+9;s.burn(4);s.o=0;s.move(1)
near(fuel(s.trip()),6,'restart, fuel first');near(odo(s.trip()),1)
-- A restarted monitor leaves a hole, which is not an ignition restart.
s=drive();s.t=s.t+12;s.c.resume();s.burn(40);s.move(100)
near(fuel(s.trip()),90,'after a gap');near(odo(s.trip()),220)

-- dbus-monitor text in arbitrary pieces; other signals and structures are ignored.
local text=[[
signal sender=:1.32 -> dest=(null destination) serial=1 path=/com/jci/vbs/bcm; interface=com.jci.vbs.bcm; member=WheelSpeedNotification
   struct {
      byte 9
   }
signal sender=:1.18 -> dest=(null destination) serial=2 path=/com/jci/vbs/vdt; interface=com.jci.vbs.vdt; member=FuelPulse
   byte 107
signal sender=:1.18 -> dest=(null destination) serial=3 path=/com/jci/vbs/vdt; interface=com.jci.vbs.vdt; member=OdoCount
   byte 0
signal sender=:1.19 -> dest=(null destination) serial=4 path=/x; interface=com.jci.vbs.other; member=FuelPulse
   byte 5
]]
for size=1,200 do
    local seen={}
    local parse=monitors.parser(function(m,v)seen[#seen+1]=m..v end)
    for at=1,#text,size do parse(text:sub(at,at+size-1))end
    assert(table.concat(seen,' ')=='FuelPulse107 OdoCount0','Piece size '..size..': '..table.concat(seen,' '))
end
print('FUEL_VALUES_COUNTER_PASSED: wrapping, minutes, cold start, stops, engine and ignition restarts, gaps and parser.')
