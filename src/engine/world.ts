// Three fictional chips on one bus, and the physical world around them.
// Everything here is plain data plus pure functions, so any moment can be
// copied, previewed and replayed.

import {
  decodeLinear11,
  decodeULinear16,
  encodeLinear11,
  encodeULinear16,
} from './bits.ts';

export type ChipId = 'fan' | 'reg' | 'light';
export type Climate = 'normal' | 'hot' | 'cold';

export interface Rail {
  name: string;
  loadAmps: number;
  operation: number;
  vout: number;
  voutMax: number;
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
}

export interface PowerChip {
  kind: 'power';
  id: 'reg' | 'light';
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
  otFault: number;
  otWarn: number;
  utWarn: number;
  vinUvWarn: number;
  vinUvFault: number;
  statusInput: number;
  statusTemperature: number;
  statusCml: number;
  /** Pulling the shared SMBALERT# line low. */
  alert: boolean;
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
  fan: FanChip;
  trouble: Trouble;
}

export const FAN_MAX_RPM = 6000;
export const REVISION = 0x33; // PMBus 1.3, both parts

const volts = (mode: number) => (v: number) => encodeULinear16(v, mode);

function rail(mode: number, name: string, loadAmps: number, v: Record<string, number>, warnA: number, faultA: number): Rail {
  const n = volts(mode);
  return {
    name,
    loadAmps,
    operation: 0x80,
    vout: n(v.set),
    voutMax: n(v.max),
    marginHigh: n(v.high),
    marginLow: n(v.low),
    ovFault: n(v.ovFault),
    ovWarn: n(v.ovWarn),
    uvWarn: n(v.uvWarn),
    uvFault: 0,
    ocFault: encodeLinear11(faultA, -2),
    ocWarn: encodeLinear11(warnA, -2),
    statusVout: 0,
    statusIout: 0,
    latchedOff: false,
  };
}

const powerChip = (
  given: Pick<PowerChip, 'id' | 'address' | 'label' | 'mode' | 'mfrModel' | 'page' | 'rails'>,
): PowerChip => ({
  kind: 'power',
  pec: true,
  capability: 0xb0, // PEC, 400 kHz, SMBALERT#
  mfrId: 'PIP',
  writeProtect: 0x00,
  otFault: encodeLinear11(110, -2),
  otWarn: encodeLinear11(85, -2),
  utWarn: encodeLinear11(0, -2),
  vinUvWarn: encodeLinear11(10.75, -4),
  vinUvFault: encodeLinear11(9, -4),
  statusInput: 0,
  statusTemperature: 0,
  statusCml: 0,
  alert: false,
  ...given,
});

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
        rail(0x14, 'Lighthouse', 4, { set: 3.3, max: 3.6, high: 3.465, low: 3.135, ovFault: 3.5, ovWarn: 3.4, uvWarn: 3.2 }, 6, 8),
      ],
    }),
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

export const chips = (w: World): Chip[] => [w.fan, w.reg, w.light];

export const chipAt = (w: World, address: number): Chip | null =>
  chips(w).find((c) => c.address === address) ?? null;

export const cloneWorld = (w: World): World => structuredClone(w);

// ---------------------------------------------------------------------------
// Measurements: what a meter would show right now.

export const isOn = (r: Rail): boolean => (r.operation & 0x80) !== 0 && !r.latchedOff;

/** Which register sets the voltage, following OPERATION bits 5:4. */
export function targetCounts(r: Rail): number {
  const source = (r.operation >> 4) & 0b11;
  const asked = source === 0b01 ? r.marginLow : source === 0b10 ? r.marginHigh : r.vout;
  return Math.min(asked, r.voutMax);
}

export function voutCounts(w: World, chip: PowerChip, r: Rail): number {
  if (!isOn(r)) return 0;
  const t = targetCounts(r);
  // A heavy load drags the rail down a little: 640 counts become 634.
  return overloaded(w, chip, r) ? t - Math.round(t * 0.0094) : t;
}

const overloaded = (w: World, chip: PowerChip, r: Rail): boolean =>
  w.trouble.overload && chip.id === 'reg' && r.name === 'Memory';

export function amps(w: World, chip: PowerChip, r: Rail): number {
  if (!isOn(r) || voutCounts(w, chip, r) === 0) return 0;
  return overloaded(w, chip, r) ? 21 : r.loadAmps;
}

export function celsius(w: World, chip: PowerChip): number {
  if (chip.id === 'light') return 35;
  if (w.trouble.climate === 'hot') return 96;
  if (w.trouble.climate === 'cold') return -2.5;
  return 42;
}

export const supplyVolts = (w: World): number => (w.trouble.brownout ? 10.25 : 12);

export const railVolts = (w: World, chip: PowerChip, r: Rail): number =>
  decodeULinear16(voutCounts(w, chip, r), chip.mode);

export const fanRpm = (w: World): number =>
  w.trouble.jam ? 0 : Math.max(0, decodeLinear11(w.fan.command).value);

// ---------------------------------------------------------------------------
// Status: detail registers latch, summary registers are worked out from them.

export function statusWord(w: World, chip: Chip, r?: Rail): number {
  if (chip.kind === 'fan') {
    let s = 0;
    if (chip.statusFans) s |= (1 << 10) | 1;
    if (chip.statusCml) s |= 1 << 1;
    return s;
  }
  const railState = r ?? chip.rails[0];
  const { statusVout: v, statusIout: i } = railState;
  const input = chip.statusInput;
  let s = 0;
  if (v) s |= 1 << 15;
  if (i) s |= 1 << 14;
  if (input) s |= 1 << 13;
  const off = !isOn(railState);
  if (off || voutCounts(w, chip, railState) < railState.uvWarn) s |= 1 << 11;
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

/** Compare the world with every limit, latch new flags and ring the bell. */
export function refresh(w: World): void {
  for (const chip of [w.reg, w.light]) {
    let fresh = false;
    const raise = (current: number, bits: number): number => {
      if (bits & ~current) fresh = true;
      return current | bits;
    };

    const temp = celsius(w, chip);
    const vin = supplyVolts(w);
    const ot = decodeLinear11(chip.otFault).value;
    const uvlo = decodeLinear11(chip.vinUvFault).value;

    if (temp > ot) chip.statusTemperature = raise(chip.statusTemperature, 0xc0);
    else if (temp > decodeLinear11(chip.otWarn).value) chip.statusTemperature = raise(chip.statusTemperature, 0x40);
    if (temp < decodeLinear11(chip.utWarn).value) chip.statusTemperature = raise(chip.statusTemperature, 0x20);

    if (vin < uvlo) chip.statusInput = raise(chip.statusInput, 0x38);
    else if (vin < decodeLinear11(chip.vinUvWarn).value) chip.statusInput = raise(chip.statusInput, 0x20);

    for (const r of chip.rails) {
      if (isOn(r)) {
        const counts = voutCounts(w, chip, r);
        const current = amps(w, chip, r);
        // OPERATION bits 3:2 = 01 tells the chip to ignore voltage faults during a margin test.
        const margining = (r.operation & 0x30) !== 0 && ((r.operation >> 2) & 0b11) === 0b01;
        if (!margining) {
          if (counts > r.ovFault) r.statusVout = raise(r.statusVout, 0xc0);
          else if (counts > r.ovWarn) r.statusVout = raise(r.statusVout, 0x40);
          if (counts < r.uvFault) r.statusVout = raise(r.statusVout, 0x30);
          else if (counts < r.uvWarn) r.statusVout = raise(r.statusVout, 0x20);
        }
        if (current > decodeLinear11(r.ocFault).value) r.statusIout = raise(r.statusIout, 0xa0);
        else if (current > decodeLinear11(r.ocWarn).value) r.statusIout = raise(r.statusIout, 0x20);

        const trip =
          (!margining && (counts > r.ovFault || counts < r.uvFault)) ||
          current > decodeLinear11(r.ocFault).value ||
          temp > ot ||
          vin < uvlo;
        if (trip) r.latchedOff = true;
      }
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
  if (!(chip.statusCml & (1 << bit))) chip.alert = true;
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
