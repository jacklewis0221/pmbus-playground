// C++20 straight on the Linux bus driver, with no library in between. The class
// owns the open bus and closes it by itself, so main() holds only the message.

import { at, CLEAN, constants, contents, isQuery, lines, outgoing, remark, sending, SUM, TRIM, unsized, WRONG, type Job } from './job.ts';

const say = (code: string, comment: string): string[] => remark(code, comment, 52);

const LINEAR11 = [
  'double linear11(int raw)',
  '{',
  '    int exponent = raw >> 11, count = raw & 0x7FF;',
  ...say('    if (exponent > 15) exponent -= 32;', "five-bit two's complement"),
  ...say('    if (count > 1023) count -= 2048;', "eleven-bit two's complement"),
  ...say('    return std::ldexp(count, exponent);', 'count x 2^exponent'),
  '}',
  '',
];

const CRC8 = [
  '// The check byte: polynomial 0x07. Pass the sum so far to carry on from it.',
  'Byte crc8(std::span<const Byte> bytes, Byte crc = 0)',
  '{',
  '    for (const Byte b : bytes) {',
  '        crc ^= b;',
  '        for (int i = 0; i < 8; ++i) crc = crc & 0x80 ? (crc << 1) ^ 0x07 : crc << 1;',
  '    }',
  '    return crc;',
  '}',
  '',
];

const SEND = ['        if (ioctl(fd, I2C_RDWR, &trip) < 0)', '            throw std::system_error(errno, std::generic_category(), "no ACK");'];

/** Most questions are one command. QUERY sends more, so it passes a list. */
const ask = (list: boolean): string[] => [
  `    // START, the ${list ? 'question' : 'command'}, repeated START, the reply, STOP`,
  `    std::vector<Byte> ask(Byte chip, ${list ? 'std::vector<Byte> question' : 'Byte command'}, std::uint16_t count)`,
  '    {',
  ...(list ? ['        const auto length = static_cast<std::uint16_t>(question.size());'] : []),
  '        std::vector<Byte> reply(count);',
  '        i2c_msg parts[] = {',
  `            {.addr = chip, .flags = 0, ${list ? '.len = length, .buf = question.data()' : '.len = 1, .buf = &command'}},`,
  '            {.addr = chip, .flags = I2C_M_RD, .len = count, .buf = reply.data()},',
  '        };',
  '        i2c_rdwr_ioctl_data trip{.msgs = parts, .nmsgs = 2};',
  ...SEND,
  '        return reply;',
  '    }',
];

const TELL = [
  '    // START, the bytes, STOP',
  '    void tell(Byte chip, std::vector<Byte> bytes)',
  '    {',
  '        const auto length = static_cast<std::uint16_t>(bytes.size());',
  '        i2c_msg part{.addr = chip, .flags = 0, .len = length, .buf = bytes.data()};',
  '        i2c_rdwr_ioctl_data trip{.msgs = &part, .nmsgs = 1};',
  ...SEND,
  '    }',
];

const LISTEN = [
  '    // START, the reply, STOP',
  '    std::vector<Byte> listen(Byte chip, std::uint16_t count)',
  '    {',
  '        std::vector<Byte> reply(count);',
  '        i2c_msg part{.addr = chip, .flags = I2C_M_RD, .len = count, .buf = reply.data()};',
  '        i2c_rdwr_ioctl_data trip{.msgs = &part, .nmsgs = 1};',
  ...SEND,
  '        return reply;',
  '    }',
];

const bus = (method: readonly string[]): string[] => [
  'class Bus {',
  '    int fd;',
  '',
  'public:',
  '    explicit Bus(const char* path) : fd(open(path, O_RDWR))',
  '    {',
  '        if (fd < 0) throw std::system_error(errno, std::generic_category(), path);',
  '    }',
  ...say('    ~Bus() { close(fd); }', 'runs even after an error'),
  ...say('    Bus(const Bus&) = delete;', 'one owner, so no copies'),
  '    Bus& operator=(const Bus&) = delete;',
  '',
  ...method,
  '};',
  '',
];

const SHOW_HEX = ['        for (const Byte b : reply) std::printf("%02X ", b);', '        std::puts("");'];

export function cpp(j: Job): string {
  const body = { tell: sayTell, ask: sayAsk, listen: sayListen, alert: sayAlert }[j.kind](j);
  const uses = (text: string): boolean => body.some((line) => line.includes(text));
  const linear = uses('linear11(');
  const headers = [
    'cerrno', (linear || uses('std::lround')) && 'cmath', 'cstdint', 'cstdio', j.pec && 'span', uses('runtime_error') && 'stdexcept', uses('std::string') && 'string', 'system_error', 'vector',
    'fcntl.h', 'linux/i2c-dev.h', 'linux/i2c.h', 'sys/ioctl.h', 'unistd.h',
  ];

  return lines(
    '// g++ -std=c++20 demo.cpp',
    headers.filter(Boolean).map((h) => `#include <${h}>`),
    '',
    'using Byte = std::uint8_t;',
    j.kind === 'alert' ? say(`constexpr Byte ${constants(j, 'ALERT')};`, 'the Alert Response Address') : `constexpr Byte ${constants(j).join(', ')};`,
    '',
    uses('FLAGS[') && flagTable(j),
    linear && LINEAR11,
    j.pec && CRC8,
    bus(j.kind === 'tell' ? TELL : j.kind === 'ask' ? ask(j.out.length > 1) : LISTEN),
    'int main()',
    '{',
    '    try {',
    '        Bus bus("/dev/i2c-1");',
    body,
    say('    } catch (const std::exception& error) {', 'a NACK ends up here'),
    '        std::fprintf(stderr, "%s\\n", error.what());',
    '        return 1;',
    '    }',
    '}',
  );
}

function sayTell(j: Job): string[] {
  const volts = j.volts !== null;
  const bytes = volts ? `${j.name}, low, high` : outgoing(j);
  const split = volts
    ? [
        `        const double volts = ${j.volts};`,
        ...say(`        const long raw = std::lround(volts * ${j.perVolt});`, `from VOUT_MODE ${at(j.mode)}`),
        ...say('        const Byte low = raw & 0xFF, high = raw >> 8;', 'the low byte goes first'),
      ]
    : [];
  if (!j.pec) return [...split, ...say(`        bus.tell(CHIP, {${bytes}});`, volts ? '' : sending(j))];
  return [
    ...split,
    ...say(`        const Byte covered[] = {CHIP << 1, ${bytes}};`, 'the sum starts with the address'),
    ...say(`        bus.tell(CHIP, {${bytes}, crc8(covered)});`, volts ? '' : sending(j)),
  ];
}

const sayAlert = (): string[] => ['        const auto reply = bus.listen(ALERT, 1);', '        std::printf("0x%02X rang the bell\\n", reply[0] >> 1);'];

const sayListen = (j: Job): string[] => ['        // No command goes first, so the chip cannot know what you want.', `        const auto reply = bus.listen(CHIP, ${j.count});`, ...SHOW_HEX];

function sayAsk(j: Job): string[] {
  const question = j.out.length > 1 ? `{${outgoing(j)}}` : j.name;
  const check = j.pec
    ? [
        `        // ${SUM}`,
        `        const Byte lead[] = {CHIP << 1, ${outgoing(j)}, CHIP << 1 | 1};`,
        ...say('        if (crc8(reply, crc8(lead)) != 0)', CLEAN),
        `            throw std::runtime_error("${WRONG}");`,
      ]
    : [];
  const show = read(j);
  const trim = unsized(j) ? say(`        reply.resize(${j.pec ? 2 : 1} + reply[0]);`, TRIM) : [];
  return [
    ...say(`        ${unsized(j) ? '' : 'const '}auto reply = bus.ask(CHIP, ${question}, ${j.count + Number(j.pec)});`, contents(j)),
    ...trim,
    // The wrong length is bound to fail the check, so show the bytes first.
    ...(j.off ? [...show, ...check] : [...check, ...show]),
  ];
}

function read(j: Job): string[] {
  const raw = j.shape.bytes > 1 ? say('        const int raw = reply[1] << 8 | reply[0];', 'the low byte came first') : ['        const int raw = reply[0];'];
  switch (j.reading) {
    case 'volts':
      return [...raw, ...say(`        std::printf("%.3f V\\n", raw / ${j.perVolt}.0);`, `from VOUT_MODE ${at(j.mode)}`)];
    case 'share':
      return [...raw, ...say(`        std::printf("%.1f%% of VOUT_COMMAND\\n", raw * 100.0 / ${j.perVolt});`, `from VOUT_MODE ${at(j.mode)}`)];
    case 'linear11':
      return [...raw, `        std::printf("%g ${j.unit}\\n", linear11(raw));`];
    case 'number':
      return [...raw, `        std::printf("0x%0${j.shape.bytes * 2}X\\n", raw);`];
    case 'query':
      return [isQuery(j) ? '        std::puts(reply[1] & 0x80 ? "supported" : "not supported");' : '        std::printf("mask 0x%02X\\n", reply[1]);'];
    case 'flags':
      return [
        ...raw,
        `        for (int bit = ${j.shape.bytes * 8 - 1}; bit >= 0; --bit)`,
        '            if (raw >> bit & 1) std::puts(FLAGS[bit]);',
        '        if (raw == 0) std::puts("all clear");',
      ];
    case 'text':
      return [`        const std::string text(reply.begin() + 1, reply.end()${j.pec ? ' - 1' : ''});`, '        std::puts(text.c_str());'];
    case 'bytes':
      return j.shape.kind === 'block' && !j.off ? ['        for (int i = 1; i <= reply[0]; ++i) std::printf("%02X ", reply[i]);', SHOW_HEX[1]] : SHOW_HEX;
  }
}

/** Four to a line, bit 0 first, so a bit number is also an index. */
function flagTable(j: Job): string[] {
  const names = [...j.flags].sort((a, b) => a.bit - b.bit).map((f) => `"${f.name}"`);
  const rows = Array.from({ length: Math.ceil(names.length / 4) }, (_, i) => `    ${names.slice(i * 4, i * 4 + 4).join(', ')},`);
  return [...say('constexpr const char* FLAGS[] = {', 'bit 0 first'), ...rows, '};', ''];
}
