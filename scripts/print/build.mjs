// Makes the PDFs in public/print. Needs Playwright, which is not part of the normal
// install: npm i --no-save playwright && npx playwright install chromium

import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { dataSheet } from './sheets.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const out = fileURLToPath(new URL('../../public/print/', import.meta.url));
mkdirSync(out, { recursive: true });

const printed = await Promise.all([['student-worksheet', './worksheet.mjs'], ['answer-key', './key.mjs'], ['lesson-plan', './plan.mjs']].map(async ([name, file]) => [name, (await import(file)).default]));

// The data sheets print what the simulated chips hold. A copy goes into sheets.json,
// so that a test can tell when the chips have moved on and the PDFs have not.
const { module } = await runnerImport(fileURLToPath(new URL('./sheet-data.ts', import.meta.url)));
const sheets = Object.fromEntries(module.MADE_UP.map((id) => [id, module.sheetData(id)]));
writeFileSync(new URL('./sheets.json', import.meta.url), `${JSON.stringify(sheets, null, 1)}\n`);
for (const [id, data] of Object.entries(sheets)) printed.push([`${data.part.toLowerCase()}-data-sheet`, dataSheet(id, data)]);

const only = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chromium' });
const tab = await browser.newPage();
for (const [name, html] of printed) {
  if (only.length && !only.some((o) => name.includes(o))) continue;
  await tab.setContent(html, { waitUntil: 'load' });
  await tab.evaluate(() => document.fonts.ready);
  // A sheet that spills over would be cut off in print, so stop here instead.
  const spill = await tab.evaluate(() => [...document.querySelectorAll('.sheet')].map((s) => {
    const floor = s.querySelector('.foot').getBoundingClientRect().top;
    return Math.max(...[...s.querySelectorAll(':scope > :not(.foot), .stack > *, .cols > *')].map((e) => Math.round(e.getBoundingClientRect().bottom - floor)));
  }));
  await tab.pdf({ path: `${out}${name}.pdf`, preferCSSPageSize: true, printBackground: true, tagged: true });
  console.log(name, 'room left above the footer, in px:', spill.map((n) => -n).join(', '));
  if (spill.some((n) => n > 0)) process.exitCode = 1;
}
await browser.close();
