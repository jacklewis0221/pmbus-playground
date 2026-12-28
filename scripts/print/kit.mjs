// Shared look for the printed sheets: fonts, colours and the little drawings.
// Everything is embedded, so a sheet is one self-contained HTML string.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const data = (path, type) => `data:${type};base64,${readFileSync(root + path).toString('base64')}`;
const font = (path) => `url(${data(`node_modules/${path}`, 'font/woff2')}) format('woff2')`;
const art = (name) => data(`scripts/print/${name}.webp`, 'image/webp');
/** A building from the town. */
export const picture = (name) => data(`src/assets/art/${name}.webp`, 'image/webp');

export const SITE = 'https://jacklewis0221.github.io/pmbus-playground/';
export const link = (url, text = url) => `<a href="${url}">${text}</a>`;

const css = `
@font-face { font-family: Lilita; src: ${font('@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2')}; }
@font-face { font-family: Nunito; font-weight: 200 1000; src: ${font('@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2')}; }
@font-face { font-family: Cousine; font-weight: 700; src: ${font('@fontsource/cousine/files/cousine-latin-700-normal.woff2')}; }
@page { size: Letter; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { color: #112f3e; font: 500 11.3pt/1.4 Nunito, sans-serif; }
h1, h2, h3, .d { font-family: Lilita, sans-serif; font-weight: 400; line-height: 1.12; }
h1 { font-size: 25pt; }
h2 { font-size: 17pt; color: #006e68; }
h3 { font-size: 13pt; }
a { color: #205b82; overflow-wrap: anywhere; }
b { font-weight: 800; }
ul, ol { list-style: none; }
.m { font-family: Cousine, monospace; font-weight: 700; }
sup { font-size: .68em; line-height: 0; }

.sheet { position: relative; display: flex; flex-direction: column; width: 8.5in; height: 11in; padding: .36in .55in .6in; overflow: hidden; break-after: page; }
.sheet:last-child { break-after: auto; }
.top { display: flex; align-items: center; gap: 9pt; padding-bottom: 7pt; border-bottom: 2.5pt solid #112f3e; }
.top svg { width: 34pt; height: 24pt; }
.top b { font: 400 14pt/1 Lilita; }
.top span { margin-left: auto; color: #3e5a63; font-size: 10pt; font-weight: 700; }
.foot { position: absolute; left: .55in; right: .55in; bottom: .3in; display: flex; justify-content: space-between; color: #3e5a63; font-size: 9pt; font-weight: 600; }

.q { display: grid; grid-template-columns: 27pt 1fr; gap: 0 9pt; }
.q > div { min-width: 0; }
.n { display: grid; place-items: center; width: 26pt; height: 26pt; border: 2pt solid #08212e; border-radius: 50%; background: #f7bb42; font: 400 14pt/1 Lilita; }
.q h3 { display: flex; align-items: baseline; gap: 8pt; min-height: 26pt; align-items: center; }
.tagm { padding: 2pt 7pt 2.5pt; border-radius: 5pt; background: #d9efe6; color: #064f51; font: 800 9pt/1.1 Nunito; white-space: nowrap; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 7pt 12pt; }
.line { display: inline-block; min-width: 60pt; height: 19pt; border-bottom: 1.4pt solid #112f3e; vertical-align: -3pt; }
.lines i { display: block; height: 22pt; border-bottom: 1.2pt solid #7d939b; }
.box { display: inline-grid; place-items: center; height: 27pt; min-width: 34pt; padding: 0 8pt; border: 1.8pt solid #08212e; border-radius: 6pt; background: #fff; font-size: 13pt; vertical-align: middle; }
.box.f { background: #ffe6ad; }
.box.a { background: #d9efe6; color: #064f51; }

/* Bits */
.bits { display: inline-grid; grid-auto-flow: column; gap: 0 2pt; }
.bits > span { display: grid; justify-items: center; gap: 1.5pt; }
.bits small { color: #3e5a63; font: 700 7.4pt/1 Nunito; }
.bits i { display: grid; place-items: center; width: 21.5pt; height: 23pt; border: 1.6pt solid #08212e; border-radius: 4pt; background: #fff; font: 700 13pt/1 Cousine; }
.bits > span:nth-child(4n + 1):not(:first-child) { margin-left: 5pt; }
.bits > span:nth-child(8n + 1):not(:first-child) { margin-left: 11pt; }
.bits i.on { background: #f7bb42; }
.bits i.hit { border-color: #ab3621; box-shadow: 0 0 0 1.8pt #ab3621; }
.bits.s5 > span:nth-child(n) { margin-left: 0; }
.bits.s5 > span:nth-child(6) { margin-left: 13pt; }

/* Levers, drawn the way they stand on the screen */
.lev { display: inline-flex; gap: 6pt; }
.lev > div { display: flex; gap: 3pt; padding: 5pt 5pt 6pt; border-radius: 7pt; background: #f1e8d2; }
.lev span { display: grid; justify-items: center; gap: 3pt; width: 29pt; }
.lev small { font: 800 9pt/1 Nunito; color: #3e5a63; }
.lev em { position: relative; width: 12pt; height: 27pt; border: 1.6pt solid #08212e; border-radius: 7pt; background: #dfe6e3; }
.lev em::after { content: ''; position: absolute; left: 50%; bottom: -2pt; width: 15pt; height: 15pt; margin-left: -7.5pt; border: 1.6pt solid #08212e; border-radius: 50%; background: #fff; }
.lev em.up::after { bottom: auto; top: -2pt; background: #f7bb42; }
.lev i { display: grid; place-items: center; width: 23pt; height: 23pt; border: 1.6pt solid #08212e; border-radius: 4pt; background: #fff; font: 700 13pt/1 Cousine; }

/* Train */
.train { display: flex; align-items: flex-end; gap: 5pt; }
.train img { width: 98pt; margin-bottom: 13pt; }
.car { width: 82pt; text-align: center; }
.car u { position: relative; display: block; height: 40pt; border: 1.8pt solid #08212e; border-radius: 6pt 6pt 3pt 3pt; background: #e0edf5; text-decoration: none; }
.car u::before { content: ''; position: absolute; inset: 0 0 auto; height: 8pt; border-bottom: 1.8pt solid #08212e; border-radius: 4pt 4pt 0 0; background: #9fc3da; }
.car.chip u { background: #d9efe6; }
.car.chip u::before { background: #8ccfb8; }
.car u span { position: absolute; left: 50%; bottom: 5pt; display: grid; place-items: center; width: 44pt; height: 21pt; border: 1.6pt solid #08212e; border-radius: 4pt; background: #fff; font: 700 14pt/1 Cousine; transform: translateX(-50%); }
.car u span.a { background: #f7bb42; }
.car s { display: flex; justify-content: space-around; height: 11pt; margin-top: -4pt; text-decoration: none; }
.car s::before, .car s::after { content: ''; width: 11pt; height: 11pt; border: 1.8pt solid #08212e; border-radius: 50%; background: #fff; z-index: 1; }
.car small { display: block; margin-top: 3pt; font: 700 8.6pt/1.15 Nunito; color: #3e5a63; }

table { width: 100%; border-collapse: collapse; font-size: 10.4pt; line-height: 1.36; }
th { padding: 4pt 7pt; background: #112f3e; color: #fcf8ee; font: 400 11pt/1.2 Lilita; text-align: left; }
td { padding: 5.5pt 7pt; border-bottom: 1pt solid #c9d5d6; vertical-align: top; }
.note { padding: 8pt 11pt; border-radius: 8pt; background: #f6eed9; font-size: 10.6pt; line-height: 1.38; }
`;

export const mark = `<svg viewBox="70 42 98 68" aria-hidden="true"><path d="M76 66h86M83 76h72M90 86h58" stroke="#3a80ad" stroke-width="5" stroke-linecap="round"/><circle cx="119" cy="76" r="28" fill="#f7bb42" stroke="#08212e" stroke-width="3"/><circle cx="119" cy="76" r="22" fill="#112f3e"/><path transform="translate(119 76) scale(.5667)" d="M7-29-21 5H-3L-12 29 22-8H4L15-29Z" fill="#f7bb42"/></svg>`;

export const sheet = (title, n, of, body, note = `PMBus Playground: ${link(SITE, SITE.replace('https://', '').replace(/\/$/, ''))}`) => `
<section class="sheet">
  <header class="top">${mark}<b>PMBus Playground</b><span>${title}, page ${n} of ${of}</span></header>
  ${body}
  <footer class="foot"><span>${note}</span><span>Free to copy for class</span></footer>
</section>`;

export const page = (title, sheets, extra = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${css}${extra}</style></head><body>${sheets.join('')}</body></html>`;

/** Value boxes for bits. Pass `value` to fill them in, or leave it out for a blank row. */
export function bits({ width = 8, value = null, places = true, hit = null, split = false, on = true }) {
  const cells = Array.from({ length: width }, (_, i) => {
    const bit = width - 1 - i;
    const b = value === null ? '' : (value >> bit) & 1;
    return `<span>${places ? `<small>${places === 'number' ? bit : 2 ** bit}</small>` : ''}<i class="${on && b === 1 ? 'on' : ''} ${hit === bit ? 'hit' : ''}">${b}</i></span>`;
  });
  return `<span class="bits ${split ? 's5' : ''}">${cells.join('')}</span>`;
}

/** The seven address levers, standing as they do for `value`. */
export function levers(value, filled = false) {
  const one = (bit) => `<span><small>${2 ** bit}</small><em class="${(value >> bit) & 1 ? 'up' : ''}"></em><i>${filled ? (value >> bit) & 1 : ''}</i></span>`;
  return `<span class="lev"><div>${[6, 5, 4].map(one).join('')}</div><div>${[3, 2, 1, 0].map(one).join('')}</div></span>`;
}

/** A row of wagons. Each is [plate, label, driver, isAnswer]. */
export const train = (cars, engine = true) => `<div class="train">${engine ? `<img src="${pip()}" alt="">` : ''}${cars.map(([plate, label, driver, answer]) => `<div class="car ${driver ?? ''}"><u><span class="${answer ? 'a' : ''}">${plate}</span></u><s></s><small>${label}</small></div>`).join('')}</div>`;

export const pip = () => art('pip-engine');
export const teach = () => art('pip-teach');
export const cheer = () => art('pip-cheer');

export const q = (n, title, tag, body) => `<div class="q"><span class="n">${n}</span><div><h3>${title}${tag ? `<span class="tagm">${tag}</span>` : ''}</h3>${body}</div></div>`;
export const line = (w = 60) => `<span class="line" style="min-width:${w}pt"></span>`;
