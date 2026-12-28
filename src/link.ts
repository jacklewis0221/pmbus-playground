// Share links. The whole message fits in the address bar, in words a teacher can read:
//   #to=5A&ask=8B            ask chip 5A for READ_VOUT
//   #to=5A&tell=21&v=02B3    tell it 0x02B3
//   #mission=catch-the-static

import { missionById } from './content/missions.ts';
import { hex, hexWord } from './engine/bits.ts';
import { shapeOf } from './engine/commands.ts';
import type { Message } from './engine/simulate.ts';
import type { Trouble } from './engine/world.ts';
import type { Opening } from './state.ts';

const TROUBLES = { hot: { climate: 'hot' }, cold: { climate: 'cold' }, load: { overload: true }, low: { brownout: true }, jam: { jam: true } } as const satisfies Record<string, Partial<Trouble>>;

const byte = (text: string | null, max = 0xff): number | null => {
  if (!text || !/^[0-9a-f]{1,4}$/i.test(text)) return null;
  const n = Number.parseInt(text, 16);
  return n <= max ? n : null;
};

export function toHash(msg: Message, trouble: Trouble, predict: boolean): string {
  const q = new URLSearchParams();
  q.set('to', hex(msg.addr));
  if (msg.rw) q.set('rw', '1');
  q.set(msg.dir, hex(msg.cmd));
  if (msg.dir === 'tell' && shapeOf(msg.cmd, 'tell').bytes > 0) q.set('v', shapeOf(msg.cmd, 'tell').bytes > 1 ? hexWord(msg.value) : hex(msg.value & 0xff));
  if (msg.dir === 'ask' && (msg.cmd === 0x1a || msg.cmd === 0x1b)) q.set('v', hex(msg.value & 0xff));
  if (msg.pec) q.set('pec', '1');
  if (msg.extra) q.set('extra', String(msg.extra));
  if (msg.zap) q.set('static', `${msg.zap.byte}.${msg.zap.bit}`);
  const names = [trouble.climate !== 'normal' && trouble.climate, trouble.overload && 'load', trouble.brownout && 'low', trouble.jam && 'jam'].filter(Boolean);
  if (names.length) q.set('trouble', names.join('-'));
  if (predict) q.set('predict', '1');
  return `#${q}`;
}

export function fromHash(hash: string): Partial<Opening> | null {
  const text = hash.replace(/^#/, '');
  if (!text.includes('=')) return null;
  const q = new URLSearchParams(text);

  const mission = q.get('mission');
  if (mission) return missionById(mission) ? { missionId: mission } : null;

  const addr = byte(q.get('to'), 0x7f);
  const ask = byte(q.get('ask'));
  const tell = byte(q.get('tell'));
  if (addr === null || (ask === null && tell === null)) return null;

  const msg: Partial<Message> = { addr, dir: ask !== null ? 'ask' : 'tell', cmd: ask ?? tell ?? 0, rw: q.get('rw') === '1' ? 1 : 0, pec: q.get('pec') === '1' };
  const v = byte(q.get('v'), 0xffff);
  if (v !== null) msg.value = v;
  const extra = q.get('extra');
  if (extra === '1' || extra === '-1') msg.extra = extra === '1' ? 1 : -1;
  const zap = /^(\d{1,2})\.([0-7])$/.exec(q.get('static') ?? '');
  if (zap) msg.zap = { byte: Number(zap[1]), bit: Number(zap[2]) };

  const trouble: Partial<Trouble> = {};
  for (const name of (q.get('trouble') ?? '').split('-')) if (name in TROUBLES) Object.assign(trouble, TROUBLES[name as keyof typeof TROUBLES]);
  return { msg, trouble, predict: q.get('predict') === '1' };
}
