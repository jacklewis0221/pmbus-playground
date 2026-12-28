import { describe, expect, it } from 'vitest';
import { MISSIONS, complete, nextMission } from './helpers.ts';
import { fromHash, toHash } from '../src/link.ts';
import { initialState, isSealed, reducer, type Action, type State } from '../src/state.ts';
import type { Message } from '../src/engine/simulate.ts';

const play = (id: string, ...moves: Array<Partial<Message> | Action>): State => {
  let s = initialState({ missionId: id });
  for (const move of moves) {
    if ('type' in move) {
      s = reducer(s, move as Action);
      continue;
    }
    s = reducer(s, { type: 'patch', patch: move });
    s = reducer(reducer(s, { type: 'send' }), { type: 'arrive' });
  }
  return s;
};

/** One worked solution for every mission, using only what the hints say. */
const SOLUTIONS: Record<string, Array<Partial<Message> | Action>> = {
  'first-reading': [{}],
  'who-lives-here': [{ addr: 0x5b }, { addr: 0x58 }],
  'two-rails': [{ dir: 'tell', cmd: 0x00, value: 0x00 }, { dir: 'ask', cmd: 0x8b }],
  'turn-it-up': [{ dir: 'tell', cmd: 0x21, value: 691 }, { dir: 'ask', cmd: 0x8b }],
  'lights-out': [{ dir: 'tell', cmd: 0x01, value: 0x00 }, { value: 0x80 }],
  'catch-the-static': [{}, { pec: true }],
  'crack-the-code': [{}, { type: 'answer', value: 12.5 }],
  'below-zero': [{}, { type: 'answer', value: -2.5 }],
  'break-a-rule': [{ cmd: 0x90 }, { cmd: 0x7e }],
  'who-rang': [{ addr: 0x0c, rw: 1 }, {}],
  'hot-chip': [{}, { cmd: 0x7d }, { cmd: 0x8d }, { type: 'trouble', change: { climate: 'normal' } }, { dir: 'tell', cmd: 0x03 }],
  'silent-no': [{ value: 704 }, { cmd: 0x10, value: 0x00 }, { cmd: 0x21, value: 704 }, { dir: 'ask', cmd: 0x8b }],
  'look-it-up': [{ type: 'guess', text: 'CD 34' }, { type: 'send' }, { type: 'arrive' }],
  'meet-a-real-chip': [{ addr: 0x24 }, { type: 'guess', text: '9A 01' }, { type: 'send' }, { type: 'arrive' }],
  'not-on-the-list': [{}, { cmd: 0x8b }, { cmd: 0x8c }, { type: 'answer', value: 16 }],
  'volts-or-percent': [{}, { cmd: 0x40 }, { type: 'answer', value: 0.92 }],
  'switch-that-does-nothing': [{}, { dir: 'ask', cmd: 0x02 }, { dir: 'tell', cmd: 0x02, value: 0x1f }],
  'stuck-at-1-4': [{ value: 922 }, { dir: 'ask', cmd: 0x8b }, { dir: 'tell', cmd: 0x02, value: 0x1f }, { cmd: 0x29, value: 0xc820 }, { cmd: 0x01, value: 0x80 }, { dir: 'ask', cmd: 0x8b }],
};

describe('missions', () => {
  it.each(MISSIONS.map((m) => [m.id, m] as const))('%s can be finished', (id, m) => {
    const s = play(id, ...SOLUTIONS[id]);
    expect(s.seen).toEqual(m.steps.map((x) => x.id));
    expect(complete(m, s)).toBe(true);
    expect(s.stamped).toContain(id);
    expect(s.fresh).toBe(id);
  });

  it.each(MISSIONS.filter((m) => m.steps.length > 1 || m.puzzle).map((m) => [m.id] as const))('%s is not finished by its first trip alone', (id) => {
    expect(play(id, SOLUTIONS[id][0]).stamped).toEqual([]);
  });

  it('clearing flags on a hot chip does not finish the hot-chip case', () => {
    const s = play('hot-chip', {}, { cmd: 0x7d }, { cmd: 0x8d }, { dir: 'tell', cmd: 0x03 });
    expect(s.stamped).toEqual([]);
  });

  it('wants the right bytes in the right order when it asks for a prediction', () => {
    const go = (id: string, addr: number, ...tries: string[]) => play(id, { type: 'patch', patch: { addr } }, ...tries.flatMap((text): Action[] => [{ type: 'guess', text }, { type: 'send' }, { type: 'arrive' }]));
    expect(go('look-it-up', 0x5b, '34 CD').stamped).toEqual([]);
    expect(go('look-it-up', 0x5b, '').stamped).toEqual([]);
    expect(go('look-it-up', 0x5b, '34 CD', 'CD 34').stamped).toEqual(['look-it-up']);
    expect(go('meet-a-real-chip', 0x24, '01 9A').seen).toEqual(['found']);
    expect(go('meet-a-real-chip', 0x24, '01 9A', '9A 01').stamped).toEqual(['meet-a-real-chip']);
  });

  it('does not ask for a detour from someone who read the data sheet first', () => {
    // Straight to ON_OFF_CONFIG, without reading it first.
    expect(play('switch-that-does-nothing', {}, { cmd: 0x02, value: 0x1f }).stamped).toEqual(['switch-that-does-nothing']);
    // The divider first and the voltage last, so it never gets stuck at 1.4 V.
    const planned = play('stuck-at-1-4', { cmd: 0x02, value: 0x1f }, { cmd: 0x29, value: 0xc820 }, { cmd: 0x21, value: 922 }, { cmd: 0x01, value: 0x80 }, { dir: 'ask', cmd: 0x8b });
    expect(planned.stamped).toEqual(['stuck-at-1-4']);
    // The usual way round still needs both measurements.
    expect(play('stuck-at-1-4', { value: 922 }, { dir: 'ask', cmd: 0x8b }).seen).toEqual(['ask', 'measure']);
  });

  it('takes a rounded answer where the sum involves rounding', () => {
    const stamped = (value: number) => play('volts-or-percent', {}, { cmd: 0x40 }, { type: 'answer', value }).stamped.length;
    expect([0.92, 0.921, 0.9212, 0.915, 0.925].map(stamped)).toEqual([1, 1, 1, 1, 1]);
    expect([1.15, 0.9, 0.8, 0.94, 115].map(stamped)).toEqual([0, 0, 0, 0, 0]);
  });

  it('keeps a puzzle answer covered until it is solved', () => {
    const open = play('crack-the-code', {});
    expect(isSealed(open)).toBe(true);
    expect(open.log[0].sealed).toBe(true);
    const wrong = reducer(open, { type: 'answer', value: 3.125 });
    expect(wrong.solved).toBe(false);
    expect(wrong.wrong).toBe(1);
    const right = reducer(wrong, { type: 'answer', value: 12.5 });
    expect(isSealed(right)).toBe(false);
    expect(right.log[0].sealed).toBe(false);
  });

  it('moves on to the next unstamped mission and stops when all are done', () => {
    expect(nextMission('first-reading', ['first-reading'])?.id).toBe('who-lives-here');
    expect(nextMission('silent-no', ['silent-no'])?.id).toBe('look-it-up');
    expect(nextMission('stuck-at-1-4', ['stuck-at-1-4'])?.id).toBe('first-reading');
    expect(nextMission('silent-no', MISSIONS.map((m) => m.id))).toBeNull();
  });
});

describe('state', () => {
  it('starts value levers from the present setting', () => {
    let s = initialState();
    s = reducer(s, { type: 'patch', patch: { dir: 'tell', cmd: 0x21 } });
    expect(s.msg.value).toBe(640);
    s = reducer(s, { type: 'patch', patch: { addr: 0x5b } });
    expect(s.msg.value).toBe(13517);
  });

  it('keeps the value while passing over an empty address', () => {
    let s = initialState();
    s = reducer(s, { type: 'patch', patch: { dir: 'tell', cmd: 0x21 } });
    s = reducer(s, { type: 'patch', patch: { value: 700 } });
    s = reducer(s, { type: 'patch', patch: { addr: 0x1a } });
    s = reducer(s, { type: 'patch', patch: { addr: 0x5a } });
    expect(s.msg.value).toBe(700);
  });

  it('commits a trip that is interrupted by another lever', () => {
    let s = initialState({ msg: { dir: 'tell', cmd: 0x21, value: 600 } });
    s = reducer(s, { type: 'send' });
    s = reducer(s, { type: 'patch', patch: { dir: 'ask', cmd: 0x8b } });
    expect(s.world.reg.rails[1].vout).toBe(600);
    expect(s.trips).toBe(1);
  });

  it('commits each trip once', () => {
    let s = reducer(initialState(), { type: 'send' });
    s = reducer(s, { type: 'arrive' });
    s = reducer(s, { type: 'arrive' });
    expect(s.trips).toBe(1);
    expect(s.phase).toBe('done');
  });

  it('steps through every item and then arrives', () => {
    let s = initialState();
    let n = 0;
    do {
      s = reducer(s, { type: 'step' });
      n++;
    } while (s.phase === 'stepping' && n < 50);
    expect(s.phase).toBe('done');
    expect(n).toBe(s.trip!.items.length + 1);
  });

  it('keeps static on the train when the train gets shorter', () => {
    let s = initialState({ msg: { dir: 'tell', cmd: 0x21, value: 640, pec: true, zap: { byte: 4, bit: 0 } } });
    s = reducer(s, { type: 'patch', patch: { pec: false } });
    expect(s.msg.zap).toEqual({ byte: 3, bit: 0 });
  });
});

describe('share links', () => {
  it('round-trips a message with everything switched on', () => {
    const s = initialState({ msg: { addr: 0x5a, dir: 'tell', cmd: 0x21, value: 0x02b3, pec: true, extra: 1, zap: { byte: 2, bit: 5 } }, trouble: { climate: 'hot', jam: true }, predict: true });
    const hash = toHash(s.msg, s.world.trouble, s.predict);
    expect(hash).toBe('#to=5A&tell=21&v=02B3&pec=1&extra=1&static=2.5&trouble=hot-jam&predict=1');
    const back = initialState(fromHash(hash)!);
    expect(back.msg).toEqual(s.msg);
    expect(back.world).toEqual(s.world);
    expect(back.predict).toBe(true);
  });

  it('reads a mission link and ignores nonsense', () => {
    expect(fromHash('#mission=who-rang')).toEqual({ missionId: 'who-rang' });
    for (const bad of ['', '#', '#missions', '#mission=nope', '#to=ZZ&ask=8B', '#to=5A', '#to=FF&ask=8B', '#to=5A&ask=8B8B']) expect(fromHash(bad)).toBeNull();
  });
});
