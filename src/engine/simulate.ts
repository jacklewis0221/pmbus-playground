// One bus transaction, byte by byte, following PMBus 1.3.1 and SMBus framing.
// simulate() never changes the world it is given: it returns a copy with the
// consequences applied, so the same call can power a preview or the real thing.

import { crc8 } from './bits.ts';
import { shapeOf, type Shape } from './commands.ts';
import {
  applyWrite,
  blockOf,
  canAnswer,
  judge,
  readRegister,
  supports,
  type Effect,
} from './device.ts';
import { TI, tiLength } from './tps546d24a.ts';
import {
  alerting,
  chipAt,
  cloneWorld,
  raiseCml,
  type ChipId,
  type World,
} from './world.ts';

export const ALERT_ADDRESS = 0x0c;

export interface Zap {
  /** Which byte on the wire gets hit, counting from 0. */
  byte: number;
  /** Which bit flips, 7 down to 0. */
  bit: number;
}

export interface Message {
  /** Seven-bit address. */
  addr: number;
  /** Direction bit of the first byte. A proper PMBus message starts with 0. */
  rw: 0 | 1;
  dir: 'ask' | 'tell';
  cmd: number;
  /** Data to send, or the command code QUERY asks about. */
  value: number;
  pec: boolean;
  /** Send or read one byte fewer or more than the command calls for. */
  extra: -1 | 0 | 1;
  zap: Zap | null;
}

export type Role = 'addrW' | 'addrR' | 'command' | 'count' | 'data' | 'pec' | 'alert';
export type Party = 'host' | 'chip' | 'nobody';
export type Part = 'only' | 'low' | 'high' | 'extra' | 'ask' | number;

export interface EventItem {
  id: number;
  kind: 'start' | 'restart' | 'stop';
}

export interface ByteItem {
  id: number;
  kind: 'byte';
  role: Role;
  driver: Party;
  sent: number;
  wire: number;
  zapBit: number | null;
  ack: boolean;
  /** Who owns the ninth clock. */
  acker: Party;
  part: Part;
  /** The chip had nothing left to say, so the line just floated high. */
  filler: boolean;
}

export type Item = EventItem | ByteItem;

export interface Ghost {
  kind: 'byte' | 'restart';
  role?: Role;
  driver: Party;
  value: number | null;
  part: Part;
}

export type Result =
  | 'ok'
  | 'nobody'
  | 'lost-turn' // the second address reached nobody
  | 'wrong-turn' // the second address reached a different chip, or lost its read bit
  | 'bad-command'
  | 'read-only'
  | 'write-only'
  | 'bad-data'
  | 'bad-pec' // the chip rejected the message
  | 'host-pec' // the host rejected the reply
  | 'no-pec' // the chip does not do PEC
  | 'too-many'
  | 'too-few'
  | 'over-read'
  | 'bad-count'
  | 'read-first'
  | 'alert-found'
  | 'alert-none';

export interface Trip {
  msg: Message;
  items: Item[];
  ghosts: Ghost[];
  result: Result;
  /** The chip that answered, if any. */
  chip: ChipId | null;
  /** Data the host received, without any count or check byte. */
  reply: number[];
  effect: Effect | null;
  /** The check byte the host expects, and the bytes it covers. */
  pec: { covers: number[]; expected: number } | null;
  before: World;
  after: World;
}

interface Planned {
  role: Role;
  value: number | null;
  part: Part;
}

/**
 * How many data bytes the host plans to send or read. The PMBus table settles
 * most commands. Whoever writes the code for a real chip takes the rest, such as
 * the length of a block or of a maker's own command, from its data sheet.
 */
export function shapeFor(w: World, addr: number, cmd: number, dir: Message['dir']): Shape {
  const row = addr === w.ti.address ? TI[cmd] : undefined;
  if (!row || row.kind === 'mask' || row.kind === 'send') return shapeOf(cmd, dir);
  return { kind: row.kind === 'block' ? 'block' : 'fixed', bytes: tiLength(cmd) };
}

/** Bytes the host intends to write after the command. */
function payload(w: World, msg: Message): Planned[] {
  const shape = shapeFor(w, msg.addr, msg.cmd, 'tell');
  const out: Planned[] = [];
  if (shape.kind === 'block') {
    // The levers set the first byte. The others go out as they are, because a block write replaces them all.
    const chip = chipAt(w, msg.addr);
    const now = chip ? blockOf(w, chip, msg.cmd) : [];
    out.push({ role: 'count', value: shape.bytes, part: 'only' });
    for (let i = 0; i < shape.bytes; i++) out.push({ role: 'data', value: i ? (now[i] ?? 0) : msg.value & 0xff, part: shape.bytes === 1 ? 'only' : i });
  } else {
    for (let i = 0; i < shape.bytes; i++) {
      out.push({
        role: 'data',
        value: i < 2 ? (msg.value >> (8 * i)) & 0xff : 0,
        part: shape.bytes === 1 ? 'only' : i === 0 ? 'low' : 'high',
      });
    }
  }
  if (msg.extra < 0) out.pop();
  if (msg.extra > 0) out.push({ role: 'data', value: 0x00, part: 'extra' });
  return out;
}

/** The whole trip as the host pictures it before anything goes wrong. */
export function planTrip(w: World, msg: Message): Ghost[] {
  const host = (role: Role, value: number | null, part: Part = 'only'): Ghost => ({ kind: 'byte', role, driver: 'host', value, part });
  const chip = (role: Role, part: Part): Ghost => ({ kind: 'byte', role, driver: 'chip', value: null, part });

  if (msg.rw === 1) {
    if (msg.addr === ALERT_ADDRESS) return [host('addrR', (msg.addr << 1) | 1), chip('alert', 'only')];
    const n = Math.max(1, Math.min(2, shapeFor(w, msg.addr, msg.cmd, 'ask').bytes));
    return [host('addrR', (msg.addr << 1) | 1), ...Array.from({ length: n }, (_, i) => chip('data', n === 1 ? 'only' : i ? 'high' : 'low'))];
  }

  const out: Ghost[] = [host('addrW', msg.addr << 1), host('command', msg.cmd)];
  if (msg.dir === 'tell') {
    const body = payload(w, msg);
    out.push(...body.map((p) => host(p.role, p.value, p.part)));
    if (msg.pec) out.push(host('pec', crc8([msg.addr << 1, msg.cmd, ...body.map((p) => p.value ?? 0)])));
    return out;
  }

  const shape = shapeFor(w, msg.addr, msg.cmd, 'ask');
  if (shape.kind === 'query') out.push(host('count', 1), host('data', msg.value & 0xff, 'ask'));
  out.push({ kind: 'restart', driver: 'host', value: null, part: 'only' }, host('addrR', (msg.addr << 1) | 1));
  if (shape.kind !== 'fixed') out.push(chip('count', 'only'));
  const n = Math.max(shape.kind === 'fixed' ? 1 : 0, shape.bytes + msg.extra);
  for (let i = 0; i < n; i++) out.push(chip('data', i >= shape.bytes ? 'extra' : shape.bytes === 1 ? 'only' : shape.kind === 'block' ? i : i ? 'high' : 'low'));
  if (msg.pec) out.push(chip('pec', 'only'));
  return out;
}

export function simulate(world: World, msg: Message): Trip {
  const w = cloneWorld(world);
  const items: Item[] = [];
  let nextId = 0;
  let byteIndex = 0;
  let chipId: ChipId | null = null;
  let reply: number[] = [];
  let effect: Effect | null = null;
  let pec: Trip['pec'] = null;

  const event = (kind: EventItem['kind']): void => {
    items.push({ id: nextId++, kind });
  };

  const put = (role: Role, driver: Party, sent: number, part: Part = 'only', filler = false): ByteItem => {
    const zapBit = msg.zap?.byte === byteIndex ? msg.zap.bit : null;
    byteIndex++;
    const item: ByteItem = {
      id: nextId++,
      kind: 'byte',
      role,
      driver,
      sent,
      wire: zapBit === null ? sent : sent ^ (1 << zapBit),
      zapBit,
      ack: false,
      acker: 'nobody',
      part,
      filler,
    };
    items.push(item);
    return item;
  };

  const ack = (item: ByteItem, by: Party): void => {
    item.ack = true;
    item.acker = by;
  };
  const nack = (item: ByteItem, by: Party): void => {
    item.ack = false;
    item.acker = by;
  };

  const finish = (result: Result): Trip => {
    const travelled = items.length - 1; // everything after START
    event('stop');
    const ghosts = ['ok', 'alert-found'].includes(result) ? [] : planTrip(world, msg).slice(travelled);
    return { msg, items, ghosts, result, chip: chipId, reply, effect, pec, before: world, after: w };
  };

  // --- START and the first address byte ------------------------------------
  event('start');
  const first = put(msg.rw ? 'addrR' : 'addrW', 'host', (msg.addr << 1) | msg.rw);
  const reached = first.wire >> 1;
  const wantsRead = (first.wire & 1) === 1;

  if (reached === ALERT_ADDRESS && wantsRead) {
    const [winner] = alerting(w).sort((a, b) => a.address - b.address);
    if (!winner) return finish('alert-none');
    ack(first, 'chip');
    chipId = winner.id;
    const who = put('alert', 'chip', winner.address << 1);
    nack(who, 'host');
    reply = [who.wire];
    winner.alert = false; // seen, so it lets go of the bell
    return finish('alert-found');
  }

  const chip = chipAt(w, reached);
  if (!chip) return finish('nobody');
  chipId = chip.id;
  ack(first, 'chip');

  if (wantsRead) {
    // Part II, 10.9.1: a chip addressed with "read" first answers all ones.
    raiseCml(chip, 1);
    if (msg.rw === 1) {
      const n = Math.max(1, Math.min(2, shapeFor(world, msg.addr, msg.cmd, 'ask').bytes));
      for (let i = 0; i < n; i++) {
        const b = put('data', 'chip', 0xff, n === 1 ? 'only' : i ? 'high' : 'low', true);
        if (i < n - 1) ack(b, 'host');
        else nack(b, 'host');
        reply.push(b.wire);
      }
    } else {
      nack(put('command', 'host', msg.cmd), 'nobody');
    }
    return finish('read-first');
  }

  // --- The command byte ------------------------------------------------------
  const cmd = put('command', 'host', msg.cmd);
  const support = supports(chip, cmd.wire);
  if (!support) {
    raiseCml(chip, 7); // 10.9.2
    nack(cmd, 'chip');
    return finish('bad-command');
  }
  ack(cmd, 'chip');

  // --- Telling: the host writes ---------------------------------------------
  if (msg.dir === 'tell') {
    const body = payload(world, msg);
    const covers = [first.sent, cmd.sent, ...body.map((p) => p.value ?? 0)];
    const check = crc8(covers);
    if (msg.pec) {
      body.push({ role: 'pec', value: check, part: 'only' });
      pec = { covers, expected: check };
    }

    const want = support.writeBytes;
    const received: number[] = [];
    let checked = false;

    for (const p of body) {
      const item = put(p.role, 'host', p.value ?? 0, p.part);
      if (!support.write && !support.fixed) {
        raiseCml(chip, 7);
        nack(item, 'chip');
        return finish('read-only');
      }
      if (received.length < want) {
        received.push(item.wire);
        if (received.length === want && judge(chip, cmd.wire, received) === 'bad-data') {
          raiseCml(chip, 6); // 10.9.3
          nack(item, 'chip');
          return finish('bad-data');
        }
        ack(item, 'chip');
        continue;
      }
      // One more byte than the command needs. A chip that knows PEC can only
      // read it as a check byte.
      if (chip.pec && !checked) {
        if (item.wire !== crc8([first.wire, cmd.wire, ...received])) {
          raiseCml(chip, 5); // 10.8.1
          nack(item, 'chip');
          return finish('bad-pec');
        }
        checked = true;
        ack(item, 'chip');
        continue;
      }
      raiseCml(chip, 6); // 10.8.5
      nack(item, 'chip');
      return finish('too-many');
    }

    if (received.length < want) return finish('too-few'); // 10.8.4: not a fault
    effect = applyWrite(w, chip, cmd.wire, received);
    return finish('ok');
  }

  // --- Asking: turn the bus around and listen --------------------------------
  const shape = shapeFor(world, msg.addr, msg.cmd, 'ask');
  const asked: number[] = [];
  const heard: number[] = [];
  if (shape.kind === 'query') {
    for (const [role, value, part] of [['count', 1, 'only'], ['data', msg.value & 0xff, 'ask']] as const) {
      const item = put(role, 'host', value, part);
      if (support.kind !== 'query') {
        raiseCml(chip, 7);
        nack(item, 'chip');
        return finish('read-only');
      }
      if (role === 'data' && !canAnswer(cmd.wire, item.wire)) {
        raiseCml(chip, 6);
        nack(item, 'chip');
        return finish('bad-data');
      }
      ack(item, 'chip');
      asked.push(item.sent);
      heard.push(item.wire);
    }
  }

  event('restart');
  const again = put('addrR', 'host', (msg.addr << 1) | 1);
  const turned = chipAt(w, again.wire >> 1);
  if (!turned) return finish('lost-turn');
  ack(again, 'chip');

  const straight = turned === chip && (again.wire & 1) === 1;
  let answer: number[] = [];
  if (!straight) {
    // Static changed who was called, or which way the data flows.
    raiseCml(turned, turned === chip ? 7 : 1);
    chipId = turned.id;
  } else if (support.read) {
    answer = readRegister(w, chip, cmd.wire, heard[1] ?? 0);
  }

  const chipCheck = crc8([first.wire, cmd.wire, ...heard, again.wire, ...answer]);
  let overran = false;
  let position = 0;
  const speak = (role: Role, part: Part): ByteItem => {
    const i = position++;
    if (i < answer.length) return put(role, 'chip', answer[i], part);
    if (straight && support.read && chip.pec && i === answer.length) return put(role, 'chip', chipCheck, part);
    overran = true;
    return put(role, straight ? 'chip' : 'nobody', 0xff, part, true); // 10.8.6: all ones
  };

  const seen: number[] = [];
  let total = shape.bytes;
  if (shape.kind !== 'fixed') {
    const count = speak('count', 'only');
    seen.push(count.wire);
    total = count.wire;
    if (total === 0 || total > 32) {
      nack(count, 'host');
      if (straight && overran) raiseCml(chip, 1);
      return finish(straight && support.read ? 'bad-count' : straight ? 'write-only' : 'wrong-turn');
    }
    // The host answers N to the last byte it wants, even when that is the count.
    if (total + msg.extra > 0 || msg.pec) ack(count, 'host');
    else nack(count, 'host');
  }
  total = Math.max(shape.kind === 'fixed' ? 1 : 0, total + msg.extra);

  for (let i = 0; i < total; i++) {
    const natural = shape.kind === 'fixed' ? shape.bytes : seen[0];
    const part: Part = i >= natural ? 'extra' : shape.kind !== 'fixed' ? i : natural === 1 ? 'only' : i ? 'high' : 'low';
    const item = speak('data', part);
    seen.push(item.wire);
    reply.push(item.wire);
    if (i < total - 1 || msg.pec) ack(item, 'host');
    else nack(item, 'host');
  }

  let trusted = true;
  let pecIsFiller = false;
  if (msg.pec) {
    const item = speak('pec', 'only');
    nack(item, 'host');
    pecIsFiller = item.filler;
    const covers = [first.sent, cmd.sent, ...asked, again.sent, ...seen];
    pec = { covers, expected: crc8(covers) };
    trusted = item.wire === pec.expected;
  }

  if (!straight) return finish('wrong-turn');
  if (overran) raiseCml(chip, 1);
  if (!support.read) return finish('write-only');
  if (overran) return finish(pecIsFiller && !chip.pec && msg.extra <= 0 ? 'no-pec' : 'over-read');
  return finish(trusted ? 'ok' : 'host-pec');
}

/** Did static change what actually arrived? */
export const wasZapped = (trip: Trip): boolean =>
  trip.items.some((i) => i.kind === 'byte' && i.zapBit !== null);

export const byteItems = (trip: Trip): ByteItem[] =>
  trip.items.filter((i): i is ByteItem => i.kind === 'byte');

export const sameMessage = (a: Message, b: Message): boolean => JSON.stringify(a) === JSON.stringify(b);
