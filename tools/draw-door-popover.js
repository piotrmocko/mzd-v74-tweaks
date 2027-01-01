/*
 * Draws the images of Open doors popover (usb/tweaks/door-popover/assets/images):
 * the car, each open door and the open trunk as layers of 152 x 176 pixels, and the
 * close icon. The car has the size of the factory parking sensor car.
 *
 *   npm install --no-save @resvg/resvg-js@2.6.2
 *   node tools/draw-door-popover.js usb/tweaks/door-popover/assets/images
 */
'use strict';
const fs = require('fs'), path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const out = process.argv[2];
if (!out) { console.error('usage: draw-door-popover.js OUTPUT_FOLDER'); process.exit(2); }
const W = 152, H = 176, C = 76;
const BODY = 'M76,22 C87,22 94.5,24 97.3,31 C99.8,38 100.2,47 100.2,57 L100.6,120 C100.6,134 99.8,143 97,148 C93.5,152.6 86,153.2 76,153.2 C66,153.2 58.5,152.6 55,148 C52.2,143 51.4,134 51.4,120 L51.8,57 C51.8,47 52.2,38 54.7,31 C57.5,24 65,22 76,22 Z';
const MIRROR = 'M53,62.5 L46.4,64.6 C45.3,65 45.4,66.8 46.6,67 L52.6,67.6 Z';
const both = s => s + `<g transform="translate(${2 * C},0) scale(-1,1)">${s}</g>`;
const defs = `<defs>
<linearGradient id="body" x1="0" x2="1"><stop offset="0" stop-color="#7d8790"/><stop offset=".07" stop-color="#c3cad0"/><stop offset=".2" stop-color="#eef1f4"/><stop offset=".5" stop-color="#ffffff"/><stop offset=".8" stop-color="#eef1f4"/><stop offset=".93" stop-color="#c3cad0"/><stop offset="1" stop-color="#7d8790"/></linearGradient>
<linearGradient id="ends" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5d6770" stop-opacity=".75"/><stop offset=".07" stop-color="#8a949d" stop-opacity="0"/><stop offset=".92" stop-color="#8a949d" stop-opacity="0"/><stop offset="1" stop-color="#4d565e" stop-opacity=".8"/></linearGradient>
<linearGradient id="roof" x1="0" x2="1"><stop offset="0" stop-color="#cfd6dc"/><stop offset=".25" stop-color="#fdfefe"/><stop offset=".75" stop-color="#fdfefe"/><stop offset="1" stop-color="#cfd6dc"/></linearGradient>
<linearGradient id="glass" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#39434d"/><stop offset=".5" stop-color="#151a1f"/><stop offset="1" stop-color="#0a0d10"/></linearGradient>
<linearGradient id="door" x1="1" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff7a3a"/><stop offset=".5" stop-color="#ff4d18"/><stop offset="1" stop-color="#d92f08"/></linearGradient>
<linearGradient id="lid" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff8347"/><stop offset=".55" stop-color="#ff4d18"/><stop offset="1" stop-color="#cf2c07"/></linearGradient>
<filter id="near" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feMorphology operator="dilate" radius="2"/><feGaussianBlur stdDeviation="2.2"/></filter>
<filter id="far" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feMorphology operator="dilate" radius="3"/><feGaussianBlur stdDeviation="6"/></filter>
<mask id="outside" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><path d="${BODY}" fill="#000"/></mask></defs>`;
const shadow = shape => `<g filter="url(#far)" opacity=".8">${shape}</g><g filter="url(#near)" opacity=".85">${shape}</g>`;
const svg = s => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}${s}</svg>`;

const car = shadow(`<path d="${BODY}"/>` + both(`<path d="${MIRROR}"/>`)) +
    both(`<path d="${MIRROR}" fill="#dfe4e8" stroke="#59636c" stroke-width=".5"/>`) +
    `<path d="${BODY}" fill="url(#body)"/><path d="${BODY}" fill="url(#ends)"/><path d="${BODY}" fill="none" stroke="#4b545c" stroke-width=".7"/>` +
    // bonnet creases, lamps
    both(`<path d="M60,54 C60.5,44 63,34 67,27" fill="none" stroke="#a9b2ba" stroke-width=".8"/>
      <path d="M55.3,33.5 C57,28 60,25.6 64,24.6 C62,28 59,31.5 55.2,36 Z" fill="#dbe9f5" stroke="#6b757e" stroke-width=".5"/>
      <path d="M54.2,143 C55.5,147.5 58,150 62.5,151 L62,148.4 C59,147.4 56.6,145.4 54.6,140.6 Z" fill="#b3261a"/>`) +
    `<path d="M69,23.4 L83,23.4 L81,25.6 L71,25.6 Z" fill="#2a3036"/>` +
    // glass
    `<path d="M57.3,59.5 C68,54.2 84,54.2 94.7,59.5 L90.4,75 C81,72.6 71,72.6 61.6,75 Z" fill="url(#glass)"/>` +
    `<path d="M62,110 C71,112 81,112 90,110 L93.2,123 C82,126.6 70,126.6 58.8,123 Z" fill="url(#glass)"/>` +
    both(`<path d="M56,63.5 L60.3,77 L60.6,108.6 L57,120 C55,112 54.6,101 54.6,90 C54.6,80 55,71 56,63.5 Z" fill="url(#glass)"/>
      <path d="M54.8,92 L60.5,92" stroke="#c9d0d6" stroke-width="1"/>`) +
    `<path d="M61.8,76.4 C71,74 81,74 90.2,76.4 L89.8,108.6 C81,110.6 71,110.6 62.2,108.6 Z" fill="url(#roof)"/>` +
    // trunk lid seam
    `<path d="M58.6,127 C59,136 60,142.5 62.4,146.2 C71,148 81,148 89.6,146.2 C92,142.5 93,136 93.4,127" fill="none" stroke="#98a2ab" stroke-width=".8"/>`;

// Left doors; the right ones are mirrored. Hinge at the front edge, seen from above and behind.
function door(y, x) {
    const outline = `M${x + .6},${y} L26,${y + 9.6} C24.4,${y + 10.2} 23.8,${y + 11.2} 24.2,${y + 12.6} L27.4,${y + 23} C27.9,${y + 24.4} 29,${y + 24.8} 30.4,${y + 24.2} L${x + .8},${y + 14.6} Z`;
    return { outline, sill: `<path d="M${x - .5},${y} L${x + 3.2},${y} L${x + 3.4},${y + 24.6} L${x - .5},${y + 24.6} Z" fill="#0b0d0f"/>`,
        art: `<path d="${outline}" fill="url(#door)"/>` +
        `<path d="M${x - 2},${y + 2.6} L27,${y + 11.4} L28.8,${y + 17} L${x - 2},${y + 7.4} Z" fill="#16110f"/>` +
        `<path d="M30.6,${y + 19.6} L${x - 2},${y + 10.8}" stroke="#a82205" stroke-width="1" fill="none"/>` +
        `<path d="${outline}" fill="none" stroke="#ffb08a" stroke-width=".6"/>` };
}
function doorLayer(y, right) {
    const d = door(y, 52), flip = right ? `<g transform="translate(${2 * C},0) scale(-1,1)">` : '<g>';
    return `${flip}<g mask="url(#outside)">${shadow(`<path d="${d.outline}"/>`)}</g>${d.sill}${d.art}</g>`;
}
const LID = 'M57.6,119.5 C69,116 83,116 94.4,119.5 L95.6,129 C95.6,130.4 94.8,131 93.4,130.8 C82,128.6 70,128.6 58.6,130.8 C57.2,131 56.4,130.4 56.4,129 Z';
const trunk = `<path d="M57.4,126 L94.6,126 C94.2,136 93,143.4 90.4,147 C81,149 71,149 61.6,147 C59,143.4 57.8,136 57.4,126 Z" fill="#090b0d"/>` +
    `<path d="${LID}" fill="url(#lid)"/><path d="M60,122.6 C70,119.6 82,119.6 92,122.6" stroke="#b92806" stroke-width=".9" fill="none"/><path d="${LID}" fill="none" stroke="#ffb08a" stroke-width=".6"/>`;
const layers = { car, front_left: doorLayer(65, false), front_right: doorLayer(65, true), rear_left: doorLayer(92.4, false), rear_right: doorLayer(92.4, true), trunk };
for (const [name, art] of Object.entries(layers)) {
    fs.writeFileSync(path.join(out, name + '.png'), new Resvg(svg(art)).render().asPng());
}
const close = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter></defs><circle cx="24" cy="24" r="19" filter="url(#b)"/><circle cx="24" cy="24" r="17" fill="#15181b" stroke="#e8ecef" stroke-width="1.6"/><path d="M17.5,17.5 L30.5,30.5 M30.5,17.5 L17.5,30.5" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>`;
fs.writeFileSync(path.join(out, 'close.png'), new Resvg(close).render().asPng());
