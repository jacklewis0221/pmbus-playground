// Makes the PDFs in public/print. Needs Playwright, which is not part of the normal
// install: npm i --no-save playwright && npx playwright install chromium

import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const out = fileURLToPath(new URL('../../public/print/', import.meta.url));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chromium' });
const tab = await browser.newPage();
for (const [name, file] of [['student-worksheet', './worksheet.mjs'], ['answer-key', './key.mjs'], ['lesson-plan', './plan.mjs']]) {
  await tab.setContent((await import(file)).default, { waitUntil: 'load' });
  await tab.evaluate(() => document.fonts.ready);
  // A sheet that spills over would be cut off in print, so stop here instead.
  const spill = await tab.evaluate(() => [...document.querySelectorAll('.sheet')].map((s) => {
    const floor = s.querySelector('.foot').getBoundingClientRect().top;
    return Math.max(...[...s.querySelectorAll(':scope > :not(.foot), .stack > *')].map((e) => Math.round(e.getBoundingClientRect().bottom - floor)));
  }));
  await tab.pdf({ path: `${out}${name}.pdf`, preferCSSPageSize: true, printBackground: true, tagged: true });
  console.log(name, 'room left above the footer, in px:', spill.map((n) => -n).join(', '));
  if (spill.some((n) => n > 0)) process.exitCode = 1;
}
await browser.close();
