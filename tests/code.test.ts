import { describe, expect, it } from 'vitest';
import { jobOf, LANGUAGES, type Language } from '../src/content/code/index.ts';
import { KNOWN } from '../src/engine/commands.ts';
import { byteItems, simulate, type Message } from '../src/engine/simulate.ts';
import { createWorld, setTrouble } from '../src/engine/world.ts';

const base: Message = { addr: 0x5a, rw: 0, dir: 'ask', cmd: 0x8b, value: 0, pec: false, extra: 0, zap: null };
const write = (id: Language, m: Partial<Message> = {}, mode = 0x17): string =>
  LANGUAGES.find((l) => l.id === id)!.write(jobOf(simulate(createWorld(), { ...base, ...m }), mode));

const EVERY: Message[] = [];
for (const cmd of Array.from({ length: 256 }, (_, i) => i))
  for (const dir of ['ask', 'tell'] as const)
    for (const pec of [false, true])
      for (const extra of [-1, 0, 1] as const) EVERY.push({ ...base, cmd, dir, pec, extra, value: 0x0141 });

describe('the code and the train agree', () => {
  it('on every byte, for every command that gets through', () => {
    let through = 0;
    for (const [addr, mode] of [[0x5a, 0x17], [0x5b, 0x14], [0x58, 0x17], [0x24, 0x97]])
      for (const k of KNOWN)
        for (const m of EVERY.filter((e) => e.cmd === k.code)) {
          const trip = simulate(createWorld(), { ...m, addr });
          const bytes = byteItems(trip);
          if (bytes.some((b) => b.driver === 'host' && !b.ack)) continue; // refused part way
          const job = jobOf(trip, mode);
          const sent = bytes.filter((b) => b.driver === 'host' && b.role !== 'addrW' && b.role !== 'addrR');
          const heard = bytes.filter((b) => b.driver !== 'host');
          const check = Number(job.pec);
          expect(sent.map((b) => b.sent).slice(0, job.out.length), `${addr} ${k.name}`).toEqual(job.out);
          expect([sent.length, heard.length], `${addr} ${k.name}`).toEqual(m.dir === 'ask' ? [job.out.length, job.count + check] : [job.out.length + check, 0]);
          through++;
        }
    expect(through).toBeGreaterThan(700);
  });

  it('when the host reads before it asks, and when it answers the bell', () => {
    for (const cmd of [0x8b, 0x01, 0x99, 0x1a]) {
      const trip = simulate(createWorld(), { ...base, cmd, rw: 1, pec: true });
      expect(jobOf(trip, 0x17)).toMatchObject({ kind: 'listen', count: trip.reply.length, pec: false });
    }
    const hot = createWorld();
    setTrouble(hot, { climate: 'hot', overload: false, brownout: false, jam: false });
    expect(jobOf(simulate(hot, { ...base, addr: 0x0c, rw: 1, pec: true }), 0x17)).toMatchObject({ kind: 'alert', count: 1, pec: false });
  });
});

describe('every language', () => {
  it('writes something sensible for every message', () => {
    for (const { id, write: say } of LANGUAGES)
      for (const m of [...EVERY, ...EVERY.map((e) => ({ ...e, addr: 0x24 })), { ...base, rw: 1 as const }, { ...base, addr: 0x0c, rw: 1 as const }]) {
        const text = say(jobOf(simulate(createWorld(), m), m.addr === 0x24 ? 0x97 : 0x17));
        expect(text, `${id} ${m.cmd}`).not.toMatch(/undefined|NaN|\[object|null/);
        for (const [open, close] of ['()', '[]', '{}']) expect(text.split(open).length, `${id} ${m.cmd} ${open}${close}`).toBe(text.split(close).length);
        expect(text.endsWith('\n') && !text.endsWith('\n\n'), `${id} ${m.cmd}`).toBe(true);
      }
  });

  it('calls the command QUERY asks about by its name', () => {
    for (const { id } of LANGUAGES) expect(write(id, { cmd: 0x1a, value: 0x8b })).toMatch(/QUERY, 1, READ_VOUT/);
    // Asking QUERY about itself must not declare the name twice.
    expect(write('cpp', { cmd: 0x1a, value: 0x1a })).toContain('constexpr Byte CHIP = 0x5A, QUERY = 0x1A;');
  });

  it('reads the real chip’s limits as shares, not volts', () => {
    const limit = { addr: 0x24, cmd: 0x40 };
    for (const { id } of LANGUAGES) {
      expect(write(id, limit, 0x97)).toMatch(/VOUT_COMMAND/);
      expect(write(id, { addr: 0x24 }, 0x97)).not.toMatch(/VOUT_COMMAND/);
    }
  });

  it('leaves static out of the code', () => {
    for (const { id } of LANGUAGES) expect(write(id, { zap: { byte: 1, bit: 3 } })).toBe(write(id));
  });

  it('names every flag, not just the top eight', () => {
    for (const id of ['python', 'cpp', 'csharp'] as const) for (const name of ['VOUT', 'TEMPERATURE', 'CML', 'NONE_OF_THE_ABOVE']) expect(write(id, { cmd: 0x79 })).toContain(name);
  });

  it('keeps a block’s length to itself while the reply is still a secret', () => {
    const trip = simulate(createWorld(), { ...base, cmd: 0x99 });
    expect(jobOf(trip, 0x17)).toMatchObject({ letters: 3, count: 4 });
    expect(jobOf(trip, 0x17, true)).toMatchObject({ letters: null, count: 32 });
  });

  it('cuts such a reply down to its count before checking it', () => {
    const job = jobOf(simulate(createWorld(), { ...base, cmd: 0x99, pec: true }), 0x17, true);
    // The count, 30 letters and the check byte: 32 is the most Linux reads at once.
    expect(job).toMatchObject({ letters: null, count: 31 });
    const cut = { python: 'reply = reply[:2 + reply[0]]', c: 'in[0] > 30 || crc8(crc8(0, lead, sizeof lead), in, in[0] + 2)', cpp: 'reply.resize(2 + reply[0]);', csharp: 'Array.Resize(ref reply, reply[0] + 2);' };
    for (const { id, write: say } of LANGUAGES) {
      expect(say(job)).toContain(cut[id]);
      expect(say(job)).toMatch(/up to 30 letters/);
    }
  });
});

describe('C++', () => {
  it('asks, then swaps the bytes itself', () => {
    const text = write('cpp');
    expect(text).toContain('constexpr Byte CHIP = 0x5A, READ_VOUT = 0x8B;');
    expect(text).toContain('const auto reply = bus.ask(CHIP, READ_VOUT, 2);');
    expect(text).toContain('const int raw = reply[1] << 8 | reply[0];');
    expect(text).toContain('raw / 512.0');
    expect(write('cpp', { addr: 0x5b }, 0x14)).toContain('raw / 4096.0');
  });

  it('sends the low byte first', () => {
    expect(write('cpp', { dir: 'tell', cmd: 0x51, value: 0xf154 })).toContain('bus.tell(CHIP, {OT_WARN_LIMIT, 0x54, 0xF1});');
    expect(write('cpp', { dir: 'tell', cmd: 0x03 })).toContain('bus.tell(CHIP, {CLEAR_FAULTS});');
  });

  it('works out the check byte over the addresses too', () => {
    const text = write('cpp', { pec: true });
    expect(text).toContain('bus.ask(CHIP, READ_VOUT, 3)');
    expect(text).toContain('{CHIP << 1, READ_VOUT, CHIP << 1 | 1}');
    expect(write('cpp', { pec: true, dir: 'tell', cmd: 0x01, value: 0x80 })).toContain('bus.tell(CHIP, {OPERATION, 0x80, crc8(covered)});');
  });
});

describe('C#', () => {
  it('asks, then swaps the bytes itself', () => {
    const text = write('csharp');
    expect(text.split('\n').slice(0, 2)).toEqual(['// dotnet run demo.cs', '#:package System.Device.Gpio@4.*']);
    expect(text).toContain('byte[] reply = new byte[2];');
    expect(text).toContain('device.WriteRead([READ_VOUT], reply);');
    expect(text).toContain('int raw = reply[1] << 8 | reply[0];');
  });

  it('sends the low byte first', () => {
    expect(write('csharp', { dir: 'tell', cmd: 0x51, value: 0xf154 })).toContain('device.Write([OT_WARN_LIMIT, 0x54, 0xF1]);');
    expect(write('csharp', { dir: 'tell', cmd: 0x21, value: 0x0280 })).toContain('double volts = 1.25;');
  });

  it('turns flag names into legal C# names', () => {
    const text = write('csharp', { cmd: 0x79 });
    expect(text).toContain('enum StatusWord');
    expect(text).toContain('IOUT_POUT = 1 << 14');
    expect(text).toContain('PG_STATUS = 1 << 11');
    expect(text).not.toMatch(/[/#] = 1/);
  });
});

describe('Python and C', () => {
  // SMBus block reads are missing on a Raspberry Pi 4, and come back blank there.
  it('read text and QUERY in a way every board can', () => {
    expect(write('python', { cmd: 0x99 })).toContain('bus.read_i2c_block_data(CHIP, MFR_ID, 4)');
    expect(write('c', { cmd: 0x99 })).toContain('i2c_smbus_read_i2c_block_data(bus, MFR_ID, 4, in)');
    for (const m of EVERY) for (const id of ['python', 'c'] as const) expect(write(id, m)).not.toMatch(/read_block_data|block_process_call/);
  });

  it('keep the check byte when the length is wrong on purpose', () => {
    expect(write('python', { extra: 1, pec: true })).toContain('i2c_msg.read(CHIP, 4)');
    expect(write('c', { extra: 1, pec: true })).toContain('uint8_t in[4];');
  });
});
