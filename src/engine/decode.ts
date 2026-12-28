// Turning raw data bytes into meaning, the way the host would.

import {
  decodeLinear11,
  decodeULinear16,
  exponentOf,
  formatNumber,
  formatVolts,
  has,
  hex,
  printable,
  word,
} from './bits.ts';
import { FLAGS, infoFor, nameOf, type Flag, type Unit } from './commands.ts';
import { switchMode } from './device.ts';

export interface Field {
  bits: string;
  value: string;
  name: string;
  meaning: string;
}

export type Decode =
  | { kind: 'volts'; lo: number; hi: number; raw: number; mode: number; exponent: number; value: number }
  | { kind: 'linear11'; lo: number; hi: number; raw: number; exponent: number; mantissa: number; value: number; unit: Unit }
  | { kind: 'flags'; cmd: number; raw: number; width: 8 | 16; flags: readonly Flag[]; set: Flag[] }
  | { kind: 'text'; bytes: number[]; text: string }
  | { kind: 'fields'; raw: number; title: string; fields: Field[]; short: string }
  | { kind: 'raw'; bytes: number[] };

const bin = (n: number, width: number): string => n.toString(2).padStart(width, '0');

export function decode(cmd: number, bytes: readonly number[], mode: number, arg = 0): Decode {
  const info = infoFor(cmd);
  const lo = bytes[0] ?? 0;
  const hi = bytes[1] ?? 0;
  const raw = word(lo, hi);

  switch (info?.format) {
    case 'volts':
      if (bytes.length < 2) break;
      return { kind: 'volts', lo, hi, raw, mode, exponent: exponentOf(mode), value: decodeULinear16(raw, mode) };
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
      return fields(lo, 'On and off', { on: 'ON', off: 'OFF', gentle: 'OFF', low: 'TEST LOW', high: 'TEST HIGH' }[m], [
        { bits: '7', value: bin(lo >> 7, 1), name: 'On', meaning: has(lo, 7) ? 'output on' : 'output off' },
        { bits: '6', value: bin((lo >> 6) & 1, 1), name: 'Off style', meaning: has(lo, 7) ? 'not used while on' : has(lo, 6) ? 'ramp down gently' : 'stop at once' },
        { bits: '5:4', value: bin((lo >> 4) & 3, 2), name: 'Voltage from', meaning: has(lo, 7) ? source : 'not used while off' },
        { bits: '3:2', value: bin((lo >> 2) & 3, 2), name: 'Faults in a test', meaning: (lo >> 4) & 1 || (lo >> 5) & 1 ? (((lo >> 2) & 3) === 1 ? 'ignore' : ((lo >> 2) & 3) === 2 ? 'act on them' : 'not allowed') : 'not used' },
        { bits: '1:0', value: bin(lo & 3, 2), name: 'AVSBus, spare', meaning: 'not used here' },
      ]);
    }
    case 'protect':
      return fields(lo, 'Write lock', { 0x00: 'UNLOCKED', 0x20: 'PARTLY', 0x40: 'MOSTLY', 0x80: 'LOCKED' }[lo] ?? 'NOT VALID', [
        {
          bits: '7:0',
          value: hex(lo),
          name: 'Still writable',
          meaning:
            { 0x00: 'everything', 0x20: 'WRITE_PROTECT, OPERATION, PAGE, ON_OFF_CONFIG and VOUT_COMMAND', 0x40: 'WRITE_PROTECT, OPERATION and PAGE', 0x80: 'WRITE_PROTECT only' }[lo] ?? 'not a level the spec defines',
        },
      ]);
    case 'mode': {
      const e = exponentOf(lo);
      return fields(lo, 'The voltage ruler', `÷ ${2 ** -e}`, [
        { bits: '7:5', value: bin(lo >> 5, 3), name: 'Mode', meaning: lo >> 5 === 0 ? 'ULINEAR16' : 'another format' },
        { bits: '4:0', value: bin(lo & 0x1f, 5), name: 'Exponent', meaning: `${minus(e)}, so one count is 1/${2 ** -e} V` },
      ]);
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

const fields = (raw: number, title: string, short: string, rows: Field[]): Decode => ({ kind: 'fields', raw, title, short, fields: rows });

export const pageName = (page: number): string => (page === 0xff ? 'Both' : page === 0 ? 'Processor' : page === 1 ? 'Memory' : `Page ${page}`);

/** A minus sign, not a hyphen. */
export const minus = (n: number | string): string => String(n).replace('-', '\u2212');

/** Short text for the arrivals board. */
export function boardText(d: Decode): string {
  switch (d.kind) {
    case 'volts':
      return `${formatVolts(d.value)} V`;
    case 'linear11':
      return minus(`${formatNumber(d.value)} ${d.unit === 'rpm' ? 'RPM' : d.unit}`);
    case 'flags':
      return d.set.length === 0 ? 'ALL CLEAR' : d.set.length === 1 ? '1 FLAG UP' : `${d.set.length} FLAGS UP`;
    case 'text':
      return d.text.toUpperCase().slice(0, 10) || 'NO TEXT';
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
      return `${formatVolts(d.value)} V`;
    case 'linear11':
      return minus(`${formatNumber(d.value)} ${d.unit}`);
    case 'flags':
      return d.set.length ? d.set.map((f) => f.name).join(', ') : 'no flags';
    case 'text':
      return `\u201c${d.text}\u201d`;
    case 'fields':
      return d.short;
    case 'raw':
      return d.bytes.map((b) => hex(b)).join(' ');
  }
}
