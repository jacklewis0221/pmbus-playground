import { describe, expect, it } from 'vitest';
import {
  crc8,
  crcSteps,
  decodeLinear11,
  decodeULinear16,
  encodeLinear11,
  encodeULinear16,
  exponentOf,
  formatVolts,
  word,
} from '../src/engine/bits.ts';
import { FLAGS, KNOWN, nameOf, shapeOf } from '../src/engine/commands.ts';
import { TABLE_31 } from '../src/engine/table31.ts';
import { byteItems, simulate, type Message, type Trip } from '../src/engine/simulate.ts';
import { createWorld, setTrouble, statusWord, voutCounts, type World } from '../src/engine/world.ts';

const base: Message = { addr: 0x5a, rw: 0, dir: 'ask', cmd: 0x8b, value: 0, pec: false, extra: 0, zap: null };
const ask = (w: World, cmd: number, more: Partial<Message> = {}) => simulate(w, { ...base, cmd, ...more });
const tell = (w: World, cmd: number, value: number, more: Partial<Message> = {}) =>
  simulate(w, { ...base, dir: 'tell', cmd, value, ...more });

/** "S B4 A 8B A Sr B5 A 80 A 02 N P" */
const wire = (t: Trip): string =>
  t.items
    .map((i) =>
      i.kind === 'byte'
        ? `${i.wire.toString(16).toUpperCase().padStart(2, '0')} ${i.ack ? 'A' : 'N'}`
        : { start: 'S', restart: 'Sr', stop: 'P' }[i.kind],
    )
    .join(' ');

describe('number formats', () => {
  it('matches the CRC-8 check value and the poster example', () => {
    expect(crc8([...'123456789'].map((c) => c.charCodeAt(0)))).toBe(0xf4);
    expect(crcSteps([0xb4, 0x8b, 0xb5, 0x80, 0x02])).toEqual([0x05, 0xa3, 0x62, 0xa0, 0x67]);
  });

  it('decodes ULINEAR16 with the exponent from VOUT_MODE', () => {
    expect(exponentOf(0x17)).toBe(-9);
    expect(exponentOf(0x14)).toBe(-12);
    expect(decodeULinear16(word(0x80, 0x02), 0x17)).toBe(1.25);
    expect(decodeULinear16(word(0x80, 0x02), 0x14)).toBe(0.15625);
    expect(decodeULinear16(word(0x02, 0x80), 0x17)).toBe(64.00390625);
    expect(encodeULinear16(1.35, 0x17)).toBe(0x02b3);
    expect(encodeULinear16(3.3, 0x14)).toBe(0x34cd);
    expect(encodeULinear16(0.9, 0x17)).toBe(0x01cd);
  });

  it('decodes LINEAR11, including negatives and the ends of the range', () => {
    expect(decodeLinear11(word(0x32, 0xf0))).toEqual({ exponent: -2, mantissa: 50, value: 12.5 });
    expect(decodeLinear11(word(0xf6, 0xf7)).value).toBe(-2.5);
    expect(decodeLinear11(word(0x00, 0x04)).value).toBe(-1024);
    expect(decodeLinear11(word(0xff, 0x03)).value).toBe(1023);
    expect(encodeLinear11(12.5, -2)).toBe(0xf032);
    expect(encodeLinear11(-2.5, -2)).toBe(0xf7f6);
    expect(decodeLinear11(encodeLinear11(4200, 3)).value).toBe(4200);
  });

  it('prints volts the way the posters do', () => {
    expect([1.25, 0.900390625, 1.23828125, 3.300048828125, 0].map(formatVolts)).toEqual(['1.25', '0.90', '1.238', '3.30', '0.00']);
  });
});

describe('the command table', () => {
  it('has all 256 codes and matching flag tables', () => {
    expect(TABLE_31).toHaveLength(256);
    expect(nameOf(0x8b)).toBe('READ_VOUT');
    expect(nameOf(0x79)).toBe('STATUS_WORD');
    expect(nameOf(0x81)).toBe('STATUS_FANS_1_2');
    expect(new Set(KNOWN.map((k) => k.code)).size).toBe(KNOWN.length);
    for (const [code, flags] of Object.entries(FLAGS)) expect(flags).toHaveLength(Number(code) === 0x79 ? 16 : 8);
  });

  it('gives every code a usable transfer in both directions', () => {
    for (let c = 0; c < 256; c++) {
      for (const d of ['ask', 'tell'] as const) expect(shapeOf(c, d).bytes).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('asking', () => {
  it('reads 1.25 V exactly as on the posters', () => {
    const t = ask(createWorld(), 0x8b);
    expect(wire(t)).toBe('S B4 A 8B A Sr B5 A 80 A 02 N P');
    expect(t.result).toBe('ok');
    expect(t.reply).toEqual([0x80, 0x02]);
    expect(t.before).toEqual(t.after);
  });

  it('adds PEC, acknowledging the last data byte and not the check byte', () => {
    const t = ask(createWorld(), 0x8b, { pec: true });
    expect(wire(t)).toBe('S B4 A 8B A Sr B5 A 80 A 02 A 67 N P');
    expect(t.result).toBe('ok');
    expect(t.pec?.expected).toBe(0x67);
  });

  it('reads every measurement on the regulator', () => {
    const w = createWorld();
    const l11 = (cmd: number, more: Partial<Message> = {}) => {
      const r = ask(w, cmd, more).reply;
      return decodeLinear11(word(r[0], r[1])).value;
    };
    expect(l11(0x8c)).toBe(12.5);
    expect(l11(0x8d)).toBe(42);
    expect(l11(0x88)).toBe(12);
    expect(l11(0x96)).toBe(15.625);
    expect(l11(0x90, { addr: 0x58 })).toBe(4200);
  });

  it('reads blocks with a count, and QUERY as a process call', () => {
    const w = createWorld();
    const id = ask(w, 0x99);
    expect(wire(id)).toBe('S B4 A 99 A Sr B5 A 03 A 50 A 49 A 50 N P');
    expect(String.fromCharCode(...id.reply)).toBe('PIP');
    const q = ask(w, 0x1a, { value: 0x8b });
    expect(wire(q)).toBe('S B4 A 1A A 01 A 8B A Sr B5 A 01 A A0 N P');
    expect(ask(w, 0x1a, { value: 0x90 }).reply).toEqual([0x00]);
    expect(ask(w, 0x1a, { value: 0x21, pec: true }).result).toBe('ok');
  });

  it('reads the other chips', () => {
    const w = createWorld();
    const light = ask(w, 0x8b, { addr: 0x5b });
    expect(light.reply).toEqual([0xcd, 0x34]);
    expect(ask(w, 0x20, { addr: 0x5b }).reply).toEqual([0x14]);
    expect(ask(w, 0x19, { addr: 0x58 }).reply).toEqual([0x30]);
  });
});

describe('when things go wrong', () => {
  it('gets silence from an empty address', () => {
    const t = ask(createWorld(), 0x8b, { addr: 0x5c });
    expect(wire(t)).toBe('S B8 N P');
    expect(t.result).toBe('nobody');
    expect(t.ghosts.map((g) => g.role ?? g.kind)).toEqual(['command', 'restart', 'addrR', 'data', 'data']);
  });

  it('refuses unsupported and reserved commands (10.9.2)', () => {
    for (const cmd of [0x90, 0x0b, 0xff, 0x02]) {
      const t = ask(createWorld(), cmd);
      expect(t.result).toBe('bad-command');
      expect(byteItems(t).at(-1)?.ack).toBe(false);
      expect(t.after.reg.statusCml).toBe(0x80);
      expect(t.after.reg.alert).toBe(true);
    }
  });

  it('answers all ones when a message starts with read (10.9.1)', () => {
    const t = ask(createWorld(), 0x8b, { rw: 1 });
    expect(wire(t)).toBe('S B5 A FF A FF N P');
    expect(t.after.reg.statusCml).toBe(0x02);
  });

  it('rejects data it cannot use (10.9.3)', () => {
    for (const [cmd, value] of [[0x01, 0x90], [0x01, 0xb0], [0x01, 0xff], [0x00, 0x02], [0x10, 0x55], [0x20, 0x14]]) {
      const t = tell(createWorld(), cmd, value);
      expect(t.result).toBe('bad-data');
      expect(t.after.reg.statusCml).toBe(0x40);
    }
    expect(tell(createWorld(), 0x01, 0x98).result).toBe('ok');
    expect(tell(createWorld(), 0x01, 0xa4).result).toBe('ok');
  });

  it('refuses to be written where it is read-only', () => {
    const t = tell(createWorld(), 0x8b, 0x0300);
    expect(wire(t)).toBe('S B4 A 8B A 00 N P');
    expect(t.after.reg.statusCml).toBe(0x80);
  });

  it('counts bytes (10.8.4 to 10.8.6)', () => {
    const w = createWorld();
    expect(tell(w, 0x21, 0x02b3, { extra: -1 }).result).toBe('too-few');
    expect(tell(w, 0x21, 0x02b3, { extra: -1 }).after.reg.statusCml).toBe(0);
    // The fan tray has no PEC, so any extra byte is simply one too many.
    const fan = tell(w, 0x3b, 0x1a0d, { addr: 0x58, extra: 1 });
    expect(fan.result).toBe('too-many');
    expect(fan.after.fan.statusCml).toBe(0x40);
    // The regulator can only take an extra byte for a check byte.
    expect(tell(w, 0x21, 0x02b3, { extra: 1 }).result).toBe('bad-pec');
    const over = ask(w, 0x90, { addr: 0x58, extra: 1 });
    expect(wire(over)).toBe('S B0 A 90 A Sr B1 A 0D A 1A A FF N P');
    expect(over.after.fan.statusCml).toBe(0x02);
    // One extra read byte from a PEC chip is its check byte, and is no fault.
    const bonus = ask(w, 0x8b, { extra: 1 });
    expect(bonus.result).toBe('ok');
    expect(bonus.reply).toEqual([0x80, 0x02, 0x67]);
    expect(ask(w, 0x8b, { extra: -1 }).result).toBe('ok');
    // Even a lone count gets N, because it is the last byte the host wants.
    expect(wire(ask(w, 0x1a, { value: 0x8b, extra: -1 }))).toBe('S B4 A 1A A 01 A 8B A Sr B5 A 01 N P');
  });

  it('handles PEC with a chip that lacks it', () => {
    const w = createWorld();
    const r = ask(w, 0x90, { addr: 0x58, pec: true });
    expect(r.result).toBe('no-pec');
    expect(r.after.fan.statusCml).toBe(0x02);
    const t = tell(w, 0x3b, 0x1a0d, { addr: 0x58, pec: true });
    expect(t.result).toBe('too-many');
    expect(t.after.fan.command).toBe(w.fan.command);
  });

  it('has nothing to read from CLEAR_FAULTS', () => {
    const t = ask(createWorld(), 0x03);
    expect(t.result).toBe('write-only');
    expect(t.after.reg.statusCml).toBe(0x02);
  });
});

describe('static on the line', () => {
  it('slips past a chip without PEC and is caught with it', () => {
    const w = createWorld();
    // Byte 2 is the low data byte: 80 becomes A0, so 1.25 V becomes 1.3125 V.
    const zap = { byte: 2, bit: 5 };
    const quiet = tell(w, 0x21, 0x0280, { zap });
    expect(quiet.result).toBe('ok');
    expect(quiet.after.reg.rails[1].vout).toBe(0x02a0);
    const caught = tell(w, 0x21, 0x0280, { zap, pec: true });
    expect(caught.result).toBe('bad-pec');
    expect(caught.after.reg.rails[1].vout).toBe(0x0280);
    expect(caught.after.reg.statusCml).toBe(0x20);
  });

  it('corrupts a reply', () => {
    const w = createWorld();
    const zap = { byte: 3, bit: 6 };
    expect(ask(w, 0x8b, { zap }).reply).toEqual([0xc0, 0x02]);
    expect(ask(w, 0x8b, { zap }).result).toBe('ok');
    expect(ask(w, 0x8b, { zap, pec: true }).result).toBe('host-pec');
  });

  it('can turn one question into another', () => {
    const w = createWorld();
    const zap = { byte: 1, bit: 0 };
    const t = ask(w, 0x8c, { zap });
    expect(decodeLinear11(word(t.reply[0], t.reply[1])).value).toBe(42); // a temperature, taken for amps
    expect(ask(w, 0x8c, { zap, pec: true }).result).toBe('host-pec');
  });

  it('can send a message to the wrong door', () => {
    const w = createWorld();
    const zap = { byte: 0, bit: 1 };
    const t = tell(w, 0x01, 0x00, { zap });
    expect(t.chip).toBe('light');
    expect(t.after.light.rails[0].operation).toBe(0x00);
    expect(tell(w, 0x01, 0x00, { zap, pec: true }).result).toBe('bad-pec');
    expect(ask(w, 0x8b, { zap: { byte: 0, bit: 0 } }).result).toBe('read-first');
    expect(ask(w, 0x8b, { zap: { byte: 2, bit: 1 } }).result).toBe('wrong-turn');
    expect(ask(w, 0x8b, { zap: { byte: 2, bit: 0 } }).result).toBe('wrong-turn');
    expect(ask(w, 0x8b, { zap: { byte: 2, bit: 7 } }).result).toBe('lost-turn');
  });

  it('catches a flipped bit in any byte when PEC is on', () => {
    const w = createWorld();
    for (const msg of [
      { ...base, cmd: 0x8b, pec: true },
      { ...base, cmd: 0x99, pec: true },
      { ...base, cmd: 0x1a, value: 0x21, pec: true },
      { ...base, dir: 'tell' as const, cmd: 0x21, value: 0x02b3, pec: true },
    ]) {
      const n = byteItems(simulate(w, msg)).length;
      for (let byte = 0; byte < n; byte++) {
        for (let bit = 0; bit < 8; bit++) {
          const t = simulate(w, { ...msg, zap: { byte, bit } });
          expect(t.result, `${msg.cmd.toString(16)} byte ${byte} bit ${bit}`).not.toBe('ok');
          expect(t.effect).toBeNull();
        }
      }
    }
  });
});

describe('the gap in optional PEC', () => {
  it('lets a check byte pass for data if static changes the command into a longer one', () => {
    // CLEAR_FAULTS (03) carries no data. One flipped bit makes it OPERATION (01),
    // which does, so the chip takes the check byte as that data.
    const t = tell(createWorld(), 0x03, 0, { pec: true, zap: { byte: 1, bit: 1 } });
    expect(t.result).toBe('ok');
    expect(t.after.reg.rails[1].operation).toBe(crc8([0xb4, 0x03]));
    // Likewise OPERATION (01) turned into VOUT_COMMAND (21).
    expect(tell(createWorld(), 0x01, 0x40, { pec: true, zap: { byte: 1, bit: 5 } }).result).toBe('ok');
  });
});

describe('telling', () => {
  it('changes the selected output only', () => {
    const t = tell(createWorld(), 0x21, 0x02b3);
    expect(wire(t)).toBe('S B4 A 21 A B3 A 02 A P');
    expect(t.after.reg.rails[1].vout).toBe(0x02b3);
    expect(t.after.reg.rails[0].vout).toBe(0x01cd);
    expect(ask(t.after, 0x8b).reply).toEqual([0xb3, 0x02]);
  });

  it('switches pages, and page FF reaches both', () => {
    const p0 = tell(createWorld(), 0x00, 0x00).after;
    expect(ask(p0, 0x8b).reply).toEqual([0xcd, 0x01]);
    const both = tell(tell(createWorld(), 0x00, 0xff).after, 0x01, 0x00).after;
    expect(both.reg.rails.map((r) => voutCounts(both, both.reg, r))).toEqual([0, 0]);
    expect(ask(both, 0x79).reply).toEqual([0x40, 0x08]); // OFF and power-not-good, no latched flags
  });

  it('clamps at VOUT_MAX and says so (13.5)', () => {
    const w = tell(createWorld(), 0x21, 0x0400).after;
    expect(w.reg.rails[1].vout).toBe(w.reg.rails[1].voutMax);
    expect(w.reg.rails[1].statusVout & 0x08).toBe(0x08);
  });

  it('shuts down on an over-voltage fault and needs off, then on', () => {
    let w = tell(createWorld(), 0x21, encodeULinear16(1.55, 0x17)).after;
    expect(w.reg.rails[1].latchedOff).toBe(true);
    expect(statusWord(w, w.reg, w.reg.rails[1]) & 0x8860).toBe(0x8860);
    w = tell(w, 0x03, 0).after; // clearing flags does not restart it
    expect(w.reg.rails[1].latchedOff).toBe(true);
    w = tell(w, 0x21, 0x0280).after;
    expect(tell(w, 0x01, 0x80).effect).toMatchObject({ kind: 'switch', stuck: true });
    w = tell(w, 0x01, 0x00).after;
    w = tell(w, 0x01, 0x80).after;
    expect(ask(w, 0x8b).reply).toEqual([0x80, 0x02]);
    expect(statusWord(w, w.reg, w.reg.rails[1])).toBe(0);
  });

  it('runs margin tests', () => {
    const w = createWorld();
    expect(ask(tell(w, 0x01, 0xa8).after, 0x8b).reply).toEqual([0xa0, 0x02]); // 1.3125 V
    expect(ask(tell(w, 0x01, 0x98).after, 0x8b).reply).toEqual([0x60, 0x02]); // 1.1875 V
  });

  it('quietly ignores a write that WRITE_PROTECT blocks', () => {
    const locked = tell(createWorld(), 0x10, 0x80).after;
    const t = tell(locked, 0x21, 0x02b3);
    expect(wire(t)).toBe('S B4 A 21 A B3 A 02 A P'); // every byte acknowledged
    expect(t.effect).toEqual({ kind: 'blocked', level: 0x80 });
    expect(t.after.reg.rails[1].vout).toBe(0x0280);
    const partly = tell(createWorld(), 0x10, 0x20).after;
    expect(tell(partly, 0x21, 0x02b3).after.reg.rails[1].vout).toBe(0x02b3);
    expect(tell(partly, 0x42, 0x02b3).effect).toMatchObject({ kind: 'blocked' });
    expect(tell(locked, 0x10, 0x00).after.reg.writeProtect).toBe(0);
  });

  it('sets the fan within its range', () => {
    const w = createWorld();
    expect(tell(w, 0x3b, encodeLinear11(2400, 3), { addr: 0x58 }).result).toBe('ok');
    expect(tell(w, 0x3b, encodeLinear11(8000, 3), { addr: 0x58 }).result).toBe('bad-data');
  });
});

describe('alarms', () => {
  const words = (w: World) => ask(w, 0x79).reply;

  it('raises the right flags for each kind of trouble', () => {
    const w = createWorld();
    expect(words(w)).toEqual([0x00, 0x00]);
    expect(words(setTrouble(w, { climate: 'hot' }))).toEqual([0x04, 0x00]);
    expect(ask(setTrouble(w, { climate: 'hot' }), 0x7d).reply).toEqual([0x40]);
    expect(ask(setTrouble(w, { climate: 'cold' }), 0x7d).reply).toEqual([0x20]);
    expect(words(setTrouble(w, { overload: true }))).toEqual([0x01, 0x40]);
    expect(ask(setTrouble(w, { overload: true }), 0x8b).reply).toEqual([0x7a, 0x02]);
    expect(words(setTrouble(w, { brownout: true }))).toEqual([0x01, 0x20]);
    expect(ask(setTrouble(w, { jam: true }), 0x79, { addr: 0x58 }).reply).toEqual([0x01, 0x04]);
    expect(ask(setTrouble(w, { jam: true }), 0x90, { addr: 0x58 }).reply).toEqual([0x00, 0x18]);
  });

  it('latches flags after the trouble passes, and clears them on request', () => {
    let w = setTrouble(createWorld(), { climate: 'hot' });
    w = setTrouble(w, { climate: 'normal' });
    expect(words(w)).toEqual([0x04, 0x00]);
    const cleared = tell(w, 0x03, 0);
    expect(cleared.effect).toMatchObject({ kind: 'clear', back: false });
    expect(words(cleared.after)).toEqual([0x00, 0x00]);
    expect(cleared.after.reg.alert).toBe(false);
  });

  it('puts the flag straight back while the trouble lasts', () => {
    const w = setTrouble(createWorld(), { climate: 'hot' });
    const t = tell(w, 0x03, 0);
    expect(t.effect).toMatchObject({ kind: 'clear', back: true });
    expect(t.after.reg.alert).toBe(true);
  });

  it('clears single bits by writing ones', () => {
    let w = ask(createWorld(), 0x0b).after; // bad command
    w = tell(w, 0x01, 0xff).after; // bad data
    expect(w.reg.statusCml).toBe(0xc0);
    w = tell(w, 0x7e, 0x80).after;
    expect(w.reg.statusCml).toBe(0x40);
    expect(w.reg.alert).toBe(true);
    w = tell(w, 0x7e, 0xff).after;
    expect(w.reg.alert).toBe(false);
  });

  it('lets the lowest address answer the bell first', () => {
    let w = setTrouble(createWorld(), { jam: true, climate: 'hot' });
    const bell = (x: World) => simulate(x, { ...base, addr: 0x0c, rw: 1 });
    const first = bell(w);
    expect(wire(first)).toBe('S 19 A B0 N P');
    w = first.after;
    const second = bell(w);
    expect(wire(second)).toBe('S 19 A B4 N P');
    expect(wire(bell(second.after))).toBe('S 19 N P');
    expect(second.after.reg.statusTemperature).toBe(0x40); // answering the bell fixes nothing
  });
});

describe('robustness', () => {
  it('never throws, whatever the levers say', () => {
    const worlds = [createWorld(), setTrouble(createWorld(), { climate: 'hot', overload: true, brownout: true, jam: true })];
    let n = 0;
    for (const w of worlds) {
      for (const addr of [0x58, 0x5a, 0x5b, 0x24, 0x0c, 0x00, 0x7f]) {
        for (let cmd = 0; cmd < 256; cmd++) {
          for (const dir of ['ask', 'tell'] as const) {
            for (const pec of [false, true]) {
              for (const extra of [-1, 0, 1] as const) {
                const t = simulate(w, { ...base, addr, cmd, dir, pec, extra, value: (cmd * 257) & 0xffff });
                expect(t.items.at(-1)?.kind).toBe('stop');
                n++;
              }
            }
          }
        }
      }
    }
    expect(n).toBe(2 * 7 * 256 * 2 * 2 * 3);
  });
});
