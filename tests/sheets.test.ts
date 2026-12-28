import { describe, expect, it } from 'vitest';
import printed from '../scripts/print/sheets.json';
import { MADE_UP, sheetData, type MadeUp } from '../scripts/print/sheet-data.ts';
import { decodeLinear11, encodeLinear11, word } from '../src/engine/bits.ts';
import { decode, valueText } from '../src/engine/decode.ts';
import { byteItems, simulate, type Message } from '../src/engine/simulate.ts';
import { createWorld, setTrouble, voutCounts, type World } from '../src/engine/world.ts';

const base: Message = { addr: 0x5a, rw: 0, dir: 'ask', cmd: 0x8b, value: 0, pec: false, extra: 0, zap: null };
const send = (w: World, id: MadeUp, more: Partial<Message>) => simulate(w, { ...base, addr: w[id].address, ...more });
const tell = (w: World, id: MadeUp, cmd: number, value = 0) => send(w, id, { dir: 'tell', cmd, value });
const refused = (t: ReturnType<typeof simulate>): boolean => byteItems(t).some((b) => b.driver === 'host' && !b.ack);
const codes = (id: MadeUp): number[] => printed[id].rows.map((r) => Number.parseInt(r.code, 16));

describe('the printed data sheets', () => {
  it('were made from the chips as they are now', () => {
    // If this fails, the chips have changed since the PDFs were made: npm run print
    expect(printed).toEqual(JSON.parse(JSON.stringify(Object.fromEntries(MADE_UP.map((id) => [id, sheetData(id)])))));
  });

  it.each(MADE_UP)('%s answers with every value on its sheet', (id) => {
    let checked = 0;
    for (const row of printed[id].rows) {
      const cmd = Number.parseInt(row.code, 16);
      row.start.forEach((start, output) => {
        const w = createWorld();
        if (row.start.length > 1) w.reg.page = output;
        if (start === 'none') return;
        const t = send(w, id, { cmd, value: 0x8b });
        expect(t.result, row.name).toBe('ok');
        expect(t.reply, row.name).toHaveLength(row.bytes);
        if (start.endsWith('h')) expect(`${[...t.reply].reverse().map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('')}h`, row.name).toBe(start);
        else if (start.startsWith('“')) expect(`“${String.fromCharCode(...t.reply)}”`).toBe(start);
        else expect(['live', 'depends'], row.name).toContain(start);
        checked++;
      });
    }
    expect(checked).toBe(id === 'reg' ? 45 : printed[id].rows.length - 1);
  });

  it.each(MADE_UP)('%s can be read and written exactly where its sheet says', (id) => {
    for (const row of printed[id].rows) {
      const cmd = Number.parseInt(row.code, 16);
      expect(send(createWorld(), id, { cmd, value: 0x8b }).result === 'ok', row.name).toBe(row.access.includes('R'));
      const now = send(createWorld(), id, { cmd, value: 0x8b }).reply;
      expect(tell(createWorld(), id, cmd, word(now[0] ?? 0, now[1] ?? 0)).result === 'ok', row.name).toBe(row.access.includes('W'));
    }
  });

  it.each(MADE_UP)('%s refuses every other code and raises STATUS_CML bit 7', (id) => {
    const known = codes(id);
    expect(known).toHaveLength({ fan: 14, reg: 37, light: 36 }[id]);
    for (let cmd = 0; cmd < 256; cmd++) {
      if (known.includes(cmd)) continue;
      const t = send(createWorld(), id, { cmd });
      expect(refused(t)).toBe(true);
      expect(t.after[id].statusCml).toBe(0x80);
      expect(t.after[id].alert).toBe(true);
    }
  });

  it.each(MADE_UP)('%s works its example out correctly', (id) => {
    const e = printed[id].example;
    const row = printed[id].rows.find((r) => r.name === e.name)!;
    expect(e.start).toBe(row.start[0]);
    const w = createWorld();
    if (id === 'reg') w.reg.page = 0;
    const cmd = Number.parseInt(row.code, 16);
    const { reply } = send(w, id, { cmd });
    expect(e.wire).toBe(reply.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' '));
    expect(valueText(decode(cmd, reply, w[id]))).toBe(e.value);
    expect(e.count * 2 ** e.exponent).toBeCloseTo(Number.parseFloat(e.value), 1);
  });

  it.each(MADE_UP)('%s locks what its sheet says, and still says ACK', (id) => {
    for (const { level, open } of printed[id].locks) {
      const locked = tell(createWorld(), id, 0x10, Number.parseInt(level, 16)).after;
      expect(tell(locked, id, 0x10, 0x00).after[id].writeProtect).toBe(0);
      for (const row of printed[id].rows.filter((r) => r.access.includes('W') && r.name !== 'WRITE_PROTECT')) {
        const t = tell(locked, id, Number.parseInt(row.code, 16), 0);
        expect(refused(t), row.name).toBe(false);
        expect(t.effect?.kind !== 'blocked', `${level} ${row.name}`).toBe(open.includes('everything') || open.includes(row.name));
      }
    }
  });
});

describe('how the sheets say they behave', () => {
  it('FAN1 takes 0 to 6000 rpm, has no PEC, and reports a stuck fan', () => {
    const w = createWorld();
    for (const [rpm, ok] of [[0, true], [6000, true], [6008, false], [-8, false]] as const) {
      const t = tell(w, 'fan', 0x3b, encodeLinear11(rpm, 3));
      expect(refused(t)).toBe(!ok);
      expect(t.after.fan.statusCml).toBe(ok ? 0 : 0x40);
    }
    expect(refused(send(w, 'fan', { dir: 'tell', cmd: 0x3b, value: 0x1a0d, pec: true }))).toBe(true);
    expect(byteItems(send(w, 'fan', { cmd: 0x3b, pec: true })).at(-1)?.wire).toBe(0xff);
    const jammed = setTrouble(w, { jam: true });
    expect(jammed.fan.statusFans).toBe(0x80);
    expect(jammed.fan.alert).toBe(true);
    expect(setTrouble(jammed, { jam: false }).fan.statusFans).toBe(0x80); // up until cleared
    expect(tell(setTrouble(jammed, { jam: false }), 'fan', 0x03).after.fan).toMatchObject({ statusFans: 0, alert: false });
  });

  it.each(['reg', 'light'] as const)('%s switches, limits, latches and checks as printed', (id) => {
    const w = createWorld();
    const volts = (x: World) => voutCounts(x, x[id], x[id].rails[x[id].page]);
    const read = (cmd: number) => word(...(send(w, id, { cmd }).reply as [number, number]));
    const op = (value: number) => volts(tell(w, id, 0x01, value).after);
    expect([0x80, 0x00, 0x40, 0x98, 0xa8].map(op)).toEqual([read(0x21), 0, 0, read(0x26), read(0x25)]);

    const over = tell(w, id, 0x21, read(0x24) + 1).after;
    expect(word(...(send(over, id, { cmd: 0x21 }).reply as [number, number]))).toBe(read(0x24));
    expect(send(over, id, { cmd: 0x7a }).reply[0] & 0x08).toBe(0x08);

    const tripped = tell(w, id, 0x46, encodeLinear11(1, -2)).after; // more than 1 A is flowing
    expect(volts(tripped)).toBe(0);
    const mended = tell(tripped, id, 0x46, read(0x46)).after;
    expect(volts(tell(mended, id, 0x03).after)).toBe(0);
    expect(volts(tell(mended, id, 0x01, 0x80).after)).toBe(0);
    expect(volts(tell(tell(mended, id, 0x01, 0x00).after, id, 0x01, 0x80).after)).toBe(read(0x21));

    expect(send(w, id, { cmd: 0x8b, pec: true }).result).toBe('ok');
    const spoiled = send(w, id, { dir: 'tell', cmd: 0x21, value: read(0x21), pec: true, zap: { byte: 4, bit: 0 } });
    expect(spoiled.result).toBe('bad-pec');
    expect(refused(spoiled)).toBe(true);
  });

  it('REG2 pages: writes to FF reach both outputs, and reads give output 0', () => {
    const both = tell(createWorld(), 'reg', 0x00, 0xff).after;
    expect(send(both, 'reg', { cmd: 0x21 }).reply).toEqual([0xcd, 0x01]);
    expect(tell(both, 'reg', 0x01, 0x00).after.reg.rails.map((r) => r.operation)).toEqual([0, 0]);
  });

  it('READ_ values land close to what was set', () => {
    const w = createWorld();
    for (const id of ['reg', 'light'] as const) expect(send(w, id, { cmd: 0x8b }).reply).toEqual(send(w, id, { cmd: 0x21 }).reply);
    const [lo, hi] = send(w, 'fan', { cmd: 0x90 }).reply;
    expect(decodeLinear11(word(lo, hi)).value).toBe(4200);
  });
});
