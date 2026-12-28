// What the 256 command codes are, and plain-language labels for the ones the
// simulated chips understand.

import { TABLE_31, type Transfer } from './table31.ts';

export type Format =
  | 'volts' // ULINEAR16, scaled by VOUT_MODE
  | 'linear11'
  | 'flags'
  | 'text'
  | 'page'
  | 'operation'
  | 'protect'
  | 'mode'
  | 'capability'
  | 'revision'
  | 'query'
  | 'fanconfig'
  | 'none';

export type Unit = 'V' | 'A' | 'W' | '°C' | 'rpm';

export type Group = 'measure' | 'control' | 'alarms' | 'limits' | 'identity';

export interface CommandInfo {
  code: number;
  name: string;
  format: Format;
  unit?: Unit;
  group: Group;
  /** Friendly label when the host asks. */
  ask?: string;
  /** Friendly label when the host tells. */
  tell?: string;
  /** Shown first in the picker. */
  featured?: boolean;
}

const c = (
  code: number,
  format: Format,
  group: Group,
  labels: { ask?: string; tell?: string; unit?: Unit; featured?: boolean },
): CommandInfo => ({ code, name: TABLE_31[code][0], format, group, ...labels });

/** Commands at least one simulated chip supports. */
export const KNOWN: readonly CommandInfo[] = [
  c(0x8b, 'volts', 'measure', { ask: 'How many volts are coming out?', unit: 'V', featured: true }),
  c(0x8c, 'linear11', 'measure', { ask: 'How much current is flowing?', unit: 'A', featured: true }),
  c(0x8d, 'linear11', 'measure', { ask: 'How hot is the chip?', unit: '°C', featured: true }),
  c(0x88, 'linear11', 'measure', { ask: 'How many volts are going in?', unit: 'V', featured: true }),
  c(0x96, 'linear11', 'measure', { ask: 'How many watts are going out?', unit: 'W', featured: true }),
  c(0x90, 'linear11', 'measure', { ask: 'How fast is the fan spinning?', unit: 'rpm', featured: true }),

  c(0x00, 'page', 'control', { ask: 'Which output is selected?', tell: 'Choose an output', featured: true }),
  c(0x01, 'operation', 'control', { ask: 'Is the output switched on?', tell: 'Switch the output on or off', featured: true }),
  c(0x21, 'volts', 'control', { ask: 'What voltage were you told to make?', tell: 'Set the output voltage', unit: 'V', featured: true }),
  c(0x3b, 'linear11', 'control', { ask: 'What speed was the fan told to run?', tell: 'Set the fan speed', unit: 'rpm', featured: true }),
  c(0x10, 'protect', 'control', { ask: 'Are the settings locked?', tell: 'Lock or unlock the settings', featured: true }),
  c(0x25, 'volts', 'control', { ask: 'What is the high test voltage?', tell: 'Set the high test voltage', unit: 'V' }),
  c(0x26, 'volts', 'control', { ask: 'What is the low test voltage?', tell: 'Set the low test voltage', unit: 'V' }),
  c(0x3a, 'fanconfig', 'control', { ask: 'How is the fan set up?' }),

  c(0x79, 'flags', 'alarms', { ask: 'Is anything wrong?', tell: 'Write the summary flags', featured: true }),
  c(0x78, 'flags', 'alarms', { ask: 'Short version: anything wrong?', tell: 'Write the short summary flags' }),
  c(0x7a, 'flags', 'alarms', { ask: 'What is wrong with the output voltage?', tell: 'Clear output voltage flags', featured: true }),
  c(0x7b, 'flags', 'alarms', { ask: 'What is wrong with the current?', tell: 'Clear current flags' }),
  c(0x7c, 'flags', 'alarms', { ask: 'What is wrong with the supply?', tell: 'Clear supply flags' }),
  c(0x7d, 'flags', 'alarms', { ask: 'What is wrong with the temperature?', tell: 'Clear temperature flags' }),
  c(0x7e, 'flags', 'alarms', { ask: 'What went wrong with our talk?', tell: 'Clear communication flags', featured: true }),
  c(0x81, 'flags', 'alarms', { ask: 'What is wrong with the fan?', tell: 'Clear fan flags' }),
  c(0x03, 'none', 'alarms', { tell: 'Clear all the alarm flags', featured: true }),

  c(0x24, 'volts', 'limits', { ask: 'What is the highest voltage allowed?', tell: 'Set the highest voltage allowed', unit: 'V' }),
  c(0x40, 'volts', 'limits', { ask: 'Shut down above how many volts?', tell: 'Set the high-voltage shutdown', unit: 'V' }),
  c(0x42, 'volts', 'limits', { ask: 'Warn above how many volts?', tell: 'Set the high-voltage warning', unit: 'V' }),
  c(0x43, 'volts', 'limits', { ask: 'Warn below how many volts?', tell: 'Set the low-voltage warning', unit: 'V' }),
  c(0x44, 'volts', 'limits', { ask: 'Shut down below how many volts?', tell: 'Set the low-voltage shutdown', unit: 'V' }),
  c(0x46, 'linear11', 'limits', { ask: 'Shut down above how many amps?', tell: 'Set the over-current shutdown', unit: 'A' }),
  c(0x4a, 'linear11', 'limits', { ask: 'Warn above how many amps?', tell: 'Set the over-current warning', unit: 'A' }),
  c(0x4f, 'linear11', 'limits', { ask: 'Shut down above how hot?', tell: 'Set the hot shutdown', unit: '°C' }),
  c(0x51, 'linear11', 'limits', { ask: 'Warn above how hot?', tell: 'Set the hot warning', unit: '°C' }),
  c(0x52, 'linear11', 'limits', { ask: 'Warn below how cold?', tell: 'Set the cold warning', unit: '°C' }),
  c(0x58, 'linear11', 'limits', { ask: 'Warn when the supply drops below?', tell: 'Set the low-supply warning', unit: 'V' }),
  c(0x59, 'linear11', 'limits', { ask: 'Shut down when the supply drops below?', tell: 'Set the low-supply shutdown', unit: 'V' }),

  c(0x99, 'text', 'identity', { ask: 'Who made you?', featured: true }),
  c(0x9a, 'text', 'identity', { ask: 'What model are you?' }),
  c(0x98, 'revision', 'identity', { ask: 'Which PMBus version do you speak?' }),
  c(0x19, 'capability', 'identity', { ask: 'What can you do?', featured: true }),
  c(0x20, 'mode', 'identity', { ask: 'Which ruler do you use for volts?', tell: 'Change the voltage ruler', featured: true }),
  c(0x1a, 'query', 'identity', { ask: 'Do you know this command?', featured: true }),
];

const byCode = new Map(KNOWN.map((k) => [k.code, k]));

export const infoFor = (code: number): CommandInfo | undefined => byCode.get(code);

export const nameOf = (code: number): string => {
  const raw = TABLE_31[code][0];
  return raw.startsWith('Reserved') ? 'Reserved' : raw;
};

export const isReserved = (code: number): boolean => TABLE_31[code][0].startsWith('Reserved');

export const GROUPS: ReadonlyArray<{ id: Group; label: string }> = [
  { id: 'measure', label: 'Measure' },
  { id: 'control', label: 'Control' },
  { id: 'alarms', label: 'Alarms' },
  { id: 'limits', label: 'Limits' },
  { id: 'identity', label: 'Identity' },
];

export type Shape = { kind: 'send' | 'fixed' | 'block' | 'query'; bytes: number };

const sizeOf = (t: Transfer): Shape | null => {
  switch (t) {
    case 'send':
      return { kind: 'send', bytes: 0 };
    case 'byte':
    case 'ext':
      return { kind: 'fixed', bytes: 1 };
    case 'word':
    case 'mfr':
      return { kind: 'fixed', bytes: 2 };
    case 'read32':
      return { kind: 'fixed', bytes: 4 };
    case 'block':
      return { kind: 'block', bytes: 1 };
    default:
      return null;
  }
};

/** How many data bytes the host plans to send or read for a command. */
export function shapeOf(code: number, dir: 'ask' | 'tell'): Shape {
  const [, write, read] = TABLE_31[code];
  if (dir === 'ask') {
    if (code === 0x1a) return { kind: 'query', bytes: 1 };
    return sizeOf(read) ?? (read === 'call' ? { kind: 'block', bytes: 1 } : null) ?? widen(sizeOf(write));
  }
  return sizeOf(write) ?? widen(sizeOf(read));
}

// The table defines no transfer in this direction, so the host has to guess a size.
const widen = (s: Shape | null): Shape =>
  s && s.kind === 'fixed' ? { kind: 'fixed', bytes: Math.min(2, s.bytes) } : { kind: 'fixed', bytes: 1 };

export interface Flag {
  bit: number;
  name: string;
  plain: string;
  /** Command that explains this bit in more detail. */
  next?: number;
  /** Live bits follow the output instead of latching. */
  live?: boolean;
  /** A whole clause, for flags these chips can really raise. */
  full?: string;
}

const f = (bit: number, name: string, plain: string, more: Partial<Flag> = {}): Flag => ({ bit, name, plain, ...more });

const LOW_BYTE: Flag[] = [
  f(7, 'BUSY', 'too busy to reply'),
  f(6, 'OFF', 'output is off', { live: true }),
  f(5, 'VOUT_OV_FAULT', 'output voltage far too high', { next: 0x7a }),
  f(4, 'IOUT_OC_FAULT', 'far too much current', { next: 0x7b }),
  f(3, 'VIN_UV_FAULT', 'supply voltage far too low', { next: 0x7c }),
  f(2, 'TEMPERATURE', 'too hot or too cold', { next: 0x7d }),
  f(1, 'CML', 'communication or logic trouble', { next: 0x7e }),
  f(0, 'NONE_OF_THE_ABOVE', 'something not covered by bits 7 to 1'),
];

export const FLAGS: Readonly<Record<number, readonly Flag[]>> = {
  0x78: LOW_BYTE,
  0x79: [
    f(15, 'VOUT', 'output voltage', { next: 0x7a }),
    f(14, 'IOUT/POUT', 'output current or power', { next: 0x7b }),
    f(13, 'INPUT', 'supply side', { next: 0x7c }),
    f(12, 'MFRSPECIFIC', 'maker-defined'),
    f(11, 'PG_STATUS#', 'power is not good', { live: true }),
    f(10, 'FANS', 'fan or airflow', { next: 0x81 }),
    f(9, 'OTHER', 'fuses and other parts'),
    f(8, 'UNKNOWN', 'an unlisted fault'),
    ...LOW_BYTE,
  ],
  0x7a: [
    f(7, 'VOUT_OV_FAULT', 'voltage too high, shut down', { full: 'the voltage went far too high, so the chip switched this output off' }),
    f(6, 'VOUT_OV_WARNING', 'voltage high, warning', { full: 'the voltage is above its warning line' }),
    f(5, 'VOUT_UV_WARNING', 'voltage low, warning', { full: 'the voltage is below its warning line' }),
    f(4, 'VOUT_UV_FAULT', 'voltage too low, shut down', { full: 'the voltage fell far too low, so the chip switched this output off' }),
    f(3, 'VOUT_MAX_MIN', 'asked for more than VOUT_MAX allows', { full: 'someone asked for more volts than VOUT_MAX allows' }),
    f(2, 'TON_MAX_FAULT', 'took too long to turn on'),
    f(1, 'TOFF_MAX_WARNING', 'took too long to turn off'),
    f(0, 'TRACKING', 'did not follow its partner'),
  ],
  0x7b: [
    f(7, 'IOUT_OC_FAULT', 'too much current, shut down', { full: 'far too much current was flowing, so the chip switched this output off' }),
    f(6, 'IOUT_OC_LV_FAULT', 'too much current and low voltage'),
    f(5, 'IOUT_OC_WARNING', 'current high, warning', { full: 'more current is flowing than the warning line allows' }),
    f(4, 'IOUT_UC_FAULT', 'too little current'),
    f(3, 'CURRENT_SHARE', 'not sharing the load fairly'),
    f(2, 'POWER_LIMITING', 'limiting its own power'),
    f(1, 'POUT_OP_FAULT', 'too much power, shut down'),
    f(0, 'POUT_OP_WARNING', 'power high, warning'),
  ],
  0x7c: [
    f(7, 'VIN_OV_FAULT', 'supply too high, shut down'),
    f(6, 'VIN_OV_WARNING', 'supply high, warning'),
    f(5, 'VIN_UV_WARNING', 'supply low, warning', { full: 'the 12 V supply has dropped below its warning line' }),
    f(4, 'VIN_UV_FAULT', 'supply too low, shut down', { full: 'the 12 V supply dropped too far, so the chip switched off' }),
    f(3, 'LOW_INPUT_OFF', 'off because the supply is low', { full: 'the chip is off because its supply is too low' }),
    f(2, 'IIN_OC_FAULT', 'too much input current'),
    f(1, 'IIN_OC_WARNING', 'input current high'),
    f(0, 'PIN_OP_WARNING', 'input power high'),
  ],
  0x7d: [
    f(7, 'OT_FAULT', 'too hot, shut down', { full: 'the chip got far too hot, so it switched off' }),
    f(6, 'OT_WARNING', 'hot, warning', { full: 'the chip is hotter than its warning line' }),
    f(5, 'UT_WARNING', 'cold, warning', { full: 'the chip is colder than its warning line' }),
    f(4, 'UT_FAULT', 'too cold, shut down'),
    f(3, 'reserved', 'not used'),
    f(2, 'reserved', 'not used'),
    f(1, 'reserved', 'not used'),
    f(0, 'reserved', 'not used'),
  ],
  0x7e: [
    f(7, 'BAD_COMMAND', 'got a command it does not support', { full: 'someone sent a command this chip does not support' }),
    f(6, 'BAD_DATA', 'got data it could not use', { full: 'someone sent data this chip could not use' }),
    f(5, 'PEC_FAILED', 'the check byte did not match', { full: 'a message arrived with a check byte that did not match' }),
    f(4, 'MEMORY_FAULT', 'memory trouble'),
    f(3, 'PROCESSOR_FAULT', 'processor trouble'),
    f(2, 'reserved', 'not used'),
    f(1, 'OTHER_COMM', 'some other communication fault', { full: 'some other talking trouble, such as reading too much' }),
    f(0, 'OTHER_LOGIC', 'some other memory or logic fault'),
  ],
  0x81: [
    f(7, 'FAN_1_FAULT', 'fan 1 has stopped', { full: 'fan 1 was told to spin and has stopped' }),
    f(6, 'FAN_2_FAULT', 'fan 2 has stopped'),
    f(5, 'FAN_1_WARNING', 'fan 1 is struggling'),
    f(4, 'FAN_2_WARNING', 'fan 2 is struggling'),
    f(3, 'FAN_1_OVERRIDE', 'someone else set fan 1'),
    f(2, 'FAN_2_OVERRIDE', 'someone else set fan 2'),
    f(1, 'AIRFLOW_FAULT', 'not enough air'),
    f(0, 'AIRFLOW_WARNING', 'air is getting low'),
  ],
};

export interface Preset {
  value: number;
  label: string;
}

/** Ready-made data bytes for commands whose data is a menu, not a number. */
export const PRESETS: Readonly<Record<number, readonly Preset[]>> = {
  0x00: [
    { value: 0x00, label: 'Processor' },
    { value: 0x01, label: 'Memory' },
    { value: 0xff, label: 'Both' },
  ],
  0x01: [
    { value: 0x80, label: 'On' },
    { value: 0x00, label: 'Off now' },
    { value: 0x40, label: 'Off gently' },
    { value: 0x98, label: 'Test low' },
    { value: 0xa8, label: 'Test high' },
  ],
  0x10: [
    { value: 0x00, label: 'Unlocked' },
    { value: 0x20, label: 'Voltage only' },
    { value: 0x40, label: 'On/off only' },
    { value: 0x80, label: 'Locked' },
  ],
  0x20: [
    { value: 0x17, label: '÷ 512' },
    { value: 0x14, label: '÷ 4096' },
  ],
  0x7a: [{ value: 0xff, label: 'Clear all eight' }],
  0x7b: [{ value: 0xff, label: 'Clear all eight' }],
  0x7c: [{ value: 0xff, label: 'Clear all eight' }],
  0x7d: [{ value: 0xff, label: 'Clear all eight' }],
  0x7e: [{ value: 0xff, label: 'Clear all eight' }],
  0x81: [{ value: 0xff, label: 'Clear all eight' }],
};

/** Reserved seven-bit addresses worth explaining when a student lands on one. */
export function addressNote(addr: number): string | null {
  if (addr === 0x0c) return 'the Alert Response Address, used to find out who rang the bell';
  if (addr === 0x08) return 'saved for the SMBus host itself';
  if (addr === 0x28) return 'saved for PMBus zone reads';
  if (addr === 0x37) return 'saved for PMBus zone writes';
  if (addr === 0x61) return 'saved for handing out new addresses';
  if (addr === 0x00) return 'the general call address';
  if (addr < 0x08 || addr > 0x77) return 'reserved by the I²C rules';
  return null;
}
