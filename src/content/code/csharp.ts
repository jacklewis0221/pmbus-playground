// C# with System.Device.I2c, from Microsoft's System.Device.Gpio package. It sends
// plain bytes, so the byte order and the check byte are worked out in the open.

import { at, CLEAN, constants, contents, isQuery, lines, outgoing, remark, sending, SUM, TRIM, unsized, WRONG, type Job } from './job.ts';

const say = (code: string, comment: string): string[] => remark(code, comment, 48);

const LINEAR11 = [
  '',
  'static double Linear11(int raw)',
  '{',
  '    int exponent = raw >> 11, count = raw & 0x7FF;',
  ...say('    if (exponent > 15) exponent -= 32;', "five-bit two's complement"),
  ...say('    if (count > 1023) count -= 2048;', "eleven-bit two's complement"),
  '    return count * Math.Pow(2, exponent);',
  '}',
];

const CRC8 = [
  '',
  ...say('static byte Crc8(ReadOnlySpan<byte> bytes)', 'the check byte: polynomial 0x07'),
  '{',
  '    int crc = 0;',
  '    foreach (byte b in bytes)',
  '    {',
  '        crc ^= b;',
  '        for (int i = 0; i < 8; i++)',
  '            crc = (crc & 0x80) != 0 ? (crc << 1) ^ 0x107 : crc << 1;',
  '    }',
  '    return (byte)crc;',
  '}',
];

const SHOW_HEX = ['foreach (byte b in reply) Console.Write($"{b:X2} ");', 'Console.WriteLine();'];
const NACK = '// A NACK makes this call throw an IOException.';

export function csharp(j: Job): string {
  const body = { tell, ask, listen, alert }[j.kind](j);
  const uses = (text: string): boolean => body.some((line) => line.includes(text));
  const chip = j.kind === 'alert' ? 'ALERT' : 'CHIP';

  return lines(
    '// dotnet run demo.cs',
    '#:package System.Device.Gpio@4.*',
    '',
    'using System.Device.I2c;',
    uses('Encoding.') && 'using System.Text;',
    '',
    say(`const byte ${constants(j, chip).join(', ')};`, j.kind === 'alert' ? 'the Alert Response Address' : ''),
    '',
    `using var device = I2cDevice.Create(new I2cConnectionSettings(busId: 1, ${chip}));`,
    '',
    body,
    uses('Linear11(') && LINEAR11,
    j.pec && CRC8,
    uses(`(${typeName(j)})`) && flagEnum(j),
  );
}

function tell(j: Job): string[] {
  const volts = j.volts !== null;
  const bytes = volts ? `${j.name}, low, high` : outgoing(j);
  return [
    ...(volts
      ? [
          `double volts = ${j.volts};`,
          ...say(`int raw = (int)Math.Round(volts * ${j.perVolt});`, `from VOUT_MODE ${at(j.mode)}`),
          ...say('byte low = (byte)raw, high = (byte)(raw >> 8);', 'the low byte goes first'),
        ]
      : []),
    ...(j.pec ? say(`byte check = Crc8([CHIP << 1, ${bytes}]);`, 'the sum starts with the address') : []),
    ...(volts || j.pec ? [''] : []),
    NACK,
    ...say(`device.Write([${bytes}${j.pec ? ', check' : ''}]);`, volts ? '' : sending(j)),
  ];
}

const alert = (): string[] => [NACK, 'byte reply = device.ReadByte();', 'Console.WriteLine($"0x{reply >> 1:X2} rang the bell");'];

const listen = (j: Job): string[] => ['// No command goes first, so the chip cannot know what you want.', `byte[] reply = new byte[${j.count}];`, 'device.Read(reply);', ...SHOW_HEX];

function ask(j: Job): string[] {
  const check = j.pec
    ? [`// ${SUM}`, `if (Crc8([CHIP << 1, ${outgoing(j)}, CHIP << 1 | 1, .. reply]) != 0)`, ...say(`    throw new IOException("${WRONG}");`, CLEAN)]
    : [];
  const show = read(j);
  return [
    ...say(`byte[] reply = new byte[${j.count + Number(j.pec)}];`, contents(j)),
    NACK,
    `device.WriteRead([${outgoing(j)}], reply);`,
    ...(j.pec && unsized(j) ? say('Array.Resize(ref reply, reply[0] + 2);', TRIM) : []),
    '',
    // The wrong length is bound to fail the check, so show the bytes first.
    ...(!j.pec ? show : j.off ? [...show, '', ...check] : [...check, '', ...show]),
  ];
}

function read(j: Job): string[] {
  const raw = j.shape.bytes > 1 ? say('int raw = reply[1] << 8 | reply[0];', 'the low byte came first') : ['int raw = reply[0];'];
  switch (j.reading) {
    case 'volts':
      return [...raw, ...say(`Console.WriteLine($"{raw / ${j.perVolt}.0:F3} V");`, `from VOUT_MODE ${at(j.mode)}`)];
    case 'share':
      return [...raw, ...say(`Console.WriteLine($"{raw * 100.0 / ${j.perVolt}:F1}% of VOUT_COMMAND");`, `from VOUT_MODE ${at(j.mode)}`)];
    case 'linear11':
      return [...raw, `Console.WriteLine($"{Linear11(raw)} ${j.unit}");`];
    case 'number':
      return [...raw, `Console.WriteLine($"0x{raw:X${j.shape.bytes * 2}}");`];
    case 'query':
      return [isQuery(j) ? 'Console.WriteLine((reply[1] & 0x80) != 0 ? "supported" : "not supported");' : 'Console.WriteLine($"mask 0x{reply[1]:X2}");'];
    case 'flags':
      return [...raw, `Console.WriteLine(raw == 0 ? "all clear" : $"{(${typeName(j)})raw}");`];
    case 'text':
      return ['Console.WriteLine(Encoding.ASCII.GetString(reply, 1, reply[0]));'];
    case 'bytes':
      return j.shape.kind === 'block' && !j.off ? ['foreach (byte b in reply.AsSpan(1, reply[0])) Console.Write($"{b:X2} ");', SHOW_HEX[1]] : SHOW_HEX;
  }
}

/** STATUS_WORD becomes StatusWord. */
const typeName = (j: Job): string => j.name.toLowerCase().replace(/(?:^|_)([a-z])/g, (_, letter: string) => letter.toUpperCase());

/** C# prints the names of set bits by itself, once they are listed. */
function flagEnum(j: Job): string[] {
  const rows = [''];
  for (const f of j.flags) {
    if (f.name === 'reserved') continue;
    const entry = `${f.name.replace(/[^A-Z0-9_]+$/, '').replace(/[^A-Z0-9_]+/g, '_')} = 1 << ${f.bit},`;
    const last = rows.length - 1;
    if (rows[last].length + entry.length > 74) rows.push(entry);
    else rows[last] = `${rows[last]} ${entry}`.trim();
  }
  return ['', '[Flags]', `enum ${typeName(j)}`, '{', ...rows.map((r) => `    ${r}`), '}'];
}
