// C with libi2c, on top of the Linux i2c-dev interface. Linux swaps the bytes and
// adds the check byte. Where libi2c has no call that works on every board, the
// transfer is built by hand.

import { hexWord } from '../../engine/bits.ts';
import { at, blockData, byHand, CLEAN, constants, contents, isQuery, lines, outgoing, remark, SUM, unsized, WRONG, type Job } from './job.ts';

const say = (code: string, comment: string): string[] => remark(code, comment, 43, ['/*', ' */']);

const LINEAR11 = [
  'static double linear11(uint16_t raw)',
  '{',
  '    int exponent = raw >> 11, count = raw & 0x7FF;',
  ...say('    if (exponent > 15) exponent -= 32;', "two's complement"),
  '    if (count > 1023) count -= 2048;',
  ...say('    return ldexp(count, exponent);', 'count x 2^exponent'),
  '}',
  '',
];

const CRC8 = [
  '/* The check byte: polynomial 0x07. Pass the sum so far to carry on from it. */',
  'static uint8_t crc8(uint8_t crc, const uint8_t *bytes, size_t count)',
  '{',
  '    while (count--) {',
  '        crc ^= *bytes++;',
  '        for (int i = 0; i < 8; i++) crc = crc & 0x80 ? (crc << 1) ^ 0x07 : crc << 1;',
  '    }',
  '    return crc;',
  '}',
  '',
];

const SHOW_HEX = ['    for (size_t i = 0; i < sizeof in; i++) printf("%02X ", in[i]);', '    puts("");'];

interface Part {
  body: readonly string[];
  helper?: readonly string[];
  /** The check byte is worked out here, not by Linux. */
  ownSum?: boolean;
  math?: boolean;
}

export function c(j: Job): string {
  const { body, helper = [], ownSum = false, math = false } = partFor(j);
  const uses = (text: string): boolean => body.some((line) => line.includes(text));
  const libi2c = uses('i2c_smbus_');
  const headers = ['fcntl.h', math && 'math.h', 'stdint.h', 'stdio.h', 'sys/ioctl.h', 'unistd.h', uses('i2c_msg') && 'linux/i2c.h', 'linux/i2c-dev.h', libi2c && 'i2c/smbus.h'];

  return lines(
    `/* cc demo.c${libi2c ? ' -li2c' : ''}${math ? ' -lm' : ''} */`,
    headers.filter(Boolean).map((h) => `#include <${h}>`),
    '',
    `enum { ${constants(j).join(', ')} };`,
    '',
    helper,
    'int main(void)',
    '{',
    '    int bus = open("/dev/i2c-1", O_RDWR);',
    '    if (bus < 0 || ioctl(bus, I2C_SLAVE, CHIP) < 0) { perror("bus"); return 1; }',
    j.pec && !ownSum && say('    ioctl(bus, I2C_PEC, 1);', 'check byte on every message'),
    '',
    body,
    '    close(bus);',
    '    return 0;',
    '}',
  );
}

function partFor(j: Job): Part {
  switch (j.kind) {
    case 'alert':
      return { body: ['    int reply = i2c_smbus_read_byte(bus);     /* Alert Response Address */', '    if (reply < 0) { perror("nobody rang"); return 1; }', '    printf("0x%02X rang the bell\\n", reply >> 1);'] };
    case 'listen':
      return { body: ['    /* A plain read() starts with a read, before any command. */', `    uint8_t in[${j.count}];`, '    if (read(bus, in, sizeof in) < 0) { perror("read"); return 1; }', ...SHOW_HEX] };
    case 'tell':
      return j.off ? tellByHand(j) : tell(j);
    case 'ask':
      if (byHand(j)) return askByHand(j);
      return j.shape.kind === 'block' ? askBlock(j) : ask(j);
  }
}

/** Report the error and stop. */
const orStop = (failed: string, j: Job): string[] => [`    if (${failed}) {`, ...say(`        perror("${j.name}");`, 'a NACK ends up here'), '        return 1;', '    }'];

function tell(j: Job): Part {
  const { shape, value } = j;
  const call =
    shape.kind === 'send' ? `i2c_smbus_write_byte(bus, ${j.name})`
    : shape.kind === 'block' ? `i2c_smbus_write_block_data(bus, ${j.name}, ${blockData(j).length}, (uint8_t[]){ ${blockData(j).join(', ')} })`
    : j.volts !== null ? `i2c_smbus_write_word_data(bus, ${j.name}, lround(volts * ${j.perVolt}))`
    : shape.bytes > 1 ? `i2c_smbus_write_word_data(bus, ${j.name}, 0x${hexWord(value)})`
    : `i2c_smbus_write_byte_data(bus, ${j.name}, ${at(value & 0xff)})`;
  return { body: [...(j.volts !== null ? [`    double volts = ${j.volts};`] : []), ...orStop(`${call} < 0`, j)], math: j.volts !== null };
}

function ask(j: Job): Part {
  const { bytes } = j.shape;
  const linear = j.reading === 'linear11';
  const show =
    j.reading === 'volts' ? `    printf("%.3f V\\n", raw / ${j.perVolt}.0);   /* VOUT_MODE ${at(j.mode)} */`
    : j.reading === 'share' ? `    printf("%.1f%% of VOUT_COMMAND\\n", raw * 100.0 / ${j.perVolt});   /* VOUT_MODE ${at(j.mode)} */`
    : linear ? `    printf("%g ${j.unit}\\n", linear11(raw));`
    : `    printf("0x%0${bytes * 2}X\\n", (unsigned)raw);`;
  return {
    body: [`    int32_t raw = i2c_smbus_read_${bytes > 1 ? 'word' : 'byte'}_data(bus, ${j.name});`, ...orStop('raw < 0', j), show],
    helper: linear ? LINEAR11 : [],
    math: linear,
  };
}

const check = (j: Job, size: string, guard = ''): string[] => [
  `    /* ${SUM} */`,
  `    uint8_t lead[] = { CHIP << 1, ${outgoing(j)}, CHIP << 1 | 1 };`,
  ...say(`    if (${guard}crc8(crc8(0, lead, sizeof lead), in, ${size}) != 0) {`, CLEAN),
  `        fputs("${WRONG}\\n", stderr);`,
  '        return 1;',
  '    }',
];

// i2c_smbus_read_block_data() needs a feature many boards lack. Asking for a fixed
// length puts the same bytes on the wire and works everywhere, but Linux leaves
// the check byte out of this call, so it is read and checked here.
function askBlock(j: Job): Part {
  const size = j.count + Number(j.pec);
  // The count comes from the chip, so check it before trusting it with an array.
  const sum = unsized(j) ? check(j, 'in[0] + 2', `in[0] > ${j.count - 1} || `) : check(j, String(size));
  return {
    body: [
      ...say('    uint8_t in[33] = { 0 };', contents(j)),
      ...orStop(`i2c_smbus_read_i2c_block_data(bus, ${j.name}, ${size}, in) < 0`, j),
      ...(j.pec ? sum : []),
      ...(j.reading === 'text' ? ['    printf("%.*s\\n", in[0], (char *)in + 1);'] : ['    for (int i = 1; i <= in[0] && i < 32; i++) printf("%02X ", in[i]);', '    puts("");']),
    ],
    helper: j.pec ? CRC8 : [],
    ownSum: true,
  };
}

function tellByHand(j: Job): Part {
  const data = outgoing(j);
  return {
    body: [
      '    /* Build the message by hand to choose its length. */',
      ...(j.pec
        ? [...say(`    uint8_t covered[] = { CHIP << 1, ${data} };`, 'the sum starts with the address'), `    uint8_t out[] = { ${data}, crc8(0, covered, sizeof covered) };`]
        : [`    uint8_t out[] = { ${data} };`]),
      `    if (write(bus, out, sizeof out) < 0) { perror("${j.name}"); return 1; }`,
    ],
    helper: j.pec ? CRC8 : [],
    ownSum: true,
  };
}

function askByHand(j: Job): Part {
  const query = j.reading === 'query';
  const show = !query ? SHOW_HEX : isQuery(j) ? ['    puts(in[1] & 0x80 ? "supported" : "not supported");'] : ['    printf("mask 0x%02X\\n", in[1]);'];
  const checked = j.pec ? check(j, 'sizeof in') : [];
  return {
    body: [
      query ? '    /* Many boards have no single call for this, so build it by hand. */' : '    /* Build the transfer by hand to choose its length. */',
      `    uint8_t out[] = { ${outgoing(j)} };`,
      ...say(`    uint8_t in[${j.count + Number(j.pec)}];`, contents(j)),
      '    struct i2c_msg part[] = {',
      '        { .addr = CHIP, .flags = 0,        .len = sizeof out, .buf = out },',
      '        { .addr = CHIP, .flags = I2C_M_RD, .len = sizeof in,  .buf = in },',
      '    };',
      '    struct i2c_rdwr_ioctl_data job = { .msgs = part, .nmsgs = 2 };',
      `    if (ioctl(bus, I2C_RDWR, &job) < 0) { perror("${j.name}"); return 1; }`,
      // The wrong length is bound to fail the check, so show the bytes first.
      ...(j.off ? [...show, ...checked] : [...checked, ...show]),
    ],
    helper: j.pec ? CRC8 : [],
    ownSum: true,
  };
}
