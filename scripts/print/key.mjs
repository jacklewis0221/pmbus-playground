import { bits, levers, link, page, q, sheet, train } from './kit.mjs';

const extra = `
.stack { flex: 1; display: flex; flex-direction: column; justify-content: space-between; padding-top: 10pt; }
.gap { margin-top: 4pt; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12pt; }
.two .bits i { width: 20pt; }
.nb { white-space: nowrap; }
.slip { margin-top: 5pt; padding: 5pt 9pt; border-left: 4pt solid #ab3621; background: #fdeee7; font-size: 10.4pt; line-height: 1.36; }
.slip b { color: #ab3621; }
.ans { color: #064f51; font-weight: 800; }
h1 { margin-top: 10pt; }
.last { margin-top: 2pt; font-size: 10pt; line-height: 1.32; }
.last td { padding: 3.4pt 7pt; }
.last td:first-child { font-weight: 800; }
.last td:last-child { color: #3e5a63; }
`;
const slip = (text) => `<p class="slip"><b>If you see:</b> ${text}</p>`;

const one = `
<h1>Part A. On the levers</h1>
<div class="stack">
${q(1, 'Point at a chip', 'Mission 1', `
  <div class="row">${levers(0x5a, true)}<span class="ans">64 + 16 + 8 + 2 = 90</span></div>
  <p class="gap">So 0x5A, 90 and 101 1010 are three spellings of one number.</p>
  ${slip('180. That is B4 in decimal: the address moved up one place, with a 0 for write on the end. It is what travels on the wire.')}`)}
${q(2, 'Set 1.35 volts', 'Mission 4', `
  <p>1.35 × 512 = <span class="ans">691.2</span>. Nearest whole count: <span class="ans">691</span>. 691 ÷ 512 = <span class="ans">1.3496 V</span>.</p>
  <p class="gap">In hex, 691 is 0x02B3, because 2 × 256 + 11 × 16 + 3 = 691. The low byte travels first.</p>
  <div class="gap">${train([['B4', '0x5A + write'], ['21', 'VOUT_COMMAND'], ['B3', 'low byte', '', true], ['02', 'high byte', '', true]], false)}</div>
  <p class="gap"><span class="ans">Why not exactly 1.35 V?</span> The chip can only count whole steps of 1/512 V, and 1.35 V falls between 691 and 692. The board rounds 1.3496 to 1.35.</p>
  ${slip('02, then B3. The bytes are in reading order. On the wire the small end goes first.')}`)}
${q(3, 'Lights out, lights on', 'Mission 5', `
  <div class="two"><div><p>Off is <span class="m">00</span></p>${bits({ value: 0, places: 'number' })}</div><div><p>On is <span class="m">80</span></p>${bits({ value: 0x80, places: 'number', hit: 7 })}</div></div>
  <p class="gap"><span class="ans">Bit 7</span>, the leftmost one. Bits are numbered from the right, starting at 0.</p>
  ${slip('bit 1 or bit 8. The student counted from the left, or started counting at 1.')}`)}
${q(4, 'Catch the static', 'Mission 6', `
  <p>80 is 1000 0000. Flip bit 7 and it becomes 0000 0000, so the chip heard <span class="ans">00</span>.</p>
  <p class="gap">The two data bytes are now 00 and 02. Swapped, that is 0x0200, or 512 counts. That is <span class="ans">1.00 V</span>.</p>
  <p class="gap">With PEC on, the chip <span class="ans">notices that the check byte does not match, says NACK and throws the message away.</span> The voltage stays where it was.</p>
  ${slip('“PEC fixes the error.” It does not. It only spots it. The host has to send the message again.')}`)}
</div>`;

const two = `
<h1>Part B. By hand</h1>
<div class="stack">
${q(5, 'Read the reply', 'Processor rail', `
  <p>Swapped: <span class="ans m">0x01CD</span></p>
  <div class="gap">${bits({ width: 16, value: 0x01cd })}</div>
  <p class="gap">256 + 128 + 64 + 8 + 4 + 1 = <span class="ans">461</span>, and 461 ÷ 512 = <span class="ans">0.9004 V</span>. The board shows 0.90 V.</p>
  ${slip('1.25 V on the board. PAGE is still pointing at memory. Tell PAGE to select 00, then ask again.')}`)}
${q(6, 'Write the message', '', `
  <p>1.2 × 512 = <span class="ans">614.4</span>. Whole count: <span class="ans">614</span>. In hex: <span class="ans m">0x0266</span>, because 2 × 256 + 6 × 16 + 6 = 614.</p>
  <div class="gap">${train([['B4', '0x5A + write', '', true], ['21', 'VOUT_COMMAND', '', true], ['66', 'low byte', '', true], ['02', 'high byte', '', true]], false)}</div>
  <p class="gap">B4 is 0x5A moved up one place, with a 0 for write: 90 × 2 + 0 = 180. The board shows <span class="nb">1.199 V</span>, because 614 ÷ 512 = 1.1992.</p>`)}
${q(7, 'Spot the slip', '', `
  <p><span class="ans">Before any sums:</span> the same rail read 1.25 V a moment ago, and it is fed from 12 V by a chip that steps the voltage down. 64 V is not believable.</p>
  <p class="gap"><span class="ans">Sam forgot to swap the bytes.</span> 0x8002 is 32,770, and 32,770 ÷ 512 = 64.004 V. Swapped, 0x0280 is 640, and 640 ÷ 512 = 1.25 V.</p>`)}
${q(8, 'Express line', 'LINEAR11', `
  <div class="row"><span>Swapped: <span class="ans m">0xF0A8</span></span>${bits({ width: 16, value: 0xf0a8, places: false, split: true })}</div>
  <p class="gap">Exponent: 11110 is 30, and 30 − 32 = <span class="ans">−2</span>. Count: 128 + 32 + 8 = <span class="ans">168</span>. Then <span class="nb">168 ÷ 4 = <span class="ans">42 °C</span></span>, because × 2<sup>−2</sup> is ÷ 4.</p>
  ${slip('a huge number. The exponent was read as +30. A leading 1 in a two’s complement field means it is negative.')}`)}
${q('✓', 'Exit ticket', '', `
  <p>An ACK proves that <span class="ans">the byte arrived</span>, but it does not prove that <span class="ans">it arrived unharmed, or that the chip did what you asked.</span> Accept any answer that separates “received” from “done”.</p>`)}
</div>`;

const TI = 'https://www.ti.com/lit/ds/symlink/tps546d24a.pdf';
const three = `
<h1>Data sheet hunt</h1>
<p style="margin-top:5pt">All five answers are in the ${link(TI, 'TI TPS546D24A data sheet')}, revised November 2020.</p>
<div class="stack">
${q(1, 'Which addresses can it have, and what sets them?', 'Section 7.3.23', `
  <p><span class="ans">0x10 to 0x2F.</span> A resistor on the ADRSEL pin picks one. That gives 32 different addresses.</p>`)}
${q(2, 'VOUT_MODE starts as 97. What is one count worth?', 'Table 7-6 and section 7.6.18', `
  <div class="row">${bits({ value: 0x97, places: 'number' })}</div>
  <p class="gap">Bit 7 is 1: margins and limits are given relative to the output voltage. Bits 6 and 5 are 00: linear format. Bits 4 to 0 are 10111, which is 23 − 32 = −9. One count is 2<sup>−9</sup> V, or <span class="ans">1/512 V</span>: the same ruler as REG2 in the playground.</p>`)}
${q(3, 'VOUT_COMMAND starts as 019A. How many volts is that?', 'Table 7-6', `
  <p>0x019A is 256 + 128 + 16 + 8 + 2 = 410, and 410 ÷ 512 = <span class="ans">0.80 V</span>. On a real board the VSEL pin can set a different starting value.</p>`)}
${q(4, 'OT_WARN_LIMIT starts as 007D. How hot is that?', 'Table 7-6 and section 7.6.44', `
  <p>This one is LINEAR11. The first five bits are 00000, so the exponent is 0. The count is 0x7D, or 125. That makes <span class="ans">125 °C</span>.</p>`)}
${q(5, 'How fast can the bus run?', 'Section 7.3.24', `
  <p><span class="ans">100 kHz, 400 kHz or 1 MHz.</span> Compare that with the times under “On the wire”.</p>`)}
<div><h2>The Data sheet line</h2>
<table class="last">
<tr><th style="width:180pt">Mission</th><th>Answer</th><th style="width:122pt">Where it says so</th></tr>
<tr><td>13. Look it up first</td><td><span class="ans m">CD 34</span>, which is 3.30 V</td><td>LITE1 data sheet</td></tr>
<tr><td>14. Meet a real chip</td><td>Address <span class="ans m">24</span>, then <span class="ans m">9A 01</span></td><td>TI pages 43 and 36</td></tr>
<tr><td>15. Not on the list</td><td>No READ_POUT. 0.801 V × 20 A is about <span class="ans">16 W</span></td><td>TI page 37</td></tr>
<tr><td>16. Volts or percent?</td><td>115% (589 ÷ 512) of 0.80 V is <span class="ans">0.92 V</span></td><td>TI page 65, bit 7</td></tr>
<tr><td>17. The switch that does nothing</td><td>ON_OFF_CONFIG (02) from 17 to <span class="ans m">1F</span></td><td>TI pages 48 and 50</td></tr>
<tr><td>18. Stuck at 1.4 volts</td><td>02 = <span class="ans m">1F</span>, then 29 = <span class="ans m">C820</span>, then 01 = <span class="ans m">80</span></td><td>TI pages 50, 68 and 74</td></tr>
</table></div>
<p class="slip" style="border-color:#006e68;background:#eef4f2"><b style="color:#006e68">How this was checked:</b> an automatic test compares the worksheet and mission answers with the simulator, and the simulated TI chip with Table 7-6 of ${link(TI)}. The 20 A in mission 15 is made up.</p>
</div>`;

export default page('Answer key: Talking to chips', [sheet('Answer key', 1, 3, one), sheet('Answer key', 2, 3, two), sheet('Answer key', 3, 3, three)], extra);
