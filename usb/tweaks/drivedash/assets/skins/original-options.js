/* Original layouts: bounded, per-design preferences and shared native menus. */
(function (global) {
    'use strict';
    var fields = ['speedKph','topSpeedKph','movingAvgKph','gpsSpeedKph','rpm','elapsedSeconds','idleSeconds','tripKm','fuelPercent','outsideC','gpsHeadingDeg','gpsAltitudeM','altitudeRange','driveAvgL100','intakeC','gearNumber','leverPosition','maxRpm','avgL100','coolantC','engineLoadPercent','gpsLatitudeDeg','gpsLongitudeDeg','cumulativeAvgL100','engineIdleSeconds','batteryPercent'];
    var table = ['topSpeedKph','tripKm','movingAvgKph','gpsAltitudeM','altitudeRange','gpsLatitudeDeg','gpsLongitudeDeg','elapsedSeconds','idleSeconds','engineIdleSeconds','driveAvgL100','outsideC','intakeC','coolantC','gearNumber','leverPosition','batteryPercent'];
    var colors = ['Red','Green','Blue','Orange','Silver','Yellow','Purple','Pink'];
    var bottom = [['elapsedSeconds','idleSeconds','tripKm','fuelPercent','outsideC'],['gpsHeadingDeg','gpsAltitudeM','altitudeRange','driveAvgL100','intakeC'],['gearNumber','leverPosition','maxRpm','avgL100','coolantC'],['batteryPercent','gpsLatitudeDeg','gpsLongitudeDeg','cumulativeAvgL100','engineIdleSeconds']];
    function integer(value,min,max,fallback) { value=Number(value); return isFinite(value) && value%1===0 && value>=min && value<=max ? value : fallback; }
    function field(value,empty) { return fields.indexOf(value)>=0 ? value : empty ? 'none' : 'speedKph'; }
    function list(value,fallback,length) {
        var result=[],i,items=typeof value==='string' ? value.split(',') : fallback;
        for(i=0;i<Math.min(length || 26,items.length);i+=1) { result.push(field(items[i],true)); }
        if(length) { while(result.length<length) { result.push('none'); } }
        return result;
    }
    function key(kind) { return kind==='bar' ? 'originalBar' : kind==='digital' ? 'originalDigital' : 'originalAnalog'; }
    function read(kind,config) {
        var raw=config && config[key(kind)],parts=typeof raw==='string' ? raw.split('|') : [],rows=[],i;
        if(kind==='bar') {
            for(i=0;i<integer(parts[2],1,5,4);i+=1) { rows.push(list(parts[5] ? parts[5].split('/')[i] : undefined,bottom[i] || ['engineLoadPercent','none','none','none','none'],5)); }
            return {theme:integer(parts[0],0,5,0),bar:['speed','rpm','off'].indexOf(parts[1])>=0 ? parts[1] : 'speed',row:integer(parts[3],0,rows.length-1,0),main:field(parts[4]),right:list(parts[6],['topSpeedKph','movingAvgKph','gpsSpeedKph','rpm'],4),rows:rows};
        }
        return {color:colors.indexOf(parts[0])>=0 ? parts[0] : 'Red',large:parts[1]==='large',offset:integer(parts[2],0,25,0),fields:list(parts[3],table).filter(function(v,i,a){return v!=='none' && a.indexOf(v)===i;})};
    }
    function write(kind,config,o) {
        config[key(kind)]=kind==='bar' ? [o.theme,o.bar,o.rows.length,o.row,o.main,o.rows.map(function(r){return r.join(',');}).join('/'),o.right.join(',')].join('|') : [o.color,o.large ? 'large' : 'normal',o.offset,o.fields.join(',')].join('|');
    }
    function label(value,t) { return value==='none' ? t('original.hidden') : value==='altitudeRange' ? t('data.gpsAltitudeM')+' min/max' : t('data.'+value); }
    function slot(o,route) { var p=route.split('.'); return p[1]==='main' ? {values:o,key:'main'} : p[1]==='right' ? {values:o.right,key:Number(p[2])} : {values:o.rows[Number(p[2])],key:Number(p[3])}; }
    function menu(kind,route,config,t) {
        var o=read(kind,config),rows=[],title=t('original.options'),i,current,values,p=route.split('.');
        function row(id,name,detail) { rows.push({id:id,label:name,detail:detail,caret:true}); }
        if(!route) {
            row(kind==='bar'?'theme':'color',t('original.color'),kind==='bar'?String(o.theme):t('original.color.'+o.color));
            if(kind==='bar') {
                row('bar',t('original.bar'),t(o.bar==='off'?'off':o.bar==='rpm'?'data.rpm':'data.speedKph'));
                row('layout',t('original.layout'));row('count',t('original.rows'),String(o.rows.length));row('row',t('dataPage'),String(o.row+1));
            } else { row('size',t('original.textSize'),t(o.large?'original.large':'original.normal'));row('table',t('original.table')); }
            rows.push({id:'reset',label:t('original.reset')});
        } else if(route==='color' || route==='theme' || route==='size' || route==='bar' || route==='count' || route==='row') {
            values=route==='color'?colors:route==='theme'?[0,1,2,3,4,5]:route==='size'?['normal','large']:route==='bar'?['speed','rpm','off']:route==='count'?[1,2,3,4,5]:o.rows.map(function(v,n){return n;});
            current=route==='color'?o.color:route==='theme'?o.theme:route==='size'?(o.large?'large':'normal'):route==='bar'?o.bar:route==='count'?o.rows.length:o.row;
            title=t(route==='size'?'original.textSize':route==='bar'?'original.bar':route==='count'?'original.rows':route==='row'?'dataPage':'original.color');
            for(i=0;i<values.length;i+=1) { rows.push({id:values[i],label:route==='color'?t('original.color.'+values[i]):route==='size'?t('original.'+values[i]):route==='bar'?t(values[i]==='off'?'off':values[i]==='rpm'?'data.rpm':'data.speedKph'):String(route==='row'?values[i]+1:values[i]),radio:true,checkable:true,checked:values[i]===current}); }
        } else if(route==='table') {
            title=t('original.table');for(i=0;i<o.fields.length;i+=1) { row('table.'+i,String(i+1)+'. '+label(o.fields[i],t)); }
            if(o.fields.length<fields.length) { row('table.add',t('original.add')); }
        } else if(p[0]==='table') {
            title=t('original.table');values=p[1]==='add'?fields.filter(function(f){return o.fields.indexOf(f)<0;}):['none'].concat(fields);current=o.fields[Number(p[1])];
            for(i=0;i<values.length;i+=1) { rows.push({id:values[i],label:label(values[i],t),radio:true,checkable:true,checked:values[i]===current}); }
        } else if(route==='layout') {
            title=t('original.layout');row('field.main',t('original.main'),label(o.main,t));
            for(i=0;i<4;i+=1) { row('field.right.'+i,t('original.right')+' '+(i+1),label(o.right[i],t)); }
            for(i=0;i<o.rows.length;i+=1) { row('bottom.'+i,t('original.row')+' '+(i+1)); }
        } else if(p[0]==='bottom') {
            title=t('original.row')+' '+(Number(p[1])+1);for(i=0;i<5;i+=1) { row('field.bottom.'+p[1]+'.'+i,String(i+1)+'. '+label(o.rows[Number(p[1])][i],t)); }
        } else if(p[0]==='field') {
            title=t('original.layout');current=slot(o,route);current=current.values[current.key];values=(p[1]==='main'?[]:['none']).concat(fields);
            for(i=0;i<values.length;i+=1) { rows.push({id:values[i],label:label(values[i],t),radio:true,checkable:true,checked:values[i]===current}); }
        }
        return {title:title,rows:rows};
    }
    function back(route) {
        var p=route.split('.');if(p[0]==='table' && p.length>1) { return 'table'; }
        if(p[0]==='field') { return p[1]==='bottom'?'bottom.'+p[2]:'layout'; }
        if(p[0]==='bottom') { return 'layout'; }return route ? '' : null;
    }
    function choose(kind,route,id,config) {
        var o=read(kind,config),p=route.split('.'),target,old,at,i;
        if(!route) { if(id==='reset') { config[key(kind)]='';return {route:'',changed:true}; }return {route:id}; }
        if(route==='table' || route==='layout' || p[0]==='bottom') { return {route:id}; }
        if(p[0]==='table') {
            at=p[1]==='add'?o.fields.length:Number(p[1]);old=o.fields[at];
            if(id==='none') { o.fields.splice(at,1); }
            else { i=o.fields.indexOf(id);if(i>=0) { if(old) { o.fields[i]=old; } else { return {route:route}; } }o.fields[at]=id; }
            o.offset=0;write(kind,config,o);return {route:'table',changed:true};
        }
        if(p[0]==='field') {
            target=slot(o,route);old=target.values[target.key];
            if(id!=='none') {
                if(o.main===id) { o.main=old==='none'?'speedKph':old; }
                for(i=0;i<o.right.length;i+=1) { if(o.right[i]===id) { o.right[i]=old; } }
                o.rows.forEach(function(r){for(var n=0;n<r.length;n+=1) { if(r[n]===id) { r[n]=old; } }});
            }
            target.values[target.key]=id;
        } else if(route==='size') { o.large=id==='large'; }
        else if(route==='count') { while(o.rows.length<id) { o.rows.push(['none','none','none','none','none']); }o.rows=o.rows.slice(0,id);o.row=Math.min(o.row,id-1); }
        else { o[route]=id; }
        write(kind,config,o);return {route:route,changed:true};
    }
    function input(kind,action,phase,config) {
        if(['left','right','rotateLeft','rotateRight'].indexOf(action)<0) { return false; }
        if(phase==='release') { return true; }
        var o=read(kind,config),delta=action==='left'||action==='rotateLeft'?-1:1;
        if(kind==='bar') { o.row=(o.row+delta+o.rows.length)%o.rows.length; }
        else if(o.fields.length) { o.offset=(o.offset+delta+o.fields.length)%o.fields.length; }
        write(kind,config,o);return true;
    }
    global.DriveDashOriginalOptions={fields:fields,colors:colors,key:key,read:read,write:write,label:label,menu:menu,back:back,choose:choose,input:input};
}(window));
