import { SITE, cheer, link, page, sheet } from './kit.mjs';

const extra = `
.hero { display: flex; align-items: center; justify-content: space-between; gap: 14pt; margin: 6pt 0 8pt; }
.hero img { width: 92pt; }
.hero p { margin-top: 4pt; font-size: 12.4pt; }
.glance { display: grid; grid-template-columns: 1.15fr 1fr; gap: 0 22pt; margin-bottom: 10pt; }
.dot li { position: relative; padding-left: 13pt; margin-top: 3.5pt; }
.dot li::before { content: ''; position: absolute; left: 1pt; top: 5.5pt; width: 6pt; height: 6pt; border: 1.4pt solid #08212e; border-radius: 50%; background: #f7bb42; }
h2 { margin-bottom: 5pt; }
h2 + p { margin-bottom: 6pt; }
.block { margin-top: 13pt; }
td:first-child { white-space: nowrap; font: 400 11.5pt/1.3 Lilita; }
.mix td:first-child, .words td:first-child { white-space: normal; font: 800 10.6pt/1.36 Nunito; }
.src li { margin-top: 4pt; font-size: 9.6pt; line-height: 1.32; }
`;

const one = `
<div class="hero"><div>
  <h1>Talking to chips</h1>
  <p>How do you ask a chip a question when all you have is two wires? One <span style="white-space:nowrap">45-minute</span> class for grades 9 to 12, and a <span style="white-space:nowrap">75-minute</span> lab for college.</p>
</div><img src="${cheer()}" alt=""></div>
<div class="glance">
  <div><h2>Students will</h2><ul class="dot">
    <li>Point a message at one chip, and explain why a wrong address gets no answer.</li>
    <li>Turn a voltage into counts, hex and two bytes, and back again.</li>
    <li>Say what an ACK proves, what it does not prove, and what a check byte adds.</li>
  </ul></div>
  <div><h2>You need</h2><ul class="dot">
    <li>One laptop, tablet or phone for each pair, and a projector.</li>
    <li>The two-page worksheet and a pencil.</li>
    <li>No hardware, no accounts and no installs. The chips are simulated.</li>
    <li>To have played missions 1 to 6 yourself.</li>
  </ul></div>
</div>
<h2>The 45-minute class</h2>
<table>
<tr><th style="width:58pt">Minutes</th><th style="width:190pt">Do</th><th style="width:135pt">Ask</th><th>Listen for</th></tr>
<tr><td>0 to 5</td><td><b>Hook.</b> Show the page. Everyone sends the first train: mission 1 and question 1.</td><td>It has no screen and no keyboard. How could you question a chip with two wires?</td><td>Taking turns, a code, a way to say who you are talking to.</td></tr>
<tr><td>5 to 15</td><td><b>Who and which.</b> Missions 2 and 3 in pairs. One drives, one navigates. Swap after mission 2.</td><td>What happens when you call an address where nobody lives?</td><td>Nobody pulls the line low, so the host hears a NACK.</td></tr>
<tr><td>15 to 25</td><td><b>Change something.</b> Missions 4 and 5, with questions 2 and 3.</td><td>Why can you not have exactly 1.35 V?</td><td>The chip counts in whole steps.</td></tr>
<tr><td>25 to 33</td><td><b>Noise.</b> Mission 6 and question 4. Let them get fooled first.</td><td>The chip said ACK. Should you have trusted it?</td><td>ACK means “arrived”. The check byte shows it arrived intact.</td></tr>
<tr><td>33 to 41</td><td><b>By hand.</b> Part B with “Predict first” on. Questions 5, 6 and 7.</td><td>Is 64 V a believable answer here?</td><td>A sense check before the sums. The bytes were not swapped.</td></tr>
<tr><td>41 to 45</td><td><b>Exit ticket.</b> Finish the sentence at the bottom of page 2.</td><td>What does an ACK prove, and what does it not?</td><td>“Received” is not the same as “done”.</td></tr>
</table>
<div class="block glance" style="margin-bottom:0">
  <div><h3>Short on time?</h3><p>Leave out mission 5 and question 3. Keep mission 6: it is the one they remember.</p></div>
  <div><h3>Ready for more?</h3><p>Question 8, then the Express line, missions 7 to 12. Then the Data sheet line, 13 to 18: look it up, predict it, check it.</p></div>
</div>`;

const two = `
<div class="block" style="margin-top:14pt"><h2>Mix-ups to expect</h2>
<table class="mix">
<tr><th style="width:165pt">You may hear</th><th>Try this</th></tr>
<tr><td>“I typed 5A, but the train says B4.”</td><td>An address has seven bits. The eighth says read or write, so the address moves up one place. 5A becomes B4 to write and B5 to read. The levers show it: the R/W lever is the last bit.</td></tr>
<tr><td>“The bytes are backwards.”</td><td>They are. The small end travels first, so swap before you count. In “What do those bytes mean?”, switch on “Forget to swap the bytes” and see what comes out.</td></tr>
<tr><td>“It said NACK, so something broke.”</td><td>Look at who said it. After the last byte of a reading, the host says NACK to mean “that is enough, thank you”. That one is healthy.</td></tr>
<tr><td>“It said ACK, so it worked.”</td><td>Run mission 12. The chip acknowledges every byte and changes nothing. Read back any setting that matters.</td></tr>
<tr><td>“Hex is a different number.”</td><td>It is the same number with a different spelling. The levers spell 640 as 0x0280, and both mean 1.25 V to this chip.</td></tr>
<tr><td>“PEC repairs the message.”</td><td>It only spots the damage. The host has to send the message again.</td></tr>
</table></div>
<div class="block"><h2>Words to know</h2>
<table class="words">
<tr><td style="width:88pt">Host and chip</td><td>The host starts every conversation. The chip answers. PMBus calls the chip a device.</td></tr>
<tr><td>Address</td><td>Seven bits that say which chip you are talking to.</td></tr>
<tr><td>Command</td><td>One byte that says what the message is about, such as 8B for “what is the output voltage?”</td></tr>
<tr><td>ACK and NACK</td><td>The ninth beat after each byte. Pulled low means “got it”. Left high means “no”, “nobody here” or “that is enough”.</td></tr>
<tr><td>Rail</td><td>A supply voltage that feeds one part of a board, such as the memory or the processor.</td></tr>
<tr><td>PEC</td><td>Packet error check. A checksum on the end of the message.</td></tr>
<tr><td>SCL and SDA</td><td>The two wires. SCL keeps the beat and SDA carries the bits.</td></tr>
</table></div>
<div class="block"><h2>Where it fits</h2><ul class="dot">
<li><b>NGSS HS-PS4-2.</b> Evaluate questions about the advantages of using digital transmission and storage of information. Missions 1, 6 and 12 give students something concrete to argue about.</li>
<li><b>CSTA 3A-DA-09 (2017).</b> Translate between different bit representations of real-world phenomena. Missions 4, 7 and 8 do this with volts, amps and degrees.</li>
<li><b>CSTA 2026, S2-PHY-CI-05.</b> The lesson builds toward this standard on networked embedded devices and protocol trade-offs, but does not cover all of it.</li>
</ul></div>`;

const TI = 'https://www.ti.com/lit/ds/symlink/tps546d24a.pdf';
const three = `
<div class="block" style="margin-top:14pt"><h2>The 75-minute college lab</h2>
<table>
<tr><th style="width:62pt">Minutes</th><th style="width:228pt">Do</th><th>Look for</th></tr>
<tr><td>0 to 10</td><td><b>Warm up.</b> Mission 1, then questions 5 and 6 by hand.</td><td>Bytes swapped, and the right count in hex.</td></tr>
<tr><td>10 to 25</td><td><b>A number with its own ruler.</b> Missions 7 and 8, then question 8.</td><td>Both fields read as two’s complement.</td></tr>
<tr><td>25 to 48</td><td><b>When it says no.</b> Missions 9 to 12.</td><td>Going from the summary flag to the detail, then to the cause. Reading back after a write.</td></tr>
<tr><td>48 to 60</td><td><b>Real code.</b> With PEC on, compare two languages under “The same message in real code”. Check both against “On the wire”.</td><td>Which call swaps the bytes for you, and where the check byte is worked out.</td></tr>
<tr><td>60 to 75</td><td><b>Look it up.</b> Missions 13 and 14, then the data sheet hunt below.</td><td>Bytes predicted before they are sent, small end first.</td></tr>
</table></div>
<div class="block note"><h3>Data sheet hunt</h3>
<p style="margin-top:3pt">Open the ${link(TI, 'TI TPS546D24A data sheet')} on screen. The radio mast in the playground is this chip, so students can ask it to check answers 2, 3 and 4. All five are on page 3 of the key.</p>
<ol style="margin-top:4pt">
<li>1. Which addresses can this chip have, and what sets them?</li>
<li>2. VOUT_MODE starts as 97. Split it into its fields. What is one count worth?</li>
<li>3. VOUT_COMMAND starts as 019A. How many volts is that?</li>
<li>4. OT_WARN_LIMIT starts as 007D. How hot is that?</li>
<li>5. How fast can the bus run?</li>
</ol>
<p style="margin-top:4pt"><b>For homework or a second class:</b> missions 15 to 18, which stay with this chip. The three made-up chips have one-page data sheets that you can print.</p></div>
<div class="block note"><b>Helping a pair that is stuck.</b> Leave the live preview on: it shows the result before they send. Every mission has hints. “Step through” sends one car at a time, and “See every step” lays out the sum.</div>
<div class="block"><h2>Sources</h2><ul class="src">
<li>PMBus 1.3.1, Part II: ${link('https://pmbus.org/wp-content/uploads/2022/01/PMBus-Specification-Rev-1-3-1-Part-II-20150313.pdf')}</li>
<li>SMBus 3.3.1: ${link('https://smbus.org/specs/SMBus_3_3_1_20241020.pdf')}</li>
<li>TPS546D24A: ${link(TI)}</li>
<li>NGSS HS-PS4-2: ${link('https://www.nextgenscience.org/pe/hs-ps4-2-waves-and-their-applications-technologies-information-transfer')}</li>
<li>CSTA 2017: ${link('https://csteachers.org/wp-content/uploads/2025/03/csta-k-12-standards-revised-2017-spreadsheet.xlsx')}</li>
<li>CSTA 2026: ${link('https://csteachers.org/wp-content/uploads/2026/07/2026-CSTA-PK%E2%80%9312-Computer-Science-Standards.pdf')}</li>
</ul></div>`;

export default page('Lesson plan: Talking to chips', [sheet('Lesson plan', 1, 3, one), sheet('Lesson plan', 2, 3, two), sheet('Lesson plan', 3, 3, three)], extra);
