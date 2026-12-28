// Four chips on one bus, and the physical world around them. Three are made up.
// The fourth, `ti`, is a real part and follows its own data sheet.
// Everything here is plain data plus pure functions, so any moment can be
// copied, previewed and replayed.

import {
  decodeLinear11,
  decodeULinear16,
  encodeLinear11,
  encodeULinear16,
  exponentOf,
  has,
  signedWord,
} from './bits.ts';
import { TI, TI_ADDRESS, reachOf, tiStart } from './tps546d24a.ts';

export type ChipId = 'fan' | 'reg' | 'light' | 'ti';
export type Climate = 'normal' | 'hot' | 'cold';

export interface Rail {
  name: string;
  loadAmps: number;
  operation: number;
  vout: number;
  voutMax: number;
  voutMin: number;
  /** VOUT_TRIM: a small push up or down, in two's complement counts. */
  trim: number;
  marginHigh: number;
  marginLow: number;
  ovFault: number;
  ovWarn: number;
  uvWarn: number;
  uvFault: number;
  ocFault: number;
  ocWarn: number;
  statusVout: number;
  statusIout: number;
  /** Shut down by a fault. Stays off until it is commanded off, then on. */
  latchedOff: boolean;
  /** Shut down by a fault, but set to keep trying. Comes back when the cause goes. */
  retrying: boolean;
}

export interface PowerChip {
  kind: 'power';
  id: 'reg' | 'light' | 'ti';
  address: number;
  label: string;
  pec: boolean;
  capability: number;
  mode: number;
  mfrId: string;
  mfrModel: string;
  /** Selected output: 0, 1, or 0xFF for all. Single-output chips stay at 0. */
  page: number;
  rails: Rail[];
  writeProtect: number;
  /** Who may switch it on, in the bits of ON_OFF_CONFIG. The made-up chips only listen to OPERATION. */
  config: number;
  /** What each kind of fault does, in the bits of the _FAULT_RESPONSE commands. */
  ovResponse: number;
  uvResponse: number;
  ocResponse: number;
  otResponse: number;
  vinOvResponse: number;
  otFault: number;
  otWarn: number;
  utWarn: number;
  vinOn: number;
  vinOff: number;
  vinOvFault: number;
  vinUvWarn: number;
  vinUvFault: number;
  statusInput: number;
  statusTemperature: number;
  statusCml: number;
  /** Pulling the shared SMBALERT# line low. */
  alert: boolean;
  /** SMBALERT_MASK, by status command: flags that may not ring the bell. */
  mask: Record<number, number>;
  /** Too hot to restart until it has cooled past the warning line. */
  cooling: boolean;
  /** Waiting for the supply to climb back above VIN_ON. */
  starved: boolean;
  /** VOUT_SCALE_LOOP, and how many volts the divider now in use can reach. Null if nothing limits it. */
  scaleLoop: number;
  reach: number | null;
  /** Registers it keeps without acting on them, by code, in wire order. */
  kept: Record<number, number[]>;
  /** What STORE_USER_ALL saved. */
  saved: Record<number, number[]>;
}

export interface FanChip {
  kind: 'fan';
  id: 'fan';
  address: number;
  label: string;
  pec: boolean;
  capability: number;
  mfrId: string;
  mfrModel: string;
  config: number;
  command: number;
  writeProtect: number;
  statusFans: number;
  statusCml: number;
  alert: boolean;
}

export type Chip = PowerChip | FanChip;

export interface Trouble {
  climate: Climate;
  overload: boolean;
  brownout: boolean;
  jam: boolean;
}

export interface World {
  reg: PowerChip;
  light: PowerChip;
  ti: PowerChip;
  fan: FanChip;
  trouble: Trouble;
}

export const FAN_MAX_RPM = 6000;
export const REVISION = 0x33; // PMBus 1.3, both parts

const volts = (mode: number) => (v: number) => encodeULinear16(v, mode);

/** For a limit a chip does not have: nothing in this town ever crosses it. */
const NEVER_ABOVE = encodeLinear11(1023, 0);
const NEVER_BELOW = encodeLinear11(-1024, 0);

/** Flags and shutdowns, before anything has happened. */
const QUIET = { statusVout: 0, statusIout: 0, latchedOff: false, retrying: false } as const satisfies Partial<Rail>;

function rail(mode: number, name: string, loadAmps: number, v: Record<string, number>, warnA: number, faultA: number): Rail {
  const n = volts(mode);
  return {
    name,
    loadAmps,
    operation: 0x80,
    vout: n(v.set),
    voutMax: n(v.max),
    voutMin: 0,
    trim: 0,
    marginHigh: n(v.high),
    marginLow: n(v.low),
    ovFault: n(v.ovFault),
    ovWarn: n(v.ovWarn),
    uvWarn: n(v.uvWarn),
    uvFault: 0,
    ocFault: encodeLinear11(faultA, -2),
    ocWarn: encodeLinear11(warnA, -2),
    ...QUIET,
  };
}

const powerChip = (
  given: Pick<PowerChip, 'id' | 'address' | 'label' | 'mode' | 'mfrModel' | 'page' | 'rails'> & Partial<PowerChip>,
): PowerChip => ({
  kind: 'power',
  pec: true,
  capability: 0xb0, // PEC, 400 kHz, SMBALERT#
  mfrId: 'PIP',
  writeProtect: 0x00,
  config: 0x1a, // OPERATION counts, and there is no enable pin
  ovResponse: 0x80, // shut down at once and stay off
  uvResponse: 0x80,
  ocResponse: 0x80,
  otResponse: 0x80,
  vinOvResponse: 0x80,
  otFault: encodeLinear11(110, -2),
  otWarn: encodeLinear11(85, -2),
  utWarn: encodeLinear11(0, -2),
  vinOn: 0,
  vinOff: 0,
  vinOvFault: NEVER_ABOVE,
  vinUvWarn: encodeLinear11(10.75, -4),
  vinUvFault: encodeLinear11(9, -4),
  statusInput: 0,
  statusTemperature: 0,
  statusCml: 0,
  alert: false,
  mask: {},
  cooling: false,
  starved: false,
  scaleLoop: 0,
  reach: null,
  kept: {},
  saved: {},
  ...given,
});

/** Codes the simulation gives a field of its own. The rest of TI's registers live in `kept`. */
const FIELDS: ReadonlySet<number> = new Set([
  0x01, 0x02, 0x10, 0x19, 0x1b, 0x20, 0x21, 0x22, 0x24, 0x25, 0x26, 0x29, 0x2b, 0x35, 0x36, 0x40, 0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0x4a,
  0x4f, 0x50, 0x51, 0x55, 0x56, 0x58, 0x78, 0x79, 0x7a, 0x7b, 0x7c, 0x7d, 0x7e, 0x98,
]);

/** The real chip, with every register as Table 7-6 lists it. The load is invented. */
function tps546d24a(): PowerChip {
  const kept: Record<number, number[]> = {};
  for (const [code, r] of Object.entries(TI)) if (r.start.length && !FIELDS.has(Number(code))) kept[Number(code)] = [...r.start];
  return powerChip({
    id: 'ti',
    address: TI_ADDRESS,
    label: 'TPS546D24A',
    capability: tiStart(0x19),
    mode: tiStart(0x20),
    mfrId: '', // three empty bytes, kept as a block
    mfrModel: '',
    page: 0x00,
    rails: [
      {
        name: 'Radio',
        loadAmps: 20,
        operation: tiStart(0x01),
        vout: tiStart(0x21),
        voutMax: tiStart(0x24),
        voutMin: tiStart(0x2b),
        trim: tiStart(0x22),
        marginHigh: tiStart(0x25),
        marginLow: tiStart(0x26),
        ovFault: tiStart(0x40),
        ovWarn: tiStart(0x42),
        uvWarn: tiStart(0x43),
        uvFault: tiStart(0x44),
        ocFault: tiStart(0x46),
        ocWarn: tiStart(0x4a),
        ...QUIET,
      },
    ],
    writeProtect: tiStart(0x10),
    config: tiStart(0x02),
    ovResponse: tiStart(0x41),
    uvResponse: tiStart(0x45),
    ocResponse: tiStart(0x47),
    otResponse: tiStart(0x50),
    vinOvResponse: tiStart(0x56),
    otFault: tiStart(0x4f),
    otWarn: tiStart(0x51),
    utWarn: NEVER_BELOW, // no UT_WARN_LIMIT and no VIN_UV_FAULT_LIMIT on this part
    vinUvFault: 0,
    vinOn: tiStart(0x35),
    vinOff: tiStart(0x36),
    vinOvFault: tiStart(0x55),
    vinUvWarn: tiStart(0x58),
    scaleLoop: tiStart(0x29),
    reach: reachOf(tiStart(0x29)),
    // Page 63 fixes the one for STATUS_OTHER. The rest start at 00 here, because the data sheet does not say.
    mask: { 0x7f: 0x01 },
    kept,
  });
}

export function createWorld(): World {
  return {
    reg: powerChip({
      id: 'reg',
      address: 0x5a,
      label: 'Two-rail regulator',
      mode: 0x17, // one count is 1/512 V
      mfrModel: 'REG2',
      page: 0x01,
      rails: [
        rail(0x17, 'Processor', 30, { set: 0.9, max: 1.1, high: 0.945, low: 0.855, ovFault: 1.05, ovWarn: 1.0, uvWarn: 0.8 }, 40, 50),
        rail(0x17, 'Memory', 12.5, { set: 1.25, max: 1.6, high: 1.3125, low: 1.1875, ovFault: 1.5, ovWarn: 1.4, uvWarn: 1.1 }, 18, 25),
      ],
    }),
    light: powerChip({
      id: 'light',
      address: 0x5b,
      label: 'Lighthouse supply',
      mode: 0x14, // one count is 1/4096 V
      mfrModel: 'LITE1',
      page: 0x00,
      rails: [
        rail(0x14, 'Lighthouse', 4, { set: 3.3, max: 3.45, high: 3.44, low: 3.16, ovFault: 3.5, ovWarn: 3.45, uvWarn: 3.1 }, 6, 8),
      ],
    }),
    ti: tps546d24a(),
    fan: {
      kind: 'fan',
      id: 'fan',
      address: 0x58,
      label: 'Fan tray',
      pec: false,
      capability: 0x30, // no PEC, 400 kHz, SMBALERT#
      mfrId: 'PIP',
      mfrModel: 'FAN1',
      config: 0xd0, // fan 1 fitted, set in rpm, two tach pulses per turn
      command: encodeLinear11(4200, 3),
      writeProtect: 0x00,
      statusFans: 0,
      statusCml: 0,
      alert: false,
    },
    trouble: { climate: 'normal', overload: false, brownout: false, jam: false },
  };
}

export const chips = (w: World): Chip[] => [w.fan, w.reg, w.light, w.ti];
/** The three that exist only here. */
export const madeUp = (w: World): Chip[] => [w.fan, w.reg, w.light];

export const chipAt = (w: World, address: number): Chip | null =>
  chips(w).find((c) => c.address === address) ?? null;

export const cloneWorld = (w: World): World => structuredClone(w);

// ---------------------------------------------------------------------------
// On and off.

/** Is it being told to run? The enable pin of the real chip is wired high on this board. */
export function commanded(chip: PowerChip, r: Rail): boolean {
  if (!has(chip.config, 4)) return true; // runs whenever there is power
  const byBus = !has(chip.config, 3) || has(r.operation, 7);
  const byPin = !has(chip.config, 2) || has(chip.config, 1);
  return byBus && byPin;
}

/** Does the on and off half of OPERATION count at all? */
export const heeds = (chip: PowerChip): boolean => has(chip.config, 4) && has(chip.config, 3);

export const isOn = (chip: PowerChip, r: Rail): boolean => commanded(chip, r) && !r.latchedOff && !r.retrying && !chip.starved;

/** Bits 7 to 3 of a _FAULT_RESPONSE byte: carry on, stay off, or keep trying. */
export function response(raw: number, wait = 1): 'carry on' | 'stay off' | 'keep trying' {
  if (raw >> 6 < wait) return 'carry on';
  return ((raw >> 3) & 7) === 7 ? 'keep trying' : 'stay off'; // one to six retries run out in milliseconds
}

/** The current response has two ways to say "carry on". */
export const ocResponse = (raw: number): ReturnType<typeof response> => response(raw, 2);

// ---------------------------------------------------------------------------
// Volts. VOUT_MODE bit 7 turns margins and limits into shares of VOUT_COMMAND.

export const isRelative = (mode: number): boolean => has(mode, 7);

/** Counts for a margin or a limit, whichever way this chip writes them. */
export const inCounts = (chip: PowerChip, r: Rail, raw: number): number =>
  isRelative(chip.mode) ? Math.round(r.vout * raw * 2 ** exponentOf(chip.mode)) : raw;

/** What OPERATION bits 5:4 ask for, before any guard rail. */
export function askedCounts(chip: PowerChip, r: Rail): number {
  const source = (r.operation >> 4) & 0b11;
  const from = source === 0b01 ? inCounts(chip, r, r.marginLow) : source === 0b10 ? inCounts(chip, r, r.marginHigh) : r.vout;
  return from + signedWord(r.trim);
}

/** The same, held between VOUT_MIN and VOUT_MAX. */
export const heldCounts = (chip: PowerChip, r: Rail): number => Math.min(r.voutMax, Math.max(r.voutMin, askedCounts(chip, r)));

/** And no more than the divider inside the chip lets it make. */
export const targetCounts = (chip: PowerChip, r: Rail): number =>
  Math.min(heldCounts(chip, r), chip.reach === null ? Infinity : encodeULinear16(chip.reach, chip.mode));

/** Is VOUT_SCALE_LOOP the thing holding the output down? */
export const isCapped = (chip: PowerChip, r: Rail): boolean => targetCounts(chip, r) < heldCounts(chip, r);

/** Where a limit bites. TI measures its limits against the reference, so they come down with a capped output (page 27). */
function lineAt(chip: PowerChip, r: Rail, raw: number): number {
  const held = heldCounts(chip, r);
  const target = targetCounts(chip, r);
  if (isRelative(chip.mode)) return target * raw * 2 ** exponentOf(chip.mode);
  return target === held ? raw : (raw * target) / held;
}

/** Counts while running, whether or not it is running now. */
function runningCounts(w: World, chip: PowerChip, r: Rail): number {
  const t = targetCounts(chip, r);
  // A heavy load drags the rail down a little: 640 counts become 634.
  return overloaded(w, chip, r) ? t - Math.round(t * 0.0094) : t;
}

export const voutCounts = (w: World, chip: PowerChip, r: Rail): number => (isOn(chip, r) ? runningCounts(w, chip, r) : 0);

export const railVolts = (w: World, chip: PowerChip, r: Rail): number =>
  decodeULinear16(voutCounts(w, chip, r), chip.mode);

// ---------------------------------------------------------------------------
// Everything else a meter would show right now.

const overloaded = (w: World, chip: PowerChip, r: Rail): boolean =>
  w.trouble.overload && chip.id === 'reg' && r.name === 'Memory';

const runningAmps = (w: World, chip: PowerChip, r: Rail): number =>
  runningCounts(w, chip, r) === 0 ? 0 : overloaded(w, chip, r) ? 21 : r.loadAmps;

export const amps = (w: World, chip: PowerChip, r: Rail): number => (isOn(chip, r) ? runningAmps(w, chip, r) : 0);

const DEGREES: Readonly<Record<PowerChip['id'], Readonly<Record<Climate, number>>>> = {
  reg: { normal: 42, hot: 96, cold: -2.5 },
  light: { normal: 35, hot: 35, cold: 35 },
  ti: { normal: 46, hot: 99, cold: -3 }, // whole degrees, as page 119 says
};

export const celsius = (w: World, chip: PowerChip): number => DEGREES[chip.id][w.trouble.climate];

export const supplyVolts = (w: World): number => (w.trouble.brownout ? 10.25 : 12);

export const fanRpm = (w: World): number =>
  w.trouble.jam ? 0 : Math.max(0, decodeLinear11(w.fan.command).value);

/** TI's current limits come in steps of 2 A from 8 A up, and the hardware rounds up (page 89). */
export function limitAmps(chip: PowerChip, raw: number): number {
  const v = decodeLinear11(raw).value;
  return chip.id === 'ti' ? Math.max(8, Math.ceil(v / 2) * 2) : v;
}

// ---------------------------------------------------------------------------
// Status: detail registers latch, summary registers are worked out from them.

/** Bit 3 follows the supply instead of latching. */
export const inputFlags = (chip: PowerChip): number => chip.statusInput | (chip.starved ? 0x08 : 0);

export function statusWord(w: World, chip: Chip, r?: Rail): number {
  if (chip.kind === 'fan') {
    let s = 0;
    if (chip.statusFans) s |= (1 << 10) | 1;
    if (chip.statusCml) s |= 1 << 1;
    return s;
  }
  const railState = r ?? chip.rails[0];
  const { statusVout: v, statusIout: i } = railState;
  const input = inputFlags(chip);
  let s = 0;
  if (v) s |= 1 << 15;
  if (i) s |= 1 << 14;
  if (input) s |= 1 << 13;
  const off = !isOn(chip, railState);
  if (off || voutCounts(w, chip, railState) < lineAt(chip, railState, railState.uvWarn)) s |= 1 << 11;
  if (off) s |= 1 << 6;
  if (v & 0x80) s |= 1 << 5;
  if (i & 0x80) s |= 1 << 4;
  if (input & 0x10) s |= 1 << 3;
  if (chip.statusTemperature) s |= 1 << 2;
  if (chip.statusCml) s |= 1 << 1;
  // "None of the above": something is flagged that bits 7 to 1 do not name.
  if ((v & 0x7f) || (i & 0x7f) || (input & 0xef)) s |= 1;
  return s;
}

/** May these flags of one status register ring the bell? */
const audible = (chip: Chip, status: number, bits: number): boolean =>
  (bits & ~(chip.kind === 'power' ? (chip.mask[status] ?? 0) : 0)) !== 0;

/** Compare the world with every limit, latch new flags and ring the bell. */
export function refresh(w: World): void {
  for (const chip of [w.reg, w.light, w.ti]) {
    let fresh = false;
    const raise = (status: number, current: number, bits: number): number => {
      if (audible(chip, status, bits & ~current)) fresh = true;
      return current | bits;
    };

    const temp = celsius(w, chip);
    const vin = supplyVolts(w);
    const ot = decodeLinear11(chip.otFault).value;
    const warm = decodeLinear11(chip.otWarn).value;
    const uvlo = decodeLinear11(chip.vinUvFault).value;
    const surge = decodeLinear11(chip.vinOvFault).value;

    if (temp > ot) chip.statusTemperature = raise(0x7d, chip.statusTemperature, 0xc0);
    else if (temp > warm) chip.statusTemperature = raise(0x7d, chip.statusTemperature, 0x40);
    if (temp < decodeLinear11(chip.utWarn).value) chip.statusTemperature = raise(0x7d, chip.statusTemperature, 0x20);

    if (vin < uvlo) chip.statusInput = raise(0x7c, chip.statusInput, 0x38);
    else if (vin < decodeLinear11(chip.vinUvWarn).value) chip.statusInput = raise(0x7c, chip.statusInput, 0x20);
    if (vin > surge) chip.statusInput = raise(0x7c, chip.statusInput, 0x80);

    if (vin < decodeLinear11(chip.vinOff).value) chip.starved = true;
    else if (vin >= decodeLinear11(chip.vinOn).value) chip.starved = false;

    // A chip that keeps trying waits until it has cooled past its warning line (page 94).
    if (temp > ot) chip.cooling = response(chip.otResponse) === 'keep trying';
    else if (temp < (warm > ot ? ot - 20 : warm)) chip.cooling = false;

    for (const r of chip.rails) {
      r.retrying = false;
      if (!isOn(chip, r)) continue;
      const counts = runningCounts(w, chip, r);
      const current = runningAmps(w, chip, r);
      const tooHigh = counts > lineAt(chip, r, r.ovFault);
      const tooLow = counts < lineAt(chip, r, r.uvFault);
      const tooMuch = current > limitAmps(chip, r.ocFault);

      // OPERATION bits 3:2 = 01 tells the chip to ignore voltage faults during a margin test.
      const margining = (r.operation & 0x30) !== 0 && ((r.operation >> 2) & 0b11) === 0b01;
      if (!margining) {
        if (tooHigh) r.statusVout = raise(0x7a, r.statusVout, 0xc0);
        else if (counts > lineAt(chip, r, r.ovWarn)) r.statusVout = raise(0x7a, r.statusVout, 0x40);
        if (tooLow) r.statusVout = raise(0x7a, r.statusVout, 0x30);
        else if (counts < lineAt(chip, r, r.uvWarn)) r.statusVout = raise(0x7a, r.statusVout, 0x20);
      }
      if (tooMuch) r.statusIout = raise(0x7b, r.statusIout, 0xa0);
      else if (current > limitAmps(chip, r.ocWarn)) r.statusIout = raise(0x7b, r.statusIout, 0x20);

      const faults = [
        !margining && tooHigh && response(chip.ovResponse),
        !margining && tooLow && response(chip.uvResponse),
        tooMuch && ocResponse(chip.ocResponse),
        temp > ot && response(chip.otResponse),
        vin > surge && response(chip.vinOvResponse),
        vin < uvlo && 'stay off',
      ];
      r.retrying = chip.cooling || faults.includes('keep trying');
      if (faults.includes('stay off')) r.latchedOff = true;
    }
    if (fresh) chip.alert = true;
  }

  if (w.trouble.jam && decodeLinear11(w.fan.command).value > 0 && !(w.fan.statusFans & 0x80)) {
    w.fan.statusFans |= 0x80;
    w.fan.alert = true;
  }
}

export function clearStatus(chip: Chip): void {
  chip.statusCml = 0;
  chip.alert = false;
  if (chip.kind === 'fan') {
    chip.statusFans = 0;
    return;
  }
  chip.statusInput = 0;
  chip.statusTemperature = 0;
  for (const r of chip.rails) {
    r.statusVout = 0;
    r.statusIout = 0;
  }
}

/** Flag a communication fault and tell the host. */
export function raiseCml(chip: Chip, bit: number): void {
  if (audible(chip, 0x7e, (1 << bit) & ~chip.statusCml)) chip.alert = true;
  chip.statusCml |= 1 << bit;
}

export const alerting = (w: World): Chip[] => chips(w).filter((c) => c.alert);

export const activeRail = (chip: PowerChip): Rail => chip.rails[chip.page === 0xff ? 0 : chip.page] ?? chip.rails[0];

/** Rails a paged write reaches. */
export const pagedRails = (chip: PowerChip): Rail[] =>
  chip.page === 0xff ? chip.rails : [activeRail(chip)];

export function setTrouble(w: World, change: Partial<Trouble>): World {
  const next = cloneWorld(w);
  next.trouble = { ...next.trouble, ...change };
  refresh(next);
  return next;
}
