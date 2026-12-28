// How each simulated chip reads and writes its registers.

import { decodeLinear11, encodeLinear11, exponentOf, has, high, low, signedWord, word } from './bits.ts';
import { infoFor } from './commands.ts';
import { LEFT_OUT, MASKABLE, SHARES, SHRUGS, TI, reachOf, tiAccepts, tiLength } from './tps546d24a.ts';
import {
  FAN_MAX_RPM,
  REVISION,
  activeRail,
  amps,
  askedCounts,
  celsius,
  clearStatus,
  commanded,
  fanRpm,
  heeds,
  heldCounts,
  inputFlags,
  isOn,
  isRelative,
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

type RailWord = 'vout' | 'voutMax' | 'voutMin' | 'trim' | 'marginHigh' | 'marginLow' | 'ovFault' | 'ovWarn' | 'uvWarn' | 'uvFault' | 'ocFault' | 'ocWarn';
type ChipWord = 'otFault' | 'otWarn' | 'utWarn' | 'vinOn' | 'vinOff' | 'vinOvFault' | 'vinUvWarn' | 'vinUvFault' | 'scaleLoop';
type ChipByte = 'config' | 'ovResponse' | 'uvResponse' | 'ocResponse' | 'otResponse' | 'vinOvResponse';

const RAIL_WORDS: Readonly<Record<number, RailWord>> = {
  0x21: 'vout',
  0x22: 'trim',
  0x24: 'voutMax',
  0x25: 'marginHigh',
  0x26: 'marginLow',
  0x2b: 'voutMin',
  0x40: 'ovFault',
  0x42: 'ovWarn',
  0x43: 'uvWarn',
  0x44: 'uvFault',
  0x46: 'ocFault',
  0x4a: 'ocWarn',
};

/** Commands whose data can be a share of VOUT_COMMAND instead of volts (8.5 in the spec, page 65 of TI's data sheet). */
export const SHAREABLE: ReadonlySet<number> = new Set([0x25, 0x26, 0x40, 0x42, 0x43, 0x44]);

const CHIP_WORDS: Readonly<Record<number, ChipWord>> = {
  0x29: 'scaleLoop',
  0x35: 'vinOn',
  0x36: 'vinOff',
  0x4f: 'otFault',
  0x51: 'otWarn',
  0x52: 'utWarn',
  0x55: 'vinOvFault',
  0x58: 'vinUvWarn',
  0x59: 'vinUvFault',
};

const CHIP_BYTES: Readonly<Record<number, ChipByte>> = {
  0x02: 'config',
  0x41: 'ovResponse',
  0x45: 'uvResponse',
  0x47: 'ocResponse',
  0x50: 'otResponse',
  0x56: 'vinOvResponse',
};

export interface Support {
  read: boolean;
  write: boolean;
  /** Data bytes the chip expects in a write, with a block's count included. */
  writeBytes: number;
  kind: 'fixed' | 'block' | 'query';
  /** Trying to write it counts as bad data, not as a bad command. */
  fixed?: boolean;
}

const R: Support = { read: true, write: false, writeBytes: 0, kind: 'fixed' };
const BLOCK: Support = { ...R, kind: 'block' };
const QUERY: Support = { ...R, kind: 'query' };
const RW1: Support = { read: true, write: true, writeBytes: 1, kind: 'fixed' };
const RW2: Support = { read: true, write: true, writeBytes: 2, kind: 'fixed' };
const SEND: Support = { read: false, write: true, writeBytes: 0, kind: 'fixed' };
/** The spec singles out a fixed VOUT_MODE: refusing a write to it is a data fault. */
const RULER: Support = { ...R, writeBytes: 1, fixed: true };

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
  0x20: RULER,
  0x7a: RW1,
  0x7b: RW1,
  0x7c: RW1,
  0x7d: RW1,
  0x88: R,
  0x8b: R,
  0x8c: R,
  0x8d: R,
  0x96: R,
  ...Object.fromEntries([0x21, 0x24, 0x25, 0x26, 0x40, 0x42, 0x43, 0x44, 0x46, 0x4a, 0x4f, 0x51, 0x52, 0x58, 0x59].map((k) => [k, RW2])),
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
  if (chip.id === 'ti') return tiSupport(chip, cmd);
  // One output means nothing to page through.
  if (cmd === 0x00 && chip.rails.length < 2) return null;
  return POWER[cmd] ?? null;
}

/** Straight from the data sheet, except that two registers freeze while the output is on (pages 65 and 138). */
function tiSupport(chip: PowerChip, cmd: number): Support | null {
  const row = TI[cmd];
  if (!row) return null;
  const frozen = (cmd === 0x20 || cmd === 0xec) && isOn(chip, chip.rails[0]);
  const fixed = cmd === 0x19; // page 56 calls writing to CAPABILITY bad data
  return {
    read: row.access !== 'w',
    write: row.access !== 'r' && !frozen,
    writeBytes: row.kind === 'block' ? tiLength(cmd) + 1 : row.kind === 'mask' ? 2 : tiLength(cmd),
    kind: row.kind === 'block' ? 'block' : row.kind === 'mask' ? 'query' : 'fixed',
    fixed,
  };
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

/** What only the real chip has: whole blocks, and the registers this playground keeps without acting on them. */
function tiRead(w: World, chip: PowerChip, cmd: number, arg: number): number[] | null {
  const gather = (...codes: number[]): number[] => codes.flatMap((c) => readRegister(w, chip, c));
  switch (cmd) {
    case 0x1b:
      return [1, chip.mask[arg] ?? 0];
    case 0xda:
      return [14, ...gather(0x79, 0x8b, 0x8c, 0x8d, 0x88), 0, 0, 0, 0]; // the last four bytes are not used
    case 0xdb:
      return [7, ...gather(0x7a, 0x7b, 0x7c, 0x7d, 0x7e, 0x7f, 0x80)];
  }
  const kept = chip.kept[cmd];
  if (!kept) return null;
  return TI[cmd].kind === 'block' ? [kept.length, ...kept] : [...kept];
}

/** Exponents of the live LINEAR11 readings. TI gives the one for temperature (page 119). Its other two are invented. */
const EXPONENTS = { 'made up': { supply: -4, amps: -2, degrees: -2 }, ti: { supply: -5, amps: -3, degrees: 0 } } as const;

/** The data bytes a chip returns, in wire order. Blocks include their count. */
export function readRegister(w: World, chip: Chip, cmd: number, arg = 0): number[] {
  const special = chip.kind === 'power' && chip.id === 'ti' ? tiRead(w, chip, cmd, arg) : null;
  if (special) return special;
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
  const exponent = EXPONENTS[chip.id === 'ti' ? 'ti' : 'made up'];
  if (cmd in RAIL_WORDS) return pair(r[RAIL_WORDS[cmd]]);
  if (cmd in CHIP_WORDS) return pair(chip[CHIP_WORDS[cmd]]);
  if (cmd in CHIP_BYTES) return [chip[CHIP_BYTES[cmd]]];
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
      return [inputFlags(chip)];
    case 0x7d:
      return [chip.statusTemperature];
    case 0x88:
      return pair(encodeLinear11(supplyVolts(w), exponent.supply));
    case 0x8b:
      return pair(voutCounts(w, chip, r));
    case 0x8c:
      return pair(encodeLinear11(amps(w, chip, r), exponent.amps));
    case 0x8d:
      return pair(encodeLinear11(celsius(w, chip), exponent.degrees));
    case 0x96:
      return pair(encodeLinear11(railVolts(w, chip, r) * amps(w, chip, r), -4));
  }
  return [];
}

/** The present setting of a writable register, so levers can start from it. For a block, its first byte. */
export function settingOf(w: World, chip: Chip, cmd: number): number {
  const s = supports(chip, cmd);
  if (!s?.write || !s.read) return 0;
  if (s.kind === 'query') return word(0x7a, readRegister(w, chip, cmd, 0x7a)[1]);
  const bytes = readRegister(w, chip, cmd);
  if (s.kind === 'block') return bytes[1] ?? 0;
  return bytes.length > 1 ? word(bytes[0], bytes[1]) : (bytes[0] ?? 0);
}

/** What a block holds now, without its count. A block write has to send every byte of it. */
export const blockOf = (w: World, chip: Chip, cmd: number): number[] => (supports(chip, cmd)?.kind === 'block' ? readRegister(w, chip, cmd).slice(1) : []);

export type Verdict = 'ok' | 'read-only' | 'bad-data';

/** Will the chip answer about this code? QUERY takes any. SMBALERT_MASK only knows the detailed status registers. */
export const canAnswer = (cmd: number, about: number): boolean => cmd !== 0x1b || about in MASKABLE;

/** Would the chip accept this data? Checked before anything changes. */
export function judge(chip: Chip, cmd: number, data: readonly number[]): Verdict {
  const s = supports(chip, cmd);
  if (!s) return 'read-only';
  if (s.fixed) return 'bad-data';
  if (!s.write) return 'read-only';
  if (data.length < s.writeBytes) return 'ok';

  const value = data.length > 1 ? word(data[0], data[1]) : (data[0] ?? 0);
  if (chip.kind === 'power' && chip.id === 'ti') return tiJudge(chip, cmd, data, value) ? 'ok' : 'bad-data';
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

function tiJudge(chip: PowerChip, cmd: number, data: readonly number[], value: number): boolean {
  const { kind } = TI[cmd];
  if (kind === 'block') return data[0] === tiLength(cmd) && tiAccepts(cmd, data[1]);
  if (kind === 'mask') return canAnswer(cmd, data[0]);
  const share = SHARES[cmd];
  if (!share) return tiAccepts(cmd, value);
  // Written as volts or as a share of VOUT_COMMAND, the hardware only has this range.
  const one = isRelative(chip.mode) ? 2 ** -exponentOf(chip.mode) : chip.rails[0].vout;
  return value >= share[0] * one - 1 && value <= share[1] * one + 1;
}

/** WRITE_PROTECT levels: what stays writable. Table 6 of the spec, and page 53 of TI's data sheet. */
const OPEN: Readonly<Record<'made up' | 'ti', Readonly<Record<number, readonly number[]>>>> = {
  'made up': { 0x20: [0x01, 0x00, 0x02, 0x21], 0x40: [0x01, 0x00], 0x80: [] },
  ti: { 0x20: [0x01, 0x02, 0x15, 0x21], 0x40: [0x01, 0x15], 0x80: [0x15] },
};

/** What a lock level leaves writable besides WRITE_PROTECT itself. Undefined for a level that locks nothing. */
export const openAt = (chip: Chip | null, level: number): readonly number[] | undefined => OPEN[chip?.id === 'ti' ? 'ti' : 'made up'][level];

export function isLocked(chip: Chip, cmd: number): boolean {
  if (cmd === 0x10) return false;
  const open = openAt(chip, chip.writeProtect);
  return open !== undefined && !open.includes(cmd);
}

export type SwitchMode = 'on' | 'off' | 'gentle' | 'low' | 'high';

export type Effect =
  | { kind: 'page'; page: number }
  /** `heard` is false when ON_OFF_CONFIG tells the chip not to listen to OPERATION. */
  | { kind: 'switch'; mode: SwitchMode; stuck: boolean; restarted: boolean; heard: boolean }
  | { kind: 'config'; was: boolean; now: boolean }
  /** `held` names the guard rail that got in the way. */
  | { kind: 'number'; held: 'max' | 'min' | null }
  /** A new VOUT_SCALE_LOOP only reaches the hardware while the output is off. */
  | { kind: 'scale'; took: boolean }
  | { kind: 'mode' }
  | { kind: 'mask'; status: number; bits: number }
  | { kind: 'memory'; saved: boolean }
  /** ACKed and kept, or ACKed and dropped, with nothing in this town to show for it. */
  | { kind: 'kept'; dropped: boolean }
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
    return { kind: 'number', held: null };
  }
  return (chip.id === 'ti' ? tiWrite(w, chip, cmd, data, value) : null) ?? applyPower(w, chip, cmd, value);
}

/** Writes that only the real chip takes. Null hands the write on to the rules all power chips share. */
function tiWrite(w: World, chip: PowerChip, cmd: number, data: readonly number[], value: number): Effect | null {
  switch (cmd) {
    case 0x02: {
      const was = isOn(chip, chip.rails[0]);
      toggle(w, chip, chip.rails, () => (chip.config = value));
      return { kind: 'config', was, now: isOn(chip, chip.rails[0]) };
    }
    case 0x15:
      chip.saved = Object.fromEntries(savedCodes.map((c) => [c, contents(w, chip, c)]));
      return { kind: 'memory', saved: true };
    case 0x16:
      for (const c of savedCodes) restore(chip, c, chip.saved[c] ?? TI[c].start);
      chip.reach = reachOf(chip.scaleLoop); // the output is off while this runs, so a new divider takes hold
      limitVolts(chip, chip.rails);
      refresh(w);
      return { kind: 'memory', saved: false };
    case 0x1b:
      chip.mask[data[0]] = (data[1] & MASKABLE[data[0]]) | (data[0] === 0x7f ? 1 : 0); // page 63 fixes that one bit
      return { kind: 'mask', status: data[0], bits: chip.mask[data[0]] };
    case 0x20:
      changeRuler(chip, value);
      refresh(w);
      return { kind: 'mode' };
    case 0x29: {
      const took = !isOn(chip, chip.rails[0]);
      chip.scaleLoop = value;
      if (took) chip.reach = reachOf(value);
      return { kind: 'scale', took };
    }
  }
  if (SHRUGS.has(cmd)) return { kind: 'kept', dropped: true };
  if (LEFT_OUT.has(cmd) || TI[cmd].kind === 'block') {
    chip.kept[cmd] = TI[cmd].kind === 'block' ? data.slice(1) : [...data];
    return { kind: 'kept', dropped: false };
  }
  // Nothing in this town ever raises a flag in these three.
  if (cmd === 0x7f || cmd === 0x80 || cmd === 0xdc) return { kind: 'clear', all: false, back: false, nothing: true };
  return null;
}

const savedCodes: readonly number[] = Object.entries(TI).flatMap(([code, r]) => (r.saved ? [Number(code)] : []));

/** What STORE_USER_ALL writes down for one register. The masks go in as pairs of status code and bits. */
function contents(w: World, chip: PowerChip, cmd: number): number[] {
  if (cmd === 0x1b) return Object.entries(chip.mask).flat().map(Number);
  return TI[cmd].kind === 'block' ? blockOf(w, chip, cmd) : readRegister(w, chip, cmd);
}

/** Put a saved value back without any of the side effects a write has. */
function restore(chip: PowerChip, cmd: number, bytes: readonly number[]): void {
  const value = word(bytes[0] ?? 0, bytes[1] ?? 0);
  if (cmd === 0x1b) {
    chip.mask = { 0x7f: 0x01 };
    for (let i = 0; i < bytes.length; i += 2) chip.mask[bytes[i]] = bytes[i + 1];
  } else if (cmd === 0x10) chip.writeProtect = value;
  else if (cmd === 0x20) chip.mode = value;
  else if (cmd in RAIL_WORDS) chip.rails[0][RAIL_WORDS[cmd]] = value;
  else if (cmd in CHIP_WORDS) chip[CHIP_WORDS[cmd]] = value;
  else if (cmd in CHIP_BYTES) chip[CHIP_BYTES[cmd]] = value;
  else chip.kept[cmd] = [...bytes];
}

/** A new VOUT_MODE makes the chip rewrite all its voltage registers in the new units (page 65). */
function changeRuler(chip: PowerChip, mode: number): void {
  const from = 2 ** exponentOf(chip.mode);
  const to = 2 ** exponentOf(mode);
  const fit = (n: number): number => Math.max(0, Math.min(0xffff, Math.round(n)));
  for (const r of chip.rails) {
    const before = r.vout;
    for (const key of ['vout', 'voutMax', 'voutMin'] as const) r[key] = fit((r[key] * from) / to);
    r.trim = Math.round((signedWord(r.trim) * from) / to) & 0xffff;
    for (const cmd of SHAREABLE) {
      const key = RAIL_WORDS[cmd];
      const share = isRelative(chip.mode) ? r[key] * from : before ? r[key] / before : 1;
      r[key] = fit(isRelative(mode) ? share / to : share * r.vout);
    }
  }
  chip.mode = mode;
}

/** Carry out a change that may switch outputs, with what off and on do to old faults (10.7). */
function toggle(w: World, chip: PowerChip, rails: Rail[], change: (r: Rail) => void): { stuck: boolean; restarted: boolean } {
  let stuck = false;
  let restarted = false;
  for (const r of rails) {
    const was = commanded(chip, r);
    change(r);
    if (!commanded(chip, r)) {
      r.latchedOff = false; // the "off" half of off-then-on
    } else if (!was) {
      restarted = true;
      r.statusVout = 0;
      r.statusIout = 0;
    } else if (r.latchedOff) {
      stuck = true;
    }
  }
  if (restarted) {
    chip.statusInput = 0;
    chip.statusTemperature = 0;
    chip.statusCml = 0;
    if (!flagged(chip)) chip.alert = false;
  }
  limitVolts(chip, rails);
  refresh(w);
  return { stuck, restarted };
}

function applyPower(w: World, chip: PowerChip, cmd: number, value: number): Effect {
  const rails = pagedRails(chip);
  const each = (change: (r: Rail) => void) => rails.forEach(change);

  switch (cmd) {
    case 0x00:
      chip.page = value;
      return { kind: 'page', page: value };
    case 0x01: {
      const heard = heeds(chip);
      const { stuck, restarted } = toggle(w, chip, rails, (r) => (r.operation = value));
      return { kind: 'switch', mode: switchMode(value), stuck: heard && stuck, restarted, heard };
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

  let held: 'max' | 'min' | null = null;
  if (cmd in RAIL_WORDS) {
    const key = RAIL_WORDS[cmd];
    each((r) => {
      if (key === 'vout' && chip.id !== 'ti' && value > r.voutMax) {
        // VOUT_MAX wins: use the limit, raise the warning, tell the host.
        held = 'max';
        r.vout = r.voutMax;
        flagLimit(chip, r);
      } else {
        r[key] = value;
      }
    });
    limitVolts(chip, rails);
    // TI keeps what it was asked for and holds the output instead (page 66).
    if (chip.id === 'ti' && isOn(chip, rails[0])) {
      const over = askedCounts(chip, rails[0]) - heldCounts(chip, rails[0]);
      held = over > 0 ? 'max' : over < 0 ? 'min' : null;
    }
  } else if (cmd in CHIP_WORDS) {
    chip[CHIP_WORDS[cmd]] = value;
  } else if (cmd in CHIP_BYTES) {
    chip[CHIP_BYTES[cmd]] = value;
  }
  refresh(w);
  return { kind: 'number', held };
}

function flagLimit(chip: PowerChip, r: Rail): void {
  if (!has(r.statusVout, 3) && !has(chip.mask[0x7a] ?? 0, 3)) chip.alert = true;
  r.statusVout |= 0x08;
}

/** An output that is asked to leave the room between VOUT_MIN and VOUT_MAX earns a warning, whichever command asked. */
function limitVolts(chip: PowerChip, rails: Rail[]): void {
  for (const r of rails) if (isOn(chip, r) && askedCounts(chip, r) !== heldCounts(chip, r)) flagLimit(chip, r);
}

function clearBits(w: World, chip: Chip, change: () => void): Effect {
  const nothing = !flagged(chip);
  change();
  if (!flagged(chip)) chip.alert = false;
  refresh(w);
  return { kind: 'clear', all: false, back: flagged(chip), nothing };
}

export { raiseCml };
