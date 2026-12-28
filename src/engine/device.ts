// How each simulated chip reads and writes its registers.

import { decodeLinear11, encodeLinear11, has, high, low, word } from './bits.ts';
import { infoFor } from './commands.ts';
import {
  FAN_MAX_RPM,
  REVISION,
  activeRail,
  amps,
  celsius,
  clearStatus,
  fanRpm,
  isOn,
  pagedRails,
  raiseCml,
  railVolts,
  refresh,
  statusWord,
  supplyVolts,
  voutCounts,
  type Chip,
  type PowerChip,
  type Rail,
  type World,
} from './world.ts';

type RailWord = 'vout' | 'voutMax' | 'marginHigh' | 'marginLow' | 'ovFault' | 'ovWarn' | 'uvWarn' | 'uvFault' | 'ocFault' | 'ocWarn';
type ChipWord = 'otFault' | 'otWarn' | 'utWarn' | 'vinUvWarn' | 'vinUvFault';

const RAIL_WORDS: Readonly<Record<number, RailWord>> = {
  0x21: 'vout',
  0x24: 'voutMax',
  0x25: 'marginHigh',
  0x26: 'marginLow',
  0x40: 'ovFault',
  0x42: 'ovWarn',
  0x43: 'uvWarn',
  0x44: 'uvFault',
  0x46: 'ocFault',
  0x4a: 'ocWarn',
};

const CHIP_WORDS: Readonly<Record<number, ChipWord>> = {
  0x4f: 'otFault',
  0x51: 'otWarn',
  0x52: 'utWarn',
  0x58: 'vinUvWarn',
  0x59: 'vinUvFault',
};

export interface Support {
  read: boolean;
  write: boolean;
  /** Data bytes the chip expects in a write. */
  writeBytes: number;
  kind: 'fixed' | 'block' | 'query';
}

const R: Support = { read: true, write: false, writeBytes: 0, kind: 'fixed' };
const BLOCK: Support = { ...R, kind: 'block' };
const QUERY: Support = { ...R, kind: 'query' };
const RW1: Support = { read: true, write: true, writeBytes: 1, kind: 'fixed' };
const RW2: Support = { read: true, write: true, writeBytes: 2, kind: 'fixed' };
const SEND: Support = { read: false, write: true, writeBytes: 0, kind: 'fixed' };

const SHARED: Readonly<Record<number, Support>> = {
  0x03: SEND,
  0x10: RW1,
  0x19: R,
  0x1a: QUERY,
  0x78: RW1,
  0x79: RW2,
  0x7e: RW1,
  0x98: R,
  0x99: BLOCK,
  0x9a: BLOCK,
};

const POWER: Readonly<Record<number, Support>> = {
  ...SHARED,
  0x00: RW1,
  0x01: RW1,
  0x20: R,
  0x7a: RW1,
  0x7b: RW1,
  0x7c: RW1,
  0x7d: RW1,
  0x88: R,
  0x8b: R,
  0x8c: R,
  0x8d: R,
  0x96: R,
  ...Object.fromEntries([...Object.keys(RAIL_WORDS), ...Object.keys(CHIP_WORDS)].map((k) => [Number(k), RW2])),
};

const FAN: Readonly<Record<number, Support>> = {
  ...SHARED,
  0x3a: R,
  0x3b: RW2,
  0x81: RW1,
  0x90: R,
};

export function supports(chip: Chip, cmd: number): Support | null {
  if (chip.kind === 'fan') return FAN[cmd] ?? null;
  // One output means nothing to page through.
  if (cmd === 0x00 && chip.rails.length < 2) return null;
  return POWER[cmd] ?? null;
}

const pair = (n: number): number[] => [low(n), high(n)];
const block = (text: string): number[] => [text.length, ...[...text].map((ch) => ch.charCodeAt(0))];

/** QUERY's answer: known? writable? readable? which number format? */
export function queryByte(chip: Chip, cmd: number): number {
  const s = supports(chip, cmd);
  if (!s) return 0x00;
  const format = infoFor(cmd)?.format;
  const code = format === 'volts' || format === 'linear11' ? 0b000 : format === 'page' ? 0b100 : 0b111;
  return 0x80 | (s.write ? 0x40 : 0) | (s.read ? 0x20 : 0) | (code << 2);
}

/** The data bytes a chip returns, in wire order. Blocks include their count. */
export function readRegister(w: World, chip: Chip, cmd: number, arg = 0): number[] {
  switch (cmd) {
    case 0x10:
      return [chip.writeProtect];
    case 0x19:
      return [chip.capability];
    case 0x1a:
      return [1, queryByte(chip, arg)];
    case 0x7e:
      return [chip.statusCml];
    case 0x98:
      return [REVISION];
    case 0x99:
      return block(chip.mfrId);
    case 0x9a:
      return block(chip.mfrModel);
  }

  if (chip.kind === 'fan') {
    switch (cmd) {
      case 0x3a:
        return [chip.config];
      case 0x3b:
        return pair(chip.command);
      case 0x78:
        return [low(statusWord(w, chip))];
      case 0x79:
        return pair(statusWord(w, chip));
      case 0x81:
        return [chip.statusFans];
      case 0x90:
        return pair(encodeLinear11(fanRpm(w), 3));
    }
    return [];
  }

  const r = activeRail(chip);
  if (cmd in RAIL_WORDS) return pair(r[RAIL_WORDS[cmd]]);
  if (cmd in CHIP_WORDS) return pair(chip[CHIP_WORDS[cmd]]);
  switch (cmd) {
    case 0x00:
      return [chip.page];
    case 0x01:
      return [r.operation];
    case 0x20:
      return [chip.mode];
    case 0x78:
      return [low(statusWord(w, chip, r))];
    case 0x79:
      return pair(statusWord(w, chip, r));
    case 0x7a:
      return [r.statusVout];
    case 0x7b:
      return [r.statusIout];
    case 0x7c:
      return [chip.statusInput];
    case 0x7d:
      return [chip.statusTemperature];
    case 0x88:
      return pair(encodeLinear11(supplyVolts(w), -4));
    case 0x8b:
      return pair(voutCounts(w, chip, r));
    case 0x8c:
      return pair(encodeLinear11(amps(w, chip, r), -2));
    case 0x8d:
      return pair(encodeLinear11(celsius(w, chip), -2));
    case 0x96:
      return pair(encodeLinear11(railVolts(w, chip, r) * amps(w, chip, r), -4));
  }
  return [];
}

/** The present setting of a writable register, so levers can start from it. */
export function settingOf(w: World, chip: Chip, cmd: number): number {
  const s = supports(chip, cmd);
  if (!s?.write || !s.read) return 0;
  const bytes = readRegister(w, chip, cmd);
  return bytes.length > 1 ? word(bytes[0], bytes[1]) : (bytes[0] ?? 0);
}

export type Verdict = 'ok' | 'read-only' | 'bad-data';

/** Would the chip accept this data? Checked before anything changes. */
export function judge(chip: Chip, cmd: number, data: readonly number[]): Verdict {
  const s = supports(chip, cmd);
  if (!s) return 'read-only';
  // The spec singles out a fixed VOUT_MODE: refusing it is a data fault.
  if (cmd === 0x20) return 'bad-data';
  if (!s.write) return 'read-only';
  if (data.length < s.writeBytes) return 'ok';

  const value = data.length > 1 ? word(data[0], data[1]) : (data[0] ?? 0);
  switch (cmd) {
    case 0x00:
      return value === 0xff || (chip.kind === 'power' && value < chip.rails.length) ? 'ok' : 'bad-data';
    case 0x01: {
      if (!has(value, 7)) return 'ok'; // any "off" is fine
      const source = (value >> 4) & 0b11;
      const faults = (value >> 2) & 0b11;
      if (source === 0b00) return 'ok';
      if (source === 0b11) return 'bad-data'; // AVSBus, which these chips lack
      return faults === 0b01 || faults === 0b10 ? 'ok' : 'bad-data';
    }
    case 0x10:
      return [0x00, 0x20, 0x40, 0x80].includes(value) ? 'ok' : 'bad-data';
    case 0x3b: {
      const rpm = decodeLinear11(value).value;
      return rpm >= 0 && rpm <= FAN_MAX_RPM ? 'ok' : 'bad-data';
    }
  }
  return 'ok';
}

/** WRITE_PROTECT levels, exactly as Table 6 lists them. */
export function isLocked(chip: Chip, cmd: number): boolean {
  if (cmd === 0x10) return false;
  switch (chip.writeProtect) {
    case 0x80:
      return true;
    case 0x40:
      return ![0x01, 0x00].includes(cmd);
    case 0x20:
      return ![0x01, 0x00, 0x02, 0x21].includes(cmd);
    default:
      return false;
  }
}

export type SwitchMode = 'on' | 'off' | 'gentle' | 'low' | 'high';

export type Effect =
  | { kind: 'page'; page: number }
  | { kind: 'switch'; mode: SwitchMode; stuck: boolean; restarted: boolean }
  | { kind: 'number'; clamped: boolean }
  | { kind: 'clear'; all: boolean; back: boolean; nothing: boolean }
  | { kind: 'protect'; level: number }
  | { kind: 'summary' }
  | { kind: 'blocked'; level: number };

export const switchMode = (op: number): SwitchMode => {
  if (!has(op, 7)) return has(op, 6) ? 'gentle' : 'off';
  const source = (op >> 4) & 0b11;
  return source === 0b01 ? 'low' : source === 0b10 ? 'high' : 'on';
};

const flagged = (chip: Chip): boolean =>
  chip.kind === 'fan'
    ? (chip.statusFans | chip.statusCml) !== 0
    : (chip.statusInput | chip.statusTemperature | chip.statusCml) !== 0 ||
      chip.rails.some((r) => (r.statusVout | r.statusIout) !== 0);

/** Carry out an accepted write. Mutates the world it is given. */
export function applyWrite(w: World, chip: Chip, cmd: number, data: readonly number[]): Effect {
  if (isLocked(chip, cmd)) return { kind: 'blocked', level: chip.writeProtect };
  const value = data.length > 1 ? word(data[0], data[1]) : (data[0] ?? 0);

  if (cmd === 0x03) {
    const nothing = !flagged(chip) && !chip.alert;
    clearStatus(chip);
    refresh(w);
    return { kind: 'clear', all: true, back: flagged(chip), nothing };
  }
  if (cmd === 0x10) {
    chip.writeProtect = value;
    return { kind: 'protect', level: value };
  }
  if (cmd === 0x78 || cmd === 0x79) return { kind: 'summary' };
  if (cmd === 0x7e) return clearBits(w, chip, () => (chip.statusCml &= ~value));

  if (chip.kind === 'fan') {
    if (cmd === 0x81) return clearBits(w, chip, () => (chip.statusFans &= ~value));
    chip.command = value;
    refresh(w);
    return { kind: 'number', clamped: false };
  }
  return applyPower(w, chip, cmd, value);
}

function applyPower(w: World, chip: PowerChip, cmd: number, value: number): Effect {
  const rails = pagedRails(chip);
  const each = (change: (r: Rail) => void) => rails.forEach(change);

  switch (cmd) {
    case 0x00:
      chip.page = value;
      return { kind: 'page', page: value };
    case 0x01: {
      let stuck = false;
      let restarted = false;
      each((r) => {
        const wasCommandedOn = has(r.operation, 7);
        const nowOn = has(value, 7);
        r.operation = value;
        if (!nowOn) {
          r.latchedOff = false; // the "off" half of off-then-on
        } else if (!wasCommandedOn) {
          restarted = true;
          r.statusVout = 0;
          r.statusIout = 0;
        } else if (r.latchedOff) {
          stuck = true;
        }
      });
      if (restarted) {
        chip.statusInput = 0;
        chip.statusTemperature = 0;
        chip.statusCml = 0;
        if (!flagged(chip)) chip.alert = false;
      }
      limitMargins(chip, rails);
      refresh(w);
      return { kind: 'switch', mode: switchMode(value), stuck, restarted };
    }
    case 0x7a:
      return clearBits(w, chip, () => each((r) => (r.statusVout &= ~value)));
    case 0x7b:
      return clearBits(w, chip, () => each((r) => (r.statusIout &= ~value)));
    case 0x7c:
      return clearBits(w, chip, () => (chip.statusInput &= ~value));
    case 0x7d:
      return clearBits(w, chip, () => (chip.statusTemperature &= ~value));
  }

  let clamped = false;
  if (cmd in RAIL_WORDS) {
    const key = RAIL_WORDS[cmd];
    each((r) => {
      if (key === 'vout' && value > r.voutMax) {
        // VOUT_MAX wins: use the limit, raise the warning, tell the host.
        clamped = true;
        r.vout = r.voutMax;
        if (!has(r.statusVout, 3)) chip.alert = true;
        r.statusVout |= 0x08;
      } else {
        r[key] = value;
      }
    });
    limitMargins(chip, rails);
  } else if (cmd in CHIP_WORDS) {
    chip[CHIP_WORDS[cmd]] = value;
  }
  refresh(w);
  return { kind: 'number', clamped };
}

/** A margin voltage above VOUT_MAX earns the same warning as VOUT_COMMAND does. */
function limitMargins(chip: PowerChip, rails: Rail[]): void {
  for (const r of rails) {
    const source = (r.operation >> 4) & 0b11;
    const asked = source === 0b01 ? r.marginLow : source === 0b10 ? r.marginHigh : r.vout;
    if (isOn(r) && asked > r.voutMax && !has(r.statusVout, 3)) {
      r.statusVout |= 0x08;
      chip.alert = true;
    }
  }
}

function clearBits(w: World, chip: Chip, change: () => void): Effect {
  const nothing = !flagged(chip);
  change();
  if (!flagged(chip)) chip.alert = false;
  refresh(w);
  return { kind: 'clear', all: false, back: flagged(chip), nothing };
}

export { raiseCml };
