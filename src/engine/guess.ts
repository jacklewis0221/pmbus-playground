// Checking what a student expected against what came back.

import { hex } from './bits.ts';
import { byteItems, type Trip } from './simulate.ts';

/** `swapped` is worth its own word: right digits, wrong order is the classic slip. */
export type Verdict = 'right' | 'swapped' | 'wrong' | 'unreadable';

/** "CD 34", "cd34", "0xCD, 0x34" and "NACK" all work. Null when it is neither bytes nor NACK. */
export function readGuess(text: string): number[] | 'NACK' | null {
  const t = text.trim();
  if (/^(n|nack|no|nothing|no answer)$/i.test(t)) return 'NACK';
  const digits = t.replace(/0x/gi, ' ').replace(/[\s,;:]+/g, '');
  if (!digits || digits.length % 2 || /[^0-9a-f]/i.test(digits)) return null;
  return digits.match(/../g)!.map((pair) => Number.parseInt(pair, 16));
}

/** Did the chip turn the host down somewhere? */
const refused = (trip: Trip): boolean => byteItems(trip).some((b) => b.driver === 'host' && !b.ack);

const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((n, i) => n === b[i]);

export function judgeGuess(trip: Trip, text: string): Verdict {
  const guess = readGuess(text);
  if (guess === null) return 'unreadable';
  const nack = refused(trip);
  if (guess === 'NACK' || nack) return guess === 'NACK' && nack ? 'right' : 'wrong';
  // Everything the chip put on the line. The count and the check byte are extra, so nobody has to predict them.
  const heard = byteItems(trip).filter((b) => b.driver !== 'host');
  const all = heard.map((b) => b.wire);
  const counted = heard[0]?.role === 'count' ? [heard[0].wire, ...trip.reply] : trip.reply;
  if ([trip.reply, counted, all].some((answer) => same(guess, answer))) return 'right';
  return trip.reply.length > 1 && same([...guess].reverse(), trip.reply) ? 'swapped' : 'wrong';
}

/** What the reply really was, in the same shape as a guess. */
export const answerText = (trip: Trip): string => (refused(trip) ? 'NACK' : trip.reply.map((b) => hex(b)).join(' '));
