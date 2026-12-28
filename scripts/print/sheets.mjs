// One-page data sheets for the three made-up chips. The numbers come from
// sheet-data.ts, which reads them off the simulation. Only the words live here.

import { SITE, link, page, picture, sheet, train } from './kit.mjs';

const extra = `
h3 { display: flex; align-items: center; gap: 5pt; font-size: 12pt; }
.sheet { padding-top: .26in; }
.k { display: inline-grid; place-items: center; flex: none; width: 15pt; height: 15pt; border: 1.5pt solid #08212e; border-radius: 50%; background: #f7bb42; color: #112f3e; font: 400 9pt/1 Lilita; }

.head { display: grid; grid-template-columns: auto 1fr 134pt auto; gap: 13pt; align-items: center; margin: 6pt 0 7pt; }
.head h1 { font-size: 29pt; line-height: 1; }
.head .what { margin-top: 2pt; font-size: 11.4pt; font-weight: 700; line-height: 1.25; }
.made { display: inline-block; margin-top: 5pt; padding: 2pt 7pt 2.5pt; border-radius: 5pt; background: #fbddd0; color: #ab3621; font-size: 9.2pt; font-weight: 800; line-height: 1.2; }
.house { position: relative; display: block; height: 74pt; }
.house img { height: 100%; display: block; }
.house img + img { position: absolute; inset: 0; }
.house svg { position: absolute; left: 50%; bottom: 84.9%; width: 132%; transform: translate(-50%, 50%); }
.house.mill { height: 62pt; margin: 12pt 10pt 0; }
.addr { padding: 6pt 9pt 7pt; border: 1.8pt solid #08212e; border-radius: 9pt; background: #fff7e0; }
.addr b.m { display: block; margin: 1pt 0 2pt; font-size: 20pt; line-height: 1.1; }
.addr p { font-size: 9pt; line-height: 1.32; }
.ic text { font: 700 8px Cousine; fill: #112f3e; }
.ic .no { font-size: 6.8px; text-anchor: middle; }
.ic .part { font: 400 14px Lilita; fill: #fcf8ee; text-anchor: middle; }

.cols { display: grid; grid-template-columns: 1fr 153pt; gap: 11pt; align-items: start; }
.cols > * { min-width: 0; }
.reg { font-size: 8.2pt; line-height: 1.15; }
.reg th { padding: 3pt 3pt; font: 400 8.8pt/1.15 Lilita; white-space: nowrap; }
.reg .sub th { padding: 0 3pt 2.5pt; color: #b9d3da; font: 700 7.6pt/1 Nunito; }
.reg th .k { width: 12.5pt; height: 12.5pt; margin-right: 3pt; border-width: 1.2pt; font-size: 7.6pt; vertical-align: middle; }
.reg td { padding: 0 3pt; height: var(--row); border-bottom-width: .7pt; vertical-align: middle; white-space: nowrap; }
.reg tr:nth-child(even) td { background: #f4f7f6; }
.reg .m { font-size: 7.4pt; letter-spacing: -.02em; }
.reg td:first-child { font-size: 8.4pt; color: #205b82; }
.reg .mid, .reg [colspan='2'].m { text-align: center; }
.two th, .two td { padding-inline: 2.4pt; }
.reg .dim { color: #55696f; }
.fan .reg { font-size: 9.3pt; }
.fan .reg .m { font-size: 8.6pt; }
.fan .reg td:first-child { font-size: 9.5pt; }
.under { margin-top: 5pt; color: #3e5a63; font-size: 9pt; line-height: 1.34; }

aside { display: grid; gap: 7pt; }
aside > div, .write { padding: 6pt 9pt 7pt; border-radius: 9pt; background: #eef4f2; }
.write { margin-top: 8pt; }
.write dl { display: grid; grid-template-columns: auto 1fr; gap: 3.5pt 9pt; margin-top: 4pt; font-size: 9pt; line-height: 1.33; }
.write dt { font: 700 8pt/1.5 Cousine; }
.write .m { font-size: 8.5pt; }
aside p, aside li { font-size: 9pt; line-height: 1.33; }
aside p { margin-top: 3.5pt; }
aside li { position: relative; margin-top: 3pt; padding-left: 9pt; }
aside li::before { content: ''; position: absolute; left: 0; top: 4pt; width: 4pt; height: 4pt; border-radius: 50%; background: #006e68; }
aside .m { font-size: 8.5pt; }
aside .try, .talk { background: #fff1cf; }
.sum { display: flex; flex-wrap: wrap; align-items: center; gap: 4pt; margin-top: 5pt; font-size: 9pt; font-weight: 700; }
.sum .box { height: 19pt; min-width: 0; padding: 0 5pt; border-width: 1.4pt; border-radius: 4.5pt; font-size: 9.6pt; }

.talk { margin-top: 8pt; padding: 6pt 12pt 6pt; border-radius: 10pt; }
.talk p { margin-top: 2pt; font-size: 10pt; line-height: 1.34; }
.talk .train { margin-top: 4pt; }
.talk .train img { width: 82pt; margin-bottom: 12pt; }
.talk .car u { height: 36pt; }
.talk .car { width: 76pt; }
.wiring { margin-top: 7pt; }
.wiring svg { display: block; width: 88%; margin: 2pt auto 0; }
.wiring text { font: 700 9px Cousine; fill: #112f3e; }
.wiring .big { font: 400 17px Lilita; text-anchor: middle; }
`;

const k = (n) => `<span class="k">${n}</span>`;
const m = (text) => `<span class="m">${text}</span>`;
const byte = (n) => n.toString(16).toUpperCase().padStart(2, '0');
const pow = (n) => `2<sup>${n < 0 ? '−' : ''}${Math.abs(n)}</sup>`;

const SAILS = `<svg viewBox="-60 -60 120 120">${[20, 110, 200, 290].map((a) => `<g transform="rotate(${a})" stroke="#08212e" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"><path d="M0-6V-57" stroke-width="4.4"/><path d="M1.5-14H15V-56H1.5Z" fill="#fcf0d2"/><path d="M1.5-24.5H15M1.5-35H15M1.5-45.5H15M8.2-14V-56" stroke-width="1.5" stroke="#8e6d3a"/><path d="M1.5-14H15V-56H1.5Z" fill="none"/></g>`).join('')}<circle r="7.5" fill="#f7bb42" stroke="#08212e" stroke-width="2.6"/></svg>`;

/** The package from above. Pin 1 is by the dot, and the count goes round against the clock. */
function chip(part, left, right) {
  const [pitch, w, top, side] = [15, 62, 4, 60];
  const h = Math.max(left.length, right.length) * pitch + 7;
  const pin = (label, i, east) => {
    const y = top + 11 + i * pitch;
    const n = east ? left.length + right.length - i : i + 1;
    const x = east ? side + w : side - 12;
    return `<rect x="${x}" y="${y - 4.6}" width="12" height="9.2" fill="#dfe6e3" stroke="#08212e" stroke-width="1.2"/><text class="no" x="${x + 6}" y="${y + 2.2}">${n}</text><text x="${east ? x + 15 : x - 3}" y="${y + 2.6}" text-anchor="${east ? 'start' : 'end'}">${label}</text>`;
  };
  return `<svg class="ic" width="${2 * side + w}pt" height="${h + 8}pt" viewBox="0 0 ${2 * side + w} ${h + 8}">${left.map((l, i) => pin(l, i, false)).join('')}${right.map((l, i) => pin(l, i, true)).join('')}<rect x="${side}" y="${top}" width="${w}" height="${h}" rx="5" fill="#112f3e" stroke="#08212e" stroke-width="1.6"/><circle cx="${side + 8}" cy="${top + 8}" r="2.4" fill="#f7bb42"/><text class="part" x="${side + w / 2}" y="${top + h / 2 + 4}">${part}</text></svg>`;
}

/** How FAN1 sits between the host and a fan. */
const WIRING = `<svg viewBox="0 0 366 96">
  <g fill="none" stroke="#08212e" stroke-width="1.8"><path d="M66 27H150M66 48H150M66 69H150M226 35H290M226 61H290"/></g>
  <rect x="2" y="14" width="64" height="68" rx="8" fill="#e0edf5" stroke="#08212e" stroke-width="2"/><text class="big" x="34" y="52">Host</text>
  <rect x="150" y="14" width="76" height="68" rx="6" fill="#112f3e" stroke="#08212e" stroke-width="2"/><text class="big" x="188" y="52" style="fill:#fcf8ee">FAN1</text>
  <text x="108" y="22" text-anchor="middle">SCL</text><text x="108" y="43" text-anchor="middle">SDA</text><text x="108" y="64" text-anchor="middle">SMBALERT#</text>
  <text x="258" y="30" text-anchor="middle">PWM</text><text x="258" y="56" text-anchor="middle">TACH</text>
  <circle cx="326" cy="48" r="36" fill="#d9efe6" stroke="#08212e" stroke-width="2"/>
  ${[0, 90, 180, 270].map((a) => `<path transform="rotate(${a} 326 48)" d="M326 48c-13-6-16-22-6-30 12 2 17 16 6 30z" fill="#2f9a92" stroke="#08212e" stroke-width="1.6" stroke-linejoin="round"/>`).join('')}
  <circle cx="326" cy="48" r="6" fill="#f7bb42" stroke="#08212e" stroke-width="1.8"/>
</svg>`;

const volts = (ruler, mode) => `<p><b>ULINEAR16</b> is for output volts. Volts = count ÷ ${ruler}, because VOUT_MODE is ${m(mode)}.</p>`;
const linear11 = (other) => `<p><b>LINEAR11</b> is for ${other}numbers. The top five bits are the exponent N and the other eleven are the count Y, both with a sign. <span style="white-space:nowrap">Value = Y × 2<sup>N</sup>.</span></p>`;
const REST = `<p>In <b>bits</b> and <b>flags</b>, each bit has its own job. A flag at 1 is up. <b>Letters</b> are ASCII, after a byte that counts them.</p>`;
const UNKNOWN = `Any other code gets a NACK and raises STATUS_CML bit 7.`;
const PEC = `PEC is optional. A wrong check byte gets a NACK.`;
const FLAGS = `A new flag pulls SMBALERT# low and stays up until cleared.`;
const LATCH = `After a fault shutdown it stays off until you send off, then on.`;
const MAX = `VOUT_COMMAND stops at VOUT_MAX and raises STATUS_VOUT bit 3.`;
const SWITCH = ['OPERATION', `${m('80h')} on, ${m('00h')} off, ${m('40h')} off gently, ${m('98h')} low test, ${m('A8h')} high test.`];

const CHIPS = {
  fan: {
    what: 'Fan controller',
    art: ['windmill'],
    pins: [['SCL', 'SDA', 'SMBALERT#', 'GND'], ['VDD', 'VFAN', 'PWM', 'TACH']],
    row: 15,
    formats: linear11('') + REST,
    write: [['FAN_COMMAND_1', 'Any LINEAR11 number from 0 to 6000 rpm.']],
    live: 'Expect a speed close to FAN_COMMAND_1.',
    rules: [UNKNOWN, `A speed outside 0 to 6000 rpm gets a NACK and raises STATUS_CML bit 6.`, `A stuck fan raises STATUS_FANS_1_2 bit 7.`, `No PEC. It refuses a check byte in a write, and sends FF in its place in a read.`, FLAGS],
  },
  reg: {
    what: 'Two-output regulator',
    art: ['town-cpu'],
    pins: [['SCL', 'SDA', 'SMBALERT#', 'GND'], ['VIN', 'VOUT0', 'VOUT1', 'GND']],
    row: 12.1,
    formats: volts(512, '17h') + linear11('other ') + REST,
    write: [['PAGE', `${m('00h')} processor, ${m('01h')} memory, ${m('FFh')} both (reads give output 0).`], SWITCH],
    live: 'READ_VOUT should land close to VOUT_COMMAND.',
    rules: [UNKNOWN, MAX, LATCH, PEC, FLAGS],
  },
  light: {
    what: 'Single-output supply',
    art: ['town-io'],
    pins: [['SCL', 'SDA', 'SMBALERT#'], ['VIN', 'VOUT', 'GND']],
    row: 13,
    formats: volts(4096, '14h') + linear11('other ') + REST,
    write: [SWITCH],
    live: 'READ_VOUT should land close to VOUT_COMMAND.',
    rules: [UNKNOWN, `One output, so no PAGE.`, MAX, LATCH, PEC, FLAGS],
  },
};

const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/** Levels that leave the same commands open share a sentence. */
function locks(d) {
  const [, ...levels] = d.locks;
  const groups = new Map();
  for (const { level, open } of levels) groups.set(open.join(), { open, levels: [...(groups.get(open.join())?.levels ?? []), `${level}h`] });
  const says = [...groups.values()].map((g) => `${listed(g.levels.map(m))} ${g.levels.length > 1 ? 'leave' : 'leaves'} ${g.open.length ? `only ${listed(g.open)}` : 'nothing'} open.`);
  return ['WRITE_PROTECT', `${m('00h')} locks nothing. ${says.join(' ')} A locked write gets an ACK and does nothing. Writing ${m('00h')} always unlocks.`];
}

const writes = (rows) => `<div class="write"><h3>What to write</h3><dl>${rows.map(([name, how]) => `<dt>${name}</dt><dd>${how}</dd>`).join('')}</dl></div>`;

function table(d, row) {
  const two = d.rows.some((r) => r.start.length > 1);
  const body = d.rows.map((r) => {
    const cell = (text, span = 1) => `<td class="m ${/h$|“/.test(text) ? '' : 'dim'}"${span > 1 ? ` colspan="${span}"` : ''}>${text}</td>`;
    return `<tr><td class="m">${r.code}</td><td class="m">${r.name}</td><td>${r.what}</td><td class="mid">${r.access}</td><td class="mid">${r.bytes}</td><td>${r.format}</td>${r.start.length > 1 ? r.start.map((s) => cell(s)).join('') : cell(r.start[0], two ? 2 : 1)}</tr>`;
  });
  const sub = two ? '<tr class="sub"><th colspan="6"></th><th>output 0</th><th>output 1</th></tr>' : '';
  return `<table class="reg ${two ? 'two' : ''}" style="--row:${row}pt"><tr><th colspan="2">${k(2)}Code and command</th><th>What it is for</th><th class="mid">R/W</th><th class="mid">Bytes</th><th>${k(3)}Format</th><th${two ? ' colspan="2"' : ''}>${k(4)}Starts at</th></tr>${sub}${body.join('')}</table>`;
}

export function dataSheet(id, d) {
  const c = CHIPS[id];
  const e = d.example;
  const [w, r] = [d.address << 1, (d.address << 1) | 1].map(byte);
  const bits = d.address.toString(2).padStart(7, '0');
  const code = d.rows.find((x) => x.name === e.name).code;

  const head = `<div class="head">
    <div class="house ${id === 'fan' ? 'mill' : ''}">${c.art.map((a) => `<img src="${picture(`${a}-dark`)}" alt=""><img src="${picture(`${a}-lit`)}" alt="">`).join('')}${id === 'fan' ? SAILS : ''}</div>
    <div><h1>${d.part}</h1><p class="what">${c.what}</p><span class="made">Made up, not for sale</span></div>
    <div class="addr"><h3>${k(1)}Address</h3><b class="m">0x${byte(d.address)}</b><p>${bits.slice(0, 3)} ${bits.slice(3)} in bits. On the wire, ${m(w)} to write and ${m(r)} to read. No pin changes it.</p></div>
    ${chip(d.part, ...c.pins)}
  </div>`;

  const formats = `<div><h3>${k(3)}Formats</h3>${c.formats}</div>`;
  const starts = `<div><h3>${k(4)}Start values</h3><p>The h means hex. The big end is printed first, like ${m(e.start)}. The wire sends the small end first: ${m(e.wire)}.</p><p><b>Live</b> is measured when you ask. ${c.live}</p></div>`;
  const rules = `<div><h3>How it behaves</h3><ul>${c.rules.map((x) => `<li>${x}</li>`).join('')}</ul></div>`;

  const where = d.rows.some((x) => x.start.length > 1) ? ' on output 0' : '';
  const ruler = 2 ** -e.exponent;
  const small = `<div class="try"><h3>Predict one</h3><p>What will ${e.name} say${where}?</p>
    <p class="sum"><span class="box m">${e.start}</span> swap <span class="box a m">${e.wire.split(' ')[0]}</span><span class="box a m">${e.wire.split(' ')[1]}</span></p>
    <p class="sum">${e.count} ÷ ${ruler} = <span class="box f m">${e.value}</span></p></div>`;

  const talk = `<div class="talk"><h3>Predict one: what will ${e.name} say?</h3>
    <p>The table says ${m(e.start)}, so expect ${m(e.wire)}. In bits, ${m(e.start)} is ${m(`${e.bits.slice(0, 5)} ${e.bits.slice(5)}`)}: exponent ${e.exponent}, count ${e.count}. And ${e.count} × ${pow(e.exponent)} = <b>${e.value}</b>.</p>
    ${train([[w, `${d.part}, writing`, 'host'], [code, e.name, 'host'], [r, `${d.part}, reading`, 'host'], [e.wire.split(' ')[0], 'low byte', 'chip', true], [e.wire.split(' ')[1], 'high byte', 'chip', true]])}</div>`;
  const wiring = `<div class="wiring"><h3>How it connects</h3>${WIRING}<p class="under">PWM sets the speed and TACH counts the turns. Each of the three bus wires needs a <span style="white-space:nowrap">pull-up</span> resistor, because chips only ever pull them low.</p></div>`;

  const body = id === 'fan'
    ? `${head}<div class="cols fan"><div>${table(d, c.row)}${writes([...c.write, locks(d)])}${wiring}</div><aside>${formats}${starts}${rules}</aside></div>${talk}`
    : `${head}<div class="cols"><div>${table(d, c.row)}${writes([...c.write, locks(d)])}</div><aside>${formats}${starts}${small}${rules}</aside></div>`;
  return page(`${d.part} data sheet`, [sheet(`${d.part} data sheet`, 1, 1, body, `A made-up chip for the PMBus Playground: ${link(SITE, SITE.replace('https://', '').replace(/\/$/, ''))}`)], extra);
}
