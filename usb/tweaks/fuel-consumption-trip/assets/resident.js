/*
 * Fuel Consumption Trip resident. Draws the Fuel Consumption screen and the ending screen from the
 * stock control's data plus the trip counted by the service. No stock file is changed: the control's
 * prototype is wrapped when the framework loads it. The hybrid (HEV) screen stays stock.
 * ES5 and simple CSS only: the CMU browser is an old Opera (Presto).
 */
(function (global) {
    'use strict';

    var REFRESH = 10000;                               // ms between two trip requests while the screen is open
    var settings = { bar_animation: true, data_side: 'left' };
    var trip = null;                                   // {litres, km, minutes: [[litres, km], ...]}, null without a counter
    var waiting = false, stopped = false, current = null, refresh = null;
    var request = function () {}, report = function () {};

    // Texts of the screen. Unit names (km, mi, L/100km, km/L, mpg) come from the stock dictionary.
    // since | avg | fuel | l | gal | dist | menu | t1 | t2 (Sync Average and Trip A on) | t2b (off) | prev | cur | min
    var WORDS = (function () {
        var rows = {
            en_US: 'Since start|Average|Fuel used|liters|gallons|Distance|Menu|Fuel economy on this trip|Average per TRIP A reset|Average per reset|Previous|Current|min',
            en_UK: 'Since start|Average|Fuel used|litres|gallons|Distance|Menu|Fuel economy on this trip|Average per TRIP A reset|Average per reset|Previous|Current|min',
            en_AU: 'Since start|Average|Fuel used|litres|gallons|Distance|Menu|Fuel economy on this trip|Average per TRIP A reset|Average per reset|Previous|Current|min',
            hu_HU: 'Indulás óta|Átlag|Üzemanyag|liter|gallon|Megtett út|Menü|Fogyasztás az aktuális úton|Átlagfogyasztás TRIP A nullázásonként|Átlagfogyasztás nullázásonként|Előző|Aktuális|perc',
            de_DE: 'Seit Start|Durchschnitt|Kraftstoff|Liter|Gallonen|Strecke|Menü|Verbrauch auf dieser Fahrt|Durchschnitt je TRIP A-Rückstellung|Durchschnitt je Rückstellung|Letzte|Aktuell|Min.',
            fr_FR: 'Depuis départ|Moyenne|Carburant|litres|gallons|Distance|Menu|Consommation sur ce trajet|Moyenne par remise à zéro TRIP A|Moyenne par remise à zéro|Précédent|Actuel|min',
            fr_CN: 'Depuis départ|Moyenne|Carburant|litres|gallons|Distance|Menu|Consommation sur ce trajet|Moyenne par remise à zéro TRIP A|Moyenne par remise à zéro|Précédent|Actuel|min',
            es_ES: 'Desde el inicio|Media|Combustible|litros|galones|Distancia|Menú|Consumo en este viaje|Media por puesta a cero de TRIP A|Media por puesta a cero|Anterior|Actual|min',
            es_MX: 'Desde el inicio|Promedio|Combustible|litros|galones|Distancia|Menú|Consumo en este viaje|Promedio por reinicio de TRIP A|Promedio por reinicio|Anterior|Actual|min',
            it_IT: 'Dalla partenza|Media|Carburante|litri|galloni|Distanza|Menu|Consumo in questo viaggio|Media per azzeramento TRIP A|Media per azzeramento|Prec.|Attuale|min',
            pt_PT: 'Desde o início|Média|Combustível|litros|galões|Distância|Menu|Consumo nesta viagem|Média por reposição do TRIP A|Média por reposição|Anterior|Atual|min',
            pt_BR: 'Desde a partida|Média|Combustível|litros|galões|Distância|Menu|Consumo nesta viagem|Média por reinício do TRIP A|Média por reinício|Anterior|Atual|min',
            nl_NL: 'Sinds start|Gemiddeld|Brandstof|liter|gallon|Afstand|Menu|Verbruik tijdens deze rit|Gemiddelde per TRIP A-reset|Gemiddelde per reset|Vorige|Huidig|min',
            da_DK: 'Siden start|Gennemsnit|Brændstof|liter|gallon|Distance|Menu|Forbrug på denne tur|Gennemsnit pr. TRIP A-nulstilling|Gennemsnit pr. nulstilling|Forrige|Aktuel|min',
            sv_SE: 'Sedan start|Snitt|Bränsle|liter|gallon|Sträcka|Meny|Förbrukning på denna resa|Snitt per TRIP A-nollställning|Snitt per nollställning|Förra|Nu|min',
            no_NO: 'Siden start|Snitt|Drivstoff|liter|gallon|Distanse|Meny|Forbruk på denne turen|Snitt per TRIP A-nullstilling|Snitt per nullstilling|Forrige|Nå|min',
            fi_FI: 'Lähdöstä|Keskiarvo|Polttoaine|litraa|gallonaa|Matka|Valikko|Kulutus tällä matkalla|Keskikulutus TRIP A -nollauksittain|Keskikulutus nollauksittain|Edellinen|Nykyinen|min',
            pl_PL: 'Od startu|Średnia|Paliwo|litry|galony|Dystans|Menu|Zużycie paliwa w tej podróży|Średnia na każde zerowanie TRIP A|Średnia na każde zerowanie|Ostatnia|Obecna|min',
            cs_CS: 'Od startu|Průměr|Palivo|litry|galony|Vzdálenost|Menu|Spotřeba na této cestě|Průměr podle vynulování TRIP A|Průměr podle vynulování|Minulá|Aktuální|min',
            sk_SK: 'Od štartu|Priemer|Palivo|litre|galóny|Vzdialenosť|Menu|Spotreba na tejto ceste|Priemer podľa vynulovania TRIP A|Priemer podľa vynulovania|Minulá|Aktuálna|min',
            ro_RO: 'De la pornire|Medie|Combustibil|litri|galoane|Distanță|Meniu|Consum în această călătorie|Medie la fiecare resetare TRIP A|Medie la fiecare resetare|Anterior|Curent|min',
            hr_HR: 'Od polaska|Prosjek|Gorivo|litara|galona|Udaljenost|Izbornik|Potrošnja na ovom putovanju|Prosjek po poništavanju TRIP A|Prosjek po poništavanju|Prošlo|Sada|min',
            sr_RS: 'Od polaska|Prosek|Gorivo|litara|galona|Razdaljina|Meni|Potrošnja na ovom putu|Prosek po resetovanju TRIP A|Prosek po resetovanju|Prošlo|Sada|min',
            bg_BG: 'От старта|Средно|Гориво|литра|галона|Разстояние|Меню|Разход при това пътуване|Средно за всяко нулиране на TRIP A|Средно за всяко нулиране|Преди|Сега|мин',
            ru_RU: 'С начала пути|Средний|Топливо|литры|галлоны|Расстояние|Меню|Расход в этой поездке|Средний расход по сбросам TRIP A|Средний расход по сбросам|Прошлый|Текущий|мин',
            uk_UA: 'Від старту|Середня|Пальне|літри|галони|Відстань|Меню|Витрата в цій поїздці|Середня витрата за скиданнями TRIP A|Середня витрата за скиданнями|Минула|Поточна|хв',
            el_GR: 'Από εκκίνηση|Μέσος όρος|Καύσιμο|λίτρα|γαλόνια|Απόσταση|Μενού|Κατανάλωση σε αυτή τη διαδρομή|Μέσος όρος ανά μηδενισμό TRIP A|Μέσος όρος ανά μηδενισμό|Προηγ.|Τώρα|λεπτά',
            tr_TR: 'Hareketten beri|Ortalama|Yakıt|litre|galon|Mesafe|Menü|Bu yolculuktaki tüketim|TRIP A sıfırlamalarına göre ortalama|Sıfırlamalara göre ortalama|Önceki|Güncel|dk',
            et_EE: 'Alates stardist|Keskmine|Kütus|liitrit|gallonit|Vahemaa|Menüü|Kütusekulu sellel sõidul|Keskmine TRIP A nullimiste kaupa|Keskmine nullimiste kaupa|Eelmine|Praegune|min',
            lv_LV: 'Kopš starta|Vidēji|Degviela|litri|galoni|Attālums|Izvēlne|Patēriņš šajā braucienā|Vidēji pa TRIP A atiestatīšanas reizēm|Vidēji pa atiestatīšanas reizēm|Iepr.|Tagad|min',
            lt_LT: 'Nuo starto|Vidurkis|Degalai|litrai|galonai|Atstumas|Meniu|Sąnaudos šioje kelionėje|Vidurkis pagal TRIP A nustatymą iš naujo|Vidurkis pagal nustatymą iš naujo|Ankst.|Dabar|min',
            id_ID: 'Sejak berangkat|Rata-rata|Bahan bakar|liter|galon|Jarak|Menu|Konsumsi pada perjalanan ini|Rata-rata per reset TRIP A|Rata-rata per reset|Lalu|Kini|mnt',
            ms_MY: 'Sejak bertolak|Purata|Bahan api|liter|gelen|Jarak|Menu|Penggunaan dalam perjalanan ini|Purata setiap set semula TRIP A|Purata setiap set semula|Lepas|Kini|min',
            th_TH: 'ตั้งแต่ออกรถ|เฉลี่ย|เชื้อเพลิง|ลิตร|แกลลอน|ระยะทาง|เมนู|อัตราสิ้นเปลืองในทริปนี้|ค่าเฉลี่ยต่อการรีเซ็ต TRIP A|ค่าเฉลี่ยต่อการรีเซ็ต|ก่อนหน้า|ปัจจุบัน|นาที',
            ja_JP: '始動後|平均燃費|燃料使用量|リットル|ガロン|走行距離|メニュー|今回の走行の燃費|TRIP A リセットごとの平均燃費|リセットごとの平均燃費|前回|現在|分前',
            zh_CN: '启动后|平均|耗油量|升|加仑|行驶距离|菜单|本次行程油耗|每次 TRIP A 重置的平均油耗|每次重置的平均油耗|上次|当前|分钟',
            zh_TW: '啟動後|平均|耗油量|公升|加侖|行駛距離|選單|本次行程油耗|每次 TRIP A 重設的平均油耗|每次重設的平均油耗|上次|目前|分鐘',
            ar_SA: 'منذ الانطلاق|متوسط|الوقود|لتر|غالون|المسافة|القائمة|استهلاك الوقود في هذه الرحلة|المتوسط لكل إعادة ضبط TRIP A|المتوسط لكل إعادة ضبط|السابق|الحالي|دقيقة',
            he_IL: 'מאז ההתנעה|ממוצע|דלק|ליטר|גלון|מרחק|תפריט|צריכת דלק בנסיעה זו|ממוצע לכל איפוס TRIP A|ממוצע לכל איפוס|קודם|נוכחי|דק׳'
        };
        var keys = ['since', 'avg', 'fuel', 'l', 'gal', 'dist', 'menu', 't1', 't2', 't2b', 'prev', 'cur', 'min'], out = {};
        for (var lang in rows) {
            var parts = rows[lang].split('|');
            out[lang] = {};
            for (var i = 0; i < keys.length; i++) { out[lang][keys[i]] = parts[i]; }
        }
        out.cn_HK = out.mn_TW = out.zh_TW;
        return out;
    })();

    var IMG = 'apps/ecoenergy/controls/FuelConsumption/images/';
    var FONT = 'font-family:Tipperary, Arial, Helvetica, sans-serif;';
    var SHADOW = '0px 0px 2px #000, 0px 0px 4px #000, 0px 0px 6px #000, 1px 1px 2px #000';
    var CW = 177, GW = 547, GH = 142;                  // data column width, graph width and height
    var UP = { top: 34, cell: 91, bar: 60, font: 22 };  // current drive, 6 bars
    var LO = { top: 242, cell: 91, bar: 60, font: 22 }; // by reset, 6 bars
    var MINUTES = [60, 50, 40, 30, 20, 10];

    function el(parent, css, text) {
        var d = document.createElement('div');
        d.style.cssText = 'position:absolute;margin:0;padding:0;white-space:nowrap;' + css;
        if (text !== undefined) { d.appendChild(document.createTextNode(text)); }
        if (parent) { parent.appendChild(d); }
        return d;
    }
    function span(parent, css, text) {
        var s = document.createElement('span');
        s.style.cssText = 'white-space:nowrap;' + css;
        s.appendChild(document.createTextNode(text));
        parent.appendChild(s);
        return s;
    }
    function clear(e) { while (e.firstChild) { e.removeChild(e.firstChild); } }
    function num(v) { v = parseFloat(v); return isFinite(v) && v > 0 ? v : 0; }

    // Largest font (from size down to min) at which every span fits into width.
    function fit(spans, width, size, min) {
        for (var f = size; f >= min; f--) {
            var ok = true;
            for (var i = 0; i < spans.length; i++) {
                spans[i].style.fontSize = f + 'px';
                if (spans[i].offsetWidth > width) { ok = false; }
            }
            if (ok) { return f; }
        }
        return min;
    }

    // L/100km is an average over distance; km/L and mpg are its reciprocal, so they need the harmonic mean.
    // Empty minutes (0) are left out.
    function average(list, reciprocal) {
        var sum = 0, n = 0;
        for (var i = 0; i < list.length; i++) {
            var v = num(list[i]);
            if (v) { sum += reciprocal ? 1 / v : v; n++; }
        }
        if (!n) { return 0; }
        return reciprocal ? n / sum : sum / n;
    }

    // Total fuel over total distance in the display unit; 0 while practically standing: no meaningful value.
    function economy(l, km, unit, rawUnit) {
        if (km < 0.1 || l <= 0) { return 0; }
        return unit === 'lkm' ? 100 * l / km : km / l * (unit === 'kml' ? 1 : (rawUnit === 'USMILESPERGAL' ? 2.352146 : 2.824809));
    }

    // Six 10-minute values, oldest first, from the trip counter: [[litres, km], ...] per full minute, oldest first.
    // Total fuel over total distance, so idling counts too. The stock 10-minute bars are a plain mean of the minutes
    // with a standing minute as 0 (2026-12-09 drive: stock 7.6, real 8.6 L/100km).
    function tenMinutes(list, unit, rawUnit) {
        var out = [];
        for (var b = 6; b > 0; b--) {
            var l = 0, km = 0;
            for (var i = Math.max(0, list.length - b * 10); i < list.length - (b - 1) * 10; i++) { l += list[i][0]; km += list[i][1]; }
            out.push(economy(l, km, unit, rawUnit));
        }
        return out;
    }

    // Axis: top value and grid step. Upper L/100km scale is 25 (1-minute peaks), the others follow the stock limit.
    function scale(unit, limit, upper) {
        if (unit === 'lkm') { return upper ? { max: 25, step: 5 } : { max: 15, step: 5 }; }
        if (limit <= 30) { return { max: limit, step: 5 }; }
        if (limit <= 40) { return { max: limit, step: 10 }; }
        return limit <= 60 ? { max: 60, step: 20 } : { max: 80, step: 20 };
    }

    function barText(v) { return v >= 99.95 ? String(Math.round(v)) : v.toFixed(1); }
    function amount(v) {
        if (v === null || v === undefined || !isFinite(v) || v < 0) { return '--.-'; }
        return v < 9.995 ? v.toFixed(2) : (v < 999.95 ? v.toFixed(1) : String(Math.round(v)));
    }
    function distance(v) {
        if (v === null || v === undefined || !isFinite(v) || v < 0) { return '--.-'; }
        return v < 999.95 ? v.toFixed(1) : String(Math.round(v));
    }

    function Screen(ctrl) {
        this.ctrl = ctrl;
        this.ending = ctrl.properties.mode === 'ending';
        this.right = settings.data_side === 'right';       // mirrored: data column on the right
        this.gx = this.right ? 800 - CW - GW : CW;         // graph left
        this.cx = this.right ? 800 - CW : 0;               // data column left
        this.bars = [];
        this.shown = false;
        this.timer = null;
        this.root = el(null, 'left:-60px;top:0px;width:800px;height:416px;overflow:visible;color:#fff;direction:ltr;' +
            'text-align:left;background:rgba(4,7,7,0.5);' + FONT);
        this.root.className = 'FuelScreen';
        ctrl.parentDiv.insertBefore(this.root, ctrl.umpPanelDiv);
        ctrl.divElt.style.display = 'none';
        this.body = el(this.root, 'left:0px;top:0px;width:800px;height:416px;');
    }
    Screen.prototype.open = function () {
        this.draw();
        // Drawn once, outside the redrawn part: a redraw must not swallow a press on the button.
        if (!this.ending) { this.menu(this.words()); }
        this.start();
    };

    // Everything the screen shows, in one object (the emulator preview replaces this method).
    Screen.prototype.data = function () {
        var c = this.ctrl, app = framework._appInstances && framework._appInstances.ecoenergy;
        var eff = c.properties.fuelEfficiencyData || {}, unit = c.properties.cumulativeFuelConfig.yAxisLabelId, raw = app ? app._globalUnit : null;
        return {
            unit: unit,
            rawUnit: raw,
            limit: c.properties.cumulativeFuelConfig.yAxisLimitValue,
            minutes: (c._CDFEGraphBarValues || []).slice(0, 10),      // oldest first
            tens: (c._CDFEGraphBarValuesRight || []).slice(0, 5),     // oldest first
            resets: (c._CFERGraphBarValues || []).slice(0, 5),        // oldest first
            current: c._cumulativeBarValue,
            // With the counter the three numbers of the column belong together.
            average: trip ? economy(trip.litres, trip.km, unit, raw) : eff.fuelEfficiency,
            tripLitres: trip ? trip.litres : null,
            tripKm: trip ? trip.km : null,
            tripMinutes: trip ? trip.minutes : null,
            syncTripA: !app || app._cachedResetToggleStatus !== 1
        };
    };

    Screen.prototype.words = function () {
        var lang = framework.localize.getCurrentLanguage();
        return WORDS[lang] || WORDS.en_UK;
    };
    Screen.prototype.unitText = function (id) {
        var t = framework.localize.getLocStr(this.ctrl.uiaId, id) || id;
        // The Italian dictionary has "l/100Km": a lower-case l next to a number looks like a 1.
        return t.replace(/\s+/g, '').replace(/^l\//, 'L/').replace(/Km$/, 'km').replace(/^(.+)\/100(.+)$/, '$1 / 100 $2').replace(/ /g, ' ');
    };

    Screen.prototype.draw = function () {
        var d = this.data(), w = this.words(), reciprocal = d.unit !== 'lkm';
        var key = JSON.stringify(d) + framework.localize.getCurrentLanguage();
        if (key === this.key) { return; }
        this.key = key;
        this.rtl = /^(ar|he)/.test(framework.localize.getCurrentLanguage());
        clear(this.body);
        this.bars = [];

        var unit = this.unitText(d.unit), axis = d.unit === 'lkm' ? unit.charAt(0) : unit;
        // Without the trip counter only the stock values are left.
        var upper = d.tripMinutes ? tenMinutes(d.tripMinutes, d.unit, d.rawUnit) : d.tens.concat([average(d.minutes, reciprocal)]);
        this.graph(UP, w.t1, unit, axis, scale(d.unit, d.limit, true), upper, null);
        this.graph(LO, d.syncTripA ? w.t2 : w.t2b, unit, axis, scale(d.unit, d.limit, false),
            d.resets.concat([d.current]), d.current);
        this.xLabels(w);
        this.column(d, w, unit);
        this.heights(this.shown);
    };

    // The stock app calls several setters in a row, often with the same values: draw once, and only on a change.
    Screen.prototype.changed = function () {
        var self = this;
        if (this.pending) { return; }
        this.pending = setTimeout(function () {
            self.pending = null;
            try { self.draw(); } catch (error) { self.fail(error); }
        }, 20);
    };

    Screen.prototype.graph = function (g, title, unit, axis, sc, values, current) {
        var i, n = values.length, y;
        var t = el(this.body, 'left:' + this.gx + 'px;top:' + (g.top - 29) + 'px;width:' + GW + 'px;height:26px;line-height:26px;text-align:center;');
        var s = span(t, 'display:inline-block;direction:' + (this.rtl ? 'rtl' : 'ltr') + ';', title);
        span(s, 'display:inline-block;font-size:0.78em;margin:0 0.6em;', unit);
        s.lastChild.style[this.rtl ? 'marginLeft' : 'marginRight'] = '0';
        fit([s], GW, 23, 13);

        var f = el(this.body, 'left:' + this.gx + 'px;top:' + g.top + 'px;width:' + (GW - 2) + 'px;height:' + (GH - 1) +
            'px;border:1px solid #6c6f73;border-radius:5px;background:rgba(255,255,255,0.03);');
        for (y = sc.step; y <= sc.max; y += sc.step) {
            var py = Math.round(GH - y / sc.max * GH);
            if (y < sc.max) { el(f, 'left:0px;top:' + (py - 1) + 'px;width:' + (GW - 2) + 'px;height:1px;background:#4a4b4a;'); }
            var tick = el(this.body, 'left:' + (this.right ? 6 : 727) + 'px;top:' + (g.top + py - 10) + 'px;width:' + (this.right || axis.length > 1 ? 67 : 49) +
                'px;height:20px;line-height:20px;text-align:right;font-size:18px;');
            var ts = span(tick, 'display:inline-block;direction:ltr;', String(y));
            var us = span(ts, 'margin-left:4px;font-size:' + (axis.length > 1 ? 14 : 18) + 'px;', axis);
            for (i = 13; i >= 11 && axis.length > 1 && ts.offsetWidth > 66; i--) { us.style.fontSize = i + 'px'; }
        }
        for (i = 1; i < n; i++) { el(f, 'left:' + (i * g.cell - 1) + 'px;top:0px;width:1px;height:' + (GH - 1) + 'px;background:#666667;'); }

        var clip = el(this.body, 'left:' + this.gx + 'px;top:' + (g.top + 1) + 'px;width:' + GW + 'px;height:' + (GH - 1) + 'px;overflow:hidden;');
        for (i = 0; i < n; i++) { this.bar(clip, g, i, values[i], sc.max, i === n - 1, i === n - 1 ? current : null); }
    };

    Screen.prototype.bar = function (clip, g, i, value, max, last, rawText) {
        var v = num(value), h = Math.min(GH, Math.round(v / max * GH)), pad = (g.cell - 1 - g.bar) / 2;
        var b = el(clip, 'left:' + (i * g.cell + 1 + pad) + 'px;bottom:0px;width:' + g.bar + 'px;height:0px;background:#0c0e10 url(' +
            IMG + (last ? 'FuelConsBar_WideCurrent.png' : 'FuelConsBar_wide.png') + ') 0px 0px no-repeat;background-size:' + g.bar + 'px 100%;');
        if (v) {
            el(b, 'left:0px;top:0px;width:' + g.bar + 'px;height:2px;background:url(' + IMG + 'FuelConsBarCap_wide.png) no-repeat;background-size:' + g.bar + 'px 2px;');
        }
        var text = v ? barText(v) : '';
        if (last && rawText !== null && !v) { text = String(rawText === undefined ? '--.-' : rawText); }
        if (text) {
            var fs = last ? 24 : g.font, inside = last ? h > GH - 30 : h >= fs + 8;
            var l = el(b, 'left:' + (-pad) + 'px;width:' + (g.cell - 1) + 'px;top:' + (inside ? 4 : -(fs + 4)) + 'px;height:' + (fs + 2) +
                'px;line-height:' + (fs + 2) + 'px;text-align:center;font-size:' + fs + 'px;color:' + (last && inside ? '#14161a' : '#fff') + ';');
            if (inside && !last) { l.style.textShadow = SHADOW; }
            span(l, 'display:inline-block;', text);
        }
        this.bars.push({ node: b, h: h });
    };

    Screen.prototype.xLabels = function (w) {
        var i, units = [], all = [], css = 'height:24px;line-height:24px;text-align:center;font-size:21px;';
        for (i = 0; i < 6; i++) {
            var c = el(this.body, 'left:' + (this.gx + i * UP.cell) + 'px;top:' + (UP.top + 145) + 'px;width:' + UP.cell + 'px;' + css);
            var s = span(c, 'display:inline-block;direction:' + (this.rtl ? 'rtl' : 'ltr') + ';', String(MINUTES[i]));
            units.push(span(s, 'font-size:15px;margin-' + (this.rtl ? 'right' : 'left') + ':3px;', w.min));
            all.push(s);
        }
        for (var f = 15; f >= 12 && all[0].offsetWidth > UP.cell - 6; f--) {
            for (i = 0; i < 6; i++) { units[i].style.fontSize = f + 'px'; }
        }
        var names = [];
        for (i = 0; i < 6; i++) {
            var e = el(this.body, 'left:' + (this.gx + i * LO.cell) + 'px;top:' + (LO.top + 147) + 'px;width:' + LO.cell + 'px;' + css);
            var t = span(e, 'display:inline-block;', i < 4 ? String(6 - i) : (i === 4 ? w.prev : w.cur));
            if (i > 3) { names.push(t); }
        }
        fit(names, LO.cell - 10, 21, 12);
    };

    Screen.prototype.column = function (d, w, unit) {
        var mpg = d.unit === 'mpg', us = d.rawUnit === 'USMILESPERGAL', self = this;
        var litres = d.tripLitres, km = d.tripKm, avg = num(d.average) ? barText(num(d.average)) : '--.-';
        // The US buys fuel in gallons; the UK drives in mpg but buys litres.
        var fuel = (mpg && us && litres !== null) ? litres / 3.785412 : litres;
        var dist = (mpg && km !== null) ? km / 1.609344 : km;
        // The menu button is above the column; the ending screen has no button.
        var col = el(this.body, 'left:' + this.cx + 'px;top:' + (this.ending ? 5 : 63) + 'px;width:' + CW + 'px;height:350px;');
        var labels = [];
        function row(y, h, size, text, group) {
            var r = el(col, 'left:0px;top:' + y + 'px;width:' + CW + 'px;height:' + h + 'px;line-height:' + h + 'px;text-align:center;font-size:' + size + 'px;');
            var s = span(r, 'display:inline-block;direction:' + (self.rtl && group ? 'rtl' : 'ltr') + ';', text);
            if (group) { labels.push(s); } else { fit([s], CW - 12, size, 12); }
        }
        row(0, 26, 23, w.since);
        row(48, 24, 20, w.avg, true); row(72, 38, 36, avg); row(110, 21, 18, unit);
        row(151, 24, 20, w.fuel, true); row(175, 38, 36, amount(fuel)); row(213, 21, 18, mpg && us ? w.gal : w.l);
        row(254, 24, 20, w.dist, true); row(278, 38, 36, distance(dist)); row(316, 21, 18, this.unitText(mpg ? 'Miles' : 'Km'));
        fit(labels, CW - 12, 20, 12);
    };

    Screen.prototype.menu = function (w) {
        var c = this.ctrl;
        var b = el(this.root, 'left:' + (this.cx + 24) + 'px;top:0px;width:127px;height:45px;border:1px solid #6c6f73;border-top:0;border-radius:0 0 5px 5px;' +
            'background:#26282b;background:-o-linear-gradient(top,#34363a,#17181a);background:linear-gradient(to bottom,#34363a,#17181a);' +
            'text-align:center;line-height:45px;cursor:pointer;');
        b.className = 'FuelScreenMenu';
        var cv = document.createElement('canvas');
        cv.width = 18; cv.height = 11;
        cv.style.cssText = 'display:inline-block;vertical-align:middle;margin-right:10px;width:18px;height:11px;';
        var x = cv.getContext('2d');
        x.strokeStyle = '#e4e6e8'; x.lineWidth = 2.5;
        x.beginPath(); x.moveTo(2, 9); x.lineTo(9, 2); x.lineTo(16, 9); x.stroke();
        b.appendChild(cv);
        fit([span(b, 'display:inline-block;vertical-align:middle;line-height:24px;', w.menu)], 88, 20, 12);
        b.addEventListener('click', function () {
            c._switchViewButtonHandler(c._switchViewButtonCtrl, c.properties.appData, {});
        }, false);
    };

    Screen.prototype.heights = function (full) {
        for (var i = 0; i < this.bars.length; i++) { this.bars[i].node.style.height = (full ? this.bars[i].h : 0) + 'px'; }
    };

    // The bars rise once, when the screen becomes visible. Later updates are drawn at once.
    Screen.prototype.start = function () {
        var self = this, tries = 0;
        this.timer = setInterval(function () {
            tries += 1;
            if ((!self.root.offsetWidth && tries < 100) || (waiting && tries < 30)) { return; }
            clearInterval(self.timer);
            self.timer = setTimeout(function () {
                self.timer = null;
                for (var i = 0; i < self.bars.length; i++) {
                    var s = self.bars[i].node.style;
                    s.OTransition = s.transition = settings.bar_animation === false ? 'none' : 'height 0.6s ease-out';
                }
                self.shown = true;
                self.heights(true);
            }, 350);
        }, 50);
    };
    Screen.prototype.stop = function () {
        clearInterval(this.timer);
        clearTimeout(this.timer);
        clearTimeout(this.pending);
        this.timer = this.pending = null;
    };
    // A fault in this code must leave a usable stock screen.
    Screen.prototype.fail = function (error) {
        report(error);
        this.stop();
        if (this.root.parentNode) { this.root.parentNode.removeChild(this.root); }
        this.ctrl.divElt.style.display = '';
        this.ctrl._screen = null;
        closed();
    };

    function install() {
        var p = FuelConsumptionCtrl.prototype;
        if (p._fuelScreen) { return; }
        p._fuelScreen = true;
        function after(name, fn) {
            var stock = p[name];
            p[name] = function () {
                var r = stock.apply(this, arguments);
                fn.call(this);
                return r;
            };
        }
        // The hybrid (HEV) screen has different data and stays stock.
        after('_createStructure', function () {
            if (stopped || this.properties.ctrlStyle === 'hevstyle') { return; }
            this._screen = new Screen(this);
            opened(this._screen);
            try { this._screen.open(); } catch (error) { this._screen.fail(error); }
        });
        var updates = ['initializeCurrentDriveFuelGraph', 'initializeCurrentDriveFuelGraphRight', 'insertCurrentDriveFuelGraph',
            'insertCurrentDriveFuelGraphRight', 'initializeCumulativeFuelGraph', 'insertCurrentCumulativeFuelGraph',
            'updateCurrentCumulativeFuelGraph', 'setFuelEfficiency', 'setUnitInformation'];
        for (var i = 0; i < updates.length; i++) { after(updates[i], function () { if (this._screen) { this._screen.changed(); } }); }
        after('cleanUp', function () { if (this._screen) { this._screen.stop(); this._screen = null; closed(); } });
        if (global.FUEL_SCREEN_PREVIEW) { global.FUEL_SCREEN_PREVIEW(Screen); } // set only by the desktop preview
    }

    function valid(value) {
        return value && typeof value.litres === 'number' && typeof value.km === 'number';
    }
    function update() {
        request(function (error, result) {
            waiting = false;
            if (!error) {
                trip = result && valid(result.trip) ? result.trip : null;
                // The service's JSON writes an empty list as an object.
                if (trip && trip.minutes && !(trip.minutes instanceof Array)) { trip.minutes = []; }
            }
            if (current) { current.changed(); }
        });
    }
    function opened(screen) {
        closed();
        current = screen;
        waiting = true;
        refresh = global.setInterval(update, REFRESH);
        update();
    }
    function closed() {
        global.clearInterval(refresh);
        refresh = current = null;
        waiting = false;
    }

    // The framework loads the control later: hook in when it registers.
    function hook() {
        var proto = global.GuiFramework.prototype, register = proto.registerCtrlLoaded;
        if (typeof global.FuelConsumptionCtrl === 'function') { install(); }
        proto.registerCtrlLoaded = function (name) {
            if (name === 'FuelConsumptionCtrl') {
                try { install(); } catch (error) { report(error); }
            }
            return register.apply(this, arguments);
        };
    }

    global.MzdGuiResidents.register('fuel-consumption-trip', function (context) {
        if (!global.MzdSettingsHost) {
            // settings-host.js did not load. The runtime logs this and the stock screen stays.
            throw new Error('Shared settings code is unavailable.');
        }
        request = function (callback) { context.service.request('trip', {}, callback); };
        report = function (error) { context.log('Screen failed: ' + String(error && error.message || error)); };
        context.onDispose(function () {
            stopped = true;
            closed();
        });
        hook();
        global.MzdSettingsHost.create(context, {
            prefix: 'fuel-trip',
            syncOnStart: true,
            onState: function (state) {
                settings = { bar_animation: state.bar_animation !== false, data_side: state.data_side === 'right' ? 'right' : 'left' };
            }
        });
    });
}(window));
