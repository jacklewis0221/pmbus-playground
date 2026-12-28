// The answer key in public/print is typed by hand. These tests hold it to what the
// simulated chips really say, so change scripts/print/key.mjs if one of them fails.

import { describe, expect, it } from 'vitest';
import { decodeLinear11, word } from '../src/engine/bits.ts';
import { byteItems, simulate, type Message } from '../src/engine/simulate.ts';
import { tellStory } from '../src/engine/story.ts';
import { createWorld } from '../src/engine/world.ts';
import { DEFAULT_MESSAGE } from '../src/state.ts';

const go = (msg: Partial<Message>, world = createWorld()) => simulate(world, { ...DEFAULT_MESSAGE, ...msg });
const wire = (trip: ReturnType<typeof go>) => byteItems(trip).map((b) => b.wire);
const board = (trip: ReturnType<typeof go>) => tellStory(trip).board.main;

describe('part A', () => {
  it('1: the regulator is at 90, and travels as B4', () => {
    expect(64 + 16 + 8 + 2).toBe(0x5a);
    expect(wire(go({}))[0]).toBe(0xb4);
  });

  it('2: 1.35 V is 691 counts, sent as B3 then 02', () => {
    expect(Math.round(1.35 * 512)).toBe(691);
    const trip = go({ dir: 'tell', cmd: 0x21, value: 691 });
    expect(wire(trip)).toEqual([0xb4, 0x21, 0xb3, 0x02]);
    expect((691 / 512).toFixed(4)).toBe('1.3496');
    expect(board(trip)).toBe('1.35 V');
  });

  it('3: bit 7 of OPERATION is the switch', () => {
    const off = go({ dir: 'tell', cmd: 0x01, value: 0x00 });
    expect(board(off)).toBe('OFF');
    expect(board(go({ dir: 'tell', cmd: 0x01, value: 0x80 }, off.after))).toBe('ON');
  });

  it('4: static turns 80 into 00 and 1.25 V into 1.00 V, unless PEC is on', () => {
    const hit = { dir: 'tell', cmd: 0x21, value: 640, zap: { byte: 2, bit: 7 } } as const;
    const fooled = go(hit);
    expect(wire(fooled)[2]).toBe(0x00);
    expect(board(fooled)).toBe('1.00 V');
    const caught = go({ ...hit, pec: true });
    expect(caught.result).toBe('bad-pec');
    expect(caught.after.reg.rails[1].vout).toBe(640);
  });
});

describe('part B', () => {
  it('5: the processor answers CD 01, which is 461 counts', () => {
    const page = go({ dir: 'tell', cmd: 0x00, value: 0 });
    const trip = go({ cmd: 0x8b }, page.after);
    expect(trip.reply).toEqual([0xcd, 0x01]);
    expect(word(0xcd, 0x01)).toBe(256 + 128 + 64 + 8 + 4 + 1);
    expect((461 / 512).toFixed(4)).toBe('0.9004');
    expect(board(trip)).toBe('0.90 V');
  });

  it('6: 1.2 V is B4 21 66 02', () => {
    expect(Math.round(1.2 * 512)).toBe(0x0266);
    const trip = go({ dir: 'tell', cmd: 0x21, value: 614 });
    expect(wire(trip)).toEqual([0xb4, 0x21, 0x66, 0x02]);
    expect(board(trip)).toBe('1.199 V');
  });

  it('7: 80 02 read without swapping looks like 64 V', () => {
    expect(go({}).reply).toEqual([0x80, 0x02]);
    expect((0x8002 / 512).toFixed(3)).toBe('64.004');
  });

  it('8: the temperature is A8 F0, or 168 counts at exponent −2', () => {
    const trip = go({ cmd: 0x8d });
    expect(trip.reply).toEqual([0xa8, 0xf0]);
    expect(decodeLinear11(0xf0a8)).toMatchObject({ exponent: -2, mantissa: 168, value: 42 });
  });
});

describe('data sheet hunt', () => {
  it('decodes the TPS546D24A defaults', () => {
    expect((0x97 & 0x1f) - 32).toBe(-9);
    expect((0x019a / 512).toFixed(2)).toBe('0.80');
    expect(decodeLinear11(0x007d).value).toBe(125);
    // The plan tells students to check these three by asking the chip.
    expect([0x20, 0x21, 0x51].map((cmd) => go({ addr: 0x24, cmd }).reply)).toEqual([[0x97], [0x9a, 0x01], [0x7d, 0x00]]);
  });
});

describe('the Data sheet line', () => {
  const ti = (cmd: number, world = createWorld()) => go({ addr: 0x24, cmd }, world);
  const tell = (cmd: number, value: number, world = createWorld()) => go({ addr: 0x24, dir: 'tell', cmd, value }, world).after;

  it('13 and 14: CD 34 and 9A 01', () => {
    expect(go({ addr: 0x5b, cmd: 0x21 }).reply).toEqual([0xcd, 0x34]);
    expect(ti(0x21).reply).toEqual([0x9a, 0x01]);
  });

  it('15: 0.801 V times 20 A, because there is no READ_POUT', () => {
    expect(ti(0x96).result).toBe('bad-command');
    expect(board(ti(0x8b))).toBe('0.801 V');
    expect(board(ti(0x8c))).toBe('20 A');
    expect((0.801 * 20).toFixed(0)).toBe('16');
  });

  it('16: 589 counts are 115%, and 115% of 0.80 V is 0.92 V', () => {
    expect(ti(0x40).reply).toEqual([0x4d, 0x02]);
    expect(Math.round((589 / 512) * 100)).toBe(115);
    expect(((589 / 512) * (410 / 512)).toFixed(2)).toBe('0.92');
  });

  it('17 and 18: 1F puts OPERATION in charge, and C820 then reaches 1.8 V', () => {
    expect(ti(0x02).reply).toEqual([0x17]);
    const asked = tell(0x21, 922);
    expect(board(ti(0x8b, asked))).toBe('1.40 V');
    expect(board(ti(0x8b, tell(0x01, 0x80, tell(0x29, 0xc820, tell(0x02, 0x1f, asked)))))).toBe('1.801 V');
  });
});
