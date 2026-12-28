// The TPS546D24A from Texas Instruments, as its data sheet describes it:
// SLUSDN0A, revised November 2020.
//
// This file is only facts to hold against that PDF: every command in Table 7-6,
// how long its data is, what it holds before anyone changes it, and what it will
// accept. How the chip behaves is in world.ts and device.ts.

import { decodeLinear11, exponentOf, word } from './bits.ts';

export const TI_SHEET = 'https://www.ti.com/lit/ds/symlink/tps546d24a.pdf';
/** A link that opens the PDF at one page. These are PDF pages, which match the printed ones. */
export const tiPage = (page: number): string => `${TI_SHEET}#page=${page}`;

/** Table 7-14: this is the address when the ADRSEL pin is left unconnected. */
export const TI_ADDRESS = 0x24;

export type Kind =
  | 'send' // no data at all
  | 'byte'
  | 'word'
  | 'block'
  | 'mask'; // SMBALERT_MASK: written as a word, read like QUERY

export interface Register {
  kind: Kind;
  access: 'rw' | 'r' | 'w';
  /** What Table 7-6 lists, in the order the bytes travel. Empty for live readings. */
  start: readonly number[];
  /** Where the PDF describes it. */
  page: number;
  /** Saved by STORE_USER_ALL and brought back by RESTORE_USER_ALL. */
  saved: boolean;
}

const row = (kind: Kind, access: Register['access'], page: number, start: readonly number[] = [], saved = false): Register => ({ kind, access, start, page, saved });

// The data sheet prints words the way people write them, so 019A travels as 9A 01.
const byte = (page: number, start: number, saved = true): Register => row('byte', 'rw', page, [start], saved);
const value = (page: number, start: number, saved = true): Register => row('word', 'rw', page, [start & 0xff, start >> 8], saved);
const block = (page: number, start: readonly number[], access: 'rw' | 'r' = 'rw'): Register => row('block', access, page, start, access === 'rw');

const BLANK = [0x00, 0x00, 0x00];

export const TI: Readonly<Record<number, Register>> = {
  0x01: byte(48, 0x04, false),
  0x02: byte(50, 0x17),
  0x03: row('send', 'w', 51),
  0x04: byte(52, 0xff, false),
  0x10: byte(53, 0x00),
  0x15: row('send', 'w', 54),
  0x16: row('send', 'w', 55),
  0x19: row('byte', 'r', 56, [0xd0]),
  0x1b: row('mask', 'rw', 57, [], true),
  0x20: byte(65, 0x97),
  0x21: value(66, 0x019a),
  0x22: value(68, 0x0000),
  0x24: value(70, 0x0c00),
  0x25: value(71, 0x021a),
  0x26: value(72, 0x01e6),
  0x27: value(73, 0xe010),
  0x29: value(74, 0xc840),
  0x2b: value(75, 0x0100),
  0x33: value(76, 0x01c2),
  0x35: value(77, 0xf00b),
  0x36: value(78, 0xf00a),
  0x37: value(79, 0x0020),
  0x38: value(81, 0xc880),
  0x39: value(82, 0xe000),
  0x40: value(83, 0x024d),
  0x41: byte(84, 0xbd),
  0x42: value(85, 0x022e),
  0x43: value(86, 0x01cc),
  0x44: value(87, 0x01b2),
  0x45: byte(88, 0xbe),
  0x46: value(89, 0xf0d0),
  0x47: byte(91, 0xff),
  0x4a: value(92, 0xf0a0),
  0x4f: value(93, 0x0096),
  0x50: byte(94, 0xbc),
  0x51: value(96, 0x007d),
  0x55: value(97, 0x0015),
  0x56: byte(98, 0x3c),
  0x58: value(99, 0xf00a),
  0x60: value(100, 0xf800),
  0x61: value(101, 0xf00c),
  0x62: value(102, 0xf800),
  0x63: byte(103, 0x3b),
  0x64: value(104, 0xf800),
  0x65: value(105, 0xf002),
  0x78: byte(106, 0x00, false),
  0x79: value(107, 0x0000, false),
  0x7a: byte(109, 0x00, false),
  0x7b: byte(110, 0x00, false),
  0x7c: byte(111, 0x00, false),
  0x7d: byte(112, 0x00, false),
  0x7e: byte(113, 0x00, false),
  0x7f: byte(114, 0x00, false),
  0x80: byte(115, 0x00, false),
  0x88: row('word', 'r', 116),
  0x8b: row('word', 'r', 117),
  0x8c: row('word', 'r', 118),
  0x8d: row('word', 'r', 119),
  0x98: row('byte', 'r', 120, [0x33]),
  0x99: block(121, BLANK),
  0x9a: block(122, BLANK),
  0x9b: block(123, BLANK),
  0x9e: block(124, BLANK),
  // Table 7-90 on page 125 prints 6B for the fourth byte. The part number has a D, so this follows Table 7-6.
  0xad: block(125, [0x54, 0x49, 0x54, 0x6d, 0x24, 0x41], 'r'),
  0xae: block(126, [0x40, 0x00], 'r'),
  0xb1: block(127, [0x22, 0x18, 0xc2, 0x1d, 0x06]),
  0xb5: block(129, [0x70]),
  0xd0: block(130, [0x03, 0x03, 0x03, 0x03, 0x03, 0x00]),
  0xda: row('block', 'r', 132), // READ_ALL, 14 bytes
  0xdb: row('block', 'r', 134), // STATUS_ALL, 7 bytes
  0xdc: value(136, 0x0000, false), // has a page of its own but is missing from Table 7-6
  0xe4: byte(137, 0xf0),
  0xec: value(138, 0x0000),
  0xed: value(139, 0x0000),
  0xee: value(140, 0x1f2f),
  0xef: byte(142, TI_ADDRESS),
  0xf0: row('word', 'r', 143, [0xe0, 0xe9]),
  0xf1: value(144, 0x0000, false),
  0xfc: value(146, 0x02d0, false),
  0xfd: row('block', 'rw', 147, [0x54, 0x49, 0x4c, 0x4f, 0x43, 0x4b]),
};

/** Data bytes in a full reply, without a block's count. */
export function tiLength(code: number): number {
  if (code === 0xda) return 14;
  if (code === 0xdb) return 7;
  const { kind, start } = TI[code];
  return kind === 'send' ? 0 : kind === 'block' ? start.length : kind === 'word' ? 2 : 1;
}

/** A register's first contents as one number. */
export const tiStart = (code: number): number => word(TI[code].start[0] ?? 0, TI[code].start[1] ?? 0);

/** The flags SMBALERT_MASK can silence in each status register, pages 58 to 64. */
export const MASKABLE: Readonly<Record<number, number>> = { 0x7a: 0xfc, 0x7b: 0xb0, 0x7c: 0x08, 0x7d: 0xc0, 0x7e: 0xf2, 0x7f: 0x00, 0x80: 0xce };

/** Table 7-34, page 68: the most each inside divider lets the output reach, in volts. */
export const REACH: ReadonlyArray<{ scale: number; volts: number }> = [
  { scale: 0.125, volts: 6 },
  { scale: 0.25, volts: 2.8 },
  { scale: 0.5, volts: 1.4 },
  { scale: 1, volts: 0.7 },
];

/** Table 7-40, page 74: any VOUT_SCALE_LOOP is rounded up to a divider the chip really has. */
export const reachOf = (scaleLoop: number): number => {
  const scale = decodeLinear11(scaleLoop).value;
  return (REACH.find((r) => scale <= r.scale) ?? REACH[REACH.length - 1]).volts;
};

/**
 * ACKed, kept and read back, but this playground does not act on them: phases,
 * timing, frequency, tuning, calibration, telemetry setup and moving house.
 */
export const LEFT_OUT: ReadonlySet<number> = new Set([0x04, 0x27, 0x33, 0x37, 0x38, 0x39, 0x60, 0x61, 0x62, 0x63, 0x64, 0x65, 0xb1, 0xb5, 0xd0, 0xe4, 0xec, 0xed, 0xee, 0xef, 0xf1]);

/** The data sheet says these take a write and ignore it. */
export const SHRUGS: ReadonlySet<number> = new Set([0xfc, 0xfd]);

const within = (lowest: number, highest: number) => (raw: number): boolean => {
  const v = decodeLinear11(raw).value;
  return v >= lowest && v <= highest;
};
const oneOf = (...allowed: readonly number[]) => (raw: number): boolean => allowed.includes(raw);

/** Each limit is a share of VOUT_COMMAND. The hardware has only so many shares to offer. */
export type Share = readonly [lowest: number, highest: number];
export const SHARES: Readonly<Record<number, Share>> = {
  0x40: [1.05, 1.4],
  0x42: [1.03, 1.16],
  0x43: [0.84, 0.97],
  0x44: [0.6, 0.95],
};

const degrees = (raw: number): boolean => within(0, 160)(raw) || decodeLinear11(raw).value === 255;
/** Bits 7 to 6 choose what a fault does, and 11 is not a choice. */
const threeWays = (raw: number): boolean => raw >> 6 !== 3;

const ACCEPTS: Readonly<Record<number, (raw: number) => boolean>> = {
  0x01: (raw) => (raw & 3) === 0 && [0, 1, 2, 5, 6, 9, 10].includes((raw >> 2) & 15),
  0x02: (raw) => raw >> 5 === 0,
  0x04: oneOf(0x00, 0xff), // one phase, so there is no 01, 02 or 03
  0x10: oneOf(0x00, 0x20, 0x40, 0x80),
  0x20: (raw) => ((raw >> 5) & 3) === 0 && exponentOf(raw) >= -12 && exponentOf(raw) <= -4,
  0x27: within(0.067, 15.933),
  0x29: (raw) => decodeLinear11(raw).value > 0,
  0x35: within(2.5, 18.25),
  0x36: within(2.25, 18.25),
  0x37: (raw) => raw >> 12 === 0 && ((raw >> 4) & 15) >= 1 && ((raw >> 4) & 15) <= 4 && (raw & 15) < ((raw >> 4) & 15),
  0x41: threeWays,
  0x45: threeWays,
  0x46: within(0, 62),
  0x4a: within(0, 62),
  0x4f: degrees,
  0x51: degrees,
  0x55: within(4, 20),
  0x56: threeWays,
  0x58: within(2.5, 15.5),
  0x60: within(0, 127.5),
  0x61: within(0, 31.75),
  0x62: within(0, 127),
  0x63: threeWays,
  0x64: within(0, 127.5),
  0x65: within(0, 31.75),
  0xb5: (raw) => (raw & 15) === 0 && raw >> 4 >= 3 && raw >> 4 <= 10,
  0xec: oneOf(0, 1, 2, 3),
  0xef: (raw) => raw < 0x80 && ![0x0c, 0x28, 0x37, 0x61].includes(raw),
};

/** Is this value one the data sheet allows? For a block, this looks at the first byte. SHARES are checked in device.ts. */
export const tiAccepts = (code: number, raw: number): boolean => ACCEPTS[code]?.(raw) ?? true;
