/*
 * Fuel Consumption resident. Redraws the stock Fuel Economy Monitor screens without changing a stock file:
 * the stock controls' prototypes are wrapped when the framework loads them.
 *  - Fuel Consumption screen: trip column, two line charts, four buttons on the driver's side.
 *  - G Monitor: a second view of the Fuel Consumption screen (the stock app has no screen for it), after it in the order
 *    of Next; g-monitor.js draws it, Reset clears only its highest forces.
 *  - Control screen (i-stop / i-ELOOP): the same four buttons, the car centred in the free area, tyre values,
 *    the stock i-stop pictures in a row at the bottom outer corner (no i-stop title and state, no average) and, with
 *    values from the car's data store, up to three engine gauges (chosen in the settings: coolant, accelerator pedal,
 *    intake air, engine speed) beside the button column;
 *    the car and the tyre values then move out to leave them room (the row stays).
 *    Cars without i-stop (i-ELOOP only, or neither): the i-ELOOP logo and/or the cylinder item on the bottom row.
 *  - Effectiveness screen: the stock content with the same four buttons (no stock pop-up menu) and no silver lines.
 *  - Reset confirmation in the new style, and the tweak's settings inside the stock Fuel Economy settings.
 * The hybrid (HEV / M Hybrid) screens stay stock. Any fault puts the stock screen back.
 * ES5 and simple CSS only: the CMU browser is an old Opera (Presto). Drawings use canvas, texts use the DOM. The look of
 * the DOM parts is in css/vehicle-monitor.css (themes and the Widescreen tweak can override it), only places, measured
 * font sizes and animation are set here.
 */
(function (global) {
    'use strict';

    // ===== Colours of the canvas drawings: ONE place (the DOM's are in the stylesheet). =====
    // The chart line, the gauge rings and the selected button take the main colour of the MZD Tweaks theme
    // (body.mzd-theme-<name>, may change while a screen is open: read at every drawing); without one ACCENT, THEME.ieloop
    // and SELECT_GLOW. The Reset confirmation's colours are in the stylesheet.
    var ACCENT = [255, 40, 30];                        // the chart line without a theme
    var ACCENTS = {
        soul_red: [240, 48, 58], blue: [0, 153, 255], green: [16, 220, 96], orange: [255, 149, 0], purple: [162, 75, 238],
        pink: [255, 45, 120], silver: [216, 226, 236], gold: [255, 215, 0], cyan: [0, 229, 255]
    };
    var DARK_ON = { green: true, orange: true, silver: true, gold: true, cyan: true };   // too light for a white icon on it
    function theme() {
        var m = document.body && /(?:^|\s)mzd-theme-([a-z_]+)(?=\s|$)/.exec(String(document.body.className));
        return m && ACCENTS.hasOwnProperty(m[1]) ? m[1] : '';
    }
    var THEME = {
        text: '#ffffff', dim: '#6f747a', avgLine: '#8a8f99',
        dark: 'rgb(4,7,7)', point: '#0c0e10',
        ieloop: '#b0bdf9', track: '#3a3a3a'           // gauge line without a theme: the stock i-ELOOP charge-flow blue (ChargeFlow-Left.png); its track
    };
    function accent(alpha) { return 'rgba(' + (ACCENTS[theme()] || ACCENT).join(',') + ',' + (alpha === undefined ? 1 : alpha) + ')'; }
    // the selected button without a theme: a round spot in the stock i-stop pictures' glow blue (Engine|Batt|AC_Glow.png, measured)
    var SELECT_GLOW = [118, 132, 194];
    function selectGlow(alpha) { return 'rgba(' + (ACCENTS[theme()] || SELECT_GLOW).join(',') + ',' + alpha + ')'; }
    var SELECT_RADIUS = 27;                            // the selected button's round spot: inside the 59 px column
    // Fuel screen cards (value column, the two charts) and button tiles
    var TILE = { size: 50, radius: 10 };
    var HEAD = { size: 20, h: 24 };                    // "This drive" and the two chart titles: one size
    var CARD = { radius: 10, gap: 8, axis: '#3a3d45', drop: '#353840' };

    // ===== Places: ONE place, from measured anchors (800 x 480 screen, header 0-64). =====
    var LAYOUT = {
        width: 800, height: 480, top: 64,
        home: { x: 30.5, y: 32, left: 1, w: 58 },       // centre of the stock home icon in the header; the button's own box
        column: 59,                                     // button column width (the home button's width)
        inkEdge: 45,                                    // outer ink edge of the column's icons, measured
        icon: 37,                                       // icon size (the home icon's size)
        // Fuel screen: four cells between the header line and the bottom; text column and chart anchors are
        // measured from the content's edge on the button side.
        fuel: { cellTop: 62, text: 13, firstPoint: 217, lastPoint: 677.5, cellHalf: 45.5, pad: 6, axisGap: 14,
            titleGap: 6, labelGap: 12, labelSize: 22, minSpan: 3 },
        // The value column: label, value and unit line heights (as in the stylesheet) and their largest font sizes
        values: { labelH: 22, valueH: 34, unitH: 18, label: 18, value: 34, unit: 15 },
        // Widescreen: narrower charts, the four values 2 x 2 and bigger; top: the two rows
        fuelWide: { cellTop: 62, text: 13, firstPoint: 296, lastPoint: 692, cellHalf: 39, pad: 6, axisGap: 14,
            titleGap: 6, labelGap: 12, labelSize: 22, minSpan: 3 },
        valuesWide: { labelH: 26, valueH: 56, unitH: 24, label: 21, value: 50, unit: 19, top: [86, 306], gap: 8 },
        // Control screen: icon centres from the home icon centre down in equal steps, the last one as far from
        // the bottom as the home icon is from the top.
        control: {
            corner: 15,                                 // distance of the bottom row's outer ink from the screen's outer edge
            // The i-stop items at the bottom, the stock pictures on the logo's line. left, right: the centres of the engine, the
            // battery, the A/C and the cylinder item with the buttons on that side; the oil level is the fifth in the same
            // equal steps (oil, below). They never move, whatever else is shown.
            iconRow: { y: 437, scale: 0.6, label: 19, labelH: 20,      // label top y + 19 (its bottom 4 px above the display's edge)
                words: 12, edge: 4, font: 17, fontMin: 13,              // titles: least space between two and to the display's edge, size
                left: [372, 488, 604, 720], right: [174, 288, 401, 515] },
            iconRowWide: { left: [400, 511, 623, 735], right: [65, 177, 289, 400] },
            ieloopLogo: { y: 437 },
            // Tyre values: edges relative to the car's centre, axle heights from the car layer (J7136, measured)
            tyres: { rearY: 154, frontY: 268, RR: -145.5, FR: -202.5, RL: 149.5, FL: 201.5 },
            carHalf: 180,                               // half width of the car's ink (J7136 picture, measured from its alpha)
            // Engine gauges between the button column and the bottom row, from the header line down to the icon labels'
            // bottom in equal gaps: ring radius and line, value/unit/label sizes, label top below the ring centre.
            // gap: at least this much space to the tyre values and the car (the car moves out for it).
            gauge: { r: 42, line: 6, value: 28, unit: 16, label: 18, labelMin: 16, labelTop: 47, labelH: 20, gap: 30,
                // wide: the centres of the two columns on the widescreen display, room: the width of a name there
                wide: [106, 194], room: 84,
                column: 65, centre: 141 },              // column: the button column's outer edge incl. the selected button's glow
                                                        // (measured); centre: the gauges' centre from the button side
            // Engine oil level: left, right: the dipstick's centre with the buttons on that side, top and height on the screen
            // (the widths are in the stylesheet); logo: the right one on a car without the i-stop row, whose i-ELOOP logo is in
            // that corner. words: least space beside its title
            oil: { left: 256, right: 60, logo: 544, top: 401, height: 46, words: 12, font: 17, fontMin: 13 },
            oilWide: { left: 288, right: 512, logo: 512, top: 364, height: 78, words: 8, font: 17, fontMin: 13 }
        }
    };

    var REFRESH = 10000;                               // ms between two trip requests while the screen is open
    var TRIP_MAX_AGE = 15000;                          // ms the trip values stay without a new answer: one missed request
    var ENGINE_REFRESH = 500;                          // ms between two engine-value requests while the control screen is open
                                                       // (the service reads the pedal each time, the other values every 2 s)
    var OBD_REFRESH = 5000;                            // ms between two reads of bt-obd's file (tyres, oil, transmission oil;
                                                       // bt-obd writes it every 30-60 s): the requests between ask only the fast values
    var ENGINE_WAIT = 15000;                           // ms to wait for an answer before asking again (one request at a time)
    var ENGINE_MAX_AGE = 5000;                         // ms the car's last values stay without a new answer
    var OBD_MAX_AGE = 100000;                          // ms the same for bt-obd's reading, its own age included (obd.lua, MAX_AGE)
    var OBD_KEYS = { oil: 1, atf: 1, volt: 1, p1: 1, p2: 1, p3: 1, p4: 1, t1: 1, t2: 1, t3: 1, t4: 1, obd_age: 1 };   // bt-obd's values in an answer
    var IMG = 'apps/ecoenergy/controls/FuelConsumption/images/';
    var ECO_IMG = 'apps/ecoenergy/controls/EcoStatus/images/';
    var MINUTES = [60, 50, 40, 30, 20, 10];
    var PAGES = { ControlStatus: 'page_control', Effectiveness: 'page_effect', FuelConsumption: 'page_fuel' };
    var PAGE_KEYS = ['page_control', 'page_effect', 'page_fuel', 'page_g'];
    // The G Monitor view with the buttons on the right: table beside the buttons, on the widescreen display the
    // six rings (places 1-3 next to the buttons), as on the left (g-monitor.js, LAYOUT and WIDE_LAYOUT)
    var FORCES_RIGHT = { x: 260, panel: 512, waitingEnd: 724 };
    var FORCES_RIGHT_WIDE = { x: 568, panel: 20, waitingEnd: 0, rings: [[1012, -35], [1012, 117], [1012, 269], [882, -35], [882, 117], [882, 269]] };

    var DEFAULTS = { button_side: 'auto', ending_delay: 7, page_control: true, page_effect: true,
        page_fuel: true, page_g: true, tyre_data: 'off', gauge_1: 'coolant', gauge_2: 'pedal', gauge_3: 'intake',
        gauge_4: 'rpm', gauge_5: 'oil', gauge_6: 'atf',
        tyre_target: 23, tyre_map: '3412' };
    var settings = copy(DEFAULTS);
    var trip = null;                                   // {litres, km, seconds, minutes: [[litres, km], ...]}, null without a counter
    var engine;                                        // {coolant, pedal, intake, battery} from the car's data store: undefined before
                                                       // the first answer, null when the car gives none
    var oil;                                           // the engine oil level's name in the car's last signal, undefined before the first
    var obdGot = 0;                                    // when the last answer with bt-obd's values came (its obd_age is that old)
    var engineGot = 0;                                 // when the last answer with any value came
    var waiting = false, stopped = false, current = null, refresh = null, host = null, steering = null;
    var request = function () {}, ask = function () {}, report = function () {}, save = function () {};

    function copy(o) { var r = {}, k; for (k in o) { if (o.hasOwnProperty(k)) { r[k] = o[k]; } } return r; }

    // ===== Texts. Screen words in the screen's own table, the rest through the module translations. =====
    // since | avg | fuel | l | gal | dist | menu | t1 | t2 (Sync Average and Trip A on) | t2b (off) | prev | cur | min
    var WORDS = (function () {
        var rows = {
            en_US: 'This drive|Average|Fuel used|liters|gallons|Distance|Menu|Fuel economy on this trip|Average per TRIP A reset|Average per reset|Previous|Current|min',
            en_UK: 'This drive|Average|Fuel used|litres|gallons|Distance|Menu|Fuel economy on this trip|Average per TRIP A reset|Average per reset|Previous|Current|min',
            en_AU: 'This drive|Average|Fuel used|litres|gallons|Distance|Menu|Fuel economy on this trip|Average per TRIP A reset|Average per reset|Previous|Current|min',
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
    function language() { return framework.localize.getCurrentLanguage(); }
    function words() { return WORDS[language()] || WORDS.en_UK; }
    // Texts of the settings rows and the control screen (assets/i18n.js), English when not loaded.
    function tr(key, fallback) {
        var i = global.MzdGuiI18n;
        try { return i && typeof i.text === 'function' ? i.text(ID, key, fallback) : fallback; } catch (e) { return fallback; }
    }
    // Stock texts of the Fuel Economy Monitor app (its own dictionary).
    function stock(id, fallback) {
        var t = null;
        try { t = framework.localize.getLocStr('ecoenergy', id); } catch (e) { t = null; }
        return t && t !== id ? t : fallback;
    }
    var ID = 'fuel-consumption-values';

    // ===== Small DOM helpers =====
    // cls: the classes in the stylesheet; css: the computed places only
    function el(parent, cls, css, text) {
        var d = document.createElement('div');
        d.className = 'FuelEl ' + cls;
        d.style.cssText = css;
        if (text !== undefined) { d.appendChild(document.createTextNode(text)); }
        if (parent) { parent.appendChild(d); }
        return d;
    }
    function span(parent, cls, text) {
        var s = document.createElement('span');
        s.className = cls;
        s.appendChild(document.createTextNode(text));
        parent.appendChild(s);
        return s;
    }
    // The stylesheet comes with the start-up, long before a screen opens. Until it is there (or when it is missing) the
    // stock screens stay: never a screen without its look.
    var CSS_URL = '/data_persist/mzd-tweaks/gui/modules/fuel-consumption-values/assets/css/vehicle-monitor.css', cssThere = false;
    var FORCES_URL = '/data_persist/mzd-tweaks/gui/modules/fuel-consumption-values/assets/';
    function styled() {
        if (cssThere || typeof global.getComputedStyle !== 'function') { return true; }
        var probe = el(document.body, 'FuelButtons', '');
        cssThere = global.getComputedStyle(probe, null).zIndex === '70';
        remove(probe);
        return cssThere;
    }
    function clear(e) { while (e.firstChild) { e.removeChild(e.firstChild); } }
    function remove(e) { if (e && e.parentNode) { e.parentNode.removeChild(e); } }
    function num(v) { v = parseFloat(v); return isFinite(v) && v > 0 ? v : 0; }
    function rect(e) { return e.getBoundingClientRect(); }
    // The Widescreen tweak (body.widescreen, set at boot): the display stretches the 800 px picture to about 1.49 times its
    // width. Round and drawn things are made narrower by its factor (canvases and corners in the stylesheet, places with
    // across()); text needs nothing, that tweak sets a narrow font.
    // Without that tweak across() is 1 and nothing changes.
    var WIDE = 0.67;
    function wide() { return !!document.body && /(^|\s)widescreen(\s|$)/.test(String(document.body.className)); }
    function across() { return wide() ? WIDE : 1; }
    function canvas(w, h, cls) {
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        if (cls) { c.className = 'FuelCanvas ' + cls; }
        return c;
    }
    function later(fn, ms) { return global.setTimeout(fn, ms); }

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

    // ===== Line icons on canvas (37 x 37 drawing units, 2.4 px line, round ends) =====
    var ICONS = {
        home: function (x) {
            x.moveTo(6, 17.5); x.lineTo(18.5, 7); x.lineTo(31, 17.5); x.lineTo(31, 29.5); x.quadraticCurveTo(31, 31, 29.5, 31);
            x.lineTo(7.5, 31); x.quadraticCurveTo(6, 31, 6, 29.5); x.closePath();
        },
        // the filled house of MZD Tweaks' solid icons package (render-icon-sets.py), for the selection tile
        homeSolid: function (x) {
            x.moveTo(6.01, 17.67); x.lineTo(18.5, 6.01); x.lineTo(30.99, 17.67); x.lineTo(30.99, 31.82);
            x.lineTo(22.56, 31.82); x.lineTo(22.56, 21.83); x.lineTo(14.44, 21.83); x.lineTo(14.44, 31.82); x.lineTo(6.01, 31.82); x.closePath();
        },
        apps: function (x) {
            // three stacked pages with an "A", scaled to the home icon's ink width (approved 2026-12-12)
            rounded(x, 5, 12, 20, 20, 2.5);
            x.moveTo(10, 12); x.lineTo(10, 9.5); x.quadraticCurveTo(10, 8, 11.5, 8); x.lineTo(28.5, 8); x.quadraticCurveTo(30, 8, 30, 9.5);
            x.lineTo(30, 26.5); x.quadraticCurveTo(30, 28, 28.5, 28); x.lineTo(25, 28);
            x.moveTo(15, 8); x.lineTo(15, 5.5); x.quadraticCurveTo(15, 4, 16.5, 4); x.lineTo(32, 4); x.quadraticCurveTo(33.5, 4, 33.5, 5.5);
            x.lineTo(33.5, 21.5); x.quadraticCurveTo(33.5, 23, 32, 23); x.lineTo(30, 23);
            x.moveTo(10.5, 28); x.lineTo(15, 16.5); x.lineTo(19.5, 28); x.moveTo(12.2, 24); x.lineTo(17.8, 24);
        },
        next: function (x) {
            x.moveTo(9, 8); x.lineTo(19.5, 18.5); x.lineTo(9, 29); x.moveTo(17.5, 8); x.lineTo(28, 18.5); x.lineTo(17.5, 29);
        },
        reset: function (x) {
            var r = Math.PI / 180;
            x.moveTo(18.5 + 11 * Math.cos(-160 * r), 18.5 + 11 * Math.sin(-160 * r)); x.arc(18.5, 18.5, 11, -160 * r, -30 * r, false);
            x.moveTo(22.47, 10.42); x.lineTo(28.03, 13); x.lineTo(28.53, 6.92);
            x.moveTo(18.5 + 11 * Math.cos(20 * r), 18.5 + 11 * Math.sin(20 * r)); x.arc(18.5, 18.5, 11, 20 * r, 150 * r, false);
            x.moveTo(14.5, 26.58); x.lineTo(8.97, 24); x.lineTo(8.44, 30.08);
        },
        settings: function (x) {
            var c = 18.5, ro = 14.5, ri = 11, n = 8, k, a0, w, first = true;
            function p(rad, a) { var px = c + rad * Math.cos(a), py = c + rad * Math.sin(a); if (first) { x.moveTo(px, py); first = false; } else { x.lineTo(px, py); } }
            for (k = 0; k < n; k++) {
                a0 = k / n * 2 * Math.PI; w = Math.PI / n;
                p(ri, a0 - w * 0.55); p(ro, a0 - w * 0.32); p(ro, a0 + w * 0.32); p(ri, a0 + w * 0.55);
            }
            x.closePath(); x.moveTo(23.5, 18.5); x.arc(18.5, 18.5, 5, 0, 2 * Math.PI, false);
        },
    };
    function rounded(x, l, t, w, h, r) {
        x.moveTo(l + r, t); x.lineTo(l + w - r, t); x.quadraticCurveTo(l + w, t, l + w, t + r); x.lineTo(l + w, t + h - r);
        x.quadraticCurveTo(l + w, t + h, l + w - r, t + h); x.lineTo(l + r, t + h); x.quadraticCurveTo(l, t + h, l, t + h - r);
        x.lineTo(l, t + r); x.quadraticCurveTo(l, t, l + r, t);
    }
    // One icon as a canvas: size px, drawn in its unit square, with an optional glow (the selection).
    var iconCache = {};
    function icon(name, size, colour, glow, units) {
        var key = [name, size, colour, glow].join('|');
        if (iconCache[key]) { return iconCache[key]; }
        var pad = glow ? 26 : 2, c = canvas(size + 2 * pad, size + 2 * pad), x = c.getContext('2d');
        var u = units || 37, s = size / u, line = 2.4, fitScale = name === 'apps' ? 0.877 : 1;
        function stroke(shadow, blur) {
            x.save();
            x.translate(pad, pad); x.scale(s, s);
            if (fitScale !== 1) { x.translate(18.5 - fitScale * 19.25, 18 - fitScale * 18); x.scale(fitScale, fitScale); }
            x.lineWidth = line / (s * fitScale);
            x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = colour;
            if (shadow) { x.shadowColor = shadow; x.shadowBlur = blur; x.shadowOffsetX = 0; x.shadowOffsetY = 0; }
            x.beginPath(); ICONS[name](x);
            if (name === 'homeSolid') { x.lineWidth = 1.67; x.fillStyle = colour; x.fill(); }
            x.stroke();
            x.restore();
        }
        // the selection: a round i-stop blue spot behind the white icon, with a soft edge of the same blue
        // (a glow around the line alone was hard to see in the car)
        if (glow) {
            x.save();
            x.fillStyle = selectGlow(0.8); x.shadowColor = selectGlow(1); x.shadowBlur = 10; x.shadowOffsetX = 0; x.shadowOffsetY = 0;
            x.beginPath(); x.arc(pad + size / 2, pad + size / 2, SELECT_RADIUS, 0, 2 * Math.PI, false); x.fill();
            x.restore();
        }
        stroke(null, 0);
        iconCache[key] = { canvas: c, pad: pad, url: null };
        return iconCache[key];
    }
    function iconUrl(name, size, colour) {
        var i = icon(name, size, colour, false);
        if (!i.url) { try { i.url = i.canvas.toDataURL('image/png'); } catch (e) { i.url = ''; } }
        return i.url;
    }
    // MZD Tweaks' icons package: 'solid', 'light' or '' (the factory icons)
    function iconPack() {
        var m = document.body && /(?:^|\s)mzd-icon-pack-(solid|light)(?=\s|$)/.exec(String(document.body.className));
        return m ? m[1] : '';
    }
    // the home icon on the selection tile, as the selected button of the column; its canvas as large as the plain icon's
    // plus the tile, centred in the stock button
    function homeTileUrl() {
        var name = theme(), solid = iconPack() === 'solid', key = 'homeTile|' + name + (solid ? '|solid' : ''), size = TILE.size + 2, c, x, ic;
        if (iconCache[key]) { return iconCache[key]; }
        c = canvas(size, size); x = c.getContext('2d'); ic = icon(solid ? 'homeSolid' : 'home', 37, DARK_ON[name] ? THEME.dark : THEME.text, false);
        x.beginPath(); rounded(x, 1.5, 1.5, TILE.size - 1, TILE.size - 1, TILE.radius);
        x.fillStyle = selectGlow(0.85); x.fill(); x.lineWidth = 1; x.strokeStyle = selectGlow(1); x.stroke();
        x.drawImage(ic.canvas, (size - ic.canvas.width) / 2, (size - ic.canvas.height) / 2);
        try { iconCache[key] = c.toDataURL('image/png'); } catch (e) { return ''; }
        return iconCache[key];
    }
    function placeIcon(parent, name, size, colour, glow, cx, cy, units) {
        var i = icon(name, size, colour, glow, units), c = canvas(i.canvas.width, i.canvas.height, 'FuelIcon');
        c.getContext('2d').drawImage(i.canvas, 0, 0);
        c.style.cssText = 'left:' + Math.round(cx - size / 2 - i.pad) + 'px;top:' + Math.round(cy - size / 2 - i.pad) + 'px;';
        parent.appendChild(c);
        return c;
    }

    // ===== Driver's side: the stock camera app's SteeringWheelPosition message, or the manual setting =====
    function driverSide() {
        if (settings.button_side === 'left' || settings.button_side === 'right') { return settings.button_side; }
        var pos = steering;
        if (!pos) { try { pos = global.localStorage.getItem('mzd-fuel-steering'); } catch (e) { pos = null; } }
        if (!pos) {
            try { var cam = framework.getAppInstance('backupparking'); pos = cam && cam._steeringWheelPos; } catch (e2) { pos = null; }
        }
        return pos === 'RHD' ? 'right' : 'left';
    }

    // ===== The four buttons: Applications / Next / Reset / Settings, on the driver's side =====
    var KEYS = ['apps', 'next', 'reset', 'settings'];
    var EVENTS = { apps: 'ApplicationsMenu', next: 'SwitchView', reset: 'Reset', settings: 'SelectSettings' };
    // centres: Fuel screen = middle of four equal cells; Control screen = steps from the home icon
    function buttonCentres(kind) {
        var out = [], i, step;
        if (kind === 'fuel') {
            step = (LAYOUT.height - LAYOUT.fuel.cellTop) / 4;
            for (i = 0; i < 4; i++) { out.push({ y: LAYOUT.fuel.cellTop + step * (i + 0.5), top: LAYOUT.fuel.cellTop + step * i, h: step }); }
        } else {
            step = (LAYOUT.height - 2 * LAYOUT.home.y) / 4;
            for (i = 0; i < 4; i++) { out.push({ y: LAYOUT.home.y + step * (i + 1), top: LAYOUT.home.y + step * (i + 0.5), h: step }); }
        }
        return out;
    }
    // Each button has ONE canvas for its whole life, redrawn in place when its look changes: the CMU's Opera shows a
    // newly inserted canvas empty, so new canvases on every rotary step left the selection on the old button.
    var HOME = -1;                                     // Buttons.focus on the home button in the header, above the four
    var GLOW_PAD = 26;                                 // the glow icon's margin; every button canvas has room for the glow
    // the line between the button column and the screen; top: in the parent
    function buttonsLine(parent, right, top, height) {
        return el(parent, 'FuelButtonsLine' + (right ? ' FuelButtonsLineRight' : ''),
            'left:' + (right ? LAYOUT.width - LAYOUT.column - 4 : LAYOUT.column + 2) + 'px;top:' + top + 'px;height:' + height + 'px;');
    }
    // own (optional): what a button does on this screen instead of the stock event: a function, false (greyed out) or undefined
    function Buttons(parent, kind, side, offsetTop, app, configName, noSwitch, own) {
        var self = this;
        this.parent = parent; this.side = side; this.kind = kind; this.app = app; this.configName = configName; this.noSwitch = !!noSwitch; this.own = own || function () {};
        this.offsetTop = offsetTop;                    // page y of the parent's top
        this.focus = 1;                                // Next, or the first button that works
        for (var i = 0; this.disabled(KEYS[this.focus]) && i < KEYS.length; i++) { this.focus = i; }
        this.root = el(parent, 'FuelButtons', '');
        // a thin vertical line between the button column and the screen, over the whole screen height (page y 0-480): the
        // values beside the buttons do not belong to them; on every Vehicle Monitor screen
        // control, effectiveness screens: the column below the header on a plain dark ground, as on the fuel screen (the
        // stock road picture would lie behind the buttons)
        if (kind !== 'fuel') {
            el(this.root, 'FuelButtonsGround', 'left:' + (side === 'right' ? LAYOUT.width - LAYOUT.column - 3 : 0) + 'px;top:' + (LAYOUT.top - offsetTop) + 'px;width:' +
                (LAYOUT.column + 3) + 'px;height:' + (LAYOUT.height - LAYOUT.top) + 'px;');
        }
        buttonsLine(this.root, side === 'right', -offsetTop, LAYOUT.height);
        this.pics = []; this.shown = []; this.theme = theme();
        this.build();
        this.draw();
        // the stock app greys the buttons out during a reset and back after it: follow that
        // (and a changed colour theme: the screen redraws its own canvases in recolour)
        this.timer = global.setInterval(function () {
            try {
                self.draw();
                if (self.theme !== theme()) { self.theme = theme(); if (self.recolour) { self.recolour(); } }
            } catch (e) { report(e); }
        }, 1000);
    }
    Buttons.prototype.x = function () { return this.side === 'right' ? LAYOUT.width - LAYOUT.home.x : LAYOUT.home.x; };
    Buttons.prototype.disabled = function (key) {
        var own = this.own(key);
        if (own !== undefined) { return !own; }
        return (key === 'next' && this.noSwitch) || this.stockDisabled(key);
    };
    Buttons.prototype.stockDisabled = function (key) {
        var c = this.app && this.app[this.configName], e = c && c[EVENTS[key]];
        return !!(e && e.disabled);
    };
    Buttons.prototype.build = function () {
        var self = this, centres = buttonCentres(this.kind), x = this.x(), size = LAYOUT.icon + 2 * GLOW_PAD, i;
        for (i = 0; i < KEYS.length; i++) {
            (function (i) {
                var c = centres[i];
                var cell = el(self.root, 'FuelButton', 'left:' + (x - LAYOUT.column / 2) + 'px;top:' + (c.top - self.offsetTop) + 'px;width:' + LAYOUT.column +
                    'px;height:' + c.h + 'px;');
                // the icon lies over its cell but takes no pointer events: a touch on it must press the button too
                var pic = canvas(size, size, 'FuelIcon');
                pic.style.cssText = 'left:' + Math.round(x - size / 2) + 'px;top:' + Math.round(c.y - self.offsetTop - size / 2) + 'px;';
                self.root.appendChild(pic);
                var press = function () { self.focus = i; self.draw(); self.press(); };
                cell.addEventListener('click', press, false);
                pic.addEventListener('click', press, false);
                self.pics.push(pic);
            })(i);
        }
    };
    // Redraws, in place, only the buttons whose look changed (selection, greyed out).
    Buttons.prototype.draw = function () {
        headerHome(this.focus === HOME);
        for (var i = 0; i < KEYS.length; i++) {
            var k = KEYS[i], off = this.disabled(k), glow = i === this.focus && !off, name = theme(), look = (off ? 'off' : 'on') + (glow ? '+glow' + name : '');
            if (this.shown[i] === look) { continue; }
            var ic = icon(k, LAYOUT.icon, off ? THEME.dim : (glow && DARK_ON[name] ? THEME.dark : THEME.text), false), pic = this.pics[i], x = pic.getContext('2d');
            x.clearRect(0, 0, pic.width, pic.height);
            // every screen: the selected button on a tile filled with the selection colour, the others icon only, so a
            // button reads as a button and the values beside it do not
            if (glow) {
                var ts = TILE.size, tl = (pic.width - ts) / 2;
                x.beginPath(); rounded(x, tl + 0.5, tl + 0.5, ts - 1, ts - 1, TILE.radius);
                x.fillStyle = selectGlow(0.85); x.fill(); x.lineWidth = 1; x.strokeStyle = selectGlow(1); x.stroke();
            }
            x.drawImage(ic.canvas, GLOW_PAD - ic.pad, GLOW_PAD - ic.pad);
            this.shown[i] = look;
        }
    };
    Buttons.prototype.stop = function () { global.clearInterval(this.timer); this.timer = null; };
    Buttons.prototype.press = function () {
        if (this.focus === HOME) { framework.sendEventToMmui('common', 'Global.IntentHome'); return; }
        var k = KEYS[this.focus];
        this.run(k);
    };
    Buttons.prototype.run = function (k) {
        var own = this.own(k);
        if (this.disabled(k)) { return; }
        if (own) { own(); } else if (this.app) { this.app._umpDefaultSelectCallback(null, EVENTS[k], {}); }
    };
    // Rotary: turn or up/down moves the selection, a press runs it. Above Applications comes the home button of the header.
    // At the ends it stops, with "List menu loop" of MZD Tweaks it goes round. Tilted right: the next screen, left: the previous one.
    Buttons.prototype.select = function (i) { if (i !== this.focus) { this.focus = i; this.draw(); } };
    // back (optional, the fuel screen): shows the view before this one on the same screen; true when it did
    Buttons.prototype.previous = function () {
        if (this.back && this.back()) { return; }
        if (!this.noSwitch && !this.stockDisabled('next')) { pageBack(this.app); }
    };
    Buttons.prototype.controller = function (id) {
        var first = homeShown() ? HOME : 0, last = KEYS.length - 1, loop = !!(global.mzdTweaks && global.mzdTweaks.list_loop);
        if (id === 'cw' || id === 'down') { this.select(this.focus < last ? this.focus + 1 : (loop ? first : last)); return 'consumed'; }
        if (id === 'ccw' || id === 'up') { this.select(this.focus > first ? this.focus - 1 : (loop ? last : first)); return 'consumed'; }
        if (id === 'select') { this.press(); return 'consumed'; }
        if (id === 'right') { this.run('next'); return 'consumed'; }
        if (id === 'left') { this.previous(); return 'consumed'; }
        if (id === 'selectStart' || id === 'touchActive' || id === 'controllerActive') { return 'consumed'; }
        return 'ignored';
    };

    // ===== Header on our screens: outline home icon, no app icon and lines, optional plain dark background =====
    var header = { on: false };
    // owner: the screen that changed the header; a screen that closes after the next one opened leaves it alone
    // titleCenter (optional, the fuel screen): hides the title, the clock and the stock status icons (phone battery,
    // signal), so the screen's cards can fill the whole height.
    // right (optional): the mirror image for the buttons on the right: the home button stands above the button column, the
    // title beside it, the clock and the stock status icons on the left (stylesheet, FuelHeaderRight).
    // The next screen is built while the previous one is still in view (in the car up to a second, then it fades out):
    // the header and the dark ground stay the previous screen's until it is gone (else the new title stands over the G Monitor).
    var headerNext = null, HEADER_POLL = 40;
    function headerOn(dark, owner, titleCenter, right) {
        var before = header.on && header.owner !== owner ? header.owner : null;
        if (!before || before.stopped || shownShare(before) < 0.1) { headerSet(dark, owner, titleCenter, right); return; }
        dropNext();
        headerNext = { owner: owner, show: function () { headerSet(dark, owner, titleCenter, right); } };
        headerNext.timer = global.setInterval(function () {
            try { if (shownShare(before) < 0.1) { headerNext.show(); } } catch (error) { dropNext(); report(error); }
        }, HEADER_POLL);
    }
    function dropNext() { if (headerNext) { global.clearInterval(headerNext.timer); headerNext = null; } }
    // How much of a screen is in view, 0 to 1: the fade is on its template, so the parents count too.
    function shownShare(screen) {
        var e = screen.root || screen.div || (screen.ctrl && screen.ctrl.divElt), share = 1, value;
        if (!e || !global.getComputedStyle) { return 1; }
        for (; e && e.nodeType === 1; e = e.parentNode) {
            value = parseFloat(global.getComputedStyle(e, null).opacity);
            if (value >= 0) { share *= value; }
        }
        return share;
    }
    function headerSet(dark, owner, titleCenter, right) {
        var home = document.querySelector('.StatusBarCtrlHomeBtn'), dom = document.querySelector('.StatusBarCtrlDomainIcon');
        var name = document.querySelector('.StatusBarCtrlAppName'), bar = document.querySelector('.StatusBarCtrl');
        var line = document.querySelector('.StatusBarCtrlDivider'), bg = document.querySelector('.CommonBgImg');
        var icons = titleCenter && document.querySelectorAll ? document.querySelectorAll('.StatusBarCtrlIconContainer') : [];   // two rows
        var clock = document.querySelector('.StatusBarCtrlClock');   // the time's text (the Btn above it stays: long press = diagnostics)
        headerOff();
        header = { on: true, owner: owner, home: home, dom: dom, name: name, bar: bar, line: line, icons: icons, saved: {} };
        if (home) { header.saved.home = home.style.backgroundImage; homePicture(home, iconUrl('home', 37, THEME.text)); }
        // the stock ground without its line (it fades out at both ends); ours goes from the line beside the button column to
        // the screen's edge, not over the column; none on the fuel screen, whose cards reach up into the header
        if (bar) {
            bar.className += ' FuelHeader' + (right ? ' FuelHeaderRight' : '');
            if (!titleCenter) {
                header.rule = el(bar, 'FuelHeaderLine', 'left:' + (right ? 0 : LAYOUT.column + 4) + 'px;width:' + (LAYOUT.width - LAYOUT.column - 4) + 'px;');
                // the bar's translucent ground lies over the line beside the buttons and dims its upper part:
                // that part once more, in the bar
                header.beside = buttonsLine(bar, right, 0, LAYOUT.top);
            }
        }
        if (home && right) {
            // the button itself moves, so its touch area goes with it
            header.saved.homeLeft = home.style.left; header.saved.homeZ = home.style.zIndex;
            home.style.left = (LAYOUT.width - LAYOUT.home.left - LAYOUT.home.w) + 'px'; home.style.zIndex = '5';
        }
        if (dom) { dom.style.visibility = 'hidden'; }
        if (line) { line.style.visibility = 'hidden'; }
        for (var i = 0; i < icons.length; i++) { icons[i].style.visibility = 'hidden'; }
        // the value column reaches up into the header: the bar's picture (above the screen) would dim it
        if (bar && titleCenter) { header.saved.barBg = bar.style.background; bar.style.background = 'none'; }
        if (titleCenter) {
            // the fuel screen's cards fill the whole height: no title and no clock above them
            if (name) { name.style.visibility = 'hidden'; }
            if (clock) { header.clock = clock; clock.style.visibility = 'hidden'; }
        } else if (!right && name && dom && home && home.offsetWidth) {
            // the title moves into the app icon's place: 10 px after the home button, counted from the button, not from the
            // title's present place (a second call without the stock place in between pushed it onto the home icon)
            name.style.left = (home.offsetLeft + home.offsetWidth + 10) + 'px';
        }
        if (dark && bg) { header.dark = el(bg, 'FuelDark', ''); }
    }
    function homeShown() { return !!(header.on && header.home && header.home.style.display !== 'none'); }
    // The home button's picture. An icons package sets its own with !important, over the plain one too: only the
    // selection tile has to win over it.
    function homePicture(home, url, selected) {
        home.style.removeProperty('background-image');       // without it an !important one could stay
        if (url) { home.style.setProperty('background-image', /^url\(/.test(url) ? url : 'url(' + url + ')', selected ? 'important' : ''); }
    }
    // the home button with or without the selection; the picture is set only when it changes
    function headerHome(selected) {
        var look = selected ? 'on' + theme() + '|' + iconPack() : '';
        if (!header.on || !header.home || (header.look || '') === look) { return; }
        homePicture(header.home, (selected ? homeTileUrl() : iconUrl('home', 37, THEME.text)) || header.saved.home, selected);
        header.look = look;
    }
    function headerOff(owner) {
        var next = headerNext;
        if (owner && next && header.owner === owner) { next.show(); return; }      // the next screen's header right away
        if (!owner || (next && next.owner === owner)) { dropNext(); }
        if (!header.on || (owner && header.owner !== owner)) { return; }
        var h = header;
        header = { on: false };
        if (h.home) { homePicture(h.home, h.saved.home); }
        if (h.home && 'homeLeft' in h.saved) { h.home.style.left = h.saved.homeLeft || ''; h.home.style.zIndex = h.saved.homeZ || ''; }
        if (h.dom) { h.dom.style.visibility = ''; }
        if (h.line) { h.line.style.visibility = ''; }
        for (var i = 0; h.icons && i < h.icons.length; i++) { h.icons[i].style.visibility = ''; }
        if (h.bar) { h.bar.className = h.bar.className.replace(/ FuelHeader(Right)?/g, ''); }
        remove(h.rule); remove(h.beside);
        if (h.bar && 'barBg' in h.saved) { h.bar.style.background = h.saved.barBg || ''; }
        // the stock status bar never sets these: its CSS place
        if (h.name) { h.name.style.left = ''; h.name.style.width = ''; h.name.style.textAlign = ''; h.name.style.visibility = ''; }
        if (h.clock) { h.clock.style.visibility = ''; }
        remove(h.dark);
    }

    // ===== Swipe: a horizontal drag of 80 px or more shows the next screen (the MMUI only has "next") =====
    // Not while Next is greyed out (no Switch View, or a reset in progress).
    function swipe(node, buttons) {
        var x0 = null, y0 = null;
        node.addEventListener('mousedown', function (e) { x0 = e.clientX; y0 = e.clientY; }, false);
        node.addEventListener('mouseup', function (e) {
            if (x0 !== null && Math.abs(e.clientX - x0) >= 80 && Math.abs(e.clientX - x0) > Math.abs(e.clientY - y0)) {
                buttons.run('next');
            }
            x0 = null;
        }, false);
    }

    // ===== Numbers =====
    // L/100km is an average over distance; km/L and mpg are its reciprocal, so they need the harmonic mean.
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
    // Total fuel over total distance, so idling counts too.
    function tenMinutes(list, unit, rawUnit) {
        var out = [];
        for (var b = 6; b > 0; b--) {
            var l = 0, km = 0;
            for (var i = Math.max(0, list.length - b * 10); i < list.length - (b - 1) * 10; i++) { l += list[i][0]; km += list[i][1]; }
            out.push(economy(l, km, unit, rawUnit));
        }
        return out;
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
    // Driving time as h:mm, whole minutes.
    function duration(sec) {
        if (sec === null || sec === undefined || !isFinite(sec) || sec < 0) { return '-:--'; }
        var m = Math.floor(sec / 60);
        return Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + (m % 60);
    }
    // Self-scaling range: covers the points and the average, at least minSpan wide, never below 0.
    function range(values, avg, minSpan) {
        var lo0 = avg, hi0 = avg, i;
        for (i = 0; i < values.length; i++) { lo0 = Math.min(lo0, values[i]); hi0 = Math.max(hi0, values[i]); }
        var span = Math.max(hi0 - lo0, minSpan);
        return { lo: Math.max(0, lo0 - (span - (hi0 - lo0)) / 2), span: span };
    }

    // ===================================================================================================
    // Fuel Consumption screen
    // ===================================================================================================
    function FuelScreen(ctrl) {
        this.ctrl = ctrl;
        this.app = framework.getAppInstance('ecoenergy');
        this.ending = ctrl.properties.mode === 'ending';
        this.side = driverSide();
        this.places = wide() ? LAYOUT.fuelWide : LAYOUT.fuel;
        this.shown = false;
        this.timer = null;
        // the whole screen from the page's top: the value column starts up in the header; the body keeps the content
        // area's coordinates (y 0 = the header line)
        this.root = el(null, 'FuelScreen', '');
        ctrl.parentDiv.insertBefore(this.root, ctrl.umpPanelDiv);
        ctrl.divElt.style.display = 'none';
        this.body = el(this.root, 'FuelBody', '');
        // left edge the chart places count from; the ending screen has no buttons and is centred. Buttons on the right: the
        // mirror image, from the right the buttons, the values of this drive, the charts
        this.right = !this.ending && this.side === 'right';
        this.cl = this.ending ? LAYOUT.column / 2 : (this.right ? Math.round(LAYOUT.width - LAYOUT.column - this.places.firstPoint - this.places.lastPoint) : LAYOUT.column);
    }
    FuelScreen.prototype.open = function () {
        var self = this;
        if (this.app) { this.app._isUmpPanelOpen = false; }
        // title centred over the charts
        headerOn(true, this, this.cl + (this.places.firstPoint + this.places.lastPoint) / 2, this.right);
        if (!this.ending) {
            // cars without i-stop, i-ELOOP and cylinder deactivation: the stock screen has no Switch View (no control screen)
            var stockButtons = this.ctrl.properties.umpButtonConfig, noSwitch = !!(stockButtons && !stockButtons.SwitchView);
            this.noSwitch = noSwitch;
            this.buttons = new Buttons(this.root, 'fuel', this.side, 0, this.app, '_umpButtonConfigFuel', noSwitch, function (key) { return self.own(key); });
            this.buttons.back = function () { return self.back(); };
            // while the opening animation runs, its next frame has the new colour
            this.buttons.recolour = function () { if (self.shown) { self.paint(1); } };
            swipe(this.root, this.buttons);
        }
        this.draw();
        this.start();
        if (!this.ending && forcesOn() && (forcesLast || !settings.page_fuel)) { this.showForces(true); }
    };
    // ----- The G Monitor view: over the fuel screen, with the same header and button column -----
    var forcesLast = false;                            // it was in front: the way back (settings, home) leads to it again, Next ends it
    var forcesFaulty = false;                          // it failed: left out until the next start of the GUI
    function forcesOn() { return settings.page_g && !forcesFaulty && !!global.MzdGMonitor; }
    // Next: fuel, forces, then the stock order; without another screen (none in the car or all turned off) back to fuel.
    FuelScreen.prototype.own = function (key) {
        var self = this, others = !this.noSwitch && (settings.page_control || settings.page_effect);
        if (key === 'reset' && this.forces) { return function () { self.monitor.reset(); }; }
        if (key !== 'next') { return undefined; }
        // a G Monitor that cannot start is skipped: the same press goes on to the next stock screen
        if (!this.forces) { return forcesOn() ? function () { self.showForces(true); if (!self.forces) { self.buttons.run('next'); } } : undefined; }
        if (others) { return undefined; }
        return settings.page_fuel ? function () { self.showForces(false); } : false;
    };
    // The way back: forces, fuel, then the stock order backwards (false); without another screen the two take turns.
    FuelScreen.prototype.back = function () {
        var others = !this.noSwitch && (settings.page_control || settings.page_effect);
        if (this.forces) { if (settings.page_fuel) { this.showForces(false); return true; } return !others; }
        if (!others && forcesOn()) { this.showForces(true); }
        return !others;
    };
    FuelScreen.prototype.showForces = function (on) {
        try {
            if (on && !this.monitor) {
                this.forcesDiv = el(null, 'FuelForces', '');
                this.root.insertBefore(this.forcesDiv, this.buttons.root);
                this.monitor = global.MzdGMonitor.create(this.forcesDiv, {
                    request: ask,
                    t: forcesText,
                    comma: !/^(en|ar|he|ja|ko|th|zh|cn|tw|hk|mn)(_|$)/.test(language()),
                    layout: this.side === 'right' ? (wide() ? FORCES_RIGHT_WIDE : FORCES_RIGHT) : null,
                    // widescreen: the gauges of the control screen (gauge_1..6)
                    rings: wide() ? gaugePlaces() : null
                });
            }
            if (this.monitor) { if (on) { this.monitor.start(); } else { this.monitor.stop(); } }
        } catch (error) {
            report(error);
            forcesFaulty = true;
            try { if (this.monitor) { this.monitor.stop(); } } catch (ignore) { on = false; }
            this.monitor = null;
            on = false;
        }
        var back = this.forces && !on;
        this.forces = forcesLast = on;
        if (back && current === this) { update(); }                          // the trip values stood still meanwhile
        // hidden, not taken out: the charts and texts are measured
        this.body.style.visibility = on ? 'hidden' : '';
        if (this.forcesDiv) { this.forcesDiv.style.visibility = on ? '' : 'hidden'; }
        this.buttons.draw();
    };
    // The rings have the gauges' names of the control screen.
    var FORCES_TEXTS = { rpm: 'rpm', coolant: 'coolant', pedal: 'accel_pedal', intake: 'intake_air', oil: 'engine_oil', atf: 'trans_oil' };
    function forcesText(key, fallback) { return tr(FORCES_TEXTS[key] || 'g_' + key, fallback); }
    function loadForces() {
        global.MzdGuiResidents.loadStylesheet('mzd-g-monitor-css', FORCES_URL + 'css/g-monitor.css');
        var script = document.createElement('script');
        script.type = 'text/javascript'; script.async = true; script.src = FORCES_URL + 'g-monitor.js';
        script.onerror = function () { report('G Monitor could not be loaded.'); return true; };
        (document.head || document.documentElement).appendChild(script);
    }
    // Everything the screen shows, in one object (the emulator preview replaces this method).
    FuelScreen.prototype.data = function () {
        var c = this.ctrl, app = this.app;
        var eff = c.properties.fuelEfficiencyData || {}, unit = c.properties.cumulativeFuelConfig.yAxisLabelId, raw = app ? app._globalUnit : null;
        return {
            unit: unit,
            rawUnit: raw,
            minutes: (c._CDFEGraphBarValues || []).slice(0, 10),      // oldest first
            tens: (c._CDFEGraphBarValuesRight || []).slice(0, 5),     // oldest first
            resets: (c._CFERGraphBarValues || []).slice(0, 5),        // oldest first
            current: c._cumulativeBarValue,
            // With the counter the three numbers of the column belong together.
            average: trip ? economy(trip.litres, trip.km, unit, raw) : eff.fuelEfficiency,
            tripLitres: trip ? trip.litres : null,
            tripKm: trip ? trip.km : null,
            tripMinutes: trip ? trip.minutes : null,
            // driving time: an older service sends none
            tripSeconds: trip && typeof trip.seconds === 'number' ? trip.seconds : null,
            syncTripA: !app || app._cachedResetToggleStatus !== 1
        };
    };
    FuelScreen.prototype.unitText = function (id) {
        var t = framework.localize.getLocStr(this.ctrl.uiaId, id) || id;
        // The Italian dictionary has "l/100Km": a lower-case l next to a number looks like a 1.
        return t.replace(/\s+/g, '').replace(/^l\//, 'L/').replace(/Km$/, 'km').replace(/^(.+)\/100(.+)$/, '$1 / 100 $2').replace(/ /g, ' ');
    };
    FuelScreen.prototype.draw = function () {
        var d = this.data(), w = words(), reciprocal = d.unit !== 'lkm';
        var key = JSON.stringify(d) + language() + this.side;
        if (key === this.key) { return; }
        this.key = key;
        this.root.className = 'FuelEl FuelScreen' + (/^(ar|he)/.test(language()) ? ' FuelScreenRtl' : '');
        clear(this.body);
        this.charts = [];
        var unit = this.unitText(d.unit);
        // Without the trip counter only the stock values are left.
        var upper = d.tripMinutes ? tenMinutes(d.tripMinutes, d.unit, d.rawUnit) : d.tens.concat([average(d.minutes, reciprocal)]);
        var lower = d.resets.concat([num(d.current)]);
        var avgUp = num(d.average) || average(upper, reciprocal), avgLo = average(lower, reciprocal);
        // two equal cards from the screen's top to its bottom (no title or clock above them), a clear gap between them,
        // level with the value card (the body's y 0 is the header line)
        var cTop = CARD.gap - LAYOUT.top, cBot = LAYOUT.height - LAYOUT.top - CARD.gap, mid = (cTop + cBot) / 2;
        this.chart(cTop, mid - CARD.gap, w.t1, unit, upper.map(num), avgUp, 'min', w);
        this.chart(mid + CARD.gap, cBot, d.syncTripA ? w.t2 : w.t2b, unit, lower.map(num), avgLo, 'reset', w);
        this.column(d, w, unit);
        this.paint(this.shown ? 1 : 0);
    };
    // The stock app calls several setters in a row, often with the same values: draw once, and only on a change.
    FuelScreen.prototype.changed = function () {
        var self = this;
        if (this.pending) { return; }
        this.pending = later(function () {
            self.pending = null;
            try { self.draw(); } catch (error) { self.fail(error); }
        }, 20);
    };
    FuelScreen.prototype.pointX = function (i, n) {
        var f = this.places;
        return this.cl + f.firstPoint + (f.lastPoint - f.firstPoint) * i / (n - 1);
    };
    // One chart in a horizontal slice: title at the top, axis labels at the bottom, the line self-scales between.
    FuelScreen.prototype.chart = function (sTop, sBot, title, unit, values, avg, axis, w) {
        var f = this.places, n = values.length, i;
        var left = this.pointX(0, n) - f.cellHalf, right = this.pointX(n - 1, n) + f.cellHalf + 1, mid = (left + right) / 2;
        // the chart's card: title, line and axis labels on one surface, so the title clearly belongs to its chart
        // its outer sides run off the screen's edges (top of the upper card, bottom of the lower one, the side away from the
        // buttons): their corners fall outside, only the gaps toward the values and between the two cards stay
        var OFF = CARD.radius + 2, cL = left, cR = right, cT = sTop, cB = sBot;
        if (!this.ending) { if (this.right) { cL = -OFF; } else { cR = LAYOUT.width + OFF; } }
        if (this.charts.length === 0) { cT = -LAYOUT.top - OFF; } else { cB = LAYOUT.height - LAYOUT.top + OFF; }
        el(this.body, 'FuelCard', 'left:' + Math.round(cL) + 'px;top:' + Math.round(cT) + 'px;width:' + Math.round(cR - cL) + 'px;height:' +
            Math.round(cB - cT) + 'px;');
        // title
        // the upper card's title on the "This drive" line at the screen's top, the lower one at its card's top; both as big
        // as "This drive" (HEAD)
        var tTop = this.charts.length === 0 ? sTop : sTop + f.pad;
        var t = el(this.body, 'FuelChartTitle', 'left:' + (mid - 300) + 'px;top:' + tTop + 'px;');
        var s = span(t, 'FuelWords', title);
        span(s, 'FuelTitleUnit', unit);
        fit([s], right - left, HEAD.size, 13);
        var titleBottom = tTop + HEAD.h;
        // axis labels
        var xlTop = sBot - f.pad - 24, labels = [], units = [];
        for (i = 0; i < n; i++) {
            // the latest one is white like its point
            var c = el(this.body, 'FuelAxisLabel' + (i === n - 1 ? ' FuelAxisNow' : ''), 'left:' + (this.pointX(i, n) - f.cellHalf) + 'px;top:' + xlTop +
                'px;width:' + (2 * f.cellHalf) + 'px;');
            var text = axis === 'min' ? String(MINUTES[i]) : (i < n - 2 ? String(n - i) : (i === n - 2 ? w.prev : w.cur));
            var l = span(c, 'FuelWords', text);
            if (axis === 'min') { units.push(span(l, 'FuelAxisUnit', w.min)); }
            else if (i >= n - 2) { labels.push(l); }
        }
        if (units.length) { for (var fs = 15; fs >= 12 && units[0].parentNode.offsetWidth > 2 * f.cellHalf - 6; fs--) { for (i = 0; i < units.length; i++) { units[i].style.fontSize = fs + 'px'; } } }
        if (labels.length) { fit(labels, 2 * f.cellHalf - 10, 21, 12); }
        // scale
        var base = xlTop - f.axisGap, topY = titleBottom + f.titleGap + f.labelGap + f.labelSize;
        var r = range(values, avg, f.minSpan), k = (base - topY) / r.span;
        function y(v) { return base - (v - r.lo) * k; }
        var pts = [];
        for (i = 0; i < n; i++) { pts.push({ x: this.pointX(i, n), y: y(values[i]), v: values[i] }); }
        var ya = y(avg);
        // drawing surface for the line, the points and the average line
        var cv = canvas(LAYOUT.width, Math.ceil(sBot - sTop), 'FuelLines');
        cv.style.cssText = 'top:' + sTop + 'px;';
        this.body.appendChild(cv);
        var mark = el(this.body, 'FuelAverageMark', 'left:' + (pts[0].x - 26 - 30) + 'px;top:' + (ya - 10) + 'px;', 'Ø');
        // value labels: above the point; above the average line when the line would cross the number
        var vals = [];
        for (i = 0; i < n; i++) {
            if (!values[i]) { vals.push(null); continue; }
            var by = pts[i].y - f.labelGap;
            if (ya >= by - 0.75 * f.labelSize - 3 && ya <= by + 4) { by = ya - 5; }
            var lab = el(this.body, 'FuelPoint', 'left:' + (pts[i].x - 40) + 'px;top:' + Math.round(by - f.labelSize) + 'px;', barText(values[i]));
            vals.push(lab);
        }
        this.charts.push({ canvas: cv, top: sTop, pts: pts, ya: ya, mark: mark, labels: vals, delay: this.charts.length * 150,
            axis: base + f.axisGap / 2, left: left, right: right });
    };
    // Draws the charts at animation time t (ms since opening; Infinity = finished).
    FuelScreen.prototype.paint = function (t) {
        var LINE_D = 150, LINE_T = 900, sx = across();
        for (var c = 0; c < this.charts.length; c++) {
            var g = this.charts[c], x = g.canvas.getContext('2d'), p = g.pts, n = p.length, tt = t === 1 || t === true ? Infinity : t - g.delay, i;
            x.clearRect(0, 0, g.canvas.width, g.canvas.height);
            var fade = Math.max(0, Math.min(1, tt / 300));
            // axis line, and a dotted drop line from each point to its axis label: the label belongs to the point
            x.globalAlpha = fade; x.lineWidth = 1;
            var ay = Math.round(g.axis - g.top) + 0.5;
            x.strokeStyle = CARD.axis; x.beginPath(); x.moveTo(g.left + 12, ay); x.lineTo(g.right - 12, ay); x.stroke();
            x.strokeStyle = CARD.drop; x.beginPath();
            for (i = 0; i < n; i++) {
                var px = Math.round(p[i].x) + 0.5;
                for (var dy = p[i].y - g.top + 8; dy < ay - 1; dy += 5) { x.moveTo(px, dy); x.lineTo(px, Math.min(dy + 2, ay - 1)); }
            }
            x.stroke();
            // average line, dashed (no setLineDash on the CMU)
            x.globalAlpha = fade; x.strokeStyle = THEME.avgLine; x.lineWidth = 1.5;
            var ya = g.ya - g.top, x0 = p[0].x - 20, x1 = p[n - 1].x + 20;
            x.beginPath();
            for (var dx = x0; dx < x1; dx += 11) { x.moveTo(dx, ya); x.lineTo(Math.min(dx + 6, x1), ya); }
            x.stroke();
            g.mark.style.opacity = fade;
            // the line, drawn from left to right
            var drawn = Math.max(0, Math.min(1, (tt - LINE_D) / LINE_T)) * (n - 1);
            x.globalAlpha = 1; x.strokeStyle = accent(1); x.lineWidth = 2; x.lineJoin = 'round';
            x.beginPath(); x.moveTo(p[0].x, p[0].y - g.top);
            for (i = 1; i < n && i - 1 < drawn; i++) {
                var f = Math.min(1, drawn - (i - 1));
                x.lineTo(p[i - 1].x + (p[i].x - p[i - 1].x) * f, p[i - 1].y - g.top + (p[i].y - p[i - 1].y) * f);
            }
            if (drawn > 0) { x.stroke(); }
            // points pop up when the line arrives, their value 80 ms later
            for (i = 0; i < n; i++) {
                var at = LINE_D + LINE_T * i / (n - 1), pt = tt - at, s = pt < 0 ? 0 : (pt < 156 ? 1.3 * pt / 156 : (pt < 260 ? 1.3 - 0.3 * (pt - 156) / 104 : 1));
                if (s > 0) {
                    var last = i === n - 1;
                    x.save(); x.scale(sx, 1);
                    x.beginPath(); x.arc(p[i].x / sx, p[i].y - g.top, (last ? 6 : 4.5) * s, 0, 2 * Math.PI, false);
                    x.fillStyle = last ? '#ffffff' : THEME.point; x.fill(); x.lineWidth = 2; x.strokeStyle = accent(1); x.stroke();
                    x.restore();
                }
                if (g.labels[i]) {
                    var lt = Math.max(0, Math.min(1, (pt - 80) / 260));
                    g.labels[i].style.opacity = lt;
                    g.labels[i].style.marginTop = Math.round(-6 * (1 - lt)) + 'px';
                }
            }
        }
    };
    FuelScreen.prototype.column = function (d, w, unit) {
        var mpg = d.unit === 'mpg', us = d.rawUnit === 'USMILESPERGAL';
        var litres = d.tripLitres, km = d.tripKm, avg = num(d.average) ? barText(num(d.average)) : '--.-';
        // The US buys fuel in gallons; the UK drives in mpg but buys litres.
        var fuel = (mpg && us && litres !== null) ? litres / 3.785412 : litres;
        var dist = (mpg && km !== null) ? km / 1.609344 : km;
        var P = this.places, width = P.firstPoint - P.cellHalf - P.text - 16;
        var x = this.right ? LAYOUT.width - LAYOUT.column - P.text - width : this.cl + P.text;
        // Widescreen: two columns of two values, the first one on the side where reading starts
        var grid = wide(), V = grid ? LAYOUT.valuesWide : LAYOUT.values, rtl = /^(ar|he)/.test(language());
        var cell = grid ? (width - V.gap) / 2 : width;
        // From the screen's top to its bottom, level with the chart cards (the body's y 0 is the header line); no card:
        // only the charts have one.
        var cardTop = CARD.gap, cardBottom = LAYOUT.height - CARD.gap;
        var colTop = cardTop + 10, colBottom = cardBottom - 8;
        // the thin line beside the button column: Buttons draws it
        var col = el(this.body, 'FuelValues', 'left:' + x + 'px;width:' + width + 'px;');
        var labels = [], values = [];
        // label, the value, and its unit on its own line below it in the same colour: every value sits on the column's
        // centre, however long its unit (L / 100 km pushed the value aside)
        // compact groups (smaller sizes, close lines): more air between the four groups
        var GROUP = V.labelH + V.valueH + V.unitH;
        function group(i, label, value, unitText) {
            var y = grid ? V.top[i < 2 ? 0 : 1] : Math.round(first + (i + 1) * gap + i * GROUP);
            var left = grid && (i % 2 === 1) !== rtl ? cell + V.gap : 0;
            function row(cls, top, inner, text) { return span(el(col, cls, 'left:' + left + 'px;top:' + top + 'px;width:' + cell + 'px;'), inner, text); }
            labels.push(row('FuelLabel', y, 'FuelWords', label));
            values.push({ v: row('FuelValue', y + V.labelH, 'FuelNumber', value), u: row('FuelUnit', y + V.labelH + V.valueH, 'FuelWords', unitText) });
        }
        // "This drive" at the card's top; the four groups spread evenly over the height below it.
        // small, at the very top (as big as the labels): it names the column without taking its room
        fit([span(el(col, 'FuelSince', 'left:0px;top:' + cardTop + 'px;width:' + width + 'px;'), 'FuelNumber', w.since)], width, HEAD.size, 12);
        var first = cardTop + HEAD.h, gap = (colBottom - first - 4 * GROUP) / 4;
        group(0, w.avg, avg, unit);
        group(1, w.fuel, amount(fuel), mpg && us ? w.gal : w.l);
        group(2, w.dist, distance(dist), this.unitText(mpg ? 'Miles' : 'Km'));
        group(3, tr('drive_time', 'Driving time'), duration(d.tripSeconds), tr('time_unit', 'h:min'));
        fit(labels, cell, V.label, 12);
        // one value size and one unit size for all four, the largest at which every line fits: the unit gets smaller
        // first, the value only after it
        var sizes = [];
        for (var f = V.value; f >= 20; f -= 2) { for (var uf = V.unit; uf >= 12; uf -= 1) { sizes.push([f, uf]); } }
        for (var k = 0; k < sizes.length; k++) {
            var ok = true;
            for (var i = 0; i < values.length; i++) {
                values[i].v.style.fontSize = sizes[k][0] + 'px'; values[i].u.style.fontSize = sizes[k][1] + 'px';
                if (values[i].v.offsetWidth > cell || values[i].u.offsetWidth > cell) { ok = false; }
            }
            if (ok) { break; }
        }
    };
    // The lines draw once, when the screen becomes visible. Later updates are drawn at once.
    FuelScreen.prototype.start = function () {
        var self = this, tries = 0;
        this.timer = global.setInterval(function () {
            tries += 1;
            if ((!self.root.offsetWidth && tries < 100) || (waiting && tries < 30)) { return; }
            global.clearInterval(self.timer);
            self.timer = null;
            var t0 = new Date().getTime();
            (function frame() {
                var t = new Date().getTime() - t0;
                if (self.stopped) { return; }
                self.paint(t);
                if (t < 1500) { self.timer = later(frame, 35); } else { self.shown = true; self.timer = null; self.paint(1); }
            })();
        }, 50);
    };
    FuelScreen.prototype.controller = function (id) { return this.buttons ? this.buttons.controller(id) : 'ignored'; };
    FuelScreen.prototype.stop = function () {
        this.stopped = true;
        global.clearInterval(this.timer);
        global.clearTimeout(this.timer);
        global.clearTimeout(this.pending);
        this.timer = this.pending = null;
        if (this.monitor) { this.monitor.stop(); }
        if (this.buttons) { this.buttons.stop(); }
        headerOff(this);
    };
    // A fault in this code must leave a usable stock screen.
    FuelScreen.prototype.fail = function (error) {
        report(error);
        this.stop();
        remove(this.root);
        this.ctrl.divElt.style.display = '';
        this.ctrl._screen = null;
        closed(this);
    };

    // ===================================================================================================
    // Control screen (i-stop / i-ELOOP)
    // ===================================================================================================
    var STYLED = { iEloopiStop: true, iStopOnly: true, iEloopOnly: true, NONE: true };
    function ControlScreen(ctrl) {
        this.ctrl = ctrl;
        this.app = framework.getAppInstance('ecoenergy');
        this.side = driverSide();
        this.istop = ctrl.properties.ctrlStyle !== 'iEloopOnly' && ctrl.properties.ctrlStyle !== 'NONE';
        this.ieloop = ctrl.properties.ctrlStyle !== 'iStopOnly' && ctrl.properties.ctrlStyle !== 'NONE';
    }
    ControlScreen.prototype.open = function () {
        var c = this.ctrl, self = this;
        if (this.app) { this.app._isUmpPanelOpen = false; }
        headerOn(false, this, null, this.side === 'right');
        this.div = c.controlDiv;
        // fixed: measuring would catch the screen in the middle of its slide-in transition
        this.top = LAYOUT.top;
        this.layer = el(this.div, 'FuelControl', '');
        this.buttons = new Buttons(this.div, 'control', this.side, this.top, this.app, '_umpButtonConfigEcoStatus');
        this.buttons.recolour = function () { self.recolour(); };
        // the stock [ ^ ] button, the bottom banner and the stock average give way to the new elements
        this.hidden = [];
        hide(c.switchViewButtonCtrl && c.switchViewButtonCtrl.divElt, this.hidden);
        this.hideStock();
        var banner = this.div.querySelector('.EcoStatusCtrl_iStop_Container');
        if (banner) { banner.style.backgroundImage = 'none'; banner.style.backgroundColor = 'transparent'; }
        swipe(this.div, this.buttons);
        tyreTap(this);
        this.loadUntil = new Date().getTime() + TYRE_REFRESH_MS;
        this.shift();
        this.update();
        this.retry = later(function () { self.retry = null; try { self.shift(); self.update(); } catch (e) { self.fail(e); } }, 600);
        // engine values while the screen is open; a changed answer redraws. bt-obd's values (tyres, oils) only every
        // OBD_REFRESH (the first request at once), and on every request while a double tap waits for a new reading
        this.obdAt = null;
        this.asked = null;                              // the last request: {at, open: not answered yet}
        var poll = function () {
            var now = new Date().getTime(), last = self.asked;
            // before anything else: the answer may never come (on opening: the values of a screen closed long ago)
            if (dropOld(now)) { try { self.update(); } catch (x) { self.fail(x); return; } }
            // a slow answer: no second request (the service is shared), but a lost one must not stop them for ever
            if (last && last.open && now >= last.at && now - last.at < ENGINE_WAIT) { return; }
            var mine = self.asked = { at: now, open: true };
            var obd = !!self.refreshing || self.obdAt === null || now - self.obdAt >= OBD_REFRESH || now < self.obdAt;
            if (obd) { self.obdAt = now; }
            ask('engine', { want: wantedFast(obd) }, function (error, result) {
                mine.open = false;
                if (error || self.stopped || self.asked !== mine) { return; }   // given up on: its values are old
                var e = result && result.engine, before = JSON.stringify(engine);
                var any = false, k, kept;
                if (e && typeof e === 'object') { for (k in e) { if (e.hasOwnProperty(k) && reading(e[k])) { any = true; } } }
                // an answer without bt-obd's values (not asked for) keeps the last ones from the car's last answer
                if (any && !obd) {
                    kept = {};
                    for (k in e) { if (e.hasOwnProperty(k) && !OBD_KEYS[k]) { kept[k] = e[k]; } }
                    for (k in engine || {}) { if (engine.hasOwnProperty(k) && OBD_KEYS[k]) { kept[k] = engine[k]; } }
                    e = kept;
                }
                if (any) { engineGot = new Date().getTime(); }
                if (any && obd) { obdGot = engineGot; }
                // an answer without values keeps the last values until dropOld() (a missed read must not move the car);
                // with none so far the car gives none: no gauges
                if (any) { engine = e; } else if (!engine) { engine = null; }
                if (JSON.stringify(engine) !== before || self.oilDrawn !== oilKey() || (self.loading && now >= self.loadUntil)) { try { self.update(); } catch (x) { self.fail(x); } }
                if (self.refreshing && !self.stopped) { self.dim(); }
            });
        };
        this.poll = global.setInterval(poll, ENGINE_REFRESH);
        poll();
    };
    // The car moves to the middle of the free area (the button column's ink edge .. the other screen edge);
    // place() moves it further out when the engine gauges need the room.
    ControlScreen.prototype.shift = function () {
        var car = this.div.querySelector('[class*=CarTopLayer]') || this.div.querySelector('[class*=CarBottomLayer]');
        dropLeftover();                                 // a closed screen's car place gives way (in the same step: no jump)
        if (!car || !car.offsetWidth) { return; }
        if (!this.style) { this.style = document.createElement('style'); document.getElementsByTagName('head')[0].appendChild(this.style); }
        this.style.textContent = '';
        // relative to the control: the screen may still be sliding in
        // (the widescreen preview scales the whole page, rects included: back to the page's own px)
        var r = rect(car), d = rect(this.div), zoom = wide() && d.width && this.div.offsetWidth ? d.width / this.div.offsetWidth : 1;
        var centre = (r.left - d.left + r.width / 2) / zoom;
        var free = this.side === 'right' ? (0 + LAYOUT.width - LAYOUT.inkEdge) / 2 : (LAYOUT.inkEdge + LAYOUT.width) / 2;
        this.dx = Math.round(free - centre);
        // measured again at the same place (600 ms after opening): the distance place() found stays, as update() draws
        // nothing new then (2.0.5 put the car back to the left here)
        var before = this.baseX;
        this.baseX = centre + this.dx;
        this.moveCar(this.baseX === before ? this.out || 0 : 0);
    };
    ControlScreen.prototype.moveCar = function (d) {
        this.out = d;
        this.carX = this.baseX + (this.side === 'right' ? -d : d);
        // the stock road picture (the control's background, 800 px wide) moves with the car: the car stays in the middle
        // of its lanes
        var m = Math.round(this.dx + this.carX - this.baseX);
        if (this.style) { this.style.textContent = '.EcoStatusCtrl_iEloop_Container > div { margin-left: ' + m + 'px; } div.EcoStatusCtrl, div.EcoStatusCtrl_iEloop_Container { background-position: ' + m + 'px 0px !important; background-repeat: no-repeat !important; }'; }
        this.fadeEdge(m);
    };
    // The moved road picture leaves a strip on the button side: plain dark, fading into the picture over FADE px (a
    // canvas: the CMU's Opera may lack CSS gradients). Redrawn in place, one canvas per screen.
    var FADE = 40;
    ControlScreen.prototype.fadeEdge = function (m) {
        var w = Math.abs(m) + FADE, h = LAYOUT.height - LAYOUT.top;
        if (!m || !this.div) { if (this.fade) { this.fade.style.display = 'none'; } return; }
        if (!this.fade) {
            this.fade = canvas(LAYOUT.width, h, 'FuelFade');
            this.div.appendChild(this.fade);
        }
        var f = this.fade, x = f.getContext('2d'), left = m > 0;
        f.style.display = '';
        x.clearRect(0, 0, f.width, f.height);
        var g = x.createLinearGradient(left ? Math.abs(m) : LAYOUT.width - Math.abs(m), 0, left ? w : LAYOUT.width - w, 0);
        g.addColorStop(0, THEME.dark); g.addColorStop(1, 'rgba(4,7,7,0)');
        x.fillStyle = THEME.dark; x.fillRect(left ? 0 : LAYOUT.width - Math.abs(m), 0, Math.abs(m), h);
        x.fillStyle = g; x.fillRect(left ? Math.abs(m) : LAYOUT.width - w, 0, FADE, h);
    };
    ControlScreen.prototype.outer = function (x) { return this.side === 'right' ? x : LAYOUT.width - x; };
    // list (optional): remembers each element's own visibility once, so a fault can give it back
    function hide(e, list) {
        if (!e) { return; }
        if (list && !e._fuelHidden) { list.push({ e: e, v: e.style.visibility || '' }); e._fuelHidden = true; }
        e.style.visibility = 'hidden';
    }
    function hideAll(root, prefixes, list) {
        var all = root.getElementsByTagName('*'), i, j;
        for (i = 0; i < all.length; i++) {
            for (j = 0; j < prefixes.length; j++) { if (String(all[i].className).indexOf(prefixes[j]) === 0) { hide(all[i], list); } }
        }
    }
    // Stock elements the new screen replaces or leaves out: the stock average and i-ELOOP title in
    // every layout (the cylinder deactivation layout uses its own class names) and the i-stop
    // time and error boxes at the bottom. The stock control switches these by class name.
    var STOCK_HIDDEN = ['EcoStatusCtrl_SwitchView', 'EcoStatusCtrl_FuelEfficiency', 'EcoStatusCtrl_iEloopOnly_FuelEfficiency', 'EcoStatusCtrl_iEloop_Title',
        'EcoStatusCtrl_WithCylinder_Title', 'EcoStatusCtrl_WithCylinder_SinceReset', 'EcoStatusCtrl_WithCylinder_Value',
        'EcoStatusCtrl_WithCylinder_B_iEloop_Title', 'EcoStatusCtrl_WithCylinder_onlyIEL_iEloop_Title',
        // the i-stop title and its state ("i-stop: Ready" etc.) are left out in every mode
        'EcoStatusCtrl_iStop_Title', 'EcoStatusCtrl_iStop_Status_Text'];
    var STOCK_ISTOP = ['iStopTimeFrame', 'iStopTimeLeftBg', 'iStopTimeRightBg', 'iStopTimeTitle', 'iStopTimeValue', 'iStopTimeTotalTitle', 'iStopTimeTotalValue',
        'iStopErrorText', 'iStopErrorLine1', 'iStopErrorLine2'];
    ControlScreen.prototype.hideStock = function () {
        this.hidden = this.hidden || [];
        hideAll(this.div, STOCK_HIDDEN, this.hidden);
        for (var i = 0; i < STOCK_ISTOP.length; i++) { hide(this.ctrl[STOCK_ISTOP[i]], this.hidden); }
    };
    // Redraw the own elements from the stock control's state.
    // Order: the engine gauges, then the car moves out until the gauges and the tyre values (or their reserved place) have
    // room, then the bottom row, whose titles keep clear of the gauges.
    // The stock control calls for a redraw every few seconds. On the CMU a newly inserted canvas shows empty for
    // a frame, so the canvases (pictures, gauge rings) stay in place when their content and place are the same;
    // the other own elements are made anew.
    // The stock control sends i-ELOOP data several times a second; a rebuild takes ~100 ms on the CMU and stalls the
    // stock flow animation. Everything the own elements are made of goes into one key: the same key, no rebuild.
    ControlScreen.prototype.inputs = function () {
        var c = this.ctrl, keys = ['Engine', 'Battery', 'AC'], icons = [], i;
        for (i = 0; i < keys.length; i++) {
            var e = c['iStopStatus' + keys[i]];
            icons.push(e ? String(e.className) + (e.offsetWidth ? '' : '!') : '-');
        }
        return JSON.stringify([c._iStopMode, icons, c.properties.CylinderStatus, c.properties.text2Id,
            engineShape(), oilKey(), this.tyreValues(), this.baseX, this.side, language()]);
    };
    // The engine values in the key: only which gauges have a value and the battery text; a new gauge value alone
    // (the pedal changes twice a second) moves its ring without a rebuild (gaugeValues()).
    function engineShape() {
        if (!engine) { return engine === undefined ? 'waiting' : null; }
        var out = [], i, places = gaugePlaces();
        for (i = 0; i < places.length; i++) { out.push(places[i] ? places[i].key + ':' + reading(engine[places[i].key]) : 'off'); }
        out.push(reading(engine.battery) ? Math.round(engine.battery) : null);
        return out;
    }
    ControlScreen.prototype.gaugeValues = function () {
        var i, a, v, places = gaugePlaces();
        if (!this.anim || !engine) { return; }
        for (i = 0; i < places.length; i++) {
            if (!places[i]) { continue; }
            a = this.anim[i]; v = engine[places[i].key];
            if (a && a.canvas) { this.gaugeTo(i, a.canvas, a.number, reading(v) ? v : null, places[i]); }
        }
    };
    ControlScreen.prototype.update = function () {
        var now = this.inputs();
        if (now === this.drawn) { this.hideStock(); this.gaugeValues(); return; }
        this.drawn = now;
        var keep = this.kept || {}, k;
        reuse = { old: keep, now: {}, used: [] };
        try {
            for (var i = this.layer.childNodes.length - 1; i >= 0; i--) {
                var e = this.layer.childNodes[i];
                if (e.nodeName !== 'CANVAS' || !e._key || keep[e._key] !== e) { this.layer.removeChild(e); }
            }
            this.hideStock();
            if (this.baseX === undefined) { this.baseX = this.carX = LAYOUT.width / 2; this.out = 0; }
            this.titles = [];
            var gauges = this.gauges();
            // the car always stands where it leaves room for tyre values, also without them
            this.place(gauges, this.tyreRoom());
            // the i-stop items; without i-stop the stock "i-ELOOP" label and/or the cylinder item in the bottom outer corner
            if (this.istop) { this.icons(gauges); } else { this.bottomRow(); }
            this.oilLevel(gauges);
            this.tyreDivs = this.tyres(this.tyreValues());
            this.dim();
        } finally {
            for (k in reuse.old) { if (reuse.old.hasOwnProperty(k)) { remove(reuse.old[k]); } }
            this.kept = reuse.now;
            reuse = null;
        }
    };
    // A canvas for the layer: the one from the last update with the same key (left in place, already drawn),
    // else a new one appended. Returns null for a kept canvas.
    var reuse = null;
    function ownCanvas(layer, key, left, top, w, h, cls) {
        var c = reuse && reuse.old[key];
        if (c) {
            delete reuse.old[key]; reuse.now[key] = c; reuse.used.push(c);
            return null;
        }
        c = canvas(w, h, cls);
        c.style.cssText = 'left:' + left + 'px;top:' + top + 'px;';
        c._key = key;
        if (reuse) { reuse.now[key] = c; }
        layer.appendChild(c);
        return c;
    }
    // Layer box of an own element: its left from the style (offsetLeft can lag behind the slide-in), width measured.
    function box(e) {
        var l = parseFloat(e.style.left);
        l = isFinite(l) ? l : e.offsetLeft || 0;
        return { l: l, r: l + (e.offsetWidth || 0) };
    }
    // The car and the tyre values move out (away from the button column) by the least distance that leaves
    // gauge.gap between the gauges and both the tyre values and the car's ink. The far tyre values stay on the
    // screen. The distance only grows while the screen is open, so the car does not jump as numbers change.
    ControlScreen.prototype.place = function (gauges, tyres) {
        var G = LAYOUT.control.gauge, right = this.side === 'right', need = 0, i, b, far = null;
        if (gauges) {
            var reach = right ? LAYOUT.width - gauges.l : gauges.r;          // gauges' ink, counted from the button side
            var near = (right ? LAYOUT.width - this.baseX : this.baseX) - LAYOUT.control.carHalf * across();
            need = Math.max(need, reach + G.gap - near);
            for (i = 0; i < tyres.length; i++) {
                b = tyres[i];
                var inner = (b.edge < 0) !== right;                             // on the gauges' side of the car
                var from = right ? LAYOUT.width - b.r : b.l, to = right ? LAYOUT.width - b.l : b.r;
                if (inner) { need = Math.max(need, reach + G.gap - from); } else { far = far === null ? to : Math.max(far, to); }
            }
        }
        if (far !== null) { need = Math.min(need, LAYOUT.width - LAYOUT.control.corner - far); }
        var d = Math.max(this.out || 0, Math.ceil(need), 0);
        this.moveCar(d);
        for (i = 0; i < tyres.length; i++) { tyres[i].div.style.left = Math.round(tyres[i].l + (right ? -d : d)) + 'px'; }
    };
    // The bottom row in the outer corner (where the stock average was): its centre so that its outer ink, half widths
    // from the centre, ends LAYOUT.control.corner from the outer edge (right with the buttons on the left).
    ControlScreen.prototype.rowAt = function (halfLeft, halfRight) {
        var C = LAYOUT.control.corner;
        return Math.round(this.side === 'right' ? C + halfLeft : LAYOUT.width - C - halfRight);
    };
    // Engine gauges: up to three places, six in two columns with the Widescreen tweak, each shows what the settings choose (gauge_1..6) from the car's data store,
    // a ring in the stock i-ELOOP blue (its share of the range), the value inside and the name under it; none without data.
    // step: the shown number is rounded to it (the engine speed would flicker in single rpm).
    // below: the unit goes on its own line under the number (a four-digit number and the unit do not fit in one line);
    // value: a smaller number font, so that four digits stay clear of the ring.
    var GAUGE_KINDS = {
        coolant: { key: 'coolant', text: 'coolant', fallback: 'Coolant', unit: '°C', min: 0, max: 130 },
        pedal: { key: 'pedal', text: 'accel_pedal', fallback: 'Accelerator', unit: '%', min: 0, max: 100 },
        intake: { key: 'intake', text: 'intake_air', fallback: 'Intake air', unit: '°C', min: 0, max: 50 },
        rpm: { key: 'rpm', text: 'rpm', fallback: 'Engine speed', unit: 'rpm', min: 0, max: 8000, step: 10, below: true, value: 24 },
        // from the Bluetooth OBD tweak (bt-obd), while it reads the car
        oil: { key: 'oil', text: 'engine_oil', fallback: 'Engine oil', unit: '°C', min: 0, max: 150 },
        atf: { key: 'atf', text: 'trans_oil', fallback: 'Transmission oil', unit: '°C', min: 0, max: 150 }
    };
    var GAUGE_KEYS = ['gauge_1', 'gauge_2', 'gauge_3', 'gauge_4', 'gauge_5', 'gauge_6'], GAUGE_ROWS = 3;
    // the places this display has: the second column (4-6) only on the widescreen one
    function gaugeKeys() { return wide() ? GAUGE_KEYS : GAUGE_KEYS.slice(0, GAUGE_ROWS); }
    var GAUGE_CHOICES = ['coolant', 'pedal', 'intake', 'rpm', 'oil', 'atf', 'off'];
    // what each of the places shows (null: off); a place keeps its height whatever the others show
    function gaugePlaces() {
        var out = [], keys = gaugeKeys(), i;
        for (i = 0; i < keys.length; i++) { out.push(GAUGE_KINDS[settings[keys[i]]] || null); }
        return out;
    }
    // the gauges to show, in place order (a place set to off is left out)
    function shownGauges() {
        var out = [], places = gaugePlaces(), i;
        for (i = 0; i < places.length; i++) { if (places[i]) { out.push(places[i]); } }
        return out;
    }
    // the fast-changing values (read twice a second) and, with obd, the OBD values a shown gauge needs: only these are read
    function wantedFast(obd) {
        var out = [], list = shownGauges(), i, k;
        for (i = 0; i < list.length; i++) { k = list[i].key; if (k === 'pedal' || k === 'rpm' || k === 'coolant' || k === 'intake' || (obd && (k === 'oil' || k === 'atf'))) { out.push(k); } }
        out.push('battery');                            // under the battery icon, always there
        if (obd && settings.tyre_data === 'obd') { out.push('tyres'); }
        return out;
    }
    function reading(v) { return typeof v === 'number' && isFinite(v); }
    ControlScreen.prototype.gauges = function () {
        var G = LAYOUT.control.gauge, R = LAYOUT.control.iconRow, right = this.side === 'right', i;
        // before the first answer the gauges show dashes, so the car does not move when the values come
        if (engine === null) { return null; }
        var places = gaugePlaces();
        if (!shownGauges().length) { return null; }
        var values = engine || {};
        // across: a fixed column next to the buttons (centre 141 px from the button side, as with the row under the car
        // on the J7136). The bottom row is in the outer corner now: measuring from it would push the gauges into the car.
        // Widescreen: places 1-3 next to the buttons, 4-6 beside them; a column that is all off leaves the other one alone
        // in the usual place
        function used(from) { return !!(places[from] || places[from + 1] || places[from + 2]); }
        var two = used(0) && used(GAUGE_ROWS);
        function centre(i) { var cxIn = two ? G.wide[i < GAUGE_ROWS ? 0 : 1] : G.centre; return right ? LAYOUT.width - cxIn : cxIn; }
        // down: from the header line to the icon labels' bottom, three places in equal gaps (an empty place stays empty)
        var up = G.r + G.line / 2, unitH = up + G.labelTop + G.labelH, n = GAUGE_ROWS;
        var bottom = R.y + R.label + R.labelH, gap = (bottom - LAYOUT.top - n * unitH) / n;
        var size = 2 * (G.r + G.line), out = { l: LAYOUT.width, r: 0 }, labels = [], cx;
        for (i = 0; i < places.length; i++) {
            var g = places[i];
            if (!g) { continue; }
            cx = centre(i);
            out.l = Math.min(out.l, cx - up * across()); out.r = Math.max(out.r, cx + up * across());
            var v = values[g.key], ok = reading(v);
            var cy = Math.round(LAYOUT.top + gap * (i % n + 1) + unitH * (i % n) + up) - this.top;
            var gl = Math.round(cx - size / 2), gt = cy - size / 2, key = 'gauge:' + i + ':' + gl + ',' + gt + ',' + size;
            // the ring stays on its canvas from update to update; gaugeTo() draws it
            var c = ownCanvas(this.layer, key, gl, gt, size, size, 'FuelRing') || reuse.now[key];
            // the number (and the unit beside or under it) in the middle of the ring
            var vs = g.value || G.value, high = g.below ? vs + G.unit : vs;
            var val = el(this.layer, 'FuelGaugeValue' + (g.below ? ' FuelGaugeSmall' : ''), 'left:' + Math.round(cx - 60) + 'px;top:' + (cy + 1 - Math.round(high / 2)) + 'px;');
            var number = span(val, 'FuelGaugeNumber', '');
            span(val, 'FuelGaugeUnit', (g.below ? '' : ' ') + g.unit);
            this.gaugeTo(i, c, number, ok ? v : null, g);
            var lab = el(this.layer, 'FuelGaugeLabel', 'top:' + (cy + G.labelTop) + 'px;', tr(g.text, g.fallback));
            lab._cx = cx; lab._low = i % n === n - 1;
            labels.push(lab);
        }
        // a long name gets a smaller font (the same for all gauges) rather than reaching the button column
        var room = two ? G.room : 2 * (G.centre - LAYOUT.inkEdge - 6);
        fit(labels, room, G.label, two ? 12 : G.labelMin);
        for (i = 0; i < labels.length; i++) {
            var w = labels[i].offsetWidth;
            cx = labels[i]._cx;
            labels[i].style.left = Math.round(cx - w / 2) + 'px';
            // left edge of the gauges on the icon row's line
            if (labels[i]._low) {
                var halfLow = Math.max(w / 2, up * across());
                out.low = Math.min(out.low === undefined ? LAYOUT.width : out.low, cx - halfLow);
                out.lowEnd = Math.max(out.lowEnd || 0, cx + halfLow);
            }
            out.l = Math.min(out.l, cx - w / 2); out.r = Math.max(out.r, cx + w / 2);
        }
        return out;
    };
    // A gauge ring: the track and the coloured share of the range.
    function drawGauge(c, share) {
        var G = LAYOUT.control.gauge, x = c.getContext('2d'), m = c.width / 2, a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
        x.clearRect(0, 0, c.width, c.height);
        x.lineWidth = G.line; x.lineCap = 'round';
        x.strokeStyle = THEME.track; x.beginPath(); x.arc(m, m, G.r, a0, a1, false); x.stroke();
        if (share > 0) { x.strokeStyle = theme() ? accent(1) : THEME.ieloop; x.beginPath(); x.arc(m, m, G.r, a0, a0 + (a1 - a0) * share, false); x.stroke(); }
    }
    function gaugeShare(g, v) { return Math.max(0, Math.min(1, (v - g.min) / (g.max - g.min))); }
    // A new value slides in: the ring and the number run from the shown value to the new one in GAUGE_MS
    // (ease-out, a frame every GAUGE_STEP ms). Not while the screen is out of view: then the new value at once.
    var GAUGE_MS = 300, GAUGE_STEP = 40;
    ControlScreen.prototype.gaugeTo = function (i, c, number, to, g) {
        var self = this, a = (this.anim = this.anim || {})[i];
        if (a && a.to === to && a.canvas === c && a.kind === g.key) { a.number = number; number.firstChild.data = a.text; return; }   // same target: runs on
        // a place that shows another value now starts from its new value, not from the old one
        var from = a && a.kind === g.key ? a.now : null;
        if (a) { global.clearTimeout(a.timer); }
        a = this.anim[i] = { canvas: c, number: number, to: to, now: from, kind: g.key, text: '', timer: null, t0: new Date().getTime() };
        function show(v) {
            a.now = v;
            drawGauge(c, v === null ? 0 : gaugeShare(g, v));
            var t = v === null ? '– –' : String(g.step ? Math.round(v / g.step) * g.step : Math.round(v));
            if (t !== a.text || a.number.firstChild.data !== t) { a.text = t; a.number.firstChild.data = t; }
        }
        if (from === null || to === null || from === to || !this.layer.offsetWidth) { show(to); return; }
        (function step() {
            a.timer = null;
            if (self.stopped) { return; }
            var k = self.layer.offsetWidth ? Math.min(1, (new Date().getTime() - a.t0) / GAUGE_MS) : 1;
            show(k >= 1 ? to : from + (to - from) * (1 - Math.pow(1 - k, 3)));
            if (k < 1) { a.timer = later(step, GAUGE_STEP); }
        })();
    };
    // The rings in the changed theme colour, at the value they show now.
    ControlScreen.prototype.recolour = function () {
        this.oilColour();
        for (var i in this.anim || {}) {
            if (!this.anim.hasOwnProperty(i)) { continue; }
            var a = this.anim[i];
            drawGauge(a.canvas, a.now === null ? 0 : gaugeShare(GAUGE_KINDS[a.kind], a.now));
        }
    };
    // ----- Engine oil level: a dipstick with its MIN and MAX lines. The car sends a step, not a measure: each has a fixed
    // height (share of the stick, MIN at 0.22 and MAX at 0.78 as in the stylesheet). warn: the text for a level outside the
    // lines. Any other name (not ready, measuring, grey, fault) and a car without the signal: no dipstick and no title.
    var OIL_LEVELS = {
        Extreme_Low_Level: { share: 0.08, warn: ['oil_low', 'low'] }, LowLevel: { share: 0.14, warn: ['oil_low', 'low'] },
        Normal_Level_quarter: { share: 0.36 }, Normal_Level_half: { share: 0.5 }, Normal_Level_3Quarters: { share: 0.64 }, Normal_Level_Full: { share: 0.78 },
        Over_High_Level_GE: { share: 0.89, warn: ['oil_high', 'too high'] }, Over_High_Level_DE: { share: 0.89, warn: ['oil_high', 'too high'] },
        Extreme_High_Level: { share: 1, warn: ['oil_high', 'too high'] }
    };
    // The signal goes to the stock oil level app, whose menu entry is hidden: seen on its way (installMessages), and one
    // that came before this module was there is still kept by that app. The car measures for minutes on the move and may
    // send one level in a drive, a long slope can shift it: the dipstick shows the average of the last three levels, kept
    // over the drives, also until the car has measured again. The same level again within OIL_REPEAT_MS is a repeat, not a
    // new measurement (the car needs 300 s for one).
    var OIL_KEPT = 3, OIL_REPEAT_MS = 300000, OIL_STORE = 'mzd-fuel-oil-levels', OIL_WAITS = { NotReady: true, UnderMeasurement: true };
    var oilKept = null;                                // the last levels, oldest first: [[name, time], ...]; null: not read yet
    function oilLast() {
        var list, i;
        if (oilKept) { return oilKept; }
        oilKept = [];
        try { list = JSON.parse(global.localStorage.getItem(OIL_STORE)); } catch (e) { list = null; }
        for (i = 0; list && i < list.length; i++) {
            if (list[i] && OIL_LEVELS.hasOwnProperty(list[i][0])) { oilKept.push([list[i][0], Number(list[i][1]) || 0]); }
        }
        oilKept = oilKept.slice(-OIL_KEPT);
        return oilKept;
    }
    function oilSignal(name) {
        var list = oilLast(), last = list[list.length - 1], now = new Date().getTime();
        oil = name;
        if (!OIL_LEVELS.hasOwnProperty(name) || (last && last[0] === name && Math.abs(now - last[1]) < OIL_REPEAT_MS)) { return; }
        oilKept = list.concat([[name, now]]).slice(-OIL_KEPT);
        try { global.localStorage.setItem(OIL_STORE, JSON.stringify(oilKept)); } catch (ignore) { return; }
    }
    // {share, warn} for the dipstick, or null. The car's own "low" or "too high" counts at once, without the average; an
    // average of levels between the lines and older ones outside stays between the lines.
    function oilNow() {
        var app = oil === undefined && framework.getAppInstance('vsm'), list, level, sum = 0, i;
        if (app && OIL_LEVELS.hasOwnProperty(app._barValue)) { oilSignal(app._barValue); }
        list = oilLast();
        if (!list.length || (oil !== undefined && !OIL_LEVELS.hasOwnProperty(oil) && !OIL_WAITS.hasOwnProperty(oil))) { return null; }
        level = OIL_LEVELS[list[list.length - 1][0]];
        if (level.warn) { return level; }
        for (i = 0; i < list.length; i++) { sum += OIL_LEVELS[list[i][0]].share; }
        return { share: Math.max(0.22, Math.min(0.78, Math.round(sum / list.length * 100) / 100)) };
    }
    function oilKey() { return JSON.stringify(oilNow()); }
    ControlScreen.prototype.oilLevel = function (gauges) {
        var level = oilNow(), right = this.side === 'right', i, t;
        var O = wide() ? LAYOUT.control.oilWide : LAYOUT.control.oil, R = LAYOUT.control.iconRow, x, stick, title, w, f, lo = 0, hi = LAYOUT.width;
        this.oilDrawn = oilKey();
        this.oilFill = null;
        if (!level) { return; }
        x = !right ? O.left : this.istop ? O.right : O.logo;
        // the gauges' bottom row and the titles beside it limit its title
        if (gauges && gauges.low !== undefined) { if (right) { hi = gauges.low; } else { lo = gauges.lowEnd; } }
        for (i = 0; i < this.titles.length; i++) {
            t = box(this.titles[i]);
            if ((t.l + t.r) / 2 < x) { lo = Math.max(lo, t.r); } else { hi = Math.min(hi, t.l); }
        }
        title = el(this.layer, 'FuelOilLabel', 'top:' + (R.y - this.top + R.label) + 'px;', tr('oil_level', 'Oil level'));
        if (level.warn) {
            title.firstChild.data += ': ';
            span(title, 'FuelOilWarn', tr(level.warn[0], level.warn[1]));
        }
        function fits() {
            for (f = O.font; f >= O.fontMin; f--) {
                title.style.fontSize = f + 'px'; w = title.offsetWidth;
                if (w <= hi - lo - 2 * O.words) { return true; }
            }
            return false;
        }
        // no room for both even in the least size: the warning alone, under the yellow dipstick
        if (!fits() && level.warn) { title.firstChild.data = ''; fits(); }
        title.style.left = Math.round(Math.max(lo + O.words, Math.min(x - w / 2, hi - O.words - w))) + 'px';
        // the names of the lines on the gauges' side, away from the car
        stick = el(this.layer, 'FuelOil' + (level.warn ? ' FuelOilOff' : '') + (right ? '' : ' FuelOilLeft'), 'left:' + Math.round(x) + 'px;top:' + (O.top - this.top) + 'px;height:' + O.height + 'px;');
        el(stick, 'FuelOilTube', '');
        this.oilFill = el(stick, 'FuelOilFill' + (level.share > 0.78 ? ' FuelOilOver' : ''), 'height:' + Math.round(level.share * (O.height - 2)) + 'px;');
        this.oilFill._warn = !!level.warn;
        el(stick, 'FuelOilLine FuelOilMax', ''); el(stick, 'FuelOilLine FuelOilMin', '');
        el(stick, 'FuelOilName FuelOilMax', '', 'MAX'); el(stick, 'FuelOilName FuelOilMin', '', 'MIN');
        this.oilColour();
    };
    // a good level in the theme's colour, as the gauge rings; the warning keeps its own (stylesheet)
    ControlScreen.prototype.oilColour = function () {
        if (this.oilFill && !this.oilFill._warn) { this.oilFill.style.backgroundColor = theme() ? accent(1) : ''; }
    };
    // Without the i-stop row: the "i-ELOOP" logo; with cylinder deactivation the logo and the cylinder item side by
    // side (the cylinder item alone on cars without i-ELOOP), in the bottom outer corner.
    ControlScreen.prototype.bottomRow = function () {
        var c = this.ctrl, L = LAYOUT.control, y = L.iconRow.y - this.top, cyl = cylinders(c), lab = null, w = 0;
        var logoW = this.ieloop ? Math.round(159 * across()) : 0, gap = logoW ? 34 : 0, x0;
        if (cyl >= 0) {
            hide(c.CylinderDeactText, this.hidden); hide(c.OutsideCylinderImage, this.hidden); hide(c.InsideCylinderImage, this.hidden);
            lab = el(this.layer, 'FuelItemLabel', 'top:' + (y + LABEL_DY) + 'px;', cylinderTitle(c));
            w = Math.max(lab.offsetWidth, 137 * CYL_SCALE);
        }
        if (!lab) { gap = 0; }                                   // the gap only between the logo and the cylinder item
        x0 = this.rowAt((logoW + gap + w) / 2, (logoW + gap + w) / 2) - (logoW + gap + w) / 2;   // in the outer corner
        if (logoW) { el(this.layer, 'FuelIeloopLogo', 'left:' + Math.round(x0) + 'px;top:' + Math.round(L.ieloopLogo.y - this.top - 13) + 'px;'); }
        if (lab) { cylinderItem(this.layer, lab, x0 + logoW + gap + w / 2, y, cyl); this.titles.push(lab); }
    };
    // Engine, battery and A/C: the stock pictures (the stock glow when it allows i-stop), hidden as stock.
    // With cylinder deactivation it is the fourth item; all on their fixed places (LAYOUT.control.iconRow).
    var LABEL_DY = LAYOUT.control.iconRow.label;
    var STOCK_ICON = { Engine: { img: 'Engine', w: 110, ink: [58, 46] }, Battery: { img: 'Batt', w: 108, ink: [54, 49] }, AC: { img: 'AC', w: 102, ink: [53, 47] } };
    // The titles centred under their pictures, all in one size: the largest at which they keep R.words from each other and
    // from lo and hi. At the least size a title that still does not fit leaves its picture's middle.
    function fitRow(titles, at, lo, hi) {
        var R = LAYOUT.control.iconRow, f = R.font, i, w, l, ok, end;
        do {
            end = lo; ok = true; w = []; l = [];
            for (i = 0; i < titles.length; i++) {
                titles[i].style.fontSize = f + 'px'; w[i] = titles[i].offsetWidth; l[i] = at[i] - w[i] / 2;
                ok = ok && l[i] >= end + R.words; end = l[i] + w[i];
            }
            ok = ok && end + R.words <= hi;
            f -= 1;
        } while (!ok && f >= R.fontMin);
        for (i = titles.length - 1, end = hi; i >= 0; i--) { l[i] = Math.min(l[i], end - R.words - w[i]); end = l[i]; }
        for (i = 0, end = lo; i < titles.length; i++) { l[i] = Math.max(l[i], end + R.words); end = l[i] + w[i]; titles[i].style.left = Math.round(l[i]) + 'px'; }
    }
    ControlScreen.prototype.icons = function (gauges) {
        var c = this.ctrl, R = LAYOUT.control.iconRow, y = R.y - this.top, keys = ['Engine', 'Battery', 'AC'], i, S = R.scale;
        // the battery title carries the 12 V charge when the car gives it: "Battery: 81 %"
        var soc = engine && reading(engine.battery) ? engine.battery : null;
        var label = [tr('engine', 'Engine'), tr('battery', 'Battery') + (soc === null ? '' : ': ' + Math.round(soc) + ' %'), 'A/C'];
        var mode = c._iStopMode === undefined ? 'Status' : c._iStopMode;
        var cyl = cylinders(c), sx = across(), at = (wide() ? LAYOUT.control.iconRowWide : R)[this.side === 'right' ? 'right' : 'left'];
        if (cyl >= 0) {
            hide(c.CylinderDeactText, this.hidden); hide(c.OutsideCylinderImage, this.hidden); hide(c.InsideCylinderImage, this.hidden);
            label.push(cylinderTitle(c));
            cylinderPicture(this.layer, at[3], y, cyl);
        }
        for (i = 0; i < label.length; i++) { this.titles.push(el(this.layer, 'FuelItemLabel', 'top:' + (y + LABEL_DY) + 'px;', label[i])); }
        // buttons on the right: the gauges are beside the last item, without them the button column
        fitRow(this.titles, at, R.edge - R.words, this.side !== 'right' ? LAYOUT.width + R.words - R.edge : gauges && gauges.low !== undefined ? gauges.low : LAYOUT.width - LAYOUT.column);
        for (i = 0; i < 3; i++) {
            var stockEl = c['iStopStatus' + keys[i]], cls = stockEl ? String(stockEl.className) : '';
            hide(stockEl, this.hidden);
            // the stock time and error modes hide the icons: keep the last state from the status mode
            this.last = this.last || {};
            if (mode === 'Status') { this.last[keys[i]] = stockEl && cls && !/Hidden/.test(cls) && stockEl.offsetWidth ? cls : ''; }
            cls = this.last[keys[i]];
            // no state (the stock hides the icon, e.g. after reopening with the engine off): the plain picture, faint,
            // so the row and the layout around it stay as they are; the titles are always white (readable at night brightness)
            var good = /_Glow/.test(cls || ''), k = STOCK_ICON[keys[i]];
            // the picture's ink centre 14 px above the title line (its glow ends just above the title)
            var pic = stockPicture(this.layer, ECO_IMG + k.img + (good ? '_Glow' : '') + '.png', Math.round(at[i] - k.ink[0] * S * sx), Math.round(y - 14 - k.ink[1] * S),
                Math.round(k.w * S * sx), Math.round(88 * S), cls ? '' : 'unknown');
            if (pic && !cls) { pic.style.opacity = UNKNOWN_OPACITY; }
        }
    };
    // A stock i-stop picture on a canvas. The stock glow pictures are cut at their top and bottom edge
    // (the stock banner covered that): the top and bottom 10 of 88 rows fade out instead of ending sharply.
    var pictures = {}, UNKNOWN_OPACITY = 0.5;
    // Returns the new canvas, null for a kept one; variant is part of the key (a kept canvas keeps its own style).
    function stockPicture(layer, src, left, top, w, h, variant) {
        var c = ownCanvas(layer, 'picture:' + src + ':' + left + ',' + top + ',' + w + 'x' + h + (variant ? ':' + variant : ''), left, top, w, h, 'FuelPicture');
        if (!c) { return null; }
        var img = pictures[src];
        if (!img) { img = pictures[src] = new Image(); img.src = src; }
        function draw() {
            var g = c.getContext('2d'), f;
            g.clearRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
            if (!/_Glow/.test(src)) { return; }
            f = g.createLinearGradient(0, 0, 0, h);
            f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(10 / 88, 'rgba(0,0,0,1)'); f.addColorStop(78 / 88, 'rgba(0,0,0,1)'); f.addColorStop(1, 'rgba(0,0,0,0)');
            g.globalCompositeOperation = 'destination-in'; g.fillStyle = f; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
        }
        if (img.complete && img.width) { draw(); } else { img.addEventListener('load', function () { if (c.parentNode) { draw(); } }, false); }
        return c;
    }
    // The cylinder item: the stock picture at 0.44x centred over its title (title top y + 11, centre cx).
    var CYL_SCALE = 0.44;
    function cylinderItem(layer, lab, cx, y, cyl) {
        lab.style.left = Math.round(cx - lab.offsetWidth / 2) + 'px';
        cylinderPicture(layer, cx, y, cyl);
    }
    function cylinderPicture(layer, cx, y, cyl) {
        var CS = CYL_SCALE, sx = across();
        // the picture's ink ends at y 110 of 139: 2 px above the stock title line (y + 11), as the i-stop pictures
        el(layer, 'FuelCylinder FuelCylinder' + cyl, 'left:' + Math.round(cx - 92.5 * CS * sx) + 'px;top:' + Math.round(y + 11 - 2 - 110 * CS) + 'px;');
    }
    // Active cylinders out of 4 from the stock state (Cylinder_Act_4_4 / _2i_4 / _0_4), -1 without the feature.
    function cylinders(c) {
        var st = String(c.properties.CylinderStatus || '');
        return /_4_4$/.test(st) ? 4 : /_2i?_4$/.test(st) ? 2 : /_0_4$/.test(st) ? 0 : -1;
    }
    // The stock "Cylinder Deactivation" is English in every dictionary: Hungarian of our own, else the stock text.
    function cylinderTitle(c) {
        if (language() === 'hu_HU') { return 'Hengerlekapcsol\u00e1s'; }
        var t = '';
        try { t = c._translateString(c.properties.text2Id || 'CylinderDeactivation'); } catch (e) { t = ''; }
        t = String(t || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        return t && t !== 'CylinderDeactivation' ? t : 'Cylinder Deactivation';
    }
    // The room of usual tyre values at the car's first place, measured once with sample values (not shown).
    ControlScreen.prototype.tyreRoom = function () {
        if (this.room && this.room.baseX === this.baseX) { return this.room; }
        var w = { bar: 2.3, temp: 20 }, room, i, ok = true;
        this.carX = this.baseX;
        room = this.tyres({ FL: w, FR: w, RL: w, RR: w });
        for (i = 0; i < room.length; i++) { ok = ok && room[i].r > room[i].l; remove(room[i].div); }
        room.baseX = this.baseX;
        if (ok) { this.room = room; }                  // no width yet (not laid out): measure again next time
        return room;
    };
    // The tyre values to draw. Before bt-obd's first reading since the start: places without a value, with the loading
    // ring (dim()), for at most TYRE_REFRESH_MS after the screen opened.
    ControlScreen.prototype.tyreValues = function () {
        var data = tyreData(), none = { bar: null, temp: null };
        this.loading = !data && settings.tyre_data === 'obd' && obdAge() === null && !!obdModule() && new Date().getTime() < this.loadUntil;
        return this.loading ? { FL: none, FR: none, RL: none, RR: none } : data;
    };
    // Tyre pressure and temperature at the axles. Without a data source nothing is drawn.
    ControlScreen.prototype.tyres = function (data) {
        var T = LAYOUT.control.tyres, k, out = [];
        if (!data) { return out; }
        // front view: the left half of the picture shows the car's RIGHT wheels
        var spots = { RR: { y: T.rearY, edge: T.RR }, RL: { y: T.rearY, edge: T.RL }, FR: { y: T.frontY, edge: T.FR }, FL: { y: T.frontY, edge: T.FL } };
        for (k in spots) {
            if (!spots.hasOwnProperty(k) || !data[k]) { continue; }
            var w = data[k], s = spots[k], d = el(this.layer, 'FuelTyre', 'top:' + (s.y - this.top - 32) + 'px;');
            var p = el(d, 'FuelTyrePressure' + (w.warn ? ' FuelTyreWarn' : ''), '', w.bar === null ? '– –' : w.bar.toFixed(1));
            span(p, 'FuelTyreUnit', ' bar');
            if (w.temp !== undefined) { el(d, 'FuelTyreTemp', '', w.temp === null ? '– – °C' : w.temp + ' °C'); }
            var x = this.carX + s.edge * across(), l = Math.round(s.edge < 0 ? x - d.offsetWidth : x);
            d.style.left = l + 'px';
            out.push({ edge: s.edge, l: l, r: l + d.offsetWidth, div: d });
        }
        return out;
    };
    // Double tap on the tyre values: bt-obd is asked for an early reading; a turning ring stands in their place until it comes (a
    // smaller obd_age) or TYRE_REFRESH_MS. A hit by coordinates on the control, like the swipe: the layer takes no
    // pointer events (and pointer-events on the old Opera of the CMU are not certain).
    var TYRE_REFRESH_MS = 15000, TAP_MS = 400, TAP_SLOP = 20, TAP_PAD = 30;
    function tyreTap(screen) {
        var x0 = null, y0 = null, last = 0;
        screen.div.addEventListener('mousedown', function (e) { x0 = e.clientX; y0 = e.clientY; }, false);
        screen.div.addEventListener('mouseup', function (e) {
            if (x0 === null) { return; }
            var tap = Math.abs(e.clientX - x0) < TAP_SLOP && Math.abs(e.clientY - y0) < TAP_SLOP && screen.onTyre(e.clientX, e.clientY);
            x0 = null;
            if (!tap) { last = 0; return; }
            var now = new Date().getTime();
            if (now - last <= TAP_MS) { last = 0; try { screen.refresh(); } catch (error) { screen.fail(error); } } else { last = now; }
        }, false);
    }
    ControlScreen.prototype.onTyre = function (x, y) {
        var list = this.tyreDivs || [];
        for (var i = 0; i < list.length; i++) {
            var r = rect(list[i].div);
            if (x >= r.left - TAP_PAD && x <= r.left + r.width + TAP_PAD && y >= r.top - TAP_PAD && y <= r.top + r.height + TAP_PAD) { return true; }
        }
        return false;
    };
    ControlScreen.prototype.refresh = function () {
        var self = this;
        if (this.refreshing || settings.tyre_data !== 'obd') { return; }
        ask('refresh', {}, function (error, result) {
            if (error || self.stopped || !result || !result.asked) { return; }
            self.refreshing = { age: obdAge(), until: new Date().getTime() + TYRE_REFRESH_MS };
            try { self.dim(); } catch (x) { self.fail(x); }
        });
    };
    // the age of bt-obd's last reading now (its obd_age came with an answer up to OBD_REFRESH ago)
    function obdAge() { return engine && reading(engine.obd_age) ? engine.obd_age + Math.max(0, new Date().getTime() - obdGot) / 1000 : null; }
    // Values too old to show leave engine: the car's own after ENGINE_MAX_AGE, bt-obd's after OBD_MAX_AGE (or at once when
    // the clock was set back). engine stays an object: null would take the gauges away and move the car. True when a value went.
    function dropOld(now) {
        if (!engine) { return false; }
        var car = now < engineGot || now - engineGot > ENGINE_MAX_AGE;
        var obd = now < obdGot || now - obdGot + (reading(engine.obd_age) ? engine.obd_age * 1000 : 0) > OBD_MAX_AGE;
        var kept = {}, any = false, k;
        for (k in engine) { if (engine.hasOwnProperty(k)) { if (OBD_KEYS[k] ? obd : car) { any = true; } else { kept[k] = engine[k]; } } }
        if (any) { engine = kept; }
        return any;
    }
    ControlScreen.prototype.dim = function () {
        var r = this.refreshing, age = obdAge(), i, list = this.tyreDivs || [];
        if (r && (new Date().getTime() > r.until || (age !== null && (r.age === null || age < r.age)))) { r = this.refreshing = null; }
        var busy = !!r || this.loading;
        for (i = 0; i < list.length; i++) {
            list[i].div.className = 'FuelEl FuelTyre' + (busy ? ' FuelTyreBusy' : '');
            // the outer element is made narrower on the widescreen display, the inner one turns
            if (busy && !list[i].ring) { list[i].ring = el(list[i].div, 'FuelTyreSpin', ''); el(list[i].ring, 'FuelTyreRing', ''); }
            if (!busy && list[i].ring) { remove(list[i].ring); list[i].ring = null; }
        }
    };
    ControlScreen.prototype.controller = function (id) { return this.buttons.controller(id); };
    ControlScreen.prototype.stop = function () {
        this.stopped = true;
        global.clearInterval(this.poll);
        global.clearTimeout(this.retry);
        global.clearTimeout(this.pending);              // a stock setter's redraw must not run after closing
        this.pending = null;
        if (this.buttons) { this.buttons.stop(); }
        for (var k in this.anim || {}) { if (this.anim.hasOwnProperty(k)) { global.clearTimeout(this.anim[k].timer); } }
        // The stock Reset dialog opens over this screen, which stays in view under it after closing: the car keeps
        // its place until the next control screen draws its own (else it jumps to the stock place and back)
        if (this.style && this.div && this.div.offsetWidth) { leftover.push(this.style); if (this.fade) { leftover.push(this.fade); } } else { remove(this.style); remove(this.fade); }
        this.fade = null;
        // under the dialog (its template is at z-index 11): the tyre values and buttons must not show through it
        if (this.layer) { this.layer.style.zIndex = '10'; }
        if (this.buttons && this.buttons.root) { this.buttons.root.style.zIndex = '10'; }
        this.style = null;
        headerOff(this);
    };
    var leftover = [];                                  // car places of closed control screens still in view
    function dropLeftover() { while (leftover.length) { remove(leftover.pop()); } }
    ControlScreen.prototype.fail = function (error) {
        report(error);
        this.stop();
        dropLeftover();
        remove(this.layer);
        if (this.buttons) { remove(this.buttons.root); }
        // the stock elements this screen hid come back, so the stock screen is whole again
        var list = this.hidden || [];
        for (var i = 0; i < list.length; i++) { list[i].e.style.visibility = list[i].v; list[i].e._fuelHidden = false; }
        this.hidden = [];
        var banner = this.div && this.div.querySelector('.EcoStatusCtrl_iStop_Container');
        if (banner) { banner.style.backgroundImage = ''; banner.style.backgroundColor = ''; }
        this.ctrl._screen = null;
    };
    // Tyre values from the Bluetooth OBD tweak: its sensors 1-4 (p1..p4 bar, t1..t4 °C) on the wheels as tyre_map says
    // (FL FR RL RR); "demo" shows sample values. Orange (warn): more than TYRE_WARN bar off the target, below or above.
    // No pressure at all: nothing drawn; a wheel without one: dashes; no temperature at all: pressure only.
    var WHEELS = ['FL', 'FR', 'RL', 'RR'];
    var TYRE_WARN = 0.3;
    function tyreWarn(bar) { return Math.round(Math.abs(bar - settings.tyre_target / 10) * 100) > Math.round(TYRE_WARN * 100); }
    function tyreData() {
        var out = {}, raw = {}, i, any = false, temps = false;
        if (settings.tyre_data === 'demo') { raw = { p1: 1.8, t1: 9, p2: 2.2, t2: 9, p3: 2.3, t3: 10, p4: 2.3, t4: 10 }; }
        else if (settings.tyre_data === 'obd' && engine) { raw = engine; }
        else { return null; }
        for (i = 0; i < WHEELS.length; i++) {
            var n = settings.tyre_map.charAt(i), p = raw['p' + n], t = raw['t' + n];
            any = any || reading(p); temps = temps || reading(t);
            out[WHEELS[i]] = { bar: reading(p) ? p : null, temp: reading(t) ? Math.round(t) : null, warn: reading(p) && tyreWarn(p) };
        }
        if (!any) { return null; }
        if (!temps) { for (i = 0; i < WHEELS.length; i++) { delete out[WHEELS[i]].temp; } }
        return out;
    }
    function tyreMapOk(v) { return typeof v === 'string' && v.length === 4 && v.indexOf('1') >= 0 && v.indexOf('2') >= 0 && v.indexOf('3') >= 0 && v.indexOf('4') >= 0; }

    // ===================================================================================================
    // Effectiveness screen (i-stop effectiveness and trees): the stock content stays; the four buttons on the
    // driver's side replace the stock [ ^ ] button and its pop-up menu, the thin silver lines (header and the
    // panel's own background picture) are left out. The ending screen (ignition off) stays stock.
    // ===================================================================================================
    function EffectScreen(ctrl) {
        this.ctrl = ctrl;
        this.app = framework.getAppInstance('ecoenergy');
        this.side = driverSide();
    }
    EffectScreen.prototype.open = function () {
        var c = this.ctrl;
        if (this.app) { this.app._isUmpPanelOpen = false; }
        headerOn(false, this, null, this.side === 'right');
        // a plain translucent ground instead of the stock picture with its silver edge and divider lines
        if (c.controlDiv) { c.controlDiv.className += ' FuelEffect'; }
        // buttons on the right: the stock texts reach the button column there, so the content moves away from it
        if (c.controlDiv && this.side === 'right') { c.controlDiv.className += ' FuelEffectRight'; }
        hide(c._switchViewButtonCtrl && c._switchViewButtonCtrl.divElt);
        this.buttons = new Buttons(c.divElt, 'control', this.side, LAYOUT.top, this.app, '_umpButtonConfigEcoEffect');
        swipe(c.divElt, this.buttons);
    };
    EffectScreen.prototype.controller = function (id) { return this.buttons.controller(id); };
    EffectScreen.prototype.stop = function () {
        this.stopped = true;
        if (this.buttons) { this.buttons.stop(); }
        headerOff(this);
    };
    EffectScreen.prototype.fail = function (error) {
        report(error);
        this.stop();
        if (this.buttons) { remove(this.buttons.root); }
        var c = this.ctrl;
        if (c.controlDiv) { c.controlDiv.className = c.controlDiv.className.replace(/ FuelEffect(Right)?/g, ''); }
        if (c._switchViewButtonCtrl && c._switchViewButtonCtrl.divElt) { c._switchViewButtonCtrl.divElt.style.visibility = ''; }
        c._screen = null;
    };

    // ===================================================================================================
    // Reset confirmation (stock ResetConfirm dialog, same texts and actions, new look)
    // ===================================================================================================
    function ResetPanel(dialog, app) {
        this.dialog = dialog; this.app = app; this.focus = 0;
    }
    ResetPanel.prototype.open = function () {
        var d = this.dialog, texts = [], buttons = [], all, i, self = this;
        all = d.divElt.getElementsByTagName('*');
        for (i = 0; i < all.length; i++) {
            var cls = String(all[i].className), t = all[i].childNodes.length === 1 && all[i].firstChild.nodeType === 3 ? all[i].firstChild.nodeValue : '';
            if (!t || !/\S/.test(t)) { continue; }
            if (/Button|Btn/.test(cls) || /Button|Btn/.test(String(all[i].parentNode.className))) { buttons.push(t); } else { texts.push(t); }
        }
        // the fuel screen's picture stays under the dialog, its cards reach into the header: the dialog takes over its header
        // (the stock title would lie on the cards, and the home button would jump), as the screen itself closes now
        var over = header.on && header.owner instanceof FuelScreen;
        if (over) { header.owner = this; } else { headerOn(false, this, null, driverSide() === 'right'); }
        var question = texts.join(' ') || stock('Reset', 'Reset Average') + '?';
        var labels = [buttons[0] || 'Back', buttons[1] || stock('Reset', 'Reset')];
        d.divElt.style.visibility = 'hidden';
        var parent = d.divElt.parentNode;
        this.root = el(parent, 'FuelReset', '');
        // the header's part of the screen is dimmed too, not the button column: the home button there keeps working
        if (over) { el(this.root, 'FuelResetTop', 'left:' + (driverSide() === 'right' ? 0 : LAYOUT.column + 4) + 'px;'); }
        var w = 540;                                   // the panel's width
        var p = el(this.root, 'FuelResetPanel', '');
        placeIcon(p, 'reset', 38, THEME.text, false, w / 2, 41);
        var q = el(p, 'FuelResetQuestion', '', question);
        fit([q], w - 20, 28, 18);
        var app = this.app, eff = app && app._cached_fuelEfficiencyData;
        if (eff && (eff.fuelEfficiency || eff.fuelEfficiency === 0)) {
            el(p, 'FuelResetAverage', 'top:' + (72 + q.offsetHeight + 4) + 'px;',
                stock('Average', 'Average') + ': ' + eff.fuelEfficiency + ' ' + (eff.fuelEfficiencyUnit ? stock(String(eff.fuelEfficiencyUnit).toLowerCase(), '') : ''));
        }
        this.cells = [];
        for (i = 0; i < 2; i++) {
            (function (i) {
                var b = el(p, 'FuelResetButton', 'left:' + (i * w / 2) + 'px;', labels[i]);
                el(b, 'FuelResetBar', '');
                b.addEventListener('click', function () { self.focus = i; self.mark(); self.press(); }, false);
                self.cells.push(b);
            })(i);
        }
        this.mark();
    };
    ResetPanel.prototype.mark = function () {
        for (var i = 0; i < this.cells.length; i++) {
            this.cells[i].className = 'FuelEl FuelResetButton' + (i === this.focus ? ' FuelResetOn' : '');
        }
    };
    ResetPanel.prototype.press = function () {
        if (this.app) { this.app._dialogCtrlClickCallback(this.dialog, this.focus ? 'Confirm' : 'Global.Cancel', {}); }
    };
    ResetPanel.prototype.controller = function (id) {
        if (id === 'cw' || id === 'right' || id === 'down') { this.focus = 1; this.mark(); return 'consumed'; }
        if (id === 'ccw' || id === 'left' || id === 'up') { this.focus = 0; this.mark(); return 'consumed'; }
        if (id === 'select') { this.press(); return 'consumed'; }
        return 'consumed';
    };
    ResetPanel.prototype.close = function () { remove(this.root); headerOff(this); };

    // ===================================================================================================
    // Settings inside the stock Fuel Economy settings list
    // ===================================================================================================
    var ENDING = [3, 5, 7, 10, 15];
    var SIDES = ['auto', 'left', 'right'];
    var settingsView = { sub: null };
    function sideText(v) { return v === 'left' ? tr('left', 'Left') : (v === 'right' ? tr('right', 'Right') : tr('auto', 'Auto')); }
    function pagesText() {
        var n = PAGE_KEYS.filter(function (key) { return settings[key]; }).length;
        return n === PAGE_KEYS.length ? tr('all', 'All') : n + ' / ' + PAGE_KEYS.length;
    }
    function seconds(v) { return v + ' ' + tr('seconds', 's'); }
    function gaugeText(v) { var g = GAUGE_KINDS[v]; return g ? tr(g.text, g.fallback) : tr('off', 'Off'); }
    function gaugePlace(i) { return tr('gauge', 'Gauge') + ' ' + (i + 1); }
    function gaugesText() { return shownGauges().length + ' / ' + gaugeKeys().length; }
    // The menu of the Bluetooth OBD tweak (bt-obd) opens from the first settings row; grey when it is not installed.
    var OBD = 'bt-obd', MENU = 'Vehicle', obdBack = null;
    function registered() { var r = global.mzdGuiRegistry; return r && Array.isArray(r.modules) ? r.modules : []; }
    function obdModule() { return registered().filter(function (m) { return m && m.id === OBD; })[0] || null; }
    function obdRow(app) {
        var there = !!obdModule(), i = global.MzdGuiI18n, name = 'OBD Adapter';
        try { if (there && i) { name = i.text(OBD, 'gui.label', name); } } catch (e) { name = 'OBD Adapter'; }
        var row = { appData: 'fuel:obd', text1: name, itemStyle: 'style01', hasCaret: there, disabled: !there || !!app._atSpeedVal };
        // not installed: what to do on the second line, as in the settings of the other tweaks
        if (!there) { var hint = tr('obd_missing', 'install OBD Tweak'); row.itemStyle = 'style04'; row.text2 = hint.charAt(0).toUpperCase() + hint.slice(1); }
        return row;
    }
    // The shared runtime opens a module only over Applications, so go there with the events of the stock menus, and
    // come back to the settings when the module closes there (Back). Home or any other way out cancels the return.
    function goSteps(steps, done) {
        var n = 0, tries = 0, timer = global.setInterval(function () {
            try {
                if (stopped || ++tries > 100) { global.clearInterval(timer); return; }
                if (!steps[n][0]()) { return; }
                steps[n][1](); n++; tries = 0;
                if (n === steps.length) { global.clearInterval(timer); if (done) { done(); } }
            } catch (error) { global.clearInterval(timer); report(error); }
        }, 100);
    }
    function at(app, ctxt) { return function () { return framework.getCurrentApp() === app && (!ctxt || framework.getCurrCtxtId() === ctxt); }; }
    function sender(app, event) { return function () { framework.sendEventToMmui(app, event, null); }; }
    function obdOpen() {
        var frames = global.document.getElementsByTagName('iframe'), n;
        for (n = 0; n < frames.length; n++) { if (String(frames[n].src).indexOf('/' + OBD + '/assets/') >= 0) { return true; } }
        return false;
    }
    // hide() and open() of the shared runtime; the runtimes of MZD Tweaks 2.1.0 and 2.1.1 (same GUI API level) lack them.
    function runtimeCall(name) {
        var r = global.MzdGuiRuntime;
        return r && typeof r[name] === 'function' ? r[name] : null;
    }
    function launchObd() {
        var m = obdModule(), path = m && m.menuPath, open = runtimeCall('open');
        if (!m) { return; }
        if (open) { open(OBD); return; }
        m.menuPath = '';                    // the runtime opens only top-level modules by event
        try { framework.sendEventToMmui('system', 'MzdGui.Open.module.' + OBD); } finally { m.menuPath = path; }
    }
    // The way there and back leads over the home screen and Applications (both would flash up). Meanwhile a
    // still copy of the settings lies over the display. It goes when the OBD menu is drawn, or the settings are back, and
    // at once when anything else comes (reversing camera, call), at the latest after COVER_MS.
    var COVER_MS = 5000, cover = null, coverTimer = null;
    function still(node) {
        var copy = node.cloneNode(true), all = [copy], inside = copy.getElementsByTagName('*'), i;
        for (i = 0; i < inside.length; i++) { all.push(inside[i]); }
        for (i = 0; i < all.length; i++) {
            all[i].removeAttribute('id');
            // the classes of a finished transition would play it again
            if (typeof all[i].className === 'string') { all[i].className = all[i].className.replace(/(Transitions_|StatusBarCtrl_(Fade|Slide)_)\S+/g, ''); }
        }
        return copy;
    }
    function makeCover() {
        var template = framework.getAppInstance('ecoenergy')._currentContextTemplate, box = el(null, 'FuelCover', ''), found, i;
        found = document.querySelectorAll('.CommonBgImg, .CommonRightChrome, .LeftBtnCtrl, .StatusBarCtrl');
        for (i = 0; i < found.length; i++) { box.appendChild(still(found[i])); }
        box.appendChild(still(template.divElt));
        return box;
    }
    function coverOff() { global.clearInterval(coverTimer); coverTimer = null; remove(cover); }
    // done: true when the screen under the copy is ready
    function coverOn(done) {
        var t0 = new Date().getTime(), ready = 0;
        coverOff();
        if (!cover) { return; }
        var clock = document.querySelector('.StatusBarCtrlClock'), copy = cover.querySelector('.StatusBarCtrlClock');
        if (clock && copy) { copy.innerHTML = clock.innerHTML; }
        document.body.appendChild(cover);
        coverTimer = global.setInterval(function () {
            var now = new Date().getTime(), app, ctxt;
            try {
                app = framework.getCurrentApp(); ctxt = framework.getCurrCtxtId();
                if (!ready && done()) { ready = now; }
                if ((ready && now - ready >= 150) || now - t0 > COVER_MS ||
                    !(app === 'ecoenergy' || (app === 'system' && (ctxt === 'HomeScreen' || ctxt === 'Applications')))) { coverOff(); }
            } catch (error) { coverOff(); report(error); }
        }, 50);
    }
    // The OBD menu is drawn: the shared runtime hides the page's frame and puts the stock list in its place. A page that
    // has only a message to show (no service) keeps its frame: it is shown after OBD_WAIT_MS.
    var OBD_WAIT_MS = 2000, obdSince = null;
    function obdDrawn() {
        var frames = document.getElementsByTagName('iframe'), now = new Date().getTime(), n;
        for (n = 0; n < frames.length; n++) {
            if (String(frames[n].src).indexOf('/' + OBD + '/assets/') < 0) { continue; }
            obdSince = obdSince === null ? now : obdSince;
            return (frames[n].style && frames[n].style.display === 'none') || now - obdSince >= OBD_WAIT_MS;
        }
        return false;
    }
    function settingsBack() {
        var template = framework.getAppInstance('ecoenergy')._currentContextTemplate;
        return at('ecoenergy', 'Settings')() && !!template && shownShare({ root: template.divElt }) > 0.95;
    }
    function openObd() {
        if (!obdModule()) { return; }
        // without the copy the way is visible, but it works
        try { coverOff(); cover = obdSince = null; cover = makeCover(); coverOn(obdDrawn); } catch (error) { cover = null; report(error); }
        framework.sendEventToMmui('common', 'Global.IntentHome');
        goSteps([[at('system', 'HomeScreen'), sender('system', 'SelectApplications')], [at('system', 'Applications'), launchObd]], function () {
            if (!obdOpen()) { coverOff(); return; }
            global.clearInterval(obdBack);
            obdBack = global.setInterval(function () {
                if (!stopped && obdOpen()) { return; }
                global.clearInterval(obdBack); obdBack = null;
                if (stopped || !at('system', 'Applications')()) { return; }
                try { coverOn(settingsBack); } catch (error) { coverOff(); report(error); }
                framework.sendEventToMmui('system', 'SelectEcoEnergy', null);
                goSteps([[at('ecoenergy'), sender('ecoenergy', 'SelectSettings')]]);
            }, 50);
        });
    }
    // Tyre pressure comes from the OBD tweak only: without it the switch is grey (one left on can be switched off) and a
    // hint at the end of the list tells what is needed.
    function ownRows() {
        var there = !!obdModule(), n, rows = [
            { appData: 'fuel:sub:ending', text1: tr('ending_delay', 'Ending screen duration'), itemStyle: 'style06', label1: seconds(settings.ending_delay), labelWidth: 'wide', hasCaret: true },
            { appData: 'fuel:sub:side', text1: tr('button_side', 'Navigation side'), itemStyle: 'style06', label1: sideText(settings.button_side), labelWidth: 'wide', hasCaret: true },
            { appData: 'fuel:sub:pages', text1: tr('pages', 'Screens to display'), itemStyle: 'style06', label1: pagesText(), labelWidth: 'wide', hasCaret: true },
            { appData: 'fuel:sub:gauges', text1: tr('gauges', 'Gauges'), itemStyle: 'style06', label1: gaugesText(), labelWidth: 'wide', hasCaret: true },
            { appData: 'fuel:tyre_sensor', text1: tr('tyre_sensor', 'Tyre pressure sensors'), itemStyle: 'styleOnOff', hasCaret: false, value: tyresOn() ? 1 : 2, disabled: !there && !tyresOn() }
        ].concat(tyresOn() ? [{ appData: 'fuel:sub:tyres', text1: tr('tyres', 'Tyre pressure settings'), itemStyle: 'style06', label1: '', labelWidth: 'wide', hasCaret: true }] : []);
        if (!there) {
            n = rows.length;
            note(rows, tr('tyre_needs', 'TPMS requires the Bluetooth OBD tweak and a Bluetooth OBD adapter.'));
            // pressable (it does nothing): the knob stops only on such rows, the hint would stay below the screen
            rows[n].disabled = false; rows[n].appData = 'fuel:hint';
        }
        return rows;
    }
    // Tyre pressure: shown or not, the target, which sensor is on which wheel (by hand, or found by changing each
    // tyre's pressure in turn: front left, rear left, rear right; the front right gets the sensor left over).
    var TYRE_TARGETS = [], TYRE_DEFAULT = 23, LEARN = ['FL', 'RL', 'RR'];
    for (var tt = 20; tt <= 35; tt++) { TYRE_TARGETS.push(tt); }
    var WHEEL_NAMES = { FL: 'Front left', FR: 'Front right', RL: 'Rear left', RR: 'Rear right' };
    function targetText(v) { return (v / 10).toFixed(1) + ' bar'; }
    function wheelText(w) { return tr('wheel_' + w, WHEEL_NAMES[w]); }
    function sensorText(n) { return tr('sensor', 'Sensor') + ' ' + n; }
    // Without tyre pressure sensors (the default) nothing of the tyres is shown or read.
    function tyresOn() { return settings.tyre_data !== 'off'; }
    function liveBar(n) { var v = live.values && live.values[n]; return reading(v) ? v.toFixed(1) + ' bar' : '– –'; }
    // the wheel a sensor is on: in the guide its finding so far, else the settings' map
    function wheelOf(n, map) { var i = map.indexOf(String(n)); return i >= 0 ? WHEELS[i] : null; }
    function learnMap() {
        // '-': a wheel not found yet (an empty string would shift the later wheels when joined)
        var map = ['-', '-', '-', '-'], used = '', i, n;
        for (i = 0; i < LEARN.length; i++) { if (learn.found[LEARN[i]]) { map[WHEELS.indexOf(LEARN[i])] = learn.found[LEARN[i]]; used += learn.found[LEARN[i]]; } }
        if (learn.step >= LEARN.length) { for (n = 1; n <= 4; n++) { if (used.indexOf(String(n)) < 0) { map[WHEELS.indexOf('FR')] = String(n); } } }
        return map.join('');
    }
    var learn = { step: 0, base: null, found: {} };
    function learnStart() { closeGuide(); learn = { step: 0, base: null, found: {} }; }
    // A new reading in the guide: the sensor not found yet whose pressure moved most (at least 0.2 bar) since the step began.
    function learnSee(v) {
        if (learn.step >= LEARN.length) { return; }
        var used = learnMap(), best = null, most = 0, n;
        if (!learn.base) { learn.base = copy(v); return; }
        for (n = 1; n <= 4; n++) {
            if (used.indexOf(String(n)) >= 0 || !reading(v[n])) { continue; }
            if (!reading(learn.base[n])) { learn.base[n] = v[n]; continue; }
            var d = Math.round(Math.abs(v[n] - learn.base[n]) * 100);
            if (d >= 20 && d > most) { most = d; best = String(n); }
        }
        if (!best) { return; }
        learn.found[LEARN[learn.step]] = best;
        learn.step++;
        learn.base = copy(v);
        if (live.app) { showGuide(live.app, false); }
    }
    // The window of the guide, over an empty list. The task: which tyre to change, with the sensors' pressures. A wheel
    // found: which one and what is next, until a button is pressed or the next wheel is found (the driver is at the wheels
    // meanwhile). Exit and the stock Back leave the guide, the old assignment stays; OK goes on to the next task; after the
    // last wheel only Done, which saves. The look: css/vehicle-monitor.css (FuelGuide).
    var guide = null;
    function closeGuide() { if (guide) { remove(guide.root); guide = null; } }
    function showGuide(app, task) {
        var t = app._currentContextTemplate, list = t && t.list2Ctrl;
        if (!list || !list.divElt || !list.divElt.parentNode) { return; }
        if (!guide || guide.list !== list) { closeGuide(); guide = new GuideWindow(app, list); }
        guide.task = task;
        guide.show();
    }
    function GuideWindow(app, list) {
        var i, p, car, self = this;
        this.app = app; this.list = list; this.focus = 1; this.wheels = {};
        this.root = el(list.divElt.parentNode, 'FuelGuide', '');
        p = this.panel = el(this.root, 'FuelGuidePanel', '');
        car = el(p, 'FuelGuideCar', '');
        for (i = 0; i < WHEELS.length; i++) { this.wheels[WHEELS[i]] = { tyre: el(car, 'FuelGuideTyre', '') }; }
        el(car, 'FuelGuideBody', '');
        for (i = 0; i < WHEELS.length; i++) { this.wheels[WHEELS[i]].badge = el(car, 'FuelGuideBadge', '', ''); }
        this.side = el(p, 'FuelGuideSide', '');
        this.texts = el(this.side, 'FuelGuideTexts', '');
        this.cells = [];
        for (i = 0; i < 2; i++) {
            (function (i) {
                var b = el(self.side, 'FuelGuideButton', '');
                b.addEventListener('click', function () { self.focus = i; self.press(); }, false);
                self.cells.push(b);
            })(i);
        }
        if (typeof list.handleControllerEvent === 'function' && !list._fuelGuideKeys) {
            var stockKeys = list.handleControllerEvent;
            list._fuelGuideKeys = true;
            list.handleControllerEvent = function (id) {
                return guide && guide.list === this ? guide.controller(id) : stockKeys.apply(this, arguments);
            };
        }
    }
    GuideWindow.prototype.last = function () { return learn.step >= LEARN.length; };
    GuideWindow.prototype.show = function () {
        var last = this.last(), map = learnMap(), next = LEARN[learn.step], i, w, at, n, labels;
        this.panel.className = 'FuelEl FuelGuidePanel' + (last ? ' FuelGuideLast' : (this.task ? ' FuelGuideTask' : ''));
        for (i = 0; i < WHEELS.length; i++) {
            w = WHEELS[i]; n = map.charAt(i);
            at = ' FuelGuide' + w + (n !== '-' ? ' FuelGuideFound' : (w === next ? ' FuelGuideNext' : ''));
            this.wheels[w].tyre.className = 'FuelEl FuelGuideTyre' + at;
            this.wheels[w].badge.className = 'FuelEl FuelGuideBadge' + at;
            this.wheels[w].badge.firstChild.data = n !== '-' ? n : '';
        }
        clear(this.texts);
        this.bars = null;
        if (this.task) {
            this.line('FuelGuideWheel1', wheelText(next), 46);
            at = el(this.texts, 'FuelGuideStep', '', tr('learn_step', 'Change this tyre\'s pressure by at least 0.2 bar (release or add air).'));
            for (i = 28; i > 16; i--) { at.style.fontSize = i + 'px'; if (at.offsetHeight <= 102) { break; } }
            this.bars = [];
            for (i = 1; i <= 4; i++) {
                at = el(this.texts, 'FuelGuideBar FuelGuideBar' + i + (map.indexOf(String(i)) >= 0 ? ' FuelGuideBarFound' : ''), '');
                el(at, 'FuelGuideBarNumber', '', String(i));
                this.bars.push(el(at, 'FuelGuideBarValue', '', liveBar(i)));
            }
        } else if (last) {
            this.found(LEARN[LEARN.length - 1], map, 1);
            this.found('FR', map, 2);
        } else {
            this.found(LEARN[learn.step - 1], map, 1);
            this.line('FuelGuideNextLabel', tr('learn_next', 'Next:'), 32);
            this.line('FuelGuideNextWheel', wheelText(next), 46);
        }
        el(this.texts, 'FuelGuideRule', '');
        labels = [tr('learn_exit', 'Exit'), last ? tr('learn_finish', 'Done') : tr('learn_ok', 'OK')];
        // the task: nothing is selected until the knob turns, so a second press on OK does not leave the guide
        this.focus = this.task ? -1 : 1;
        for (i = 0; i < 2; i++) {
            clear(this.cells[i]);
            n = span(this.cells[i], '', labels[i]);
            el(this.cells[i], 'FuelResetBar', '');
            this.mark();
            fit([n], this.cells[i].offsetWidth - 12, 34, 18);
        }
    };
    GuideWindow.prototype.values = function () {
        for (var i = 0; this.bars && i < 4; i++) { this.bars[i].firstChild.data = liveBar(i + 1); }
    };
    GuideWindow.prototype.line = function (cls, text, size, indent) {
        var e = el(this.texts, 'FuelGuideLine ' + cls, '', text);
        fit([e], this.texts.offsetWidth - (indent || 0), size, 18);
        return e;
    };
    // one line: tick, the wheel's name, its sensor's number in a circle as beside the car
    GuideWindow.prototype.found = function (w, map, place) {
        el(this.texts, 'FuelGuideTick FuelGuideTick' + place, '');
        var name = this.line('FuelGuideWheel FuelGuideWheel' + place, wheelText(w), 46, 100);
        el(this.texts, 'FuelGuideNumber FuelGuideNumber' + place, 'left:' + (name.offsetLeft + name.offsetWidth + Math.round(12 * across())) + 'px;', map.charAt(WHEELS.indexOf(w)));
    };
    GuideWindow.prototype.mark = function () {
        for (var i = 0; i < 2; i++) {
            this.cells[i].className = 'FuelEl FuelGuideButton ' + (i ? 'FuelGuideOk' : 'FuelGuideExit') + (i === this.focus ? ' FuelGuideOn FuelResetOn' : '');
        }
    };
    GuideWindow.prototype.press = function () {
        var app = this.app;
        if (this.last()) {
            set('tyre_map', learnMap());
            closeSub(app);
        } else if (this.focus === 1) { showGuide(app, true); } else if (this.focus === 0) { closeSub(app); }
    };
    GuideWindow.prototype.controller = function (id) {
        if (id === 'cw' || id === 'right' || id === 'down') { this.focus = this.task ? 0 : 1; this.mark(); }
        else if (id === 'ccw' || id === 'left' || id === 'up') { this.focus = this.last() ? 1 : 0; this.mark(); }
        else if (id === 'select') { this.press(); }
        return 'consumed';
    };
    // Live tyre values on the wheel and guide lists: asked every LIVE_MS while one is open, in the guide a new reading
    // every LEARN_REFRESH_MS; the rows change in place (setDataList would scroll the list to the top).
    var LIVE_MS = 2000, LEARN_REFRESH_MS = 10000;
    var live = { timer: null, values: null, asked: 0, app: null };
    function liveSub() { var s = settingsView.sub; return !!s && (s === 'tyre_learn' || s.indexOf('wheel_') === 0); }
    function liveOn(app) {
        // a new list: its values (and in the guide a new reading) at once
        live.app = app; live.asked = 0;
        global.clearInterval(live.timer);
        live.timer = global.setInterval(liveTick, LIVE_MS);
        liveTick();
    }
    function liveOff() { global.clearInterval(live.timer); live.timer = null; closeGuide(); }
    function liveTick() {
        var app = live.app;
        if (stopped || !liveSub() || !app || framework.getCurrentApp() !== 'ecoenergy' || framework.getCurrCtxtId() !== 'Settings') { liveOff(); return; }
        var now = new Date().getTime();
        if (settingsView.sub === 'tyre_learn' && now - live.asked >= LEARN_REFRESH_MS) { live.asked = now; ask('refresh', {}, function () {}); }
        ask('engine', { want: ['tyres'] }, function (error, result) {
            if (error || !liveSub()) { return; }
            var e = result && result.engine, v = {}, n;
            for (n = 1; n <= 4; n++) { if (e && reading(e['p' + n])) { v[n] = e['p' + n]; } }
            v.age = e && reading(e.obd_age) ? e.obd_age : null;
            live.values = v;
            try {
                if (settingsView.sub === 'tyre_learn') { learnSee(v); }
                liveRows(app);
            } catch (x) { report(x); }
        });
    }
    function liveRows(app) {
        if (settingsView.sub === 'tyre_learn') { if (guide) { guide.values(); } return; }
        var t = app._currentContextTemplate, list = t && t.list2Ctrl, items = list && list.dataList && list.dataList.items;
        if (!items) { return; }
        var rows = subRows(settingsView.sub), i, k;
        if (rows.length !== items.length) { openSub(app, settingsView.sub); return; }
        for (i = 0; i < rows.length; i++) { for (k in rows[i]) { if (rows[i].hasOwnProperty(k)) { items[i][k] = rows[i][k]; } } }
        list.updateItems(0, items.length - 1);
    }
    var CHECK = 'common/images/icons/IcnListCheckmark.png';
    function check(text, on, appData) { return { appData: appData, text1: text, itemStyle: 'style03', hasCaret: false, image1: on ? CHECK : '', checked: !!on }; }
    function info(text) { return { text1: text, itemStyle: 'style01', hasCaret: false, disabled: true }; }
    // An explanation: the stock grey hint row (info icon), as tall as its text needs. List2 rows are 64 px and fixed,
    // so the row grows over hidden empty rows under it (_fuelRows / _fuelHide, drawn by tallItems below).
    // LIST_ROWS rows are on the screen; the grey rows take no focus, so the knob cannot scroll to them: a text that would
    // end below the screen gets a smaller font (down to NOTE_MIN).
    var NOTE_W = 605, NOTE_SIZE = 35, NOTE_MIN = 28, NOTE_PAD = 12, NOTE_FONT = 'px Tipperary, Arial, Helvetica, sans-serif', ROW_H = 64, LIST_ROWS = 5;
    // height of the text in this font size (line height: size + 1)
    function noteHeight(text, size) {
        var m = noteHeight.el, h = 0;
        try {
            if (!m) {
                m = noteHeight.el = document.createElement('div');
                m.style.cssText = 'position:absolute;left:-2000px;top:0;visibility:hidden;white-space:normal;width:' + NOTE_W + 'px';
                document.body.appendChild(m);
            }
            m.style.font = size + NOTE_FONT; m.style.lineHeight = size + 1 + 'px';
            m.textContent = text; h = m.offsetHeight || 0;
        } catch (e) { h = 0; }
        return h;
    }
    function note(out, text) {
        var size = NOTE_SIZE, room = Math.max(1, LIST_ROWS - out.length) * ROW_H, h = noteHeight(text, size), n, i;
        while (size > NOTE_MIN && h + NOTE_PAD > room) { size -= 1; h = noteHeight(text, size); }
        n = Math.max(1, Math.ceil((h + NOTE_PAD) / ROW_H));
        out.push({ text1: text, itemStyle: 'style01', hasCaret: false, disabled: true, styleMod: 'hint', image1: 'common/images/icons/IcnUmpInfo_En.png',
            background: 'lightGrey', disabledStyleMod: 'white', _fuelRows: n, _fuelTextH: h, _fuelSize: size });
        // text1 ' ', not '': List2 takes a row with empty text for one not yet loaded and shows its Loading overlay
        for (i = 1; i < n; i++) { out.push({ text1: ' ', itemStyle: 'style01', hasCaret: false, disabled: true, _fuelHide: true }); }
    }
    // the list draws its rows from a pool: each row it takes gets our tall/hidden look set or taken back
    function tallItems(list) {
        if (!list || list._fuelTall || typeof list._getListItem !== 'function') { return; }
        var get = list._getListItem;
        list._fuelTall = true;
        list._getListItem = function (item) {
            var li = get.apply(this, arguments);
            try { tallItem(this, li, item); } catch (e) { report(e); }
            return li;
        };
    }
    function tallItem(list, li, item) {
        var txt = li && li.querySelector('.line1'), img = li && li.querySelector('.image1'), n = item && item._fuelRows > 1 ? item._fuelRows : 0;
        if (!li) { return; }
        if (li._fuelTall || n) {
            li.style.height = n ? n * ROW_H + 'px' : ''; li.style.backgroundSize = n ? '738px 100%' : '';
            if (txt) { txt.style.whiteSpace = n ? 'normal' : ''; txt.style.height = n ? 'auto' : ''; txt.style.fontSize = n ? item._fuelSize + 'px' : ''; txt.style.lineHeight = n ? item._fuelSize + 1 + 'px' : ''; txt.style.top = ''; }
            if (img) { img.style.top = n ? (n * ROW_H / 2 - 26.5) + 'px' : ''; }
            if (n && txt) { txt.style.top = Math.round((n * ROW_H - item._fuelTextH) / 2) + 'px'; }
            li._fuelTall = !!n;
        }
        li.style.visibility = item && item._fuelHide ? 'hidden' : '';
        // the red scroll mark stays over the grey rows (as on the stock hint row it would not)
        var wrap = n && list.divElt && list.divElt.querySelector('.List2CtrlScrollIndicatorWrapper');
        if (wrap) { wrap.style.zIndex = '10'; }
    }
    function subRows(name) {
        var out = [], i;
        if (name === 'ending') {
            for (i = 0; i < ENDING.length; i++) {
                out.push(check(seconds(ENDING[i]) + (ENDING[i] === 7 ? ' (' + tr('default', 'default') + ')' : ''), settings.ending_delay === ENDING[i], 'fuel:ending:' + ENDING[i]));
            }
        } else if (name === 'side') {
            for (i = 0; i < SIDES.length; i++) {
                out.push(check(i === 0 ? tr('auto_side', 'Driver\'s side') + ' (' + tr('default', 'default') + ')' : sideText(SIDES[i]), settings.button_side === SIDES[i], 'fuel:side:' + SIDES[i]));
            }
        } else if (name === 'gauges') {
            for (i = 0; i < gaugeKeys().length; i++) {
                out.push({ appData: 'fuel:sub:' + GAUGE_KEYS[i], text1: gaugePlace(i), itemStyle: 'style06', label1: gaugeText(settings[GAUGE_KEYS[i]]), labelWidth: 'wide', hasCaret: true });
            }
        } else if (name === 'tyres') {
            out.push({ appData: 'fuel:sub:tyre_target', text1: tr('tyre_target', 'Target pressure'), itemStyle: 'style06', label1: targetText(settings.tyre_target), labelWidth: 'wide', hasCaret: true });
            out.push({ appData: 'fuel:sub:tyre_wheels', text1: tr('tyre_wheels', 'Wheel assignment'), itemStyle: 'style06', label1: '', labelWidth: 'wide', hasCaret: true });
            out.push({ appData: 'fuel:sub:tyre_learn', text1: tr('tyre_learn', 'Assign by inflating'), itemStyle: 'style06', label1: '', labelWidth: 'wide', hasCaret: true });
            note(out, tr('tyre_info', 'From the Bluetooth OBD tweak. Orange: more than 0.3 bar off the target. Double-tap the tyres on the control screen for a new reading.'));
        } else if (name === 'tyre_target') {
            for (i = 0; i < TYRE_TARGETS.length; i++) {
                out.push(check(targetText(TYRE_TARGETS[i]) + (TYRE_TARGETS[i] === TYRE_DEFAULT ? ' (' + tr('default', 'default') + ')' : ''), settings.tyre_target === TYRE_TARGETS[i], 'fuel:target:' + TYRE_TARGETS[i]));
            }
        } else if (name === 'tyre_wheels') {
            for (i = 0; i < WHEELS.length; i++) {
                out.push({ appData: 'fuel:sub:wheel_' + WHEELS[i], text1: wheelText(WHEELS[i]), itemStyle: 'style06', label1: sensorText(settings.tyre_map.charAt(i)), labelWidth: 'wide', hasCaret: true });
            }
        } else if (name.indexOf('wheel_') === 0) {
            var place = WHEELS.indexOf(name.slice(6));
            for (i = 1; i <= 4; i++) {
                // the pressure right after the name, as in the guide
                out.push(check(sensorText(i) + ' \u2013 ' + liveBar(i), settings.tyre_map.charAt(place) === String(i), 'fuel:wheel:' + WHEELS[place] + ':' + i));
            }
        } else if (name === 'tyre_learn') {
            out.push(info(' '));                       // the guide's window is over it
        } else if (GAUGE_KEYS.indexOf(name) >= 0) {
            for (i = 0; i < GAUGE_CHOICES.length; i++) {
                out.push(check(gaugeText(GAUGE_CHOICES[i]), settings[name] === GAUGE_CHOICES[i], 'fuel:gauge:' + name + ':' + GAUGE_CHOICES[i]));
            }
        } else {
            out.push(check(tr('page_control', 'Control (i-stop / i-ELOOP)'), settings.page_control, 'fuel:page:page_control'));
            out.push(check(tr('page_effect', 'Effectiveness'), settings.page_effect, 'fuel:page:page_effect'));
            out.push(check(tr('page_fuel', 'Fuel consumption'), settings.page_fuel, 'fuel:page:page_fuel'));
            out.push(check(tr('page_g', 'G Monitor'), settings.page_g, 'fuel:page:page_g'));
        }
        return out;
    }
    var SUBROW = { ending: 3, side: 4, pages: 5, gauges: 6, tyre_sensor: 7, tyres: 8 };
    // a list one level down: its parent and the row there
    var PARENT = { tyre_target: ['tyres', 0], tyre_wheels: ['tyres', 1], tyre_learn: ['tyres', 2] };
    function showList(app, items, title, focus) {
        var t = app._currentContextTemplate, list = t && t.list2Ctrl;
        if (!list) { return; }
        tallItems(list);
        list.setDataList({ itemCountKnown: true, itemCount: items.length, items: items });
        if (typeof list.setTitle === 'function') { try { list.setTitle({ titleStyle: 'style02', text1: title }); } catch (e) { title = null; } }
        list.updateItems(0, items.length - 1);
        if (focus !== undefined) { try { list._manageFocus(focus); } catch (e2) { focus = 0; } }
    }
    // again: the same list is drawn once more; an open guide window keeps its step
    function openSub(app, name, focus, again) {
        settingsView.sub = name;
        if (name !== 'tyre_learn') { closeGuide(); }
        var titles = { ending: tr('ending_delay', 'Ending screen duration'), side: tr('button_side', 'Navigation side'), pages: tr('pages', 'Screens to display'),
            gauges: tr('gauges', 'Gauges'), tyres: tr('tyres', 'Tyre pressure settings'), tyre_target: tr('tyre_target', 'Target pressure'),
            tyre_wheels: tr('tyre_wheels', 'Wheel assignment'), tyre_learn: tr('tyre_learn', 'Assign by inflating') };
        var place = GAUGE_KEYS.indexOf(name), wheel = name.indexOf('wheel_') === 0 ? WHEELS.indexOf(name.slice(6)) : -1;
        if (place >= 0) { titles[name] = gaugePlace(place); }
        if (wheel >= 0) { titles[name] = wheelText(WHEELS[wheel]); }
        var f = focus;
        if (f === undefined) {
            f = name === 'ending' ? ENDING.indexOf(settings.ending_delay) : (name === 'side' ? SIDES.indexOf(settings.button_side)
                : (place >= 0 ? GAUGE_CHOICES.indexOf(settings[name]) : (name === 'tyre_target' ? TYRE_TARGETS.indexOf(settings.tyre_target)
                : (wheel >= 0 ? parseInt(settings.tyre_map.charAt(wheel), 10) - 1 : 0))));
        }
        var rows = subRows(name);
        showList(app, rows, titles[name], Math.max(0, f));
        if (name === 'tyre_learn' && !(again && guide)) { showGuide(app, true); }
        if (liveSub() && !(again && live.timer)) { liveOn(app); }
    }
    function closeSub(app) {
        var name = settingsView.sub, place = GAUGE_KEYS.indexOf(name);
        // a gauge place goes back to the gauge list, not to the settings
        if (place >= 0) { openSub(app, 'gauges', place); return; }
        if (name && name.indexOf('wheel_') === 0) { openSub(app, 'tyre_wheels', WHEELS.indexOf(name.slice(6))); return; }
        if (PARENT[name]) { openSub(app, PARENT[name][0], PARENT[name][1]); return; }
        settingsView.sub = null;
        app._populateSettingList();
        showList(app, app._ecoenergySettingList.items, stock('Settings', 'Settings'), SUBROW[name] || 0);
    }
    function set(key, value) {
        settings[key] = value;
        publish();
        save(key, value);
    }
    // our list click: true when handled
    function listClick(app, appData, params) {
        var a = String(appData || ''), parts = a.split(':');
        if (parts[0] !== 'fuel') { return false; }
        if (parts[1] === 'obd') { openObd(); }
        else if (parts[1] === 'sub') { if (parts[2] === 'tyre_learn') { learnStart(); } openSub(app, parts[2]); }
        else if (parts[1] === 'tyre_sensor') {
            // the Tyre pressure row comes or goes under the switch
            set('tyre_data', params && params.additionalData === 1 ? 'obd' : 'off');
            app._populateSettingList();
            showList(app, app._ecoenergySettingList.items, stock('Settings', 'Settings'), SUBROW.tyre_sensor);
        }
        else if (parts[1] === 'target' && TYRE_TARGETS.indexOf(parseInt(parts[2], 10)) >= 0) { set('tyre_target', parseInt(parts[2], 10)); closeSub(app); }
        else if (parts[1] === 'wheel' && WHEELS.indexOf(parts[2]) >= 0 && /^[1-4]$/.test(parts[3])) {
            // the wheel that had this sensor gets the one this wheel had
            var map = settings.tyre_map.split(''), at = WHEELS.indexOf(parts[2]);
            map[map.indexOf(parts[3])] = map[at]; map[at] = parts[3];
            set('tyre_map', map.join('')); closeSub(app);
        }
        else if (parts[1] === 'ending') { set('ending_delay', parseInt(parts[2], 10)); closeSub(app); }
        else if (parts[1] === 'side') { set('button_side', parts[2]); closeSub(app); }
        else if (parts[1] === 'gauge' && GAUGE_KEYS.indexOf(parts[2]) >= 0 && GAUGE_CHOICES.indexOf(parts[3]) >= 0) {
            set(parts[2], parts[3]); closeSub(app);
        }
        else if (parts[1] === 'page' && PAGE_KEYS.indexOf(parts[2]) >= 0) {
            var on = !settings[parts[2]], idx = PAGE_KEYS.indexOf(parts[2]);
            settings[parts[2]] = on;
            if (!PAGE_KEYS.some(function (key) { return settings[key]; })) { settings[parts[2]] = true; }
            set(parts[2], settings[parts[2]]);
            openSub(app, 'pages', idx);
        }
        return true;
    }

    // ===================================================================================================
    // Wiring into the stock code
    // ===================================================================================================
    function wrap(proto, name, after, before) {
        var stockFn = proto[name];
        if (typeof stockFn !== 'function' || stockFn._fuelWrapped) { return; }
        proto[name] = function () {
            if (before) {
                var r0 = before.apply(this, arguments);
                if (r0 !== undefined) { return r0; }
            }
            var r = stockFn.apply(this, arguments);
            if (after) { after.apply(this, arguments); }
            return r;
        };
        proto[name]._fuelWrapped = true;
    }
    function safe(fn) { return function () { try { return fn.apply(this, arguments); } catch (error) { report(error); return undefined; } }; }

    // The UMP panel stays closed on our screens: the four buttons replace it and the rotary is theirs.
    function noPanel(proto) {
        wrap(proto, 'toggleUmpPanel', null, function (status) { if (this._screen && status === 'showPanel') { return false; } return undefined; });
        wrap(proto, 'handleControllerEvent', null, function (id) {
            if (!this._screen) { return undefined; }
            try { return this._screen.controller(id); } catch (error) { report(error); return 'ignored'; }
        });
    }

    function installFuel() {
        var p = global.FuelConsumptionCtrl && global.FuelConsumptionCtrl.prototype;
        if (!p || p._fuelScreen) { return; }
        p._fuelScreen = true;
        // The hybrid (HEV) screen has different data and stays stock.
        wrap(p, '_createStructure', safe(function () {
            if (stopped || this.properties.ctrlStyle === 'hevstyle' || !styled()) { return; }
            this._screen = new FuelScreen(this);
            opened(this._screen);
            try { this._screen.open(); } catch (error) { this._screen.fail(error); }
            if (this._screen && this.properties.mode !== 'ending') { veil('FuelConsumption', [this._screen.root]); }
        }));
        var updates = ['initializeCurrentDriveFuelGraph', 'initializeCurrentDriveFuelGraphRight', 'insertCurrentDriveFuelGraph',
            'insertCurrentDriveFuelGraphRight', 'initializeCumulativeFuelGraph', 'insertCurrentCumulativeFuelGraph',
            'updateCurrentCumulativeFuelGraph', 'setFuelEfficiency', 'setUnitInformation'];
        for (var i = 0; i < updates.length; i++) { wrap(p, updates[i], function () { if (this._screen) { this._screen.changed(); } }); }
        wrap(p, 'cleanUp', function () { if (this._screen) { var old = this._screen; old.stop(); this._screen = null; closed(old); } });
        noPanel(p);
        if (global.FUEL_SCREEN_PREVIEW) { global.FUEL_SCREEN_PREVIEW(FuelScreen); } // set only by the desktop preview
    }

    function installControl() {
        var p = global.EcoStatusCtrl && global.EcoStatusCtrl.prototype;
        if (!p || p._fuelScreen) { return; }
        p._fuelScreen = true;
        wrap(p, '_createStructure', safe(function () {
            if (stopped || !STYLED[this.properties.ctrlStyle] || !styled()) { return; }
            this._screen = new ControlScreen(this);
            try { this._screen.open(); } catch (error) { this._screen.fail(error); }
            veil('ControlStatus', [this.divElt, this.controlDiv]);
        }));
        var updates = ['setFuelEfficiency', 'setIStopStatus', 'setIStopMode', 'setIStopError', 'setIStopTime', 'setIEloopData', 'setCylinderStatus'];
        for (var i = 0; i < updates.length; i++) {
            wrap(p, updates[i], function () {
                var s = this._screen;
                if (!s || s.pending) { return; }
                s.pending = later(function () { s.pending = null; try { s.update(); } catch (error) { s.fail(error); } }, 30);
            });
        }
        wrap(p, 'cleanUp', function () { if (this._screen) { this._screen.stop(); this._screen = null; } });
        noPanel(p);
    }

    function installEffect() {
        var p = global.EcoEffectCtrl && global.EcoEffectCtrl.prototype;
        if (!p || p._fuelScreen) { return; }
        p._fuelScreen = true;
        wrap(p, '_createStructure', safe(function () {
            if (stopped || this.properties.mode === 'ending' || !styled()) { return; }
            this._screen = new EffectScreen(this);
            try { this._screen.open(); } catch (error) { this._screen.fail(error); }
            veil('Effectiveness', [this.divElt, this.controlDiv]);
        }));
        wrap(p, 'cleanUp', function () { if (this._screen) { this._screen.stop(); this._screen = null; } });
        noPanel(p);
    }

    function installDialog() {
        var p = global.Dialog3Ctrl && global.Dialog3Ctrl.prototype;
        if (!p || p._fuelScreen) { return; }
        p._fuelScreen = true;
        wrap(p, 'handleControllerEvent', null, function (id) { return this._fuelPanel ? this._fuelPanel.controller(id) : undefined; });
        wrap(p, 'cleanUp', function () { if (this._fuelPanel) { this._fuelPanel.close(); this._fuelPanel = null; } });
    }

    function installApp() {
        var app = framework.getAppInstance && framework.getAppInstance('ecoenergy');
        var p = app ? app.constructor.prototype : (global.ecoenergyApp && global.ecoenergyApp.prototype);
        if (!p || p._fuelScreen) { return; }
        p._fuelScreen = true;
        // Settings list: OBD Adapter, the stock two rows, then ours; a sub-list replaces it until Back. The stock code
        // writes its rows by index (0 and 1), so ours goes to the front only after it ran.
        // The stock app also fills it on its own (speed limit passed, a changed stock row): an open sub-list is drawn again.
        wrap(p, '_populateSettingList', safe(function () {
            var items = this._ecoenergySettingList.items, t = this._currentContextTemplate, list = t && t.list2Ctrl;
            items.unshift(obdRow(this));
            this._ecoenergySettingList.itemCount = items.length;
            if (list && settingsView.sub) {
                openSub(this, settingsView.sub, settingsView.focus, true);
            } else if (list) {
                tallItems(list);
                list.setDataList({ itemCountKnown: true, itemCount: items.length, items: items });
                list.updateItems(0, items.length - 1);
            }
        }), safe(function () {
            var items = this._ecoenergySettingList.items, t = this._currentContextTemplate, list = t && t.list2Ctrl;
            // the selected row of the open list: the stock code sets a new list, which starts at its top
            settingsView.focus = list && list.properties ? list.properties.focussedItem : undefined;
            if (items[0] && items[0].appData === 'fuel:obd') { items.shift(); }
            items.length = Math.min(items.length, 2);
            var own = ownRows();
            for (var i = 0; i < own.length; i++) { items.push(own[i]); }
            this._ecoenergySettingList.itemCount = items.length;
            return undefined;
        }));
        // before the stock code, which fills the list: the settings open with the main list
        wrap(p, '_ecoSettingsReady', null, safe(function () { settingsView.sub = null; closeGuide(); }));
        wrap(p, '_listItemClickCallback', null, function (ctrl, appData, params) {
            try { return listClick(this, appData, params) ? true : undefined; } catch (error) { report(error); return true; }
        });
        // Reset confirmation in the new look
        wrap(p, '_ecoResetConfirmReady', safe(function () {
            var t = this._currentContextTemplate, d = t && (t.dialog3Ctrl || t.dialogCtrl);
            if (!d || stopped || !styled()) { return; }
            d._fuelPanel = new ResetPanel(d, this);
            d._fuelPanel.open();
        }));
    }

    // The screen (context id) being skipped right now: it is built by the stock app but shows no content.
    var skipping = null;
    // Turned-off screens already paged past since the driver's last press (context id -> time). On SelectSwitchView the
    // MMUI first sets the CURRENT screen again (a second message for it) and changes to the next one only when the energy
    // service has sent that screen's data. So paging on brings a repeat of the skipped screen: paging on for that too took
    // one press on Next past the next screen. Hence once per press; without a press (screen opened another
    // way) again after SKIP_AGAIN_MS.
    var skipped = {}, paging = false, SKIP_AGAIN_MS = 3000;
    // The fuel screen is also the G Monitor's: it opens for either of them.
    function pageOff(ctxtId) { return !!PAGES[ctxtId] && settings[PAGES[ctxtId]] === false && !(ctxtId === 'FuelConsumption' && forcesOn()); }
    function pageOn() {
        paging = true;
        try { framework.sendEventToMmui('ecoenergy', 'SelectSwitchView', null); } finally { paging = false; }
    }
    // Back one screen: the MMUI only knows "next", so it goes round, and the screens on the way are held back like turned-off
    // ones (the present screen stays in view until the wanted one comes). from, to: context ids; done: it has come (a late
    // repeat of a screen on the way is still dropped); until: gives up.
    var ORDER = ['ControlStatus', 'Effectiveness', 'FuelConsumption'], BACK_MS = 4000, goBack = null;
    function goingBack() { return !!goBack && !goBack.done && new Date().getTime() < goBack.until; }
    function pageBack(app) {
        var now = framework.getCurrCtxtId(), at = ORDER.indexOf(now), i, id, to = null;
        if (at < 0 || !app || goingBack()) { return; }
        for (i = 1; i < ORDER.length && !to; i++) {
            id = ORDER[(at + ORDER.length - i) % ORDER.length];
            // a car with i-ELOOP only has no effectiveness screen: its MMUI goes from the control screen to the fuel screen
            if (!pageOff(id) && !(id === 'Effectiveness' && app._equippedCtrlStyle === 'iEloopOnly')) { to = id; }
        }
        if (!to) { return; }
        app._umpDefaultSelectCallback(null, EVENTS.next, {});
        goBack = { from: now, to: to, until: new Date().getTime() + BACK_MS, done: false };
        forcesLast = to === 'FuelConsumption' && forcesOn();               // the G Monitor is the last view of the round
    }
    // Is this screen only on the way back to another one?
    function onTheWay(ctxtId) {
        if (!goBack) { return false; }
        if (new Date().getTime() >= goBack.until || framework.getCurrentApp() !== 'ecoenergy') { goBack = null; return false; }
        if (ctxtId === goBack.to) { goBack.done = true; return false; }
        return ctxtId !== goBack.from && !!PAGES[ctxtId] && (!goBack.done || !!skipped[ctxtId]);
    }
    // Between our own screens a turned-off one is not opened at all: its context change is held back, so the framework
    // has nothing to change to and the previous screen stays until the next one comes (no empty screen in between).
    // Opened from anywhere else (Loading, settings) there is nothing to keep: it is built, hidden (veil).
    var HOLD_MS = 1500, held = null;
    function canHold(m) {
        var now = framework.getCurrentApp() === 'ecoenergy' ? framework.getCurrCtxtId() : null;
        return !!PAGES[now] && now !== m.ctxtId;
    }
    function hold(m) {
        if (held && held.ctxtId === m.ctxtId) { held = m; return; }       // the repeated message: the first one's timer runs
        held = m;
        // safety net: if the MMUI did not page on, show the screen it is on after all
        later(function () {
            try {
                var h = held;
                if (!h || h.ctxtId !== m.ctxtId || stopped || framework.getCurrentApp() !== 'ecoenergy') { return; }
                held = skipping = goBack = null;
                framework.routeMmuiMsg({ msgType: 'transition', enabled: true });
                framework.routeMmuiMsg(h);                                 // already decided (_fuelPaged): goes through
                framework.routeMmuiMsg({ msgType: 'transition', enabled: false });
            } catch (error) { report(error); }
        }, HOLD_MS);
    }
    function veil(ctxtId, nodes) {
        if (skipping !== ctxtId) { return; }
        for (var i = 0; i < nodes.length; i++) { if (nodes[i]) { nodes[i].style.visibility = 'hidden'; } }
        // safety net: if the MMUI did not page on (still this screen after 1.5 s), show it after all
        later(function () {
            try {
                if (framework.getCurrentApp() !== 'ecoenergy' || framework.getCurrCtxtId() !== ctxtId) { return; }
                for (var j = 0; j < nodes.length; j++) { if (nodes[j]) { nodes[j].style.visibility = ''; } }
            } catch (error) { report(error); }
        }, 1500);
    }
    // Between two of our screens the stock cross-fade (0.6 s) takes the whole screen out and in, with the button column: the
    // change is made at once, with the framework's own "Snap" transition, so the buttons stay in view.
    function ours(template) {
        for (var k in template || {}) { if (template.hasOwnProperty(k) && template[k] && template[k]._screen) { return true; } }
        return false;
    }
    function installSnap() {
        var t = framework.transitionsObj, stockFn = t && t._getTransitionMapException;
        if (typeof stockFn !== 'function' || stockFn._fuelWrapped || typeof t._getBoundTransitionFunction !== 'function' || typeof t._getInitClassForTransition !== 'function') { return; }
        t._getTransitionMapException = function (fromApp, from, toApp, to) {
            try {
                if (!stopped && fromApp === 'ecoenergy' && toApp === 'ecoenergy' && PAGES[from] && PAGES[to] && ours(this._prevTmpltInst) && ours(this._currTmpltInst)) {
                    var snap = this._getBoundTransitionFunction('Snap');
                    if (snap && snap.functionRef && snap.transitionName === 'Snap') { snap.initClass = this._getInitClassForTransition('Snap'); return snap; }
                }
            } catch (error) { report(error); }
            return stockFn.apply(this, arguments);
        };
        t._getTransitionMapException._fuelWrapped = true;
    }
    // Back inside a sub-list returns to the main list instead of leaving the settings.
    // Messages: driver's side from the camera app, pages the user turned off are skipped.
    function installMessages() {
        var send = framework.sendEventToMmui;
        if (!send._fuelWrapped) {
            framework.sendEventToMmui = function (uiaId, eventId) {
                try {
                    if (obdBack && String(eventId).indexOf('Global.Intent') === 0) { global.clearInterval(obdBack); obdBack = null; }
                    if (uiaId === 'ecoenergy' && eventId === 'SelectSwitchView' && !paging) {
                        if (goingBack()) { return undefined; }             // on the way back: one more step would miss the screen
                        goBack = null; skipped = {}; forcesLast = false;
                    }
                    var app = framework.getAppInstance('ecoenergy');
                    if (eventId === 'Global.GoBack' && settingsView.sub && app && framework.getCurrentApp() === 'ecoenergy' && framework.getCurrCtxtId() === 'Settings') {
                        closeSub(app);
                        return undefined;
                    }
                } catch (error) { report(error); }
                return send.apply(this, arguments);
            };
            framework.sendEventToMmui._fuelWrapped = true;
        }
        // Leaving our screens: the stock title and app icon change at the START of the transition, our screen closes at its
        // end. The header goes back to stock together with the title.
        var bar = framework._setStatusBar;
        if (typeof bar === 'function' && !bar._fuelWrapped) {
            framework._setStatusBar = function (uiaId, ctxtId) {
                try { if (uiaId !== 'ecoenergy' || ctxtId === 'Settings') { headerOff(); } } catch (error) { report(error); }
                return bar.apply(this, arguments);
            };
            framework._setStatusBar._fuelWrapped = true;
        }
        var route = framework.routeMmuiMsg;
        if (!route._fuelWrapped) {
            var skips = 0;
            framework.routeMmuiMsg = function (m) {
                // While the framework is busy (a screen change running) it queues the message and later routes the SAME
                // message through framework.routeMmuiMsg again, i.e. through this function: decide only when it is shown
                // now, and once per message. Deciding at queueing time too paged twice per screen.
                var shownNow = this._FWK_STATE_IDLE === undefined || this._frameworkState === this._FWK_STATE_IDLE;
                try {
                    if (shownNow && m && m.msgType === 'ctxtChg' && m.uiaId === 'ecoenergy' && !m._fuelPaged) {
                        m._fuelPaged = true;
                        var off = !stopped && (onTheWay(m.ctxtId) || pageOff(m.ctxtId)), now = new Date().getTime();
                        var again = off && now - (skipped[m.ctxtId] || 0) < SKIP_AGAIN_MS;       // the repeated message
                        if (off && (again || skips < 3)) {
                            if (!again) { skips++; skipped[m.ctxtId] = now; later(pageOn, 0); }
                            if (canHold(m)) {
                                // a repeat that comes after the next screen's first message is only dropped
                                if (!again || (held && held.ctxtId === m.ctxtId)) { hold(m); }
                                return undefined;
                            }
                            skipping = m.ctxtId;           // decided BEFORE the screen is built: it hides its content
                        } else { skips = 0; skipping = null; }
                        held = null;
                    }
                } catch (error) { report(error); }
                try { keepStockRow(m); } catch (error3) { report(error3); }
                // the engine oil level on its way to the stock app; an open control screen shows it with its next engine values
                if (m && m.uiaId === 'vsm' && m.msgId === 'FluidlevelGauge' && m.params && m.params.payload && m.params.payload.Level) {
                    try { oilSignal(m.params.payload.Level); } catch (error4) { report(error4); }
                }
                var r = route.apply(this, arguments);
                try {
                    if (m && m.params && m.params.payload && m.params.payload.SteeringLocation && m.uiaId === 'backupparking') {
                        steering = m.params.payload.SteeringLocation;
                        try { global.localStorage.setItem('mzd-fuel-steering', steering); } catch (ignore) { steering = steering || null; }
                    }
                } catch (error2) { report(error2); }
                return r;
            };
            framework.routeMmuiMsg._fuelWrapped = true;
        }
    }
    // Switched on with this app last open, the stock app first shows its "Loading" dialog (spinner, Applications button)
    // until the car's energy service answers. Then the home screen comes instead, once. Only while the start-up has not
    // reached another app: once the driver is elsewhere (or after BOOT_ANY_MS not in this app), a "Loading" opened by
    // hand stays stock (the first version sent that one home too within 90 s, e.g. in ACC with the engine off).
    var BOOT_HOME_MS = 90000, BOOT_ANY_MS = 15000;
    function bootHome() {
        var t0 = new Date().getTime(), timer = global.setInterval(function () {
            var t = new Date().getTime() - t0, done = stopped || t > BOOT_HOME_MS;
            try {
                var appId = typeof framework.getCurrentApp === 'function' ? framework.getCurrentApp() : null;
                if (!done && appId === 'ecoenergy' && framework.getCurrCtxtId() === 'Loading') {
                    done = true;
                    framework.sendEventToMmui('common', 'Global.IntentHome');
                } else if (appId && appId !== 'ecoenergy' && (appId !== 'system' || t > BOOT_ANY_MS)) {
                    done = true;                       // the start-up went to another app: this app was not the last one
                } else if (appId === 'ecoenergy' && framework.getCurrCtxtId() && framework.getCurrCtxtId() !== 'Loading') {
                    done = true;                       // it loaded by itself
                }
            } catch (error) { report(error); done = true; }
            if (done) { global.clearInterval(timer); }
        }, 500);
    }

    // For the ending screen patch of Fuel Consumption Ending Screen.
    function publish() { global.mzdFuelScreen = { ending_delay: settings.ending_delay }; }

    function installAll() {
        installFuel(); installControl(); installEffect(); installDialog(); installApp(); installSnap();
    }

    function valid(value) {
        return value && typeof value.litres === 'number' && typeof value.km === 'number';
    }
    var tripGot = 0;                                   // time of the last trip answer, or of the screen's opening
    function update() {
        var now = new Date().getTime();
        if (current && current.forces) { tripGot = now; return; }      // under the G Monitor: nothing of it is in view
        if (trip && (now < tripGot || now - tripGot > TRIP_MAX_AGE)) {
            trip = null;
            if (current) { current.changed(); }
        }
        request(function (error, result) {
            waiting = false;
            if (!error) {
                tripGot = new Date().getTime();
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
        tripGot = new Date().getTime();
        refresh = global.setInterval(update, REFRESH);
        update();
    }
    function closed(screen) {
        if (screen && current !== screen) { return; } // an older screen closing after the new one opened
        global.clearInterval(refresh);
        refresh = current = null;
        waiting = false;
    }

    // The framework loads the controls and the app later: hook in when they register.
    function hook() {
        var proto = global.GuiFramework.prototype, ctrl = proto.registerCtrlLoaded, app = proto.registerAppLoaded;
        installAll();
        installMessages();
        // Install BEFORE the stock call: when this control is the last file of a template, the stock
        // registerCtrlLoaded builds the template (and the first control instance) right away.
        proto.registerCtrlLoaded = function (name) {
            if (name === 'FuelConsumptionCtrl' || name === 'EcoStatusCtrl' || name === 'EcoEffectCtrl' || name === 'Dialog3Ctrl') {
                try { installAll(); } catch (error) { report(error); }
            }
            return ctrl.apply(this, arguments);
        };
        proto.registerAppLoaded = function (uiaId) {
            var r = app.apply(this, arguments);
            if (uiaId === 'ecoenergy') { try { installApp(); } catch (error) { report(error); } }
            return r;
        };
        // The app instance exists only after its first start: try again then.
        var tries = 0, timer = global.setInterval(function () {
            tries++;
            try { installApp(); } catch (error) { report(error); }
            var a = framework.getAppInstance && framework.getAppInstance('ecoenergy');
            if ((a && a.constructor.prototype._fuelScreen) || tries > 600 || stopped) { global.clearInterval(timer); }
        }, 1000);
    }

    // New app name "Vehicle Monitor" (Applications row and the screen header) instead of the stock
    // "Fuel Economy Monitor". The hybrid row (EcoenergyAppHEV) keeps its stock name.
    var NAME_IDS = { system: { EcoenergyApp: 1 }, ecoenergy: { SbnTitleId: 1 } };
    var locOwner = null, locStock = null;
    function renameApp() {
        var L = global.Localization && global.Localization.prototype;
        locOwner = L && typeof L.getLocStr === 'function' ? L : framework.localize;
        locStock = locOwner.getLocStr;
        locOwner.getLocStr = function (app, id) {
            var ids = NAME_IDS[app];
            if (ids && ids[id] === 1 && !stopped) { return tr('app_name', 'Vehicle Monitor'); }
            return locStock.apply(this, arguments);
        };
    }
    function renameOff() { if (locOwner && locStock) { locOwner.getLocStr = locStock; locOwner = locStock = null; } }

    // The runtime adds an Applications row for every GUI extension. The settings live in the stock Fuel Economy
    // settings and the OBD menu opens from there, so both rows are hidden (shown again when the resident is disposed).
    var restoreRows = [];
    function hideRows() {
        var hide = runtimeCall('hide');
        if (hide) { restoreRows = [hide(ID), hide(OBD)]; } else { hideAppsRow(); }
    }
    function showRows() {
        if (restoreRows.length) { restoreRows.forEach(function (restore) { restore(); }); } else { appsRow(true); }
    }
    // Cars without the stock screen (North America): the car's configuration (StDis_Eco_Req) makes the energy service
    // report it as not enabled, and the stock Applications list hides its row. That row is the only way into this
    // tweak, and the car's software opens the screen without checking the setting, so the row is kept visible.
    var STOCK_ROW = 'ecoenergy', stockRowHidden = false;
    function keepStockRow(m) {
        var state = m && m.msgId === 'StatusMenuVisible' && m.params && m.params.payload;
        if (stopped || !state || state.appName !== STOCK_ROW || m._fuelRow) { return; }
        m._fuelRow = true;                          // a queued message comes through here twice
        stockRowHidden = state.state !== 'Visible';
        state.state = 'Visible';
    }
    function setStockRow(visible) {
        var sys = framework.getAppInstance && framework.getAppInstance('system');
        var items = sys && sys._masterApplicationDataList && sys._masterApplicationDataList.items, n;
        if (!items) { return false; }
        for (n = 0; n < items.length; n++) {
            if (items[n] && items[n].appData && items[n].appData.appName === STOCK_ROW) {
                if (visible && items[n].appData.isVisible === false) { stockRowHidden = true; }
                items[n].appData.isVisible = visible;
            }
        }
        return true;
    }
    // The message may have come before this resident started.
    function showStockRow() {
        var tries = 0, timer = global.setInterval(function () {
            var done = stopped || ++tries > 120;
            try { done = done || setStockRow(true); } catch (error) { report(error); done = true; }
            if (done) { global.clearInterval(timer); }
        }, 1000);
    }

    // Without hide(): the stock isVisible flag of the rows.
    var APPS_ROW = 'mzd-gui-module-' + ID;
    // The Applications > Vehicle menu has only this tweak's entry and the OBD menu, both in the settings now. It stays
    // when another tweak has an entry there. The runtime numbers its menus in the order of the registry.
    function menuRow() {
        var paths = [], other = false;
        registered().forEach(function (m) {
            var path = '';
            String(m.menuPath || '').split('/').forEach(function (part) {
                if (!part) { return; }
                path += (path ? '/' : '') + part;
                if (paths.indexOf(path) < 0) { paths.push(path); }
            });
            if (path.split('/')[0] === MENU && (path !== MENU || (m.id !== ID && m.id !== OBD))) { other = true; }
        });
        return other || paths.indexOf(MENU) < 0 ? null : 'mzd-gui-menu-' + paths.indexOf(MENU);
    }
    function appsRow(visible) {
        var menu = menuRow();
        var sys = framework.getAppInstance && framework.getAppInstance('system');
        var list = sys && sys._masterApplicationDataList, n, done = false;
        if (!list || !list.items) { return false; }
        for (n = 0; n < list.items.length; n++) {
            if (list.items[n] && list.items[n].appData && (list.items[n].appData.appName === APPS_ROW ||
                    (menu && list.items[n].appData.appName === menu))) {
                list.items[n].appData.isVisible = visible; done = true;
            }
        }
        return done;
    }
    function hideAppsRow() {
        var tries = 0, timer = global.setInterval(function () {
            tries++;
            var hidden = false;
            try { hidden = appsRow(false); } catch (error) { report(error); }
            if (hidden || tries > 120 || stopped) { global.clearInterval(timer); }
        }, 1000);
    }

    function accept(state) {
        var s = copy(DEFAULTS);
        if (state) {
            if (SIDES.indexOf(state.button_side) >= 0) { s.button_side = state.button_side; }
            if (ENDING.indexOf(state.ending_delay) >= 0) { s.ending_delay = state.ending_delay; }
            s.page_control = state.page_control !== false; s.page_effect = state.page_effect !== false; s.page_fuel = state.page_fuel !== false; s.page_g = state.page_g !== false;
            s.tyre_data = state.tyre_data === 'demo' || state.tyre_data === 'obd' ? state.tyre_data : 'off';
            if (state.tyre_target % 1 === 0 && state.tyre_target >= 20 && state.tyre_target <= 35) { s.tyre_target = state.tyre_target; }
            if (tyreMapOk(String(state.tyre_map))) { s.tyre_map = String(state.tyre_map); }
            for (var i = 0; i < GAUGE_KEYS.length; i++) {
                if (GAUGE_CHOICES.indexOf(state[GAUGE_KEYS[i]]) >= 0) { s[GAUGE_KEYS[i]] = state[GAUGE_KEYS[i]]; }
            }
        }
        settings = s;
        publish();
    }

    global.MzdGuiResidents.register(ID, function (context) {
        if (!global.MzdSettingsHost) {
            // settings-host.js did not load. The runtime logs this and the stock screens stay.
            throw new Error('Shared settings code is unavailable.');
        }
        request = function (callback) { context.service.request('trip', {}, callback); };
        ask = function (operation, args, callback) { context.service.request(operation, args, callback); };
        report = function (error) { context.log('Screen failed: ' + String(error && error.message || error)); };
        context.onDispose(function () {
            stopped = true;
            closeGuide();
            dropLeftover();
            closed();
            headerOff();
            coverOff();
            try { showRows(); } catch (error) { report(error); }
            try { if (stockRowHidden) { setStockRow(false); } } catch (error) { report(error); }
            renameOff();
        });
        global.MzdGuiResidents.loadStylesheet('mzd-fuel-consumption-values-css', CSS_URL);
        loadForces();
        publish();
        try { renameApp(); } catch (error) { report(error); }
        hook();
        hideRows();
        showStockRow();
        bootHome();
        host = global.MzdSettingsHost.create(context, {
            prefix: 'fuel-values',
            syncOnStart: true,
            onState: function (state) { accept(state); }
        });
        save = function (key, value) { if (host && typeof host.save === 'function') { host.save(key, value); } };
    });
}(window));
