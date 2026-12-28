import { bits, levers, line, page, q, sheet, teach, train } from './kit.mjs';

const extra = `
.who { display: flex; gap: 14pt; margin: 9pt 0 0; font-weight: 700; font-size: 10.5pt; }
.who span { flex: 1; display: flex; gap: 5pt; align-items: flex-end; }
.who span::after { content: ''; flex: 1; border-bottom: 1.2pt solid #112f3e; }
.hero { display: flex; align-items: center; justify-content: space-between; gap: 16pt; margin: 7pt 0 0; }
.hero img { width: 104pt; }
.hero p { margin-top: 3pt; font-size: 11.8pt; }
.stack { flex: 1; display: flex; flex-direction: column; justify-content: space-between; padding-top: 6pt; }
.gap { margin-top: 5pt; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12pt; }
.two .bits i { width: 20pt; }
`;

const one = `
<div class="who"><span>Name</span><span>Class</span><span style="flex:.6">Date</span></div>
<div class="hero">
  <div>
    <h1>Talking to chips</h1>
    <p><b>Part A. On the levers.</b> Open PMBus Playground and play as you go. The green tags tell you which mission each question belongs to.</p>
  </div>
  <img src="${teach()}" alt="">
</div>
<div class="stack">
${q(1, 'Point at a chip', 'Mission 1', `
  <p>The regulator lives at <span class="m">0x5A</span>. These are its address levers. Write 1 under each lever that is up and 0 under each one that is down. Then add up the levers that are up.</p>
  <div class="row gap">${levers(0x5a)}<span>${line(26)} + ${line(26)} + ${line(26)} + ${line(26)} = ${line(38)}</span></div>`)}
${q(2, 'Set 1.35 volts', 'Mission 4', `
  <p>This chip counts in steps of 1/512 of a volt, and it can only count whole steps.</p>
  <div class="row gap"><span>1.35 × 512 = ${line(54)}</span><span>Nearest whole count: ${line(48)}</span><span>Count ÷ 512 = ${line(54)} V</span></div>
  <p class="gap">Send it, then copy the last two bytes from your train.</p>
  <div class="row gap">${train([['B4', '0x5A + write'], ['21', 'VOUT_COMMAND'], ['', 'low byte'], ['', 'high byte']])}</div>
  <p class="gap">Why can the chip not make exactly 1.35 V? ${line(262)}</p>`)}
${q(3, 'Lights out, lights on', 'Mission 5', `
  <p>Write both bytes in bits. One of the eight switches runs the whole district.</p>
  <div class="two gap"><div><p>Off is <span class="m">00</span></p>${bits({ places: 'number' })}</div><div><p>On is <span class="m">80</span></p>${bits({ places: 'number' })}</div></div>
  <p class="gap">The main switch is bit number ${line(34)}</p>`)}
${q(4, 'Catch the static', 'Mission 6', `
  <p>The host sent <span class="m">80</span>. Static flipped bit 7. The chip heard <span class="box m"></span> and set ${line(44)} V, not 1.25 V.</p>
  <p class="gap">With PEC switched on, the chip ${line(296)}</p>`)}
</div>`;

const two = `
<div class="hero" style="margin-top:9pt"><div>
  <h1>Part B. By hand</h1>
  <p>Switch on <b>Predict first</b>. Work each one out on paper, then send it and see if the board agrees.</p>
</div></div>
<div class="stack">
${q(5, 'Read the reply', 'Select the processor first, as in mission 3', `
  <div class="row"><span>You ask for the processor’s voltage. The chip sends</span><span class="box m f">CD</span><span>and then</span><span class="box m f">01</span></div>
  <div class="row gap"><span>Swap the bytes: <span class="m">0x</span>${line(58)}</span><span>Now write the bits:</span></div>
  <div class="gap">${bits({ width: 16 })}</div>
  <div class="row gap"><span>Add up the ones: ${line(66)}</span><span>÷ 512 = ${line(66)} V</span></div>`)}
${q(6, 'Write the message', '', `
  <p>Set the memory rail to 1.2 V. Work out the count, turn it into hex, and fill in the whole train.</p>
  <div class="row gap"><span>1.2 × 512 = ${line(50)}</span><span>Whole count: ${line(42)}</span><span>In hex: <span class="m">0x</span>${line(50)}</span></div>
  <div class="row gap">${train([['', '0x5A + write'], ['', 'VOUT_COMMAND'], ['', 'low byte'], ['', 'high byte']])}</div>`)}
${q(7, 'Spot the slip', '', `
  <p>Sam reads <span class="m">80 02</span> and says, “The memory rail is making 64 volts.” How do you know that is wrong before you do any sums? What did Sam forget?</p>
  <div class="lines"><i></i><i></i></div>`)}
${q(8, 'Express line', 'For college, or for more', `
  <div class="row"><span>You ask for the regulator’s temperature. It sends</span><span class="box m f">A8</span><span>and then</span><span class="box m f">F0</span></div>
  <p class="gap">Swap them, then split the bits 5 and 11. Both parts can be negative.</p>
  <div class="gap">${bits({ width: 16, places: false, split: true })}</div>
  <div class="row gap"><span>Exponent: ${line(46)}</span><span>Count: ${line(46)}</span><span>Count × 2<sup>exponent</sup> = ${line(58)} °C</span></div>`)}
<div class="note" style="padding:9pt 14pt 11pt; margin-top:6pt">
  <p><b class="d" style="font-size:13pt; font-weight:400; margin-right:8pt">Exit ticket</b> An ACK proves that ${line(270)}</p>
  <p style="margin-top:6pt">but it does not prove that ${line(330)}</p></div>
</div>`;

export default page('Student worksheet: Talking to chips', [sheet('Student worksheet', 1, 2, one), sheet('Student worksheet', 2, 2, two)], extra);
