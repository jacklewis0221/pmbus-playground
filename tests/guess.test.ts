import { describe, expect, it } from 'vitest';
import { answerText, judgeGuess, readGuess } from '../src/engine/guess.ts';
import { simulate, type Message } from '../src/engine/simulate.ts';
import { createWorld } from '../src/engine/world.ts';
import { initialState, reducer, type State } from '../src/state.ts';

const base: Message = { addr: 0x5b, rw: 0, dir: 'ask', cmd: 0x21, value: 0, pec: false, extra: 0, zap: null };
const trip = (more: Partial<Message> = {}) => simulate(createWorld(), { ...base, ...more });

describe('reading a prediction', () => {
  it('takes bytes however people write them', () => {
    for (const text of ['CD 34', 'cd34', ' 0xCD 0x34 ', 'CD, 34', 'cd:34']) expect(readGuess(text), text).toEqual([0xcd, 0x34]);
    for (const text of ['NACK', 'nack', 'N', 'nothing', 'no answer']) expect(readGuess(text), text).toBe('NACK');
    for (const text of ['', '3.3 V', 'CD 3', 'hello', '3.30']) expect(readGuess(text), text).toBeNull();
  });
});

describe('judging it', () => {
  it('knows right, back to front and wrong', () => {
    expect(judgeGuess(trip(), 'CD 34')).toBe('right');
    expect(judgeGuess(trip(), '34 CD')).toBe('swapped');
    expect(judgeGuess(trip(), '80 02')).toBe('wrong');
    expect(judgeGuess(trip(), 'CD')).toBe('wrong');
    expect(judgeGuess(trip(), '3.3 volts')).toBe('unreadable');
    expect(answerText(trip())).toBe('CD 34');
  });

  it('takes NACK for a refusal and for an empty address, and not for a normal reply', () => {
    for (const more of [{ cmd: 0x00 }, { addr: 0x5c }]) {
      expect(judgeGuess(trip(more), 'NACK')).toBe('right');
      expect(judgeGuess(trip(more), '00')).toBe('wrong');
      expect(answerText(trip(more))).toBe('NACK');
    }
    // The host ends every read with a NACK of its own. That one is not a refusal.
    expect(judgeGuess(trip(), 'NACK')).toBe('wrong');
  });

  it('does not insist on a count or a check byte', () => {
    const name = { cmd: 0x99 };
    expect(judgeGuess(trip(name), '50 49 50')).toBe('right');
    expect(judgeGuess(trip(name), '03 50 49 50')).toBe('right');
    const checked = trip({ pec: true });
    const pec = checked.pec!.expected.toString(16).padStart(2, '0');
    expect(judgeGuess(checked, 'CD 34')).toBe('right');
    expect(judgeGuess(checked, `CD 34 ${pec}`)).toBe('right');
  });

  it('does not call a palindrome swapped', () => {
    expect(judgeGuess(trip({ cmd: 0x79 }), '00 00')).toBe('right');
  });
});

describe('the prediction on the page', () => {
  const go = (s: State): State => reducer(reducer(s, { type: 'send' }), { type: 'arrive' });

  it('stays with its message and is cleared by the next one', () => {
    let s = initialState({ msg: base, predict: true });
    s = go(reducer(s, { type: 'guess', text: 'CD 34' }));
    expect(s.guess).toBe('CD 34');
    expect(reducer(s, { type: 'patch', patch: { cmd: 0x24 } }).guess).toBe('');
    // Typing again covers the reply once more.
    const again = reducer(s, { type: 'guess', text: 'CD 3' });
    expect(again).toMatchObject({ phase: 'draft', guess: 'CD 3', trip: null });
  });

  it('finds the real chip once it answers, and then remembers it', () => {
    let s = initialState();
    expect(s.found).toBe(false);
    s = go(reducer(s, { type: 'patch', patch: { addr: 0x25 } }));
    expect(s.found).toBe(false);
    s = go(reducer(s, { type: 'patch', patch: { addr: 0x24, cmd: 0x96 } }));
    expect(s.trip?.result).toBe('bad-command'); // refused, but it did answer to its address
    expect(s.found).toBe(true);
    expect(reducer(s, { type: 'mission', id: 'first-reading' }).found).toBe(true);
    expect(reducer(s, { type: 'reset' }).found).toBe(true);
  });
});
