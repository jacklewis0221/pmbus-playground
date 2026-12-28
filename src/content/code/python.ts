// Python with smbus2. The library picks the transfer and swaps the bytes. Where
// it has no call that works on every board, the message is built by hand.

import { hexWord } from '../../engine/bits.ts';
import { at, blockData, byHand, CLEAN, constants, contents, isQuery, lines, outgoing, remark, SUM, TRIM, unsized, WRONG, type Job } from './job.ts';

const LINEAR11 = [
  'def linear11(raw):',
  '    exponent, count = raw >> 11, raw & 0x7FF',
  "    if exponent > 15: exponent -= 32      # five-bit two's complement",
  "    if count > 1023: count -= 2048        # eleven-bit two's complement",
  '    return count * 2 ** exponent',
  '',
];

const CRC8 = [
  'def crc8(data):                       # the check byte: polynomial 0x07',
  '    crc = 0',
  '    for byte in data:',
  '        crc ^= byte',
  '        for _ in range(8):',
  '            crc = (crc << 1) ^ 0x107 if crc & 0x80 else crc << 1',
  '    return crc',
  '',
];

const OPEN = 'with SMBus(1) as bus:';
// Linux does the sum. The Raspberry Pi 5 driver does not list PEC, so smbus2 refuses there:
// https://github.com/raspberrypi/linux/issues/5769
const PEC = '    bus.pec = 1                # check byte on every message (not on a Pi 5 yet)';

const say = (code: string, comment: string): string[] => remark(code, comment, 38, ['#', '']);
const scale = (j: Job): string => (j.reading === 'share' ? `WHOLE = ${j.perVolt}      # this many counts is 100%, from VOUT_MODE ${at(j.mode)}` : `COUNTS_PER_VOLT = ${j.perVolt}      # from VOUT_MODE ${at(j.mode)}`);
const showHex = (what: string): string => `    print([f"{b:02X}" for b in ${what}])`;

export function python(j: Job): string {
  switch (j.kind) {
    case 'alert':
      return lines('from smbus2 import SMBus', '', OPEN, '    reply = bus.read_byte(0x0C)       # Alert Response Address', '    print(f"0x{reply >> 1:02X} rang the bell")');
    case 'listen':
      return lines(
        'from smbus2 import SMBus, i2c_msg',
        '',
        '# A PMBus library always writes the command first.',
        '# To start with a read, build the message by hand.',
        `answer = i2c_msg.read(${at(j.chip)}, ${j.count})`,
        '',
        OPEN,
        '    bus.i2c_rdwr(answer)',
        showHex('answer'),
      );
    case 'tell':
      return j.off ? tellByHand(j) : tell(j);
    case 'ask':
      if (byHand(j)) return askByHand(j);
      return j.shape.kind === 'block' ? askBlock(j) : ask(j);
  }
}

function tell(j: Job): string {
  const { shape, value } = j;
  const call =
    shape.kind === 'send' ? `bus.write_byte(CHIP, ${j.name})      # the command is the whole message`
    : shape.kind === 'block' ? `bus.write_block_data(CHIP, ${j.name}, [${blockData(j).join(', ')}])`
    : j.volts !== null ? `bus.write_word_data(CHIP, ${j.name}, round(volts * COUNTS_PER_VOLT))`
    : shape.bytes > 1 ? `bus.write_word_data(CHIP, ${j.name}, 0x${hexWord(value)})`
    : `bus.write_byte_data(CHIP, ${j.name}, ${at(value & 0xff)})`;
  return lines('from smbus2 import SMBus', '', constants(j), j.volts !== null && [scale(j), '', `volts = ${j.volts}`], '', OPEN, j.pec && PEC, `    ${call}`);
}

function ask(j: Job): string {
  const wide = j.shape.bytes > 1;
  const show =
    j.reading === 'volts' ? 'print(f"{raw / COUNTS_PER_VOLT:.3f} V")'
    : j.reading === 'share' ? 'print(f"{raw / WHOLE:.1%} of VOUT_COMMAND")'
    : j.reading === 'linear11' ? `print(linear11(raw), "${j.unit}")`
    : j.reading === 'flags' ? 'print([name for bit, name in FLAGS.items() if raw & (1 << bit)] or "all clear")'
    : `print(f"0x{raw:0${j.shape.bytes * 2}X}")`;
  return lines(
    'from smbus2 import SMBus',
    '',
    constants(j),
    (j.reading === 'volts' || j.reading === 'share') && scale(j),
    j.reading === 'flags' && flagTable(j),
    '',
    j.reading === 'linear11' && LINEAR11,
    OPEN,
    j.pec && PEC,
    `    raw = bus.read_${wide ? 'word' : 'byte'}_data(CHIP, ${j.name})${wide ? '   # smbus2 swaps the bytes for you' : ''}`,
    `    ${show}`,
  );
}

/** Four to a line, top bit first. */
function flagTable(j: Job): string[] {
  const all = j.flags.filter((f) => f.name !== 'reserved').map((f) => `${f.bit}: "${f.name}"`);
  const rows = Array.from({ length: Math.ceil(all.length / 4) }, (_, i) => all.slice(i * 4, i * 4 + 4).join(', '));
  return rows.map((row, i) => `${i ? '         ' : 'FLAGS = {'}${row}${i === rows.length - 1 ? '}' : ','}`);
}

const check = (j: Job, reply: string): string[] => [
  `    # ${SUM}`,
  `    if crc8([CHIP << 1, ${outgoing(j)}, CHIP << 1 | 1, *${reply}]) != 0:`,
  `        raise ValueError("${WRONG}")   # ${CLEAN}`,
];

// read_block_data() needs a feature many boards lack. Asking for a fixed length
// puts the same bytes on the wire and works everywhere, but Linux leaves the
// check byte out of this call, so it is read and checked here.
function askBlock(j: Job): string {
  const end = j.pec ? '-1' : unsized(j) ? '1 + reply[0]' : '';
  return lines(
    'from smbus2 import SMBus',
    '',
    constants(j),
    '',
    j.pec && CRC8,
    OPEN,
    say(`    reply = bus.read_i2c_block_data(CHIP, ${j.name}, ${j.count + Number(j.pec)})`, contents(j)),
    j.pec && unsized(j) && say('    reply = reply[:2 + reply[0]]', TRIM),
    j.pec && check(j, 'reply'),
    j.reading === 'text' ? `    print(bytes(reply[1:${end}]).decode("ascii"))` : showHex(`reply[1:${end}]`),
  );
}

function tellByHand(j: Job): string {
  return lines(
    'from smbus2 import SMBus, i2c_msg',
    '',
    constants(j),
    '',
    j.pec && CRC8,
    '# The library keeps the length right.',
    '# To send the wrong number of bytes, build the message by hand.',
    j.pec
      ? [`data = [${outgoing(j)}]`, ...say('check = crc8([CHIP << 1] + data)', 'the sum starts with the address'), 'order = i2c_msg.write(CHIP, data + [check])']
      : `order = i2c_msg.write(CHIP, [${outgoing(j)}])`,
    '',
    OPEN,
    '    bus.i2c_rdwr(order)',
  );
}

function askByHand(j: Job): string {
  const query = j.reading === 'query';
  const show = !query ? showHex('answer') : isQuery(j) ? '    print("supported" if list(answer)[1] & 0x80 else "not supported")' : '    print(f"mask 0x{list(answer)[1]:02X}")';
  const checked = j.pec ? check(j, 'answer') : [];
  return lines(
    'from smbus2 import SMBus, i2c_msg',
    '',
    constants(j),
    '',
    j.pec && CRC8,
    query
      ? '# Many boards have no single call for this, so build the message by hand.'
      : ['# The library keeps the length right.', `# To read ${j.off ? 'the wrong number of' : 'four'} bytes, build the message by hand.`],
    `question = i2c_msg.write(CHIP, [${outgoing(j)}])`,
    say(`answer = i2c_msg.read(CHIP, ${j.count + Number(j.pec)})`, contents(j)),
    '',
    OPEN,
    '    bus.i2c_rdwr(question, answer)    # one repeated START in between',
    // The wrong length is bound to fail the check, so show the bytes first.
    j.off ? [show, ...checked] : [...checked, show],
  );
}
