// Small words and place names that every story shares.

import { hex } from './bits.ts';
import { activeRail, type Chip } from './world.ts';

export const at = (addr: number): string => `0x${hex(addr)}`;

export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const inWords = (n: number): string => WORDS[n] ?? String(n);

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** One, two and three. */
export const listed = (parts: readonly string[]): string => (parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);

/** "the memory rail", "the lighthouse", "the fan tray" */
export function placeName(chip: Chip): string {
  if (chip.id === 'fan') return 'the fan tray';
  if (chip.id === 'light') return 'the lighthouse';
  if (chip.id === 'ti') return 'the radio mast';
  if (chip.page === 0xff) return 'both rails';
  return `the ${activeRail(chip).name.toLowerCase()} rail`;
}

/** What the output feeds: "the lamp", "the memory" */
export const loadName = (chip: Chip): string => (chip.kind === 'fan' ? 'the fan' : chip.id === 'light' ? 'the lamp' : `the ${activeRail(chip).name.toLowerCase()}`);

/** The chip itself, for things that do not belong to one output. */
export const chipName = (chip: Chip): string => ({ fan: 'the fan tray', reg: 'the regulator', light: 'the lighthouse supply', ti: 'the TPS546D24A' })[chip.id];

// Each output has its own copy of these. Everything else belongs to the chip.
const PAGED = new Set([0x01, 0x21, 0x24, 0x25, 0x26, 0x40, 0x42, 0x43, 0x44, 0x46, 0x4a, 0x78, 0x79, 0x7a, 0x7b, 0x8b, 0x8c, 0x96]);

/** The same places, for the arrivals board. */
export const boardPlace = (chip: Chip, cmd = 0x8b): string => {
  if (chip.id === 'fan') return 'FAN TRAY';
  if (chip.id === 'light') return 'LIGHTHOUSE';
  if (chip.id === 'ti') return 'RADIO MAST';
  if (!PAGED.has(cmd)) return 'REGULATOR';
  return chip.page === 0xff ? 'BOTH RAILS' : `${activeRail(chip).name.toUpperCase()} RAIL`;
};
