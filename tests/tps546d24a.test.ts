import { describe, expect, it } from 'vitest';
import { decodeLinear11, word } from '../src/engine/bits.ts';
import { nameOf } from '../src/engine/commands.ts';
import { readRegister, supports } from '../src/engine/device.ts';
import { simulate, type Message } from '../src/engine/simulate.ts';
import { tellStory } from '../src/engine/story.ts';
import { TI, tiLength } from '../src/engine/tps546d24a.ts';
import { createWorld, isOn, railVolts, setTrouble, type World } from '../src/engine/world.ts';

/**
 * Pulled out of TI's PDF (SLUSDN0A, November 2020) by a script, and not copied
 * from src/engine: the code, the page it is described on, how it is written and
 * read, what Table 7-6 says it starts with, and the length of a block.
 */
const SHEET = `
01 48 byte byte 04
02 50 byte byte 17
03 51 send - n/a
04 52 byte byte FF
10 53 byte byte 00
15 54 send - n/a
16 55 send - n/a
19 56 - byte D0
1B 57 word call n/a
20 65 byte byte 97
21 66 word word 019A
22 68 word word 0000
24 70 word word 0C00
25 71 word word 021A
26 72 word word 01E6
27 73 word word E010
29 74 word word C840
2B 75 word word 0100
33 76 word word 01C2
35 77 word word F00B
36 78 word word F00A
37 79 word word 0020
38 81 word word C880
39 82 word word E000
40 83 word word 024D
41 84 byte byte BD
42 85 word word 022E
43 86 word word 01CC
44 87 word word 01B2
45 88 byte byte BE
46 89 word word F0D0
47 91 byte byte FF
4A 92 word word F0A0
4F 93 word word 0096
50 94 byte byte BC
51 96 word word 007D
55 97 word word 0015
56 98 byte byte 3C
58 99 word word F00A
60 100 word word F800
61 101 word word F00C
62 102 word word F800
63 103 byte byte 3B
64 104 word word F800
65 105 word word F002
78 106 byte byte 00
79 107 word word 00
7A 109 byte byte 00
7B 110 byte byte 00
7C 111 byte byte 00
7D 112 byte byte 00
7E 113 byte byte 00
7F 114 byte byte 00
80 115 byte byte 00
88 116 - word n/a
8B 117 - word n/a
8C 118 - word n/a
8D 119 - word n/a
98 120 - byte 33
99 121 block block 000000 3
9A 122 block block 000000 3
9B 123 block block 000000 3
9E 124 block block 000000 3
AD 125 - block 5449546D2441 6
AE 126 - block 4000 2
B1 127 block block 2218C21D06 5
B5 129 block block 70 1
D0 130 block block 030303030300 6
DA 132 - block n/a 14
DB 134 - block n/a 7
DC 136 word word missing
E4 137 byte byte F0
EC 138 word word 0000
ED 139 word word 0000
EE 140 word word 1F2F
EF 142 byte byte 24
F0 143 - word E9E0
F1 144 word word 0000
FC 146 word word 02D0
FD 147 block block 54494C4F434B 6
`.trim().split('\n').map((line) => {
  const [code, page, write, read, start, block] = line.split(' ');
  return { code: Number.parseInt(code, 16), page: Number(page), write, read, start, block: Number(block ?? 0) };
});

const base: Message = { addr: 0x24, rw: 0, dir: 'ask', cmd: 0x8b, value: 0, pec: false, extra: 0, zap: null };
const ask = (w: World, cmd: number, more: Partial<Message> = {}) => simulate(w, { ...base, cmd, ...more });
const tell = (w: World, cmd: number, value = 0, more: Partial<Message> = {}) => simulate(w, { ...base, dir: 'tell', cmd, value, ...more });
/** Send several writes, one after the other, and insist that each is taken. */
const after = (w: World, ...writes: Array<[cmd: number, value?: number]>): World =>
  writes.reduce((now, [cmd, value]) => {
    const t = tell(now, cmd, value);
    expect(t.result, nameOf(cmd)).toBe('ok');
    return t.after;
  }, w);
const reads = (w: World, cmd: number): number => {
  const { reply } = ask(w, cmd);
  return word(reply[0] ?? 0, reply[1] ?? 0);
};
const mast = (w: World): number => railVolts(w, w.ti, w.ti.rails[0]);

describe('the TPS546D24A against its data sheet', () => {
  it('knows the 79 commands in Table 7-6, the one TI left out of it, and nothing else', () => {
    expect(SHEET).toHaveLength(80);
    expect(SHEET.filter((r) => r.start === 'missing').map((r) => r.code)).toEqual([0xdc]);
    const w = createWorld();
    for (let cmd = 0; cmd < 256; cmd++) {
      const known = SHEET.some((r) => r.code === cmd);
      expect(ask(w, cmd).result === 'bad-command', nameOf(cmd)).toBe(!known);
      expect(supports(w.ti, cmd) !== null, nameOf(cmd)).toBe(known);
    }
  });

  it.each(SHEET.map((r) => [r.code.toString(16).toUpperCase().padStart(2, '0'), r] as const))('%s has the page, the length and the direction TI gives it', (_, r) => {
    const row = TI[r.code];
    expect(row.page).toBe(r.page);
    const kind = r.write === 'send' ? 'send' : r.read === 'call' ? 'mask' : r.read;
    expect(row.kind).toBe(kind);
    expect(row.access).toBe(r.read === '-' ? 'w' : r.write === '-' ? 'r' : 'rw');
    if (kind === 'block') expect(tiLength(r.code)).toBe(r.block);
  });

  it.each(SHEET.filter((r) => /^[0-9A-F]+$/.test(r.start)).map((r) => [r.code.toString(16).toUpperCase().padStart(2, '0'), r] as const))('%s answers with the start value TI prints', (_, r) => {
    const printed = r.start.match(/../g)!.map((b) => Number.parseInt(b, 16));
    // Words are printed big end first. Table 7-6 gives STATUS_WORD one 00 for its two bytes.
    const wire = r.read === 'word' ? [...(r.code === 0x79 ? [0, 0] : printed)].reverse() : printed;
    const t = ask(createWorld(), r.code);
    expect(t.result).toBe('ok');
    expect(t.reply).toEqual(wire);
    if (r.read === 'block') expect(readRegister(createWorld(), createWorld().ti, r.code)[0]).toBe(r.block);
  });

  it('starts at 0.80 V with everything calm', () => {
    const w = createWorld();
    expect(reads(w, 0x8b)).toBe(410);
    expect(decodeLinear11(reads(w, 0x8c)).value).toBe(20);
    expect(reads(w, 0x79)).toBe(0);
    for (const climate of ['hot', 'cold'] as const) expect(reads(setTrouble(w, { climate, brownout: true, overload: true, jam: true }), 0x79)).toBe(0);
  });
});

describe('what sets the real chip apart', () => {
  it('ignores OPERATION until ON_OFF_CONFIG bit 3 is up (pages 48 and 50)', () => {
    const w = createWorld();
    const off = tell(w, 0x01, 0x00);
    expect(off.effect).toMatchObject({ kind: 'switch', heard: false });
    expect(mast(off.after)).toBeCloseTo(0.8, 2);
    const listening = after(w, [0x02, 0x1f]);
    expect(isOn(listening.ti, listening.ti.rails[0])).toBe(false); // OPERATION was 04 all along
    expect(mast(after(listening, [0x01, 0x80]))).toBeCloseTo(0.8, 2);
    expect(mast(after(listening, [0x01, 0x80], [0x01, 0x00]))).toBe(0);
  });

  it('stops at 1.4 V without a word, until VOUT_SCALE_LOOP changes with the output off (pages 68 and 74)', () => {
    const asked = after(createWorld(), [0x21, 922]);
    expect(reads(asked, 0x21)).toBe(922);
    expect(reads(asked, 0x8b)).toBe(717);
    expect(reads(asked, 0x79)).toBe(0);
    const tooSoon = tell(asked, 0x29, 0xc820);
    expect(tooSoon.effect).toEqual({ kind: 'scale', took: false });
    expect(reads(tooSoon.after, 0x8b)).toBe(717);
    const done = after(asked, [0x02, 0x1f], [0x29, 0xc820], [0x01, 0x80]);
    expect(reads(done, 0x8b)).toBe(922);
    expect(reads(done, 0x79)).toBe(0);
  });

  it('counts limits and margins as shares of VOUT_COMMAND (page 65)', () => {
    const w = createWorld();
    expect(reads(w, 0x20) & 0x80).toBe(0x80);
    expect(tellStory(ask(w, 0x40)).decode).toMatchObject({ kind: 'share', raw: 589 });
    const high = after(w, [0x02, 0x1b], [0x01, 0xa8]);
    expect(reads(high, 0x8b)).toBe(Math.round((410 * 538) / 512)); // 021A is 105%
    // The limit moves with the setting, so doubling the voltage trips nothing.
    expect(reads(after(w, [0x21, 700]), 0x79)).toBe(0);
  });

  it('turns shares into volts when VOUT_MODE changes, which only works with the output off', () => {
    const w = createWorld();
    expect(tell(w, 0x20, 0x17).result).toBe('read-only');
    const off = after(w, [0x02, 0x1f], [0x20, 0x17]);
    expect(reads(off, 0x40)).toBe(Math.round((410 * 589) / 512));
    expect(reads(off, 0x21)).toBe(410);
  });

  it('refuses what the page for a command rules out', () => {
    const w = createWorld();
    for (const [cmd, value] of [[0x02, 0x20], [0x20, 0x00], [0x40, 512], [0x40, 0x0300], [0x44, 0], [0x4f, 0x00c8], [0x46, 0x0040], [0x55, 0x0019], [0x10, 0x01], [0x04, 0x01]] as const) {
      const t = tell(cmd === 0x20 ? after(w, [0x02, 0x1f]) : w, cmd, value);
      expect(t.result, `${nameOf(cmd)} ${value.toString(16)}`).toBe('bad-data');
      expect(t.after.ti.statusCml).toBe(0x40);
    }
  });

  it('warns when it is hotter than a limit the student sets, and shuts down past the other', () => {
    const hot = setTrouble(createWorld(), { climate: 'hot' }); // 99 °C
    expect(reads(after(hot, [0x51, 0x005a]), 0x79)).toBe(0x0004);
    const tripped = after(hot, [0x50, 0x80], [0x4f, 0x005f]);
    expect(mast(tripped)).toBe(0);
    expect(reads(tripped, 0x7d) & 0xff).toBe(0xc0);
  });

  it('saves settings and brings them back', () => {
    const changed = after(createWorld(), [0x21, 512], [0x15], [0x21, 600]);
    expect(reads(changed, 0x8b)).toBe(600);
    expect(reads(after(changed, [0x16]), 0x8b)).toBe(512);
    // Nothing saved yet means the values from the factory.
    expect(reads(after(createWorld(), [0x21, 600], [0x16]), 0x8b)).toBe(410);
  });

  it('answers SMBALERT_MASK the way QUERY is asked', () => {
    const w = createWorld();
    const t = ask(w, 0x1b, { value: 0x7f });
    expect(t.items.map((i) => (i.kind === 'byte' ? i.wire : i.kind))).toEqual(['start', 0x48, 0x1b, 0x01, 0x7f, 'restart', 0x49, 0x01, 0x01, 'stop']);
    expect(ask(w, 0x1b, { value: 0x21 }).result).toBe('bad-data');
    expect(ask(after(w, [0x1b, 0x407d]), 0x1b, { value: 0x7d }).reply).toEqual([0x40]);
  });

  it('writes a block whole, with its count in front', () => {
    const t = tell(createWorld(), 0xb1, 0x33);
    expect(t.items.map((i) => (i.kind === 'byte' ? i.wire : i.kind))).toEqual(['start', 0x48, 0xb1, 0x05, 0x33, 0x18, 0xc2, 0x1d, 0x06, 'stop']);
    expect(t.effect).toEqual({ kind: 'kept', dropped: false });
    expect(ask(t.after, 0xb1).reply).toEqual([0x33, 0x18, 0xc2, 0x1d, 0x06]);
  });

  it('gathers its readings and flags in two blocks (pages 132 and 134)', () => {
    const w = createWorld();
    expect(ask(w, 0xda).reply).toEqual([0x79, 0x8b, 0x8c, 0x8d, 0x88].flatMap((c) => ask(w, c).reply).concat([0, 0, 0, 0]));
    expect(ask(w, 0xdb).reply).toEqual([0x7a, 0x7b, 0x7c, 0x7d, 0x7e, 0x7f, 0x80].flatMap((c) => ask(w, c).reply));
  });

  it('follows its own lock levels (page 53)', () => {
    const open = (level: number) => {
      const w = after(createWorld(), [0x10, level]);
      return SHEET.filter((r) => r.write !== '-' && ![0x10, 0x20, 0xec].includes(r.code))
        .filter((r) => {
          const bytes = readRegister(w, w.ti, r.code, 0x7a);
          // VIN_OV_FAULT_LIMIT starts at 21 V, which its own page (97) does not let anyone write.
          const now = r.code === 0x55 ? 20 : r.read === 'call' ? 0x007a : r.read === 'block' ? bytes[1] : word(bytes[0] ?? 0, bytes[1] ?? 0);
          const t = tell(w, r.code, now);
          expect(t.result, nameOf(r.code)).toBe('ok');
          return t.effect?.kind !== 'blocked';
        })
        .map((r) => r.code);
    };
    expect(open(0x80)).toEqual([0x15]);
    expect(open(0x40)).toEqual([0x01, 0x15]);
    expect(open(0x20)).toEqual([0x01, 0x02, 0x15, 0x21]);
    expect(open(0x00)).toHaveLength(SHEET.filter((r) => r.write !== '-').length - 3);
  });
});
