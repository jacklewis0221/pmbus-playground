// Small, pure helpers for bits, hex, checksums and PMBus number formats.

export const hex = (n: number, digits = 2): string =>
  n.toString(16).toUpperCase().padStart(digits, '0');

export const hexWord = (n: number): string => hex(n & 0xffff, 4);

/** Bits of a number, most significant first. */
export const bitsOf = (n: number, width = 8): number[] =>
  Array.from({ length: width }, (_, i) => (n >> (width - 1 - i)) & 1);

export const flip = (n: number, bit: number): number => n ^ (1 << bit);

export const has = (n: number, bit: number): boolean => ((n >> bit) & 1) === 1;

export const word = (lo: number, hi: number): number => ((hi & 0xff) << 8) | (lo & 0xff);

export const low = (n: number): number => n & 0xff;
export const high = (n: number): number => (n >> 8) & 0xff;

/**
 * CRC-8 as SMBus uses it for the Packet Error Code:
 * polynomial x^8 + x^2 + x + 1 (0x07), start at 0, most significant bit first.
 */
export function crc8(bytes: readonly number[], start = 0): number {
  let crc = start;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
    }
  }
  return crc;
}

/** The running checksum after each byte. */
export function crcSteps(bytes: readonly number[]): number[] {
  const out: number[] = [];
  let crc = 0;
  for (const b of bytes) {
    crc = crc8([b], crc);
    out.push(crc);
  }
  return out;
}

const signed = (n: number, width: number): number =>
  n & (1 << (width - 1)) ? n - (1 << width) : n;

/** Two's complement over a whole word, as SLINEAR16 uses for VOUT_TRIM. */
export const signedWord = (n: number): number => signed(n & 0xffff, 16);

/** LINEAR11: five exponent bits, then eleven mantissa bits, both two's complement. */
export function decodeLinear11(raw: number) {
  const exponent = signed((raw >> 11) & 0x1f, 5);
  const mantissa = signed(raw & 0x7ff, 11);
  return { exponent, mantissa, value: mantissa * 2 ** exponent };
}

export function encodeLinear11(value: number, exponent: number): number {
  const m = Math.max(-1024, Math.min(1023, Math.round(value / 2 ** exponent)));
  return ((exponent & 0x1f) << 11) | (m & 0x7ff);
}

/** VOUT_MODE in ULINEAR16 mode keeps the exponent in its low five bits. */
export const exponentOf = (voutMode: number): number => signed(voutMode & 0x1f, 5);

export const decodeULinear16 = (raw: number, voutMode: number): number =>
  raw * 2 ** exponentOf(voutMode);

export const encodeULinear16 = (volts: number, voutMode: number): number =>
  Math.max(0, Math.min(0xffff, Math.round(volts / 2 ** exponentOf(voutMode))));

/** Three decimals at most, two at least when it is a voltage: 1.25, 0.90, 1.238. */
export function formatVolts(v: number): string {
  if (v >= 1000) return Math.round(v).toString();
  const s = v.toFixed(3);
  return s.endsWith('0') ? s.slice(0, -1) : s;
}

export function formatNumber(v: number): string {
  if (Object.is(v, -0)) return '0';
  const abs = Math.abs(v);
  const places = abs >= 1000 ? 0 : abs >= 100 ? 1 : 3;
  return Number(v.toFixed(places)).toString();
}

export const printable = (b: number): string =>
  b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '\u00b7';
