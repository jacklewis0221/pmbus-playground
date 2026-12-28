// What the three made-up data sheets print, taken straight from the simulation,
// so that the paper and the chips cannot disagree.

import { decodeLinear11, exponentOf, formatNumber, formatVolts, hex, word } from '../../src/engine/bits.ts';
import { infoFor, nameOf } from '../../src/engine/commands.ts';
import { openAt, readRegister, supports } from '../../src/engine/device.ts';
import { chips, createWorld, type Chip, type World } from '../../src/engine/world.ts';

export type MadeUp = 'fan' | 'reg' | 'light';

export interface Row {
  code: string;
  name: string;
  what: string;
  access: 'R' | 'W' | 'R/W';
  /** Data bytes, without a block's count. */
  bytes: number;
  format: string;
  /** One value, or one for each output when they differ. */
  start: string[];
}

export interface SheetData {
  part: string;
  address: number;
  rows: Row[];
  /** WRITE_PROTECT levels, and what each one leaves writable besides itself. */
  locks: Array<{ level: string; open: string[] }>;
  /** The worked prediction. */
  example: { name: string; start: string; wire: string; bits: string; count: number; exponent: number; value: string };
}

/** Plain words, short enough for a table. */
const WHAT: Readonly<Record<number, string>> = {
  0x00: 'Choose an output',
  0x01: 'Switch on, off or test',
  0x03: 'Clear every flag',
  0x10: 'Lock the settings',
  0x19: 'PEC, speed, alarm line',
  0x1a: 'Ask if a code is known',
  0x20: 'Ruler for output volts',
  0x21: 'Voltage to make (V)',
  0x24: 'Highest allowed (V)',
  0x25: 'High test voltage (V)',
  0x26: 'Low test voltage (V)',
  0x3a: 'How the fan is set up',
  0x3b: 'Speed to run at (rpm)',
  0x40: 'Shut down above (V)',
  0x42: 'Warn above (V)',
  0x43: 'Warn below (V)',
  0x44: 'Shut down below (V)',
  0x46: 'Shut down above (A)',
  0x4a: 'Warn above (A)',
  0x4f: 'Shut down above (°C)',
  0x51: 'Warn above (°C)',
  0x52: 'Warn below (°C)',
  0x58: 'Warn below (V)',
  0x59: 'Shut down below (V)',
  0x78: 'Short summary of flags',
  0x79: 'Summary of all flags',
  0x7a: 'Output voltage flags',
  0x7b: 'Current flags',
  0x7c: 'Supply flags',
  0x7d: 'Temperature flags',
  0x7e: 'Message trouble flags',
  0x81: 'Fan flags',
  0x88: 'Supply voltage (V)',
  0x8b: 'Output voltage (V)',
  0x8c: 'Output current (A)',
  0x8d: 'Chip temperature (°C)',
  0x90: 'Fan speed (rpm)',
  0x96: 'Output power (W)',
  0x98: 'PMBus version',
  0x99: 'Maker’s name',
  0x9a: 'Model name',
};

const FORMAT: Readonly<Record<string, string>> = { volts: 'ULINEAR16', linear11: 'LINEAR11', flags: 'flags', text: 'letters', none: 'none' };

/** Start values the way a data sheet prints them: big end first, with an h for hex. */
function startOf(w: World, chip: Chip, cmd: number): string {
  if (!supports(chip, cmd)?.read) return 'none';
  if (cmd === 0x1a) return 'depends';
  if (cmd >= 0x88 && cmd <= 0x96) return 'live';
  const bytes = readRegister(w, chip, cmd);
  if (infoFor(cmd)?.format === 'text') return `“${String.fromCharCode(...bytes.slice(1))}”`;
  return `${[...bytes].reverse().map((b) => hex(b)).join('')}h`;
}

function rowsOf(id: MadeUp): Row[] {
  const outputs = Array.from({ length: id === 'reg' ? 2 : 1 }, (_, page) => {
    const w = createWorld();
    if (id === 'reg') w.reg.page = page;
    return w;
  });
  const fresh = createWorld();
  return Array.from({ length: 256 }, (_, cmd) => cmd).flatMap((cmd) => {
    const s = supports(fresh[id], cmd);
    if (!s) return [];
    const reply = s.read ? readRegister(fresh, fresh[id], cmd) : [];
    const start = cmd === 0x00 ? [startOf(fresh, fresh[id], cmd)] : [...new Set(outputs.map((w) => startOf(w, w[id], cmd)))];
    return [
      {
        code: hex(cmd),
        name: nameOf(cmd),
        what: WHAT[cmd] ?? '',
        access: s.read && s.write ? 'R/W' : s.read ? 'R' : 'W',
        bytes: s.kind === 'fixed' ? Math.max(reply.length, s.write ? s.writeBytes : 0) : reply.length - 1,
        format: FORMAT[infoFor(cmd)?.format ?? ''] ?? 'bits',
        start,
      } satisfies Row,
    ];
  });
}

/** One register, worked from the printed value to the meaning. Never one that a mission asks for. */
const EXAMPLE: Readonly<Record<MadeUp, { cmd: number; page?: number }>> = { fan: { cmd: 0x3b }, reg: { cmd: 0x21, page: 0 }, light: { cmd: 0x24 } };

function exampleOf(id: MadeUp): SheetData['example'] {
  const { cmd, page } = EXAMPLE[id];
  const w = createWorld();
  if (id === 'reg' && page !== undefined) w.reg.page = page;
  const chip = w[id];
  const [lo, hi] = readRegister(w, chip, cmd);
  const raw = word(lo, hi);
  const shared = { name: nameOf(cmd), start: `${hex(hi)}${hex(lo)}h`, wire: `${hex(lo)} ${hex(hi)}`, bits: raw.toString(2).padStart(16, '0') };
  if (chip.kind === 'power') {
    const exponent = exponentOf(chip.mode);
    return { ...shared, count: raw, exponent, value: `${formatVolts(raw * 2 ** exponent)} V` };
  }
  const d = decodeLinear11(raw);
  return { ...shared, count: d.mantissa, exponent: d.exponent, value: `${formatNumber(d.value)} ${infoFor(cmd)?.unit}` };
}

export function sheetData(id: MadeUp): SheetData {
  const w = createWorld();
  const chip = chips(w).find((c) => c.id === id)!;
  return {
    part: chip.mfrModel,
    address: chip.address,
    rows: rowsOf(id),
    locks: [0x00, 0x20, 0x40, 0x80].map((level) => ({
      level: hex(level),
      open: openAt(chip, level)?.filter((c) => supports(chip, c)?.write).map(nameOf) ?? ['everything'],
    })),
    example: exampleOf(id),
  };
}

export const MADE_UP: readonly MadeUp[] = ['fan', 'reg', 'light'];
