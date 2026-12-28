// The message on the levers, written as code you could run against a real part.
// Python uses smbus2. C uses the Linux i2c-dev interface with libi2c.

import { exponentOf, hex, hexWord } from '../engine/bits.ts';
import { FLAGS, infoFor, isReserved, nameOf, shapeOf } from '../engine/commands.ts';
import { byteItems, type Message, type Trip } from '../engine/simulate.ts';

const at = (n: number): string => `0x${hex(n)}`;
const label = (cmd: number): string => (isReserved(cmd) ? 'RESERVED_CODE' : nameOf(cmd));

/** Does this message need hand-built transfers, because a library would never send it? */
const byHand = (m: Message): boolean => m.extra !== 0 || (m.rw === 1 && m.addr !== 0x0c) || (m.dir === 'ask' && shapeOf(m.cmd, 'ask').bytes === 4);

const outgoing = (m: Message): number[] => {
  const { bytes, kind } = shapeOf(m.cmd, 'tell');
  const data = kind === 'block' ? [1, m.value & 0xff] : Array.from({ length: bytes }, (_, i) => (i < 2 ? (m.value >> (8 * i)) & 0xff : 0));
  if (m.extra < 0) data.pop();
  if (m.extra > 0) data.push(0);
  return data;
};

const incoming = (m: Message): number => {
  const { bytes, kind } = shapeOf(m.cmd, 'ask');
  return Math.max(1, (kind === 'fixed' ? bytes : 2) + m.extra);
};

// ---------------------------------------------------------------------------

const PY_LINEAR11 = `def linear11(raw):
    exponent, count = raw >> 11, raw & 0x7FF
    if exponent > 15: exponent -= 32      # five-bit two's complement
    if count > 1023: count -= 2048        # eleven-bit two's complement
    return count * 2 ** exponent
`;

export function python(m: Message, mode: number): string {
  const cmd = label(m.cmd);
  const info = infoFor(m.cmd);
  const head = (names: string) => `from smbus2 import ${names}\n\n`;
  const consts = `CHIP = ${at(m.addr)}\n${cmd} = ${at(m.cmd)}\n`;
  const pec = m.pec ? '    bus.pec = 1                # check byte on every message\n' : '';
  const open = 'with SMBus(1) as bus:\n';

  if (m.addr === 0x0c && m.rw === 1)
    return `${head('SMBus')}${open}    reply = bus.read_byte(0x0C)       # Alert Response Address\n    print(f"0x{reply >> 1:02X} rang the bell")\n`;

  if (m.rw === 1)
    return `${head('SMBus, i2c_msg')}# A PMBus library always writes the command first.\n# To start with a read, build the message by hand.\nanswer = i2c_msg.read(${at(m.addr)}, ${incoming({ ...m, extra: 0 })})\n\n${open}    bus.i2c_rdwr(answer)\n    print([f"{b:02X}" for b in answer])\n`;

  if (byHand(m)) {
    if (m.dir === 'tell')
      return `${head('SMBus, i2c_msg')}# The library keeps the length right.\n# To send the wrong number of bytes, build the message by hand.\norder = i2c_msg.write(${at(m.addr)}, [${[m.cmd, ...outgoing(m)].map(at).join(', ')}])\n\n${open}    bus.i2c_rdwr(order)\n`;
    return `${head('SMBus, i2c_msg')}# The library keeps the length right.\n# To read ${m.extra ? 'the wrong number of bytes' : 'four bytes'}, build the message by hand.\nquestion = i2c_msg.write(${at(m.addr)}, [${at(m.cmd)}])\nanswer = i2c_msg.read(${at(m.addr)}, ${incoming(m)})\n\n${open}    bus.i2c_rdwr(question, answer)    # one repeated START in between\n    print([f"{b:02X}" for b in answer])\n`;
  }

  if (m.dir === 'tell') {
    const { kind, bytes } = shapeOf(m.cmd, 'tell');
    if (kind === 'send') return `${head('SMBus')}${consts}\n${open}${pec}    bus.write_byte(CHIP, ${cmd})      # the command is the whole message\n`;
    if (kind === 'block') return `${head('SMBus')}${consts}\n${open}${pec}    bus.write_block_data(CHIP, ${cmd}, [${at(m.value & 0xff)}])\n`;
    if (info?.format === 'volts')
      return `${head('SMBus')}${consts}COUNTS_PER_VOLT = ${2 ** -exponentOf(mode)}      # from VOUT_MODE ${at(mode)}\n\nvolts = ${Number((m.value * 2 ** exponentOf(mode)).toFixed(4))}\n\n${open}${pec}    bus.write_word_data(CHIP, ${cmd}, round(volts * COUNTS_PER_VOLT))\n`;
    return `${head('SMBus')}${consts}\n${open}${pec}    bus.write_${bytes > 1 ? 'word' : 'byte'}_data(CHIP, ${cmd}, ${bytes > 1 ? `0x${hexWord(m.value)}` : at(m.value & 0xff)})\n`;
  }

  const { kind, bytes } = shapeOf(m.cmd, 'ask');
  if (kind === 'query')
    return `${head('SMBus')}${consts}\n${open}${pec}    reply = bus.block_process_call(CHIP, ${cmd}, [${at(m.value & 0xff)}])\n    print("supported" if reply[0] & 0x80 else "not supported")\n`;
  if (kind === 'block') return `${head('SMBus')}${consts}\n${open}${pec}    letters = bus.read_block_data(CHIP, ${cmd})\n    print(bytes(letters).decode("ascii"))\n`;

  const read = `    raw = bus.read_${bytes > 1 ? 'word' : 'byte'}_data(CHIP, ${cmd})${bytes > 1 ? '   # smbus2 swaps the bytes for you' : ''}\n`;
  if (info?.format === 'volts') return `${head('SMBus')}${consts}COUNTS_PER_VOLT = ${2 ** -exponentOf(mode)}      # from VOUT_MODE ${at(mode)}\n\n${open}${pec}${read}    print(f"{raw / COUNTS_PER_VOLT:.3f} V")\n`;
  if (info?.format === 'linear11') return `${head('SMBus')}${consts}\n${PY_LINEAR11}\n${open}${pec}${read}    print(linear11(raw), "${info.unit}")\n`;
  if (info?.format === 'flags') {
    const flags = FLAGS[m.cmd].filter((f) => f.name !== 'reserved').slice(0, 8);
    const names = flags.map((f) => `${f.bit}: "${f.name}"`);
    return `${head('SMBus')}${consts}FLAGS = {${names.slice(0, 4).join(', ')},\n         ${names.slice(4).join(', ')}}\n\n${open}${pec}${read}    print([name for bit, name in FLAGS.items() if raw & (1 << bit)] or "all clear")\n`;
  }
  return `${head('SMBus')}${consts}\n${open}${pec}${read}    print(f"0x{raw:0${bytes * 2}X}")\n`;
}

// ---------------------------------------------------------------------------

const C_LINEAR11 = `static double linear11(uint16_t raw)
{
    int exponent = raw >> 11, count = raw & 0x7FF;
    if (exponent > 15) exponent -= 32;     /* two's complement */
    if (count > 1023) count -= 2048;
    return ldexp(count, exponent);         /* count x 2^exponent */
}
`;

export function c(m: Message, mode: number): string {
  const cmd = label(m.cmd);
  const info = infoFor(m.cmd);
  const { kind, bytes } = shapeOf(m.cmd, m.dir);
  const alarm = m.addr === 0x0c && m.rw === 1;
  const hand = byHand(m);
  const linear = m.dir === 'ask' && !hand && !alarm && info?.format === 'linear11';
  const combined = hand && m.rw === 0 && m.dir === 'ask';

  let helper = '';
  let body: string;
  if (alarm) {
    body = `    int reply = i2c_smbus_read_byte(bus);     /* Alert Response Address */
    if (reply < 0) { perror("nobody rang"); return 1; }
    printf("0x%02X rang the bell\\n", reply >> 1);
`;
  } else if (m.rw === 1) {
    body = `    /* A plain read() starts with a read, before any command. */
    uint8_t in[${incoming({ ...m, extra: 0 })}];
    if (read(bus, in, sizeof in) < 0) { perror("read"); return 1; }
    for (size_t i = 0; i < sizeof in; i++) printf("%02X ", in[i]);
`;
  } else if (combined) {
    body = `    /* Build the transfer by hand to choose its length. */
    uint8_t cmd = ${cmd}, in[${incoming(m)}];
    struct i2c_msg part[] = {
        { .addr = CHIP, .flags = 0,        .len = 1,         .buf = &cmd },
        { .addr = CHIP, .flags = I2C_M_RD, .len = sizeof in, .buf = in },
    };
    struct i2c_rdwr_ioctl_data job = { .msgs = part, .nmsgs = 2 };
    if (ioctl(bus, I2C_RDWR, &job) < 0) { perror("${cmd}"); return 1; }
    for (size_t i = 0; i < sizeof in; i++) printf("%02X ", in[i]);
`;
  } else if (hand) {
    body = `    /* Build the message by hand to choose its length. */
    uint8_t out[] = { ${[cmd, ...outgoing(m).map(at)].join(', ')} };
    if (write(bus, out, sizeof out) < 0) { perror("${cmd}"); return 1; }
`;
  } else if (m.dir === 'tell') {
    const call =
      kind === 'send'
        ? `i2c_smbus_write_byte(bus, ${cmd})`
        : kind === 'block'
          ? `i2c_smbus_write_block_data(bus, ${cmd}, 1, (uint8_t[]){ ${at(m.value & 0xff)} })`
          : info?.format === 'volts'
            ? `i2c_smbus_write_word_data(bus, ${cmd}, lround(volts * ${2 ** -exponentOf(mode)}))`
            : `i2c_smbus_write_${bytes > 1 ? 'word' : 'byte'}_data(bus, ${cmd}, ${bytes > 1 ? `0x${hexWord(m.value)}` : at(m.value & 0xff)})`;
    body = `${info?.format === 'volts' && kind === 'fixed' ? `    double volts = ${Number((m.value * 2 ** exponentOf(mode)).toFixed(4))};\n` : ''}    if (${call} < 0) {
        perror("${cmd}");                  /* a NACK ends up here */
        return 1;
    }
`;
  } else if (kind === 'block' || kind === 'query') {
    const call = kind === 'query' ? `i2c_smbus_block_process_call(bus, ${cmd}, 1, data)` : `i2c_smbus_read_block_data(bus, ${cmd}, data)`;
    body = `    uint8_t data[32]${kind === 'query' ? ` = { ${at(m.value & 0xff)} }` : ''};
    int count = ${call};
    if (count < 1) { perror("${cmd}"); return 1; }
${kind === 'query' ? '    puts(data[0] & 0x80 ? "supported" : "not supported");\n' : '    printf("%.*s\\n", count, (char *)data);\n'}`;
  } else {
    if (linear) helper = `${C_LINEAR11}\n`;
    const show =
      info?.format === 'volts'
        ? `    printf("%.3f V\\n", raw / ${2 ** -exponentOf(mode)}.0);   /* VOUT_MODE ${at(mode)} */\n`
        : linear
          ? `    printf("%g ${info?.unit}\\n", linear11(raw));\n`
          : `    printf("0x%0${bytes * 2}X\\n", (unsigned)raw);\n`;
    body = `    int32_t raw = i2c_smbus_read_${bytes > 1 ? 'word' : 'byte'}_data(bus, ${cmd});
    if (raw < 0) {
        perror("${cmd}");                  /* a NACK ends up here */
        return 1;
    }
${show}`;
  }

  const math = linear || (m.dir === 'tell' && !hand && !alarm && m.rw === 0 && info?.format === 'volts' && kind === 'fixed');
  const usesSmbus = body.includes('i2c_smbus_');
  const include = ['fcntl.h', ...(math ? ['math.h'] : []), 'stdint.h', 'stdio.h', 'sys/ioctl.h', 'unistd.h', ...(combined ? ['linux/i2c.h'] : []), 'linux/i2c-dev.h', ...(usesSmbus ? ['i2c/smbus.h'] : [])];
  const flags = [usesSmbus && '-li2c', math && '-lm'].filter(Boolean).join(' ');
  const pec = m.pec && usesSmbus ? '    ioctl(bus, I2C_PEC, 1);                /* check byte on every message */\n' : '';

  return `/* cc demo.c${flags ? ` ${flags}` : ''} */
${include.map((h) => `#include <${h}>`).join('\n')}

enum { CHIP = ${at(m.addr)}${body.includes(cmd) ? `, ${cmd} = ${at(m.cmd)}` : ''} };

${helper}int main(void)
{
    int bus = open("/dev/i2c-1", O_RDWR);
    if (bus < 0 || ioctl(bus, I2C_SLAVE, CHIP) < 0) { perror("bus"); return 1; }
${pec}
${body}    close(bus);
    return 0;
}
`;
}

// ---------------------------------------------------------------------------

/** The trip in the shorthand used by data sheets and the posters. */
export function shorthand(trip: Trip): string {
  const line = trip.items.map((i) => (i.kind === 'byte' ? `${hex(i.wire)} ${i.ack ? 'A' : 'N'}` : { start: 'S', restart: 'Sr', stop: 'P' }[i.kind])).join(' ');
  const bits = byteItems(trip)
    .map((b) => `${hex(b.wire)}  ${b.wire.toString(2).padStart(8, '0').replace(/(.{4})/, '$1 ')}  ${b.ack ? 'A' : 'N'}  ${b.driver === 'host' ? 'host' : 'chip'}`)
    .join('\n');
  return `${line}\n\nhex  bits       9th  sent by\n${bits.replaceAll('  A  ', '  A    ').replaceAll('  N  ', '  N    ')}\n\nS START   Sr repeated START   P STOP   A ACK   N NACK\n`;
}
