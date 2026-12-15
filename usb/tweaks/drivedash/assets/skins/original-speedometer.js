/* Original MZD Speedometer layout, using its GPL-3.0 artwork.
 * This renderer uses DriveDash data/lifecycle only; no original polling code runs.
 * Artwork provenance and license: original-speedometer/SOURCE.txt and LICENSE.
 */
(function (global) {
    'use strict';
    var PI = Math.PI, images = {}, cached = null, cachedUnit = null, activeColor = "Red", activeId = "original-speedometer";
    var options = global.DriveDashOriginalOptions;
    var glyphData = global.DriveDashOriginalGlyphs, tintedDigits = null, digitColor = null;
    function image(name) {
        if (!images[name] && typeof global.Image === 'function') {
            var picture = new global.Image(); images[name] = picture;
            picture.onload = function () { cachedUnit = null; global.DriveDashSkins.invalidate(activeId); };
            picture.onerror = function () { picture.failed = true; global.DriveDashSkins.invalidate(activeId); };
            picture.src = 'skins/original-speedometer/'+name;
        }
        return images[name] && images[name].complete && images[name].width > 0 ? images[name] : null;
    }
    function bitmap(ctx,name,x,y,w,h) { if (activeColor !== 'Red' && ['NeedlePointer.png','compass_bg_divider.png','currentSpeed.png'].indexOf(name)>=0) { name='color/'+activeColor.toLowerCase()+'/'+name; } var value = image(name); if (value) { ctx.drawImage(value,x,y,w,h); } }
    function text(ctx,value,x,y,size,align,color,maxWidth) {
        ctx.font = size+'px DriveDashMazda,Arial,sans-serif'; ctx.textAlign = align || 'left';
        ctx.fillStyle = color || '#cccccc'; ctx.textBaseline = 'alphabetic';
        if (maxWidth) { ctx.fillText(String(value),x,y,maxWidth); } else { ctx.fillText(String(value),x,y); }
    }
    var speedPositions = [[108,320],[73,265],[73,209],[93,158],[127,114],[165,84],[226,74],[286,84],[341,114],[376,158],[393,209],[393,265],[375,320]];
    function background(ctx,unit) {
        var i, position, rpmPositions = [[47,13],[68,25],[93,35],[120,40],[147,40],[172,35],[198,25],[220,15]];
        ctx.fillStyle = '#080a0b'; ctx.fillRect(0,0,800,416);
        // Original #analog is positioned at (-5,-20); retain original pixel sizes.
        bitmap(ctx,'bg_analog.png',5,-7,482,482);
        bitmap(ctx,unit === 'mph' ? 'Ticks_Style04_mph.png' : 'Ticks_Style04_kmh.png',105,93,278,241*0.937);
        for (i = 0; i < speedPositions.length; i += 1) {
            position = speedPositions[i];
            text(ctx,String(unit === 'mph' ? i*10 : i*20),position[0]-5,position[1]+4,25,'left',i ? '#cccccc' : '#666666');
        }
        bitmap(ctx,'bg_table.png',477,0,313,484);
        bitmap(ctx,'engine_speed.png',106,333,278,40);
        for (i = 0; i < rpmPositions.length; i += 1) {
            position = rpmPositions[i]; text(ctx,String(i),106+position[0],333+position[1]+20,20,'left',i ? '#cccccc' : '#666666');
        }
        text(ctx,'r/min',153,399,12,'center','#808080'); text(ctx,'x1000',303,399,12,'center','#808080');
    }
    function needle(ctx,name,angle,width,height) {
        ctx.save(); ctx.translate(244.5,234); ctx.rotate(angle*PI/180);
        bitmap(ctx,name,-width/2,-height/2,width,height); ctx.restore();
    }
    function compass(ctx,heading) {
        var letters = ['N','NE','E','SE','S','SW','W','NW'], i, angle;
        ctx.save(); ctx.translate(244.5,233.5); ctx.rotate(-(heading === null ? 0 : heading)*PI/180);
        bitmap(ctx,'compass_bg_divider.png',-110.5,-110.5,220,220);
        if (heading === null) { ctx.restore(); return; }
        for (i = 0; i < letters.length; i += 1) {
            angle = i*PI/4; ctx.save(); ctx.rotate(angle);
            text(ctx,letters[i],0,-72,i%2 ? 16 : 20,'center',i%2 ? '#bbbbbb' : '#dddddd'); ctx.restore();
        }
        ctx.restore();
    }
    var englishLabels = {topSpeedKph:'Top Speed',tripKm:'Trip Dist.',movingAvgKph:'Avg. Speed',gpsAltitudeM:'Altitude',altitudeRange:'ALT. min/max',gpsLatitudeDeg:'Lat.',gpsLongitudeDeg:'Lon.',elapsedSeconds:'Total Time',idleSeconds:'Idle Time',engineIdleSeconds:'Engine Idle',driveAvgL100:'Fuel Eff.',outsideC:'Outside',intakeC:'Intake',coolantC:'Coolant',gearNumber:'Gear Pos.',leverPosition:'Gear Lvr. Pos.',batteryPercent:'Bat SOC.'};
    function caption(field,m,t) { return /^en/.test(m.locale || '') && englishLabels[field] ? englishLabels[field] : options.label(field,t); }
    function reading(field,m) {
        if(field==='none') { return {value:'',unit:''}; }
        if(field==='altitudeRange') { return {value:m.formatted.gpsMinAltitudeM+'/'+m.formatted.gpsMaxAltitudeM,unit:m.units.gpsAltitudeM}; }
        if(field==='leverPosition') { return {value:m.data[field]===null?'--':['','P','R','N','D'][m.data[field]],unit:''}; }
        return {value:m.formatted[field],unit:m.units[field] || ''};
    }
    function digitalText(ctx,value,x,y,size,color,width) {
        var atlas = image('crystal-digits.png'), chars = String(value), i, glyph, advance = 0, nativeSize = size===22 || size===35 ? size : glyphData.size, map = glyphData.small[nativeSize] || glyphData.glyphs, scale = size/nativeSize, squeeze, pen, tint;
        // Stock Opera disables webfonts. Only bitmap glyphs are used here.
        for (i=0;i<chars.length;i+=1) { glyph=map[chars.charAt(i)];if(!glyph) { text(ctx,chars,x,y,size,'center',color,width);return; }advance+=glyph[6]; }
        if (!atlas) { if(images['crystal-digits.png'] && images['crystal-digits.png'].failed) { text(ctx,chars,x,y,size,'center',color,width); }return; }
        if (!tintedDigits) { tintedDigits=document.createElement('canvas');tintedDigits.width=glyphData.width;tintedDigits.height=glyphData.height; }
        if (digitColor!==color) {
            tint=tintedDigits.getContext('2d');tint.clearRect(0,0,glyphData.width,glyphData.height);tint.drawImage(atlas,0,0);
            tint.globalCompositeOperation='source-in';tint.fillStyle=color;tint.fillRect(0,0,glyphData.width,glyphData.height);tint.globalCompositeOperation='source-over';digitColor=color;
        }
        squeeze=advance ? Math.min(1,width/(advance*scale)) : 1;pen=x-advance*scale*squeeze/2;
        for(i=0;i<chars.length;i+=1) {
            glyph=map[chars.charAt(i)];
            ctx.drawImage(tintedDigits,glyph[0],glyph[1],glyph[2],glyph[3],pen+glyph[4]*scale*squeeze,y+glyph[5]*scale,glyph[2]*scale*squeeze,glyph[3]*scale);
            pen+=glyph[6]*scale*squeeze;
        }
    }
    function table(ctx,m,t,o) {
        var i,field,r,y,measured,valueWidth,captionWidth,n=o.fields.length,step=o.large?43:32,size=o.large?25:20;
        for(i=0;i<Math.min(n,Math.floor(378/step));i+=1) {
            field=o.fields[(i+o.offset)%n];r=reading(field,m);y=27+i*step;
            ctx.font=(o.large?30:24)+'px DriveDashMazda,Arial,sans-serif';
            measured=ctx.measureText(r.value);valueWidth=Math.min(160,measured && measured.width || String(r.value).length*14);captionWidth=237-valueWidth;
            text(ctx,caption(field,m,t)+(r.unit?' ('+r.unit+')':''),511,y+22,size,'left','#bbbbbb',captionWidth);
            text(ctx,r.value,756,y+22,o.large?30:24,'right','#eeeeee',160);
            ctx.beginPath();ctx.moveTo(511,y+step-1);ctx.lineTo(756,y+step-1);ctx.strokeStyle='#444444';ctx.lineWidth=1;ctx.stroke();
        }
    }
    var digitalColors={Red:'red',Green:'forestgreen',Blue:'dodgerblue',Orange:'orange',Silver:'white',Yellow:'yellow',Purple:'purple',Pink:'hotpink'};
    function classic(ctx,m,t,kind,o) {
        var unit=m.units.speedKph===t('mph')?'mph':'kmh',speed=m.data.speedKph,maximum=m.data.topSpeedKph;
        activeColor=o.color;
        if(kind==='analog') {
            if(!cached && typeof document!=='undefined') { cached=document.createElement('canvas');cached.width=800;cached.height=416; }
            if(cached) { if(cachedUnit!==unit) { background(cached.getContext('2d'),unit);cachedUnit=unit; }ctx.drawImage(cached,0,0); }
            else { background(ctx,unit); }
            if(maximum!==null) { needle(ctx,'TopSpeedNeedle.png',-120+Math.min(240,maximum/(unit==='mph'?1.609344/2:1)),19,292); }
            if(speed!==null) { needle(ctx,'NeedlePointer.png',-120+Math.min(240,speed/(unit==='mph'?1.609344/2:1)),19,292); }
            compass(ctx,m.data.gpsHeadingDeg);bitmap(ctx,'currentSpeed.png',134,123,220,220);
            text(ctx,m.speed,244.5,249,45,'center','#ffffff',170);text(ctx,m.speedUnit,125,324,12,'left','#808080');
            if(m.data.maxRpm!==null) { needle(ctx,'TopRPMNeedle.png',-145-Math.min(7000,m.data.maxRpm)*0.01,19,292); }
            if(m.rpm!==null) { needle(ctx,'RPMNeedle.png',-145-Math.min(7000,m.rpm)*0.01,15,288); }
        } else {
            ctx.fillStyle='#080a0b';ctx.fillRect(0,0,800,416);bitmap(ctx,'bg_table.png',477,0,313,484);
            digitalText(ctx,m.speed,240,285,300,digitalColors[o.color],450);text(ctx,m.speedUnit,380,345,40,'left',digitalColors[o.color],100);
            ctx.fillStyle='#444444';ctx.fillRect(30,369,320,28);if(m.fuel!==null) { ctx.fillStyle='#bbbbbb';ctx.fillRect(30,369,320*m.fuel/100,28); }
        }
        table(ctx,m,t,o);
    }
    // The upstream 155 segment has no explicit CSS size; continue the curve instead of using its full container width.
    var widths=[38,38,39,40,41,42,43,44,45,46,47,48,50,52,54,56,58,60,65,70,77,85,100,120,140,160,180,210,240,275,310];
    var offsets=[4,5,6,7,8,9,11,12,14,16,18,21,24,27,31,35,40,45,50,56,62,70,80,90,100,115,135,160,186,220,250];
    var barColors=['#EFFBF8','#E0F8F1','#CEF6EC','#A9F5E1','#81F7D8','#58FAD0','#58FAD0','#58FAD0','#58FAD0','#58FAD0','#58FAD0','#2EFE9A','#2EFE64','#2EFE2E','#64FE2E','#9AFE2E','#C8FE2E','#F7FE2E','#FFF430','#FFED2E','#FECC20','#FE9A2E','#FF6932','#FF451C','#FE2E2E','#FF0000','#FF0000','#FF0000','#FF0000','#FF0000','#FF0000'];
    var themes=[['white','#cccccc','#cccccc'],['aquamarine','#64bfff','blue'],['#3fff17','#ff8181','#ffca00'],['#ed4bff','#52ff5a','#e4c300'],['#a680ff','#e644ff','#1484b8'],['red','transparent','transparent']];
    function legend(ctx,label,x,y,width,height,color,border) {
        ctx.font='18px DriveDashMazda,Arial,sans-serif';
        var measured=ctx.measureText(label),length=Math.min(width-10,measured && measured.width || label.length*9),left=x+(width-length)/2-4,right=x+(width+length)/2+4;
        ctx.strokeStyle=border;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(left,y);ctx.moveTo(right,y);ctx.lineTo(x+width,y);
        if(height) { ctx.lineTo(x+width,y+height);ctx.lineTo(x,y+height);ctx.lineTo(x,y); }ctx.stroke();
        text(ctx,label,x+width/2,y+5,18,'center',color,width-10);
    }
    function bar(ctx,m,t,o) {
        var colors=themes[o.theme],i,n,value=o.bar==='rpm'?(m.rpm===null?null:m.rpm/45):m.data.speedKph,r,x,y,field;
        if(o.bar==='speed' && m.units.speedKph===t('mph') && value!==null) { value/=1.609344; }
        ctx.fillStyle='#080a0b';ctx.fillRect(0,0,800,416);
        if(o.bar!=='off' && value!==null) { for(i=0;i<widths.length;i+=1) { if((i+1)*5<=value) { ctx.fillStyle=barColors[i];ctx.fillRect(50+offsets[i],20+(30-i)*8,widths[i],6); } } }
        r=reading(o.main,m);digitalText(ctx,r.value,340,248,o.main==='speedKph'||o.main==='gpsSpeedKph'||o.main==='gearNumber'?220:135,colors[0],485);text(ctx,r.unit,560,286,30,'center',colors[0],110);
        for(i=0;i<4;i+=1) {
            field=o.right[i];if(field==='none') { continue; }r=reading(field,m);y=[0,80,150,220][i];
            legend(ctx,caption(field,m,t)+(r.unit && (field==='gpsSpeedKph'||field==='rpm')?' ('+r.unit+')':''),610,y+15,160,0,colors[1],colors[2]);digitalText(ctx,r.value,690,y+68,35,colors[0],150);
        }
        for(n=0;n<5;n+=1) {
            field=o.rows[o.row][n];if(field==='none') { continue; }r=reading(field,m);x=25+n*150;
            legend(ctx,caption(field,m,t)+(r.unit?' ('+r.unit+')':''),x,306,144,72,colors[1],colors[2]);digitalText(ctx,r.value,x+72,363,field==='altitudeRange'||field==='gpsLatitudeDeg'||field==='gpsLongitudeDeg'?22:35,colors[0],138);
        }
    }
    function register(id,kind,labelKey) {
        var skin={id:id,labelKey:labelKey,draw:function(ctx,m,t){activeId=id;var o=options.read(kind,m.settings);if(kind==='bar') { bar(ctx,m,t,o); }else { classic(ctx,m,t,kind,o); }},
            configMenu:function(route,config,t){return options.menu(kind,route,config,t);},
            configure:function(route,id,config){return options.choose(kind,route,id,config);},configBack:options.back,
            input:function(action,phase,config){return options.input(kind,action,phase,config);}};
        global.DriveDashSkins.register(skin);
    }
    register('original-speedometer','analog','design.original-speedometer');
    register('original-digital','digital','design.original-digital');
    register('original-bar','bar','design.original-bar');
}(window));
