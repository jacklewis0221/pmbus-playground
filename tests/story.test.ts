// Every trip has to end in words that make sense and fit the arrivals board.

import { describe, expect, it } from 'vitest';
import { KNOWN } from '../src/engine/commands.ts';
import { simulate, type Message, type Trip } from '../src/engine/simulate.ts';
import { tellStory } from '../src/engine/story.ts';
import { createWorld, setTrouble, type Trouble, type World } from '../src/engine/world.ts';

const base: Message = { addr: 0x5a, rw: 0, dir: 'ask', cmd: 0x8b, value: 0, pec: false, extra: 0, zap: null };

/** What is wrong with the words for a trip, or nothing. */
function problems(t: Trip): string[] {
  const s = tellStory(t);
  const found: string[] = [];
  const words = [s.board.main, s.board.sub, s.tease, s.say, s.rule ?? '', ...s.suggestions.map((x) => x.label)];
  if (words.some((w) => /undefined|NaN|Infinity|\[object|null|  |\.\.|–|—|!/.test(w))) found.push('nonsense');
  if (words.slice(2, 4).some((w) => !/[.?”]$/.test(w))) found.push('no full stop');
  if (s.board.main.length > 11) found.push('board');
  if (s.board.sub.length > 22) found.push('small print');
  if (s.say.length > 245) found.push('too much to say');
  if (s.suggestions.length > 3) found.push('too many ideas');
  if (s.suggestions.some((x) => Object.keys(x).length < 2)) found.push('an idea that leads nowhere');
  return found.map((f) => `${f}: ${JSON.stringify({ msg: t.msg, board: s.board, tease: s.tease, say: s.say, rule: s.rule })}`);
}

describe('what the page says', () => {
  it('makes sense for every command on every chip, right or wrong', () => {
    const bad: string[] = [];
    for (const w of [createWorld(), setTrouble(createWorld(), { climate: 'hot', overload: true, brownout: true, jam: true })])
      for (const addr of [0x58, 0x5a, 0x5b, 0x24, 0x0c, 0x00, 0x7f])
        for (let cmd = 0; cmd < 256; cmd++)
          for (const dir of ['ask', 'tell'] as const)
            for (const pec of [false, true]) for (const extra of [-1, 0, 1] as const) bad.push(...problems(simulate(w, { ...base, addr, cmd, dir, pec, extra, value: (cmd * 257) & 0xffff })));
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it('still makes sense after a long and careless afternoon', () => {
    // The same made-up afternoon every time, so that a failure can be repeated.
    let seed = 20;
    const pick = (n: number): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return Math.floor((seed / 2 ** 32) * n);
    };
    const bad: string[] = [];
    const codes = KNOWN.map((k) => k.code);
    for (let day = 0; day < 60; day++) {
      let w: World = createWorld();
      for (let n = 0; n < 400; n++) {
        if (pick(12) === 0) {
          const change: Array<Partial<Trouble>> = [{ climate: 'hot' }, { climate: 'cold' }, { climate: 'normal' }, { overload: true }, { overload: false }, { brownout: true }, { brownout: false }, { jam: true }, { jam: false }];
          w = setTrouble(w, change[pick(change.length)]);
        }
        const value = [pick(65536), pick(256), pick(1200), 0xf000 + pick(1024), 0x80, 0x00, 0x1f][pick(7)];
        const t = simulate(w, { ...base, addr: [0x24, 0x24, 0x24, 0x5a, 0x5b, 0x58][pick(6)], cmd: codes[pick(codes.length)], dir: pick(3) ? 'tell' : 'ask', value, pec: pick(4) === 0, zap: pick(15) ? null : { byte: pick(5), bit: pick(8) } });
        bad.push(...problems(t));
        w = t.after;
      }
      JSON.stringify(w, (_, v) => (expect(typeof v !== 'number' || Number.isFinite(v)).toBe(true), v));
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
});
