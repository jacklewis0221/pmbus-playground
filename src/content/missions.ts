// Eighteen short missions in three lines. Each one starts from a fresh town, lists
// what has to happen, and checks it against real trips rather than button presses.

import { word } from '../engine/bits.ts';
import { judgeGuess } from '../engine/guess.ts';
import type { Message, Result, Trip } from '../engine/simulate.ts';
import { isOn, type Trouble, type World } from '../engine/world.ts';
import { sheetOf, type Sheet } from './sheets.ts';

export type Line = 'local' | 'express' | 'sheet';

export interface Step {
  id: string;
  text: string;
  /** `guess` is what the student typed before sending. */
  met: (trip: Trip, seen: ReadonlySet<string>, guess: string) => boolean;
  /** The trip that ticked an earlier step may tick this one too, for those who get it right first time. */
  shares?: true;
}

export interface Puzzle {
  /** The reading the student has to decode, which the site then keeps to itself. Left out when the sum is the puzzle, not the decoding. */
  cmd?: number;
  ask: string;
  unit: string;
  answer: number;
  /** How far off still counts, when the working involves rounding. */
  within?: number;
}

export interface Mission {
  id: string;
  line: Line;
  title: string;
  brief: string;
  steps: readonly Step[];
  hints: readonly string[];
  /** What to take away, shown with the stamp. */
  learned: string;
  start: {
    msg?: Partial<Message>;
    trouble?: Partial<Trouble>;
    prepare?: (w: World) => void;
    /** Start with "Predict first" on. */
    predict?: boolean;
  };
  puzzle?: Puzzle;
  /** Keep the address plates blank until each chip has been found. */
  hideAddresses?: boolean;
  /** The data sheet to have open. */
  sheet?: Sheet;
}

const asked = (t: Trip, cmd: number): boolean => t.result === 'ok' && t.msg.dir === 'ask' && t.msg.cmd === cmd && t.msg.extra === 0;
const told = (t: Trip, cmd: number): boolean => t.result === 'ok' && t.msg.dir === 'tell' && t.msg.cmd === cmd;
const at = (t: Trip, addr: number): boolean => t.msg.addr === addr;
const replyWord = (t: Trip): number => word(t.reply[0] ?? 0, t.reply[1] ?? 0);
const near = (n: number, target: number): boolean => Math.abs(n - target) <= 1;

const REFUSALS: readonly Result[] = ['bad-command', 'read-only', 'bad-data', 'bad-pec', 'too-many', 'read-first', 'write-only', 'over-read', 'no-pec'];

export const MISSIONS: readonly Mission[] = [
  {
    id: 'first-reading',
    line: 'local',
    title: 'Your first reading',
    brief: 'Ask the memory rail how many volts it is making. The levers are already set, so press Send.',
    steps: [{ id: 'read', text: 'Read the voltage', met: (t) => asked(t, 0x8b) && at(t, 0x5a) }],
    hints: ['The gold Send button is at the right-hand end of the console.'],
    learned: 'The chip sent 80, then 02. The small end comes first, so the number is 0x0280, which is 640. Each count is 1/512 of a volt, and 640 ÷ 512 = 1.25 V.',
    start: {},
  },
  {
    id: 'who-lives-here',
    line: 'local',
    title: 'Who lives here?',
    brief: 'Every chip on the line has its own address. Two more live close to 0x5A. Find them with the address levers.',
    steps: [
      { id: 'light', text: 'Find the lighthouse', met: (t) => t.chip === 'light' && t.items.some((i) => i.kind === 'byte' && i.role === 'addrW' && i.ack) },
      { id: 'fan', text: 'Find the windmill', met: (t) => t.chip === 'fan' && t.items.some((i) => i.kind === 'byte' && i.role === 'addrW' && i.ack) },
    ],
    hints: ['Each hidden chip is one flipped lever away from 0x5A.', 'Try the lever worth 1. Put it back, then try the lever worth 2.'],
    learned: '0x5B and 0x58 each sit one lever away from 0x5A. When nobody owns an address, nobody pulls the ninth bit low, and the host hears a NACK.',
    start: {},
    hideAddresses: true,
  },
  {
    id: 'two-rails',
    line: 'local',
    title: 'One address, two rails',
    brief: 'The regulator at 0x5A feeds two outputs. So far you have been talking to memory. Switch over and measure the processor.',
    steps: [
      { id: 'page', text: 'Select output 0 with PAGE', met: (t) => told(t, 0x00) && t.after.reg.page === 0 },
      { id: 'read', text: 'Measure its voltage', met: (t, seen) => seen.has('page') && asked(t, 0x8b) && at(t, 0x5a) && t.before.reg.page === 0 },
    ],
    hints: ['Switch to Tell, pick the command PAGE and choose Processor.', 'Now ask READ_VOUT again. Same question, different answer.'],
    learned: 'PAGE works like a channel selector, and it stays where you leave it. Know which output you are pointing at before you change anything.',
    start: {},
  },
  {
    id: 'turn-it-up',
    line: 'local',
    title: 'Turn it up',
    brief: 'Set the memory rail to 1.35 V, then measure it to prove it.',
    steps: [
      { id: 'set', text: 'Set 1.35 V', met: (t) => told(t, 0x21) && near(t.after.reg.rails[1].vout, 691) },
      { id: 'prove', text: 'Measure it', met: (t, seen) => seen.has('set') && asked(t, 0x8b) && at(t, 0x5a) && near(replyWord(t), 691) },
    ],
    hints: ['Tell VOUT_COMMAND, then drag the slider to 1.35 V.', 'Then ask READ_VOUT. A setting is a wish. A reading is proof.'],
    learned: '1.35 × 512 is 691.2, and a chip can only count in whole steps. So 691 is as close as it gets: 1.3496 V, which the board rounds to 1.35.',
    start: {},
  },
  {
    id: 'lights-out',
    line: 'local',
    title: 'Lights out, lights on',
    brief: 'Switch the memory rail off and watch its windows. Then bring it back.',
    steps: [
      { id: 'off', text: 'Switch memory off', met: (t) => told(t, 0x01) && (t.after.reg.rails[1].operation & 0x80) === 0 },
      { id: 'on', text: 'Switch it on again', met: (t, seen) => seen.has('off') && told(t, 0x01) && (t.after.reg.rails[1].operation & 0x80) !== 0 },
    ],
    hints: ['OPERATION is command 01. Tell it Off now, then tell it On.', 'Bit 7 is the main switch: 00 is off and 80 is on.'],
    learned: 'One bit decided whether a whole district had power. Bit 7 of OPERATION is the on switch.',
    start: {},
  },
  {
    id: 'catch-the-static',
    line: 'local',
    title: 'Catch the static',
    brief: 'Static flips one bit of this message on the way. Send it once and see what happens. Then find the switch that catches it.',
    steps: [
      { id: 'fooled', text: 'Send it and get fooled', met: (t) => t.msg.zap !== null && t.msg.dir === 'tell' && t.result === 'ok' && !t.msg.pec },
      { id: 'caught', text: 'Send it again and catch it', met: (t) => t.msg.zap !== null && (t.result === 'bad-pec' || t.result === 'host-pec') },
    ],
    hints: ['Look for a switch that adds a check byte to the end of the train.', 'Turn PEC on and send the same message again.'],
    learned: 'An ACK only says that a byte arrived. PEC adds a checksum, so the chip can tell that something changed and throw the whole message away.',
    start: { msg: { dir: 'tell', cmd: 0x21, value: 640, pec: false, zap: { byte: 2, bit: 7 } } },
  },

  {
    id: 'crack-the-code',
    line: 'express',
    title: 'Crack the code',
    brief: 'Ask for the current. This time the board will not do the sums, so work out the amps yourself.',
    steps: [{ id: 'read', text: 'Read READ_IOUT', met: (t) => asked(t, 0x8c) && at(t, 0x5a) }],
    hints: ['Swap the bytes: 32 F0 becomes 0xF032. In binary that is 11110 00000110010.', 'The first five bits are the exponent, and 11110 is −2. The other eleven are 50.'],
    learned: 'LINEAR11 carries its own ruler in the first five bits: 50 × 2^−2 = 12.5 A. No VOUT_MODE needed.',
    start: { msg: { cmd: 0x8c } },
    puzzle: { cmd: 0x8c, ask: 'How many amps?', unit: 'A', answer: 12.5 },
  },
  {
    id: 'below-zero',
    line: 'express',
    title: 'Below zero',
    brief: 'It is freezing on the line tonight. Read the chip’s temperature and decode it yourself.',
    steps: [{ id: 'read', text: 'Read the temperature', met: (t) => asked(t, 0x8d) && at(t, 0x5a) }],
    hints: ['Swapped, the word is 0xF7F6: 11110 11111110110. The exponent is −2 again.', 'The eleven-bit part starts with 1, so it is negative: 2038 − 2048 = −10.'],
    learned: 'Both halves of LINEAR11 use two’s complement, so −10 × 2^−2 = −2.5 °C. Forget the sign and you would report 509.5 °C.',
    start: { msg: { cmd: 0x8d }, trouble: { climate: 'cold' } },
    puzzle: { cmd: 0x8d, ask: 'How many degrees?', unit: '°C', answer: -2.5 },
  },
  {
    id: 'break-a-rule',
    line: 'express',
    title: 'Break a rule, find the note',
    brief: 'Make a chip refuse something. Then read the note it wrote to itself about you.',
    steps: [
      { id: 'refused', text: 'Break a rule', met: (t) => t.chip !== null && REFUSALS.includes(t.result) && t.after[t.chip].statusCml !== 0 },
      { id: 'note', text: 'Read STATUS_CML', met: (t, seen) => seen.has('refused') && asked(t, 0x7e) && (t.reply[0] ?? 0) !== 0 },
    ],
    hints: ['Ask 0x5A for something it does not have, such as READ_FAN_SPEED_1 (90).', 'Then ask the same chip for STATUS_CML (7E).'],
    learned: 'A NACK tells you that something was refused. STATUS_CML tells you why, and the flag stays up until someone clears it.',
    start: {},
  },
  {
    id: 'who-rang',
    line: 'express',
    title: 'Who rang the bell?',
    brief: 'Two chips are pulling the shared alarm line low at once. One special address asks who is ringing. Use it.',
    steps: [
      { id: 'first', text: 'Find the first caller', met: (t) => t.result === 'alert-found' },
      { id: 'second', text: 'Ask again, find the second', met: (t, seen) => seen.has('first') && t.result === 'alert-found' },
    ],
    hints: ['The Alert Response Address is 0x0C: the levers worth 8 and 4 up, the rest down.', 'This is the one message that starts with a read, so set R/W to 1.'],
    learned: 'When two chips answer 0x0C together, the lower address wins, because a 0 on the wire beats a 1. The winner lets go of the bell and the other one keeps ringing.',
    start: { trouble: { climate: 'hot', jam: true } },
  },
  {
    id: 'hot-chip',
    line: 'express',
    title: 'The case of the hot chip',
    brief: '0x5A is unhappy. Follow the flags from the summary to the cause, then put it right.',
    steps: [
      { id: 'summary', text: 'Read STATUS_WORD', met: (t) => asked(t, 0x79) && at(t, 0x5a) },
      { id: 'detail', text: 'Open the detail', met: (t) => asked(t, 0x7d) && at(t, 0x5a) && (t.reply[0] ?? 0) !== 0 },
      { id: 'measure', text: 'Measure it', met: (t) => asked(t, 0x8d) && at(t, 0x5a) },
      { id: 'fix', text: 'Cool it, clear the flags', met: (t) => told(t, 0x03) && t.chip === 'reg' && t.after.reg.statusTemperature === 0 },
    ],
    hints: ['Bit 2 of STATUS_WORD means temperature, and STATUS_TEMPERATURE (7D) has the details.', 'Flags are sticky. Set the weather to Normal under Stir up trouble, then tell CLEAR_FAULTS (03).'],
    learned: 'Summary, detail, measurement, repair, clear. The same order works on a real board. Clearing a flag never fixes the cause.',
    start: { msg: { cmd: 0x79 }, trouble: { climate: 'hot' } },
  },
  {
    id: 'silent-no',
    line: 'express',
    title: 'The silent no',
    brief: 'Set the memory rail to 1.375 V and make it stick. Something is in the way.',
    steps: [
      { id: 'try', text: 'Send the new voltage', met: (t) => t.effect?.kind === 'blocked' },
      { id: 'unlock', text: 'Find the lock and open it', met: (t) => told(t, 0x10) && t.effect?.kind === 'protect' && [0x00, 0x20].includes(t.after.reg.writeProtect) },
      { id: 'prove', text: 'Set it again, then measure', met: (t, seen) => seen.has('unlock') && asked(t, 0x8b) && at(t, 0x5a) && replyWord(t) === 704 },
    ],
    hints: ['1.375 × 512 = 704. Tell VOUT_COMMAND (21), then read it back. Did it change?', 'WRITE_PROTECT is command 10. Ask it first, then tell it 00.'],
    learned: 'The chip acknowledged every byte and still ignored you. An ACK means received, not done. After any write that matters, read it back.',
    start: { msg: { dir: 'tell', cmd: 0x21, value: 640 }, prepare: (w) => (w.reg.writeProtect = 0x80) },
  },

  {
    id: 'look-it-up',
    line: 'sheet',
    title: 'Look it up first',
    brief: 'Open the LITE1 data sheet. Find what VOUT_COMMAND holds when the chip wakes up, type the two bytes you expect, then send.',
    steps: [{ id: 'predict', text: 'Predict the reply', met: (t, _, guess) => asked(t, 0x21) && at(t, 0x5b) && judgeGuess(t, guess) === 'right' }],
    hints: ['Find VOUT_COMMAND, code 21, in the command table. The last column is what it starts with.', 'The table prints words the way people write them: 34CD. On the wire the small end goes first, so type CD 34.'],
    learned: 'You knew the answer before you asked. That is what a data sheet is for: the address, the command, the format and the value it starts with are all in print.',
    start: { msg: { addr: 0x5b, cmd: 0x21 }, predict: true },
    sheet: sheetOf('light'),
  },
  {
    id: 'meet-a-real-chip',
    line: 'sheet',
    title: 'Meet a real chip',
    brief: 'The radio mast runs on a TPS546D24A from Texas Instruments. Its ADRSEL pin is not connected. Find its address, then predict what VOUT_COMMAND holds.',
    steps: [
      { id: 'found', text: 'Get an ACK from it', met: (t) => t.chip === 'ti' },
      { id: 'predict', text: 'Predict VOUT_COMMAND', met: (t, _, guess) => asked(t, 0x21) && t.chip === 'ti' && judgeGuess(t, guess) === 'right', shares: true },
    ],
    hints: ['Table 7-14 on page 43 lists addresses by resistor. Look for the row where the pin is left open, or “Float”.', 'The address is 24. Table 7-6 on page 36 gives VOUT_COMMAND as 019Ah, and the small end travels first: 9A 01.'],
    learned: 'Two tables were enough to talk to a chip you had never seen. 0x019A is 410 counts of 1/512 V, or 0.80 V.',
    start: { msg: { cmd: 0x21 }, predict: true },
    sheet: sheetOf('ti', 43),
  },
  {
    id: 'not-on-the-list',
    line: 'sheet',
    title: 'Not on the list',
    brief: 'How many watts is the radio mast using? The regulator could tell you that directly. Check whether this chip can.',
    steps: [
      { id: 'refused', text: 'Ask for READ_POUT', met: (t) => t.chip === 'ti' && t.msg.cmd === 0x96 && t.result === 'bad-command' },
      { id: 'volts', text: 'Read the volts', met: (t) => asked(t, 0x8b) && t.chip === 'ti' },
      { id: 'amps', text: 'Read the amps', met: (t) => asked(t, 0x8c) && t.chip === 'ti' },
    ],
    hints: ['Table 7-6 goes from READ_TEMPERATURE_1 (8D) straight to PMBUS_REVISION (98). There is no 96.', 'READ_VOUT is 8B and READ_IOUT is 8C. Watts are volts times amps.'],
    learned: 'PMBus defines READ_POUT, but no chip has to have it. Table 7-6 would have told you before you asked, and two readings gave you the answer anyway.',
    start: { msg: { addr: 0x24, cmd: 0x96 } },
    puzzle: { ask: 'How many watts?', unit: 'W', answer: 16, within: 0.05 },
    sheet: sheetOf('ti', 37),
  },
  {
    id: 'volts-or-percent',
    line: 'sheet',
    title: 'Volts or percent?',
    brief: 'At how many volts does this chip decide its output is far too high? Read VOUT_OV_FAULT_LIMIT, and be careful with the ruler.',
    steps: [
      { id: 'ruler', text: 'Read VOUT_MODE', met: (t) => asked(t, 0x20) && t.chip === 'ti' },
      { id: 'limit', text: 'Read the limit', met: (t) => asked(t, 0x40) && t.chip === 'ti' },
    ],
    hints: ['Bit 7 of VOUT_MODE is up. Page 65 says what that means: limits are not volts here, they are shares of VOUT_COMMAND.', '0x024D is 589, and 589 ÷ 512 is 1.15. The output is set to 0.80 V, so multiply the two.'],
    learned: '115% of 0.80 V is 0.92 V. Read as plain volts, the same bytes would say 1.15 V. One bit in VOUT_MODE makes the difference.',
    start: { msg: { addr: 0x24, cmd: 0x20 } },
    puzzle: { cmd: 0x40, ask: 'How many volts?', unit: 'V', answer: 0.9212, within: 0.0065 },
    sheet: sheetOf('ti', 65),
  },
  {
    id: 'switch-that-does-nothing',
    line: 'sheet',
    title: 'The switch that does nothing',
    brief: 'Switch the radio mast off with OPERATION. The chip will ACK, and stay on the air all the same. Find out who is really in charge.',
    steps: [
      { id: 'try', text: 'Tell OPERATION 00', met: (t) => told(t, 0x01) && t.chip === 'ti' && t.effect?.kind === 'switch' && !t.effect.heard },
      { id: 'who', text: 'Find the deciding register', met: (t) => t.result === 'ok' && t.msg.cmd === 0x02 && t.chip === 'ti' },
      { id: 'off', text: 'Switch the mast off', met: (t, seen) => seen.has('who') && t.result === 'ok' && t.chip === 'ti' && !isOn(t.after.ti, t.after.ti.rails[0]), shares: true },
    ],
    hints: ['Page 48 says OPERATION only counts when another command says so. That command is ON_OFF_CONFIG, code 02.', 'Page 50 takes ON_OFF_CONFIG apart. It starts at 17, and bit 3 is down, so OPERATION is ignored. Write 1F to put bit 3 up.'],
    learned: 'One bit in ON_OFF_CONFIG decides whether OPERATION counts. The made-up chips always listen. A real one does what its settings say, so look before you trust a switch.',
    start: { msg: { addr: 0x24, dir: 'tell', cmd: 0x01, value: 0x00 } },
    sheet: sheetOf('ti', 48),
  },
  {
    id: 'stuck-at-1-4',
    line: 'sheet',
    title: 'Stuck at 1.4 volts',
    brief: 'Set the radio mast to 1.8 V and measure it. Something inside the chip holds it back, and no flag goes up. Find it and get your 1.8 V.',
    steps: [
      { id: 'ask', text: 'Set 1.8 V', met: (t) => told(t, 0x21) && t.chip === 'ti' && near(t.after.ti.rails[0].vout, 922) },
      { id: 'measure', text: 'Measure it', met: (t, seen) => seen.has('ask') && asked(t, 0x8b) && t.chip === 'ti' && replyWord(t) > 0 },
      { id: 'prove', text: 'Get a true 1.8 V', met: (t, seen) => seen.has('measure') && asked(t, 0x8b) && t.chip === 'ti' && near(replyWord(t), 922), shares: true },
    ],
    hints: [
      'Table 7-34 on page 68 lists how far each VOUT_SCALE_LOOP setting reaches. This chip starts at 0.5, which stops at 1.4 V. You need 0.25.',
      'Page 74 says the hardware only follows VOUT_SCALE_LOOP while the output is off. OPERATION is ignored until ON_OFF_CONFIG (02) is 1F.',
      'Tell 02 the value 1F, and the output goes off. Tell 29 the value C820, which is 0.25. Tell 01 the value 80 to switch on, then measure.',
    ],
    learned: 'Two registers and the order you write them in. The bus never complained: the only sign of trouble was a reading that did not match the setting. The rest was on pages 50, 68 and 74.',
    start: { msg: { addr: 0x24, dir: 'tell', cmd: 0x21, value: 410 } },
    sheet: sheetOf('ti', 68),
  },
];

export const LINES: Readonly<Record<Line, { name: string; note: string }>> = {
  local: { name: 'Local line', note: 'Start here. No experience needed.' },
  express: { name: 'Express line', note: 'For college students, or anyone who wants more.' },
  sheet: { name: 'Data sheet line', note: 'Look it up, predict it, then check. The last five use a real chip.' },
};

export const missionById = (id: string | null): Mission | null => MISSIONS.find((m) => m.id === id) ?? null;
export const missionNumber = (id: string): number => MISSIONS.findIndex((m) => m.id === id) + 1;
export const nextMission = (id: string, stamped: readonly string[]): Mission | null => {
  const from = MISSIONS.findIndex((m) => m.id === id) + 1;
  const order = [...MISSIONS.slice(from), ...MISSIONS.slice(0, from)];
  return order.find((m) => !stamped.includes(m.id) && m.id !== id) ?? null;
};
