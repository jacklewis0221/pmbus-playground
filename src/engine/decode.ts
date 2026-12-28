// Turning raw data bytes into meaning, the way the host would.

import {
  decodeLinear11,
  exponentOf,
  formatNumber,
  formatVolts,
  has,
  hex,
  printable,
  signedWord,
  word,
} from './bits.ts';
import { FLAGS, infoFor, nameOf, type Flag, type Unit } from './commands.ts';
import { SHAREABLE, openAt, switchMode } from './device.ts';
import { listed } from './words.ts';
import { activeRail, heeds, isRelative, ocResponse, response, type Chip } from './world.ts';

/** The VOUT_MODE a host would read volts with. Fans have none, so they borrow the regulator's. */
export const modeOf = (chip: Chip | null): number => (chip?.kind === 'power' ? chip.mode : 0x17);

export interface Field {
  bits: string;
  value: string;
  name: string;
  meaning: string;
}

/** One piece of a block that holds several things. `cmd` is set when the piece is another command's reply. */
export interface Piece {
  name: string;
  bytes: number[];
  cmd: number | null;
  text: string;
}

export type Decode =
  /** `count` is `raw`, unless the command keeps a sign. */
  | { kind: 'volts'; lo: number; hi: number; raw: number; count: number; exponent: number; value: number }
  /** A share of VOUT_COMMAND, and what that comes to in volts right now. */
  | { kind: 'share'; lo: number; hi: number; raw: number; exponent: number; share: number; of: number; value: number }
  | { kind: 'pieces'; bytes: number[]; pieces: Piece[] }
  | { kind: 'linear11'; lo: number; hi: number; raw: number; exponent: number; mantissa: number; value: number; unit: Unit }
  | { kind: 'flags'; cmd: number; raw: number; width: 8 | 16; flags: readonly Flag[]; set: Flag[] }
  | { kind: 'text'; bytes: number[]; text: string }
  | { kind: 'fields'; raw: number; title: string; fields: Field[]; short: string }
  | { kind: 'raw'; bytes: number[] };

const bin = (n: number, width: number): string => n.toString(2).padStart(width, '0');

/** What some data means, coming from this chip. `arg` is the code that QUERY or SMBALERT_MASK was asked about. */
export function decode(cmd: number, bytes: readonly number[], chip: Chip | null, arg = 0): Decode {
  const info = infoFor(cmd);
  const lo = bytes[0] ?? 0;
  const hi = bytes[1] ?? 0;
  const raw = word(lo, hi);
  const mode = modeOf(chip);
  const exponent = exponentOf(mode);
  const step = 2 ** exponent;

  switch (info?.format) {
    case 'volts':
      if (bytes.length < 2) break;
      if (chip?.kind === 'power' && isRelative(mode) && SHAREABLE.has(cmd)) {
        const of = activeRail(chip).vout * step;
        return { kind: 'share', lo, hi, raw, exponent, share: raw * step, of, value: raw * step * of };
      }
      return { kind: 'volts', lo, hi, raw, count: raw, exponent, value: raw * step };
    case 'nudge': {
      if (bytes.length < 2) break;
      const count = signedWord(raw);
      return { kind: 'volts', lo, hi, raw, count, exponent, value: count * step };
    }
    case 'linear11':
      if (bytes.length < 2) break;
      return { kind: 'linear11', lo, hi, raw, ...decodeLinear11(raw), unit: info.unit ?? 'V' };
    case 'flags': {
      const width = cmd === 0x79 ? 16 : 8;
      if (bytes.length < width / 8) break;
      const value = width === 16 ? raw : lo;
      const flags = FLAGS[cmd];
      return { kind: 'flags', cmd, raw: value, width, flags, set: flags.filter((f) => has(value, f.bit)) };
    }
    case 'text':
      return { kind: 'text', bytes: [...bytes], text: bytes.map(printable).join('') };
    case 'page':
      return fields(lo, 'Selected output', pageName(lo).toUpperCase(), [
        { bits: '7:0', value: hex(lo), name: 'Page', meaning: lo === 0xff ? 'every output at once' : `output ${lo}, the ${pageName(lo).toLowerCase()} rail` },
      ]);
    case 'operation': {
      const m = switchMode(lo);
      const source = ['VOUT_COMMAND', 'VOUT_MARGIN_LOW', 'VOUT_MARGIN_HIGH', 'AVSBus'][(lo >> 4) & 3];
      const heard = chip?.kind !== 'power' || heeds(chip);
      return fields(lo, 'On and off', { on: 'ON', off: 'OFF', gentle: 'OFF', low: 'TEST LOW', high: 'TEST HIGH' }[m], [
        { bits: '7', value: bin(lo >> 7, 1), name: 'On', meaning: `output ${has(lo, 7) ? 'on' : 'off'}${heard ? '' : ', but this chip is not listening'}` },
        { bits: '6', value: bin((lo >> 6) & 1, 1), name: 'Off style', meaning: !heard ? 'not listening to this either' : has(lo, 7) ? 'not used while on' : has(lo, 6) ? 'ramp down gently' : 'stop at once' },
        { bits: '5:4', value: bin((lo >> 4) & 3, 2), name: 'Voltage from', meaning: has(lo, 7) || !heard ? source : 'not used while off' },
        { bits: '3:2', value: bin((lo >> 2) & 3, 2), name: 'Faults in a test', meaning: (lo >> 4) & 1 || (lo >> 5) & 1 ? (((lo >> 2) & 3) === 1 ? 'ignore' : ((lo >> 2) & 3) === 2 ? 'act on them' : 'not allowed') : 'not used' },
        { bits: '1:0', value: bin(lo & 3, 2), name: 'AVSBus, spare', meaning: 'not used here' },
      ]);
    }
    case 'protect': {
      const open = lo ? openAt(chip, lo) : [];
      const names = ['WRITE_PROTECT', ...(open ?? []).map(nameOf)];
      return fields(lo, 'Write lock', { 0x00: 'UNLOCKED', 0x20: 'PARTLY', 0x40: 'MOSTLY', 0x80: 'LOCKED' }[lo] ?? 'NOT VALID', [
        { bits: '7:0', value: hex(lo), name: 'Still writable', meaning: !lo ? 'everything' : !open ? 'not a level the spec defines' : names.length === 1 ? 'WRITE_PROTECT only' : listed(names) },
      ]);
    }
    case 'mode': {
      const e = exponentOf(lo);
      const linear = ((lo >> 5) & 3) === 0;
      return fields(lo, 'The voltage ruler', `÷ ${2 ** -e}`, [
        { bits: '4:0', value: bin(lo & 0x1f, 5), name: 'Exponent', meaning: linear ? `${minus(e)}, so one count is ${e > 0 ? 2 ** e : `1/${2 ** -e}`} V` : 'not used by this format' },
        { bits: '7', value: bin(lo >> 7, 1), name: 'Limits', meaning: isRelative(lo) ? 'shares of VOUT_COMMAND' : 'plain volts' },
        { bits: '6:5', value: bin((lo >> 5) & 3, 2), name: 'Format', meaning: ['ULINEAR16', 'VID codes', 'DIRECT', 'half-precision floating point'][(lo >> 5) & 3] },
      ]);
    }
    case 'onoff': {
      // Table 10 of the spec, and page 50 of TI's data sheet.
      const always = !has(lo, 4);
      const [bus, pin] = [has(lo, 3), has(lo, 2)];
      return fields(lo, 'What may switch it on', always ? 'ALWAYS ON' : bus && pin ? 'BOTH' : bus ? 'OPERATION' : pin ? 'PIN ONLY' : 'NOTHING', [
        { bits: '4', value: bin((lo >> 4) & 1, 1), name: 'Waits to be told', meaning: always ? 'no, it runs whenever it has power' : 'yes' },
        { bits: '3', value: bin((lo >> 3) & 1, 1), name: 'OPERATION', meaning: bus ? 'counts' : 'its on and off are ignored' },
        { bits: '2', value: bin((lo >> 2) & 1, 1), name: 'The enable pin', meaning: pin ? 'counts' : 'ignored' },
        { bits: '1', value: bin((lo >> 1) & 1, 1), name: 'Pin means on when', meaning: has(lo, 1) ? 'high' : 'low' },
        { bits: '0', value: bin(lo & 1, 1), name: 'Pin off style', meaning: has(lo, 0) ? 'stop at once' : 'wait, then ramp down' },
        { bits: '7:5', value: bin(lo >> 5, 3), name: 'Reserved', meaning: 'always 000' },
      ]);
    }
    case 'phase':
      return fields(lo, 'Selected phase', lo === 0xff ? 'ALL PHASES' : `PHASE ${lo}`, [{ bits: '7:0', value: hex(lo), name: 'Phase', meaning: lo === 0xff ? 'all of them together' : `phase ${lo}` }]);
    case 'response': {
      const does = cmd === 0x47 ? ocResponse(lo) : response(lo);
      const first = (FIRST[cmd] ?? USUAL)[lo >> 6];
      const retry = (lo >> 3) & 7;
      return fields(lo, 'What it does about it', first ? does.toUpperCase() : 'NOT VALID', [
        { bits: '7:6', value: bin(lo >> 6, 2), name: 'First', meaning: first ?? 'not a choice here' },
        { bits: '5:3', value: bin(retry, 3), name: 'Then', meaning: does === 'carry on' ? 'not used' : retry === 0 ? 'stay off until told off, then on' : retry === 7 ? 'keep trying to start again' : `try ${retry} more ${retry === 1 ? 'time' : 'times'}, then stay off` },
        { bits: '2:0', value: bin(lo & 7, 3), name: 'Timing', meaning: 'how long it waits: see the data sheet' },
      ]);
    }
    case 'mask': {
      // Asked about one status command, it answers with one byte. Told, it gets that command and the byte.
      const about = bytes.length > 1 ? lo : arg;
      const bits = bytes.length > 1 ? hi : lo;
      const kept = (FLAGS[about] ?? []).filter((f) => has(bits, f.bit));
      return fields(bits, `Quiet flags in ${nameOf(about)}`, kept.length ? `${kept.length} KEPT QUIET` : 'ALL MAY RING', [
        { bits: '7:0', value: hex(bits), name: 'May not ring', meaning: kept.length ? kept.map((f) => f.name).join(', ') : 'none: every flag may ring the bell' },
      ]);
    }
    case 'parts': {
      const cut = PIECES[cmd];
      if (!cut || bytes.length < cut.reduce((n, p) => n + p.size, 0)) break;
      let from = 0;
      return {
        kind: 'pieces',
        bytes: [...bytes],
        pieces: cut.map((p) => {
          const own = bytes.slice(from, (from += p.size));
          return { name: p.cmd === undefined ? p.name : nameOf(p.cmd), bytes: own, cmd: p.cmd ?? null, text: p.cmd === undefined ? p.say(own) : valueText(decode(p.cmd, own, chip)) };
        }),
      };
    }
    case 'capability':
      return fields(lo, 'What it can do', has(lo, 7) ? 'PEC: YES' : 'PEC: NO', [
        { bits: '7', value: bin(lo >> 7, 1), name: 'PEC', meaning: has(lo, 7) ? 'can check messages' : 'cannot check messages' },
        { bits: '6:5', value: bin((lo >> 5) & 3, 2), name: 'Top speed', meaning: ['100 kHz', '400 kHz', '1 MHz', 'reserved'][(lo >> 5) & 3] },
        { bits: '4', value: bin((lo >> 4) & 1, 1), name: 'SMBALERT#', meaning: has(lo, 4) ? 'can ring the bell' : 'has no bell' },
        { bits: '3', value: bin((lo >> 3) & 1, 1), name: 'Numbers', meaning: has(lo, 3) ? 'half-precision floating point' : 'LINEAR or DIRECT formats' },
        { bits: '2', value: bin((lo >> 2) & 1, 1), name: 'AVSBus', meaning: has(lo, 2) ? 'supported' : 'not supported' },
        { bits: '1:0', value: bin(lo & 3, 2), name: 'Reserved', meaning: 'ignore' },
      ]);
    case 'revision': {
      const part = (n: number) => `1.${n & 0xf}`;
      return fields(lo, 'Rule book version', `REV ${part(lo >> 4)}`, [
        { bits: '7:4', value: bin(lo >> 4, 4), name: 'Part I', meaning: `PMBus ${part(lo >> 4)}` },
        { bits: '3:0', value: bin(lo & 0xf, 4), name: 'Part II', meaning: `PMBus ${part(lo)}` },
      ]);
    }
    case 'query': {
      const known = has(lo, 7);
      const formats = ['LINEAR format', '16-bit signed', 'half-precision floating point', 'DIRECT format', '8-bit unsigned', 'VID format', 'maker-defined', 'not a number'];
      return fields(lo, `About ${nameOf(arg)}`, known ? `YES ${has(lo, 5) ? 'R' : ''}${has(lo, 6) ? 'W' : ''}` : 'NO', [
        { bits: '7', value: bin(lo >> 7, 1), name: 'Known', meaning: known ? 'supported' : 'not supported' },
        { bits: '6', value: bin((lo >> 6) & 1, 1), name: 'Writable', meaning: !known ? 'ignore' : has(lo, 6) ? 'yes' : 'no' },
        { bits: '5', value: bin((lo >> 5) & 1, 1), name: 'Readable', meaning: !known ? 'ignore' : has(lo, 5) ? 'yes' : 'no' },
        { bits: '4:2', value: bin((lo >> 2) & 7, 3), name: 'Data', meaning: !known ? 'ignore' : formats[(lo >> 2) & 7] },
        { bits: '1:0', value: bin(lo & 3, 2), name: 'Reserved', meaning: 'ignore' },
      ]);
    }
    case 'fanconfig':
      return fields(lo, 'Fan setup', has(lo, 7) ? 'ONE FAN' : 'NO FAN', [
        { bits: '7', value: bin(lo >> 7, 1), name: 'Fan 1', meaning: has(lo, 7) ? 'fitted' : 'missing' },
        { bits: '6', value: bin((lo >> 6) & 1, 1), name: 'Fan 1 set in', meaning: has(lo, 6) ? 'rpm' : 'percent' },
        { bits: '5:4', value: bin((lo >> 4) & 3, 2), name: 'Pulses per turn', meaning: String(((lo >> 4) & 3) + 1) },
        { bits: '3:0', value: bin(lo & 0xf, 4), name: 'Fan 2', meaning: has(lo, 3) ? 'fitted' : 'missing' },
      ]);
  }
  return { kind: 'raw', bytes: [...bytes] };
}

const WAIT = 'wait a moment, then switch the output off';
const NOW = 'switch the output off at once';
const ON = 'keep running and raise a flag';
/** Bits 7 to 6 of a response byte: pages 84, 88, 91, 94, 98 and 103 of TI's data sheet. */
const FIRST: Readonly<Record<number, readonly string[]>> = {
  0x41: [ON, 'switch the output off', 'switch the output off'],
  0x47: [ON, ON, WAIT, NOW],
  0x50: [ON, WAIT, NOW, 'switch the output off until the chip is cool'],
};
const USUAL: readonly string[] = [ON, WAIT, NOW];

type Cut = { size: number } & ({ cmd: number } | { cmd?: undefined; name: string; say: (bytes: number[]) => string });

/** What the big blocks hold, in order: pages 125, 132 and 134. */
const PIECES: Readonly<Record<number, readonly Cut[]>> = {
  0xad: [
    { size: 2, name: 'Maker', say: (b) => `${b.map(printable).join('')}, as letters` },
    { size: 3, name: 'Part number', say: (b) => `TPS${b.map((x) => hex(x)).join('')}, as plain hex digits` },
    { size: 1, name: 'Version', say: (b) => `${printable(b[0])}, as a letter` },
  ],
  0xda: [...[0x79, 0x8b, 0x8c, 0x8d, 0x88].map((cmd) => ({ size: 2, cmd })), { size: 4, name: 'Not used', say: () => 'nothing' }],
  0xdb: [0x7a, 0x7b, 0x7c, 0x7d, 0x7e, 0x7f, 0x80].map((cmd) => ({ size: 1, cmd })),
};

const fields = (raw: number, title: string, short: string, rows: Field[]): Decode => ({ kind: 'fields', raw, title, short, fields: rows });

export const pageName = (page: number): string => (page === 0xff ? 'Both' : page === 0 ? 'Processor' : page === 1 ? 'Memory' : `Page ${page}`);

/** 538/512 of the voltage is 105.1%. */
export const percent = (share: number): string => `${Number((share * 100).toFixed(1))}%`;

/** A minus sign, not a hyphen. */
export const minus = (n: number | string): string => String(n).replace('-', '\u2212');

/** Short text for the arrivals board. */
export function boardText(d: Decode): string {
  switch (d.kind) {
    case 'volts':
      return minus(`${formatVolts(d.value)} V`);
    case 'share':
      return percent(d.share);
    case 'pieces':
      return `${d.pieces.length} THINGS`;
    case 'linear11': {
      // The board has eleven cells. LINEAR11 can reach 33 million, so the biggest are rounded.
      const [full, millions] = [formatNumber(d.value), `${Math.round(d.value / 1e6)}M`].map((n) => minus(`${n} ${d.unit === 'rpm' ? 'RPM' : d.unit}`));
      return full.length > 11 ? millions : full;
    }
    case 'flags':
      return d.set.length === 0 ? 'ALL CLEAR' : d.set.length === 1 ? '1 FLAG UP' : `${d.set.length} FLAGS UP`;
    case 'text':
      return /[^\u00b7]/.test(d.text) ? d.text.toUpperCase().slice(0, 10) : 'NO TEXT';
    case 'fields':
      return d.short;
    case 'raw':
      return d.bytes.map((b) => hex(b)).slice(0, 3).join(' ') || 'NOTHING';
  }
}

/** The value in words, with its unit. */
export function valueText(d: Decode): string {
  switch (d.kind) {
    case 'volts':
      return minus(`${formatVolts(d.value)} V`);
    case 'share':
      return `${percent(d.share)} of VOUT_COMMAND`;
    case 'pieces':
      return d.pieces.map((p) => p.name).join(', ');
    case 'linear11':
      return minus(`${formatNumber(d.value)} ${d.unit}`);
    case 'flags':
      return d.set.length ? d.set.map((f) => f.name).join(', ') : 'no flags';
    case 'text':
      return /[^\u00b7]/.test(d.text) ? `\u201c${d.text}\u201d` : `${d.bytes.length} empty bytes`;
    case 'fields':
      return d.short;
    case 'raw':
      return d.bytes.map((b) => hex(b)).join(' ');
  }
}
