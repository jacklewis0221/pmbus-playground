// The message on the levers, worked out once so that every language tells the
// same story: which bytes go out, how many come back, and how to read them.

import { exponentOf, hex, hexWord } from '../../engine/bits.ts';
import { FLAGS, infoFor, isReserved, nameOf, type Flag, type Shape } from '../../engine/commands.ts';
import { SHAREABLE } from '../../engine/device.ts';
import { ALERT_ADDRESS, planTrip, shapeFor, simulate, type Trip } from '../../engine/simulate.ts';
import { isRelative } from '../../engine/world.ts';

/** How to turn the reply into something a person can read. A share is a part of VOUT_COMMAND. */
export type Reading = 'volts' | 'share' | 'linear11' | 'flags' | 'text' | 'query' | 'number' | 'bytes';

export interface Job {
  /** Ask, tell, read before any command, or ask who rang the bell. */
  kind: 'ask' | 'tell' | 'listen' | 'alert';
  chip: number;
  cmd: number;
  /** READ_VOUT, or RESERVED_CODE for a gap in the table. */
  name: string;
  /** The command that QUERY or SMBALERT_MASK asks about, by name. Null for everything else. */
  about: string | null;
  shape: Shape;
  value: number;
  /** What the host writes after the address: the command, then any data. No check byte. */
  out: number[];
  /** How many bytes the host reads, a block's own count included. No check byte. */
  count: number;
  /** -1 or 1 when the length is wrong on purpose. */
  off: number;
  pec: boolean;
  reading: Reading;
  unit: string;
  flags: readonly Flag[];
  /** Letters in a block reply. Null when only the data sheet can say. */
  letters: number | null;
  /** The value as volts, and what one volt counts for under VOUT_MODE. */
  volts: number | null;
  perVolt: number;
  mode: number;
}

/** The most a Linux SMBus call will read at once, with the count and any check byte. */
const BLOCK = 32;

export function jobOf(trip: Trip, mode: number, secret = false): Job {
  const msg = { ...trip.msg, zap: null };
  const kind = msg.rw === 0 ? msg.dir : msg.addr === ALERT_ADDRESS ? 'alert' : 'listen';
  const world = trip.before;
  const shape = shapeFor(world, msg.addr, msg.cmd, msg.rw ? 'ask' : msg.dir);
  const info = infoFor(msg.cmd);

  const plan = planTrip(world, msg);
  const off = kind === 'ask' || kind === 'tell' ? plan.length - planTrip(world, { ...msg, extra: 0 }).length : 0;
  const out = plan.flatMap((g) => (g.driver === 'host' && g.value !== null && (g.role === 'command' || g.role === 'count' || g.role === 'data') ? [g.value] : []));
  let count = plan.filter((g) => g.driver === 'chip' && g.role !== 'pec').length;

  // A plain transfer has to know a block's length in advance, so look it up. For the real chip that means its data sheet.
  const block = kind === 'ask' && shape.kind === 'block';
  const known = block && !secret ? simulate(world, { ...msg, pec: false, extra: 0 }) : null;
  const letters = block && msg.addr === world.ti.address ? shape.bytes : known?.result === 'ok' ? known.reply.length : null;
  if (block) count = 1 + Math.max(0, (letters ?? BLOCK - 1 - Number(msg.pec)) + off);

  const format = info?.format;
  const isText = format === 'text' || (msg.cmd >= 0x99 && msg.cmd <= 0x9e);
  const share = isRelative(mode) && SHAREABLE.has(msg.cmd);
  const reading: Reading =
    kind === 'listen' || off || (shape.kind === 'fixed' && shape.bytes > 2) ? 'bytes'
    : shape.kind === 'query' ? 'query'
    : shape.kind === 'block' ? (isText ? 'text' : 'bytes')
    : share ? 'share'
    : format === 'volts' || format === 'linear11' || format === 'flags' ? format
    : 'number';

  const perVolt = 2 ** -exponentOf(mode);
  const name = (cmd: number): string => (isReserved(cmd) ? 'RESERVED_CODE' : nameOf(cmd));
  return {
    kind,
    chip: msg.addr,
    cmd: msg.cmd,
    name: name(msg.cmd),
    about: kind === 'ask' && shape.kind === 'query' ? name(msg.value & 0xff) : null,
    shape,
    value: msg.value,
    out,
    count,
    off,
    pec: msg.pec && (kind === 'ask' || kind === 'tell'),
    reading,
    unit: info?.unit ?? '',
    flags: FLAGS[msg.cmd] ?? [],
    letters,
    volts: kind === 'tell' && !off && shape.kind === 'fixed' && format === 'volts' && !share ? Number((msg.value / perVolt).toFixed(4)) : null,
    perVolt,
    mode,
  };
}

// ---------------------------------------------------------------------------
// Small helpers the languages share.

/** 0x8B */
export const at = (n: number): string => `0x${hex(n)}`;

/** Drops the parts a message does not need and joins the rest. */
export const lines = (...parts: ReadonlyArray<string | false | readonly string[]>): string =>
  `${parts.flatMap((p) => (p === false ? [] : p)).join('\n')}\n`;

/** Wide enough for the code box on a laptop without scrolling sideways. */
const WIDTH = 82;

/**
 * Code and its comment: side by side when they fit, with the comment lined up
 * on a column, and otherwise the comment on a line of its own above.
 */
export function remark(code: string, comment: string, column: number, [open, close]: readonly [string, string] = ['//', '']): string[] {
  if (!comment) return [code];
  const beside = `${code.padEnd(column - 2)}  ${open} ${comment}${close}`;
  if (beside.length <= WIDTH) return [beside];
  const indent = code.slice(0, code.search(/\S/));
  return [`${indent}${open} ${comment[0].toUpperCase()}${comment.slice(1)}.${close}`, code];
}

/** A block of unknown length. The host reads all it can and trusts the count that comes back. */
export const unsized = (j: Job): boolean => j.shape.kind === 'block' && !j.off && j.letters === null;

/** What the reply holds, in the words of a comment. Empty when it is just the data. */
export function contents(j: Job): string {
  const check = j.pec ? 'the check byte' : '';
  if (j.off) return `one byte ${j.off < 0 ? 'short' : 'too many'}, ${check ? `then ${check}` : 'on purpose'}`;
  if (j.reading === 'query') return check ? `a count of 1, the answer, ${check}` : 'a count of 1, then the answer';
  if (j.shape.kind === 'block') {
    const what = j.reading === 'text' ? 'letters' : 'bytes';
    const body = `${unsized(j) ? 'up to ' : ''}${j.count - 1} ${what}`;
    return check ? `the count, ${body}, ${check}` : `the count, then ${body}`;
  }
  return check && `${{ 1: 'one data byte', 2: 'two data bytes', 4: 'four data bytes' }[j.count]}, then ${check}`;
}

/** What is special about the bytes going out. Empty when there is nothing to say. */
export function sending(j: Job): string {
  const check = j.pec ? 'the check byte' : '';
  if (j.off) return `one byte ${j.off < 0 ? 'short' : 'too many'}, ${check ? `then ${check}` : 'on purpose'}`;
  if (j.shape.kind === 'send') return check ? `the command, then ${check}` : 'the command is the whole message';
  if (j.shape.kind === 'block') {
    const n = j.out.length - 2;
    const body = n === 1 ? 'the byte' : `${n} bytes`;
    return check ? `a count of ${n}, ${body}, ${check}` : `a count of ${n}, then ${body}`;
  }
  if (j.shape.bytes > 1) return `0x${hexWord(j.value)}${check ? ` with the low byte first, then ${check}` : ', low byte first'}`;
  return check && `one data byte, then ${check}`;
}

/** The bytes going out, by name where they have one. A count is just a number. */
export function outgoing(j: Job): string {
  const [, ...rest] = j.out;
  const counted = j.shape.kind === 'block' || j.shape.kind === 'query';
  return [j.name, ...rest.map((b, i) => (counted && i === 0 ? String(b) : j.about && i === 1 ? j.about : at(b)))].join(', ');
}

/** Too odd for a library call: the wrong length, a question with a byte in it, or a plain read of four bytes. */
export const byHand = (j: Job): boolean => j.off !== 0 || j.reading === 'query' || (j.shape.kind === 'fixed' && j.shape.bytes > 2);

/** Every data byte of a block write, without its count. */
export const blockData = (j: Job): string[] => j.out.slice(2).map((b) => at(b));

/** QUERY says whether a command is known. SMBALERT_MASK answers with the mask itself. */
export const isQuery = (j: Job): boolean => j.cmd === 0x1a;

/** "CHIP = 0x5A", "READ_VOUT = 0x8B", and whatever QUERY is asking about. */
export const constants = (j: Job, chip = 'CHIP'): string[] => [
  `${chip} = ${at(j.chip)}`,
  ...(j.kind === 'ask' || j.kind === 'tell' ? [`${j.name} = ${at(j.cmd)}`] : []),
  ...(j.about && j.about !== j.name ? [`${j.about} = ${at(j.value & 0xff)}`] : []),
];

export const SUM = 'The sum covers both address bytes, the command and the reply.';
export const CLEAN = 'a clean trip leaves 0';
export const WRONG = 'the check byte is wrong';
export const TRIM = 'keep what the count promises';
