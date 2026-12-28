// Words for everything that happens on the line: the arrivals board, what Pip
// says, why the rules say so, and what to try next.

import { decodeLinear11, exponentOf, formatNumber, formatVolts, hex, hexWord, printable, word } from './bits.ts';
import { addressNote, infoFor, isReserved, nameOf } from './commands.ts';
import { boardText, decode, pageName, valueText, type Decode } from './decode.ts';
import { supports } from './device.ts';
import {
  byteItems,
  wasZapped,
  type ByteItem,
  type Item,
  type Message,
  type Trip,
} from './simulate.ts';
import { LIMITED, limitWords, pageLink, refusal, tiAsked, tiRetrying, tiTold } from './story-ti.ts';
import { TI, tiPage } from './tps546d24a.ts';
import { at, boardPlace, cap, chipName, inWords, listed, loadName, placeName, plural } from './words.ts';
import {
  activeRail,
  amps,
  chipAt,
  chips,
  heeds,
  isOn,
  limitAmps,
  railVolts,
  type Chip,
  type PowerChip,
  type Trouble,
  type World,
} from './world.ts';

export type Mood = 'happy' | 'proud' | 'thinking' | 'surprised' | 'worried' | 'alarm';
export type Tone = 'good' | 'note' | 'bad';

export interface Suggestion {
  label: string;
  patch?: Partial<Message>;
  trouble?: Partial<Trouble>;
  /** A page to read instead of a lever to flip. */
  href?: string;
}

export interface Story {
  board: { main: string; sub: string };
  tone: Tone;
  mood: Mood;
  /** Before sending: what this message would do. */
  tease: string;
  /** After sending: what happened. */
  say: string;
  rule: string | null;
  suggestions: Suggestion[];
  decode: Decode | null;
}

/** What each limit does, as a statement. */
const LIMITS: Readonly<Record<number, (v: string, zero: boolean) => string>> = {
  0x24: (v) => `It will never aim higher than ${v}, whatever you ask for.`,
  0x25: (v) => `During a high test it aims for ${v}.`,
  0x26: (v) => `During a low test it aims for ${v}.`,
  0x40: (v) => `Above ${v} it shuts down to protect the load.`,
  0x42: (v) => `Above ${v} it raises a warning flag and keeps going.`,
  0x43: (v) => `Below ${v} it raises a warning flag and keeps going.`,
  0x44: (v, zero) => (zero ? 'Zero, so this shutdown can never trip.' : `Below ${v} it shuts down.`),
  0x46: (v) => `Above ${v} it shuts down to protect itself.`,
  0x4a: (v) => `Above ${v} it raises a warning flag and keeps going.`,
  0x4f: (v) => `Above ${v} it shuts down to cool off.`,
  0x51: (v) => `Above ${v} it raises a warning flag and keeps going.`,
  0x52: (v) => `Below ${v} it raises a warning flag and keeps going.`,
  0x58: (v) => `If the supply drops below ${v}, it raises a warning flag.`,
  0x59: (v) => `If the supply drops below ${v}, it shuts down.`,
};

export function tellStory(trip: Trip): Story {
  const { msg, result } = trip;
  const before = trip.before;
  const chip = trip.chip ? before[trip.chip] : null;
  const zapped = wasZapped(trip);
  const readBack: Suggestion = { label: 'Read it back', patch: { dir: 'ask', zap: null, extra: 0 } };
  const seeCml: Suggestion = { label: 'Ask why', patch: { dir: 'ask', rw: 0, cmd: 0x7e, extra: 0, zap: null } };
  const calm: Suggestion = { label: 'Remove static', patch: { zap: null } };

  const story = (s: Partial<Story> & Pick<Story, 'board' | 'say'>): Story => ({
    tone: 'bad',
    mood: 'worried',
    tease: s.say,
    rule: null,
    suggestions: [],
    decode: null,
    ...s,
  });

  switch (result) {
    case 'nobody': {
      const note = addressNote(msg.addr);
      const wire = byteItems(trip)[0].wire;
      return story({
        board: { main: 'NO ANSWER', sub: `NOBODY AT ${at(zapped ? wire >> 1 : msg.addr).toUpperCase().replace('0X', '0x')}` },
        say: zapped
          ? `Static changed the address. ${at(msg.addr)} left, ${at(wire >> 1)} arrived, and nobody lives there.`
          : note
            ? `${at(msg.addr)} is ${note}. Nobody answers, so the ninth beat stays high: NACK.`
            : `Nobody lives at ${at(msg.addr)}, so nobody pulls the line low. A high ninth beat means NACK.`,
        rule: 'SMBus 3.3.1: every device must acknowledge its own address.',
        suggestions: zapped ? [calm] : [{ label: 'Go to 0x5A', patch: { addr: 0x5a } }, { label: 'Go to 0x58', patch: { addr: 0x58 } }],
      });
    }

    case 'alert-none':
      return story({
        board: { main: 'NO ANSWER', sub: 'NOBODY RANG' },
        tone: 'note',
        mood: 'thinking',
        say: 'You asked who rang the bell, and nobody did. Stir up some trouble, then ask again.',
        rule: 'SMBus 3.3.1, Appendix A.2: only a device holding SMBALERT# low answers this address.',
        suggestions: [{ label: 'Heat up the chip', trouble: { climate: 'hot' } }],
      });

    case 'alert-found': {
      const addr = trip.reply[0] >> 1;
      const others = chips(trip.after).filter((c) => c.alert).length;
      return story({
        board: { main: `IT WAS ${at(addr).replace('0x', '')}`, sub: `BYTE ${hex(trip.reply[0])} IS ${at(addr)}` },
        tone: 'good',
        mood: 'surprised',
        say: `${at(addr)} rang. It answered ${hex(trip.reply[0])}, its address moved up one place. ${others ? 'The bell is still ringing, so ask again.' : 'Now ask it what is wrong.'}`,
        rule: 'SMBus 3.3.1, Appendix A.2: if several devices answer, the lowest address wins and lets go of the bell.',
        suggestions: others
          ? [{ label: 'Ask again', patch: {} }]
          : [{ label: 'What is wrong?', patch: { addr, rw: 0, dir: 'ask', cmd: 0x79 } }],
      });
    }

    case 'read-first':
      return story({
        board: { main: 'FF FF', sub: 'NOTHING BUT ONES' },
        mood: 'surprised',
        say: zapped
          ? 'Static flipped the direction bit. The chip heard “read” before any command, so all it can say is ones.'
          : 'You asked before saying what you want. The chip has no question to answer, so it sends only ones.',
        rule: 'PMBus 1.3.1 Part II, 10.9.1: a message to a chip always starts with write. The chip answers FF and flags a communication fault.',
        suggestions: zapped ? [calm, seeCml] : [{ label: 'Set R/W to 0', patch: { rw: 0 } }, seeCml],
      });

    case 'lost-turn':
      return story({
        board: { main: 'NO ANSWER', sub: 'LOST AT THE TURN' },
        say: 'Static changed the second address. Nobody lives there, so the host gave up.',
        rule: 'SMBus 3.3.1: a NACK on the address ends the transfer.',
        suggestions: [calm, { label: 'Turn PEC on', patch: { pec: true } }],
      });

    case 'wrong-turn':
      return story({
        board: { main: 'FF FF', sub: 'WRONG TURN' },
        mood: 'surprised',
        say: 'Static changed the second address, so no answer came. An idle line reads as all ones.',
        rule: 'PMBus 1.3.1 Part II, 10.9.1 and 10.9.2.',
        suggestions: [calm, { label: 'Turn PEC on', patch: { pec: true } }],
      });

    case 'bad-command': {
      const seen = byteItems(trip)[1].wire;
      const name = nameOf(seen);
      return story({
        board: { main: 'REFUSED', sub: `${hex(seen)} NOT SUPPORTED` },
        say: zapped
          ? `Static turned ${hex(msg.cmd)} into ${hex(seen)}. This chip does not know that one, so NACK.`
          : isReserved(seen)
            ? `${hex(seen)} is a reserved code that no chip should accept. This one answers NACK.`
            : `${cap(chipName(chip!))} does not know ${name}. Most codes are optional, so it just says NACK.`,
        rule: 'PMBus 1.3.1 Part II, 10.9.2: refuse an unsupported command, ignore it, and raise STATUS_CML bit 7.',
        suggestions: zapped
          ? [calm, seeCml]
          : [seeCml, chip?.id === 'ti' ? { label: 'Check Table 7-6', href: tiPage(36) } : { label: 'Try QUERY first', patch: { dir: 'ask', cmd: 0x1a, value: seen, rw: 0 } }],
      });
    }

    case 'read-only': {
      const seen = byteItems(trip)[1].wire;
      if (chip?.id === 'ti' && (seen === 0x20 || seen === 0xec))
        return story({
          board: { main: 'REFUSED', sub: 'READ ONLY WHILE ON' },
          say: `${nameOf(seen)} is frozen while the output is on. Switch the output off, then send this again.`,
          rule: `TPS546D24A data sheet, page ${seen === 0x20 ? 65 : 138}. A refused write raises STATUS_CML bit 7.`,
          suggestions: [pageLink(seen), seeCml],
        });
      return story({
        board: { main: 'REFUSED', sub: 'READ ONLY' },
        say: `You can ask for ${nameOf(seen)}, but you cannot set it. The chip refuses the data.`,
        rule: chip?.id === 'ti' ? 'TI’s data sheet says so on the page of each read-only command: refuse it and raise STATUS_CML bit 7.' : 'The spec leaves the exact flag open. This chip raises STATUS_CML bit 7, as TI’s TPS546D24A does.',
        suggestions: [{ label: 'Ask instead', patch: { dir: 'ask' } }, seeCml],
      });
    }

    case 'write-only':
      return story({
        board: { main: 'FF', sub: 'NOTHING TO READ' },
        mood: 'surprised',
        say: `${nameOf(msg.cmd)} is an order, not a question. With nothing to read, the chip sends ones.`,
        rule: 'PMBus 1.3.1 Part II, 10.8.6: reading more bytes than a chip has returns FF and raises STATUS_CML bit 1.',
        suggestions: [{ label: 'Tell instead', patch: { dir: 'tell' } }, seeCml],
      });

    case 'bad-data': {
      const cmd = byteItems(trip)[1].wire;
      const reasons: Record<number, string> = {
        0x00: 'This chip only has outputs 0 and 1, plus FF for both.',
        0x01: 'That mix of bits is not a switch position this chip has.',
        0x10: 'Only 00, 20, 40 and 80 are lock levels.',
        0x20: 'This chip’s voltage ruler is fixed. You can read it, but not change it.',
        0x3b: 'This fan only runs from 0 to 6000 rpm.',
      };
      const page = chip?.id === 'ti' ? refusal(cmd) : null;
      return story({
        board: { main: 'REFUSED', sub: 'BAD DATA' },
        say: `${zapped ? 'Static changed the data. ' : ''}${page?.why ?? reasons[cmd] ?? 'The chip cannot use that value.'} So: NACK.`,
        rule:
          cmd === 0x3b
            ? 'PMBus 1.3.1 Part II, 10.9.4: a chip may refuse a value it cannot reach. It raises STATUS_CML bit 6.'
            : 'PMBus 1.3.1 Part II, 10.9.3: refuse invalid data, ignore the command, and raise STATUS_CML bit 6.',
        suggestions: zapped ? [calm, seeCml] : page ? [page.more, seeCml] : [seeCml],
      });
    }

    case 'bad-pec': {
      const last = byteItems(trip).at(-1)!;
      return story({
        board: { main: 'REFUSED', sub: zapped ? 'PEC CAUGHT IT' : 'CHECK BYTE WRONG' },
        tone: zapped ? 'note' : 'bad',
        mood: zapped ? 'proud' : 'worried',
        say: zapped
          ? 'The check byte does not match, so the chip threw the whole message away. That is PEC doing its job.'
          : `The chip had all its data, so it took ${hex(last.wire)} for a check byte. Wrong sum, so it ignores the lot.`,
        rule: 'PMBus 1.3.1 Part II, 10.8.1: refuse the PEC byte, ignore the message, and raise STATUS_CML bit 5.',
        suggestions: zapped ? [{ label: 'Resend clean', patch: { zap: null } }, { label: 'PEC off', patch: { pec: false } }] : [{ label: 'Fix the length', patch: { extra: 0 } }, seeCml],
      });
    }

    case 'host-pec':
      return story({
        board: { main: 'BAD CHECK', sub: `GOT ${hex(byteItems(trip).at(-1)!.wire)} WANTED ${hex(trip.pec!.expected)}` },
        tone: zapped ? 'note' : 'bad',
        mood: zapped ? 'proud' : 'worried',
        say: zapped
          ? `The check byte is ${hex(byteItems(trip).at(-1)!.wire)} and should be ${hex(trip.pec!.expected)}. The host throws the reading away and can ask again.`
          : 'The host stopped one byte off, so it mistook a data byte for the check byte.',
        rule: 'SMBus 3.3.1, 6.4: the receiver works out the same CRC-8 and compares.',
        suggestions: zapped ? [{ label: 'Resend clean', patch: { zap: null } }, { label: 'PEC off', patch: { pec: false } }] : [{ label: 'Fix the length', patch: { extra: 0 } }],
      });

    case 'no-pec':
      return story({
        board: { main: 'NO PEC HERE', sub: 'GOT FF, NOT A CHECK' },
        say: `${cap(chipName(chip!))} does not do PEC. It ran out of data and sent FF where the check byte should be.`,
        rule: 'PMBus 1.3.1 Part II, 10.8.6: asking for PEC from a chip without it counts as reading too much. Read CAPABILITY bit 7 first.',
        suggestions: [{ label: 'Turn PEC off', patch: { pec: false } }, { label: 'What can it do?', patch: { cmd: 0x19, dir: 'ask', pec: false, extra: 0 } }],
      });

    case 'over-read':
      return story({
        board: { main: `${trip.reply.map((b) => hex(b)).slice(0, 4).join(' ')}`, sub: 'ONE BYTE TOO MANY' },
        say: 'You kept listening after the chip was done. It fills the silence with ones and flags a fault.',
        rule: 'PMBus 1.3.1 Part II, 10.8.6: send FF for every extra byte and raise STATUS_CML bit 1.',
        suggestions: [{ label: 'Fix the length', patch: { extra: 0 } }, seeCml],
      });

    case 'too-many':
      return story({
        board: { main: 'REFUSED', sub: 'ONE BYTE TOO MANY' },
        say:
          msg.pec && chip && !chip.pec
            ? 'This chip does not do PEC, so your check byte is one byte too many. It ignores the message.'
            : 'You kept talking after the chip had it all. It refuses the extra byte and ignores the message.',
        rule: 'PMBus 1.3.1 Part II, 10.8.5: refuse unexpected bytes, ignore the message, and raise STATUS_CML bit 6.',
        suggestions: msg.pec && chip && !chip.pec ? [{ label: 'Turn PEC off', patch: { pec: false } }] : [{ label: 'Fix the length', patch: { extra: 0 } }, seeCml],
      });

    case 'too-few':
      return story({
        board: { main: 'NO CHANGE', sub: 'ONE BYTE SHORT' },
        tone: 'note',
        mood: 'thinking',
        say: 'You stopped too soon. The chip forgets the half message and changes nothing.',
        rule: 'PMBus 1.3.1 Part II, 10.8.4: stopping early is preferred not to count as a fault.',
        suggestions: [{ label: 'Fix the length', patch: { extra: 0 } }],
      });

    case 'bad-count':
      return story({
        board: { main: 'BAD COUNT', sub: `${byteItems(trip).at(-1)!.wire} BYTES?` },
        say: `Static changed the count. The host cannot make sense of ${byteItems(trip).at(-1)!.wire}, so it stops.`,
        rule: 'Many hosts, including Linux, accept block counts from 1 to 32 only.',
        suggestions: [calm],
      });
  }

  // --- It worked ----------------------------------------------------------
  if (msg.dir === 'tell') return toldStory(trip, story, readBack, calm);
  return askedStory(trip, story, calm);
}

const railLimit = (chip: PowerChip, held: 'max' | 'min'): number => activeRail(chip)[held === 'max' ? 'voutMax' : 'voutMin'] * 2 ** exponentOf(chip.mode);

type Make = (s: Partial<Story> & Pick<Story, 'board' | 'say'>) => Story;

function toldStory(trip: Trip, story: Make, readBack: Suggestion, calm: Suggestion): Story {
  const { effect } = trip;
  const chip = trip.before[trip.chip!];
  const after = trip.after[trip.chip!];
  const items = byteItems(trip);
  const cmd = items[1].wire;
  const data = items.filter((i) => i.role === 'data').map((i) => i.wire);
  const place = placeName(chip);
  const d = decode(cmd, data, chip);
  const zapped = wasZapped(trip);
  const zapNote = zapped ? 'Static changed it and nobody noticed. ' : '';
  const willZap = zapped ? 'Static will slip through unnoticed. ' : '';
  const tripped = chip.kind === 'power' && after.kind === 'power'
    ? after.rails.filter((r, i) => r.latchedOff && !chip.rails[i].latchedOff)
    : [];
  const status: Suggestion = { label: 'What is wrong?', patch: { dir: 'ask', cmd: 0x79, zap: null } };

  if (tripped.length) {
    return story({
      board: { main: 'SHUT DOWN', sub: `${tripped[0].name.toUpperCase()} IS OFF` },
      mood: 'alarm',
      tease: `${zapped ? 'Static makes this worse. ' : 'Careful. '}That is past a shutdown limit, so the chip will switch ${tripped[0].name.toLowerCase()} off.`,
      say: `${zapped ? 'Static did that. ' : ''}Past the shutdown limit, so ${tripped[0].name.toLowerCase()} is off. Fix the setting, then send off and on.`,
      rule: 'PMBus 1.3.1 Part II, 10.7: after a fault shutdown, command the output off and then on. Shutting down is this chip’s set response.',
      suggestions: [{ ...status, label: 'What broke?' }, { label: 'See flags', patch: { dir: 'ask', cmd: 0x7a, zap: null } }],
      decode: d,
    });
  }

  if (chip.id === 'ti' && after.id === 'ti' && effect) {
    if (after.rails[0].retrying && !chip.rails[0].retrying) return tiRetrying(story, d);
    // Static has its own story to tell, and the usual words tell it.
    const own = zapped ? null : tiTold(effect, cmd, chip, after, d, story);
    if (own) return own;
  }

  switch (effect?.kind) {
    case 'blocked':
      return story({
        board: { main: 'NO CHANGE', sub: 'SETTINGS LOCKED' },
        tone: 'note',
        mood: 'thinking',
        tease: 'The settings are locked. This chip will ACK every byte and then change nothing.',
        say: 'Every byte got an ACK, yet nothing changed. The settings are locked, and an ACK only means “got it”.',
        rule: chip.id === 'ti' ? 'Page 53 of the data sheet lists what each lock level blocks, but not how a blocked write looks. This playground guesses that it stays quiet.' : 'The spec does not say how a blocked write should look. This chip stays quiet, as the MAX34440 does.',
        suggestions: [readBack, { label: 'Unlock it', patch: { dir: 'tell', cmd: 0x10, value: 0x00 } }],
        decode: d,
      });
    case 'page': {
      const name = pageName(effect.page);
      return story({
        board: { main: name.toUpperCase(), sub: `PAGE ${hex(effect.page)} SELECTED` },
        tone: 'good',
        mood: 'happy',
        tease: effect.page === 0xff ? 'This points every later command at both outputs.' : `This points every later command at output ${effect.page}, the ${name.toLowerCase()} rail.`,
        say: effect.page === 0xff ? 'From now on, every order goes to both outputs. Questions get output 0’s answer.' : `From now on, output ${effect.page} is the one that listens: the ${name.toLowerCase()} rail.`,
        rule: effect.page === 0xff ? 'PMBus 1.3.1 Part II, 11.10: FF applies commands to all outputs. Reads from page 0 are this chip’s choice, as on the LTC3880.' : 'PMBus 1.3.1 Part II, 11.10: PAGE picks which output the next commands reach.',
        suggestions: [{ label: 'How many volts here?', patch: { dir: 'ask', cmd: 0x8b, zap: null } }],
        decode: d,
      });
    }
    case 'switch': {
      const what = place === 'both rails' ? 'both rails' : place;
      if (effect.stuck) {
        return story({
          board: { main: 'STILL OFF', sub: 'SWITCH OFF FIRST' },
          tone: 'note',
          mood: 'thinking',
          say: `${cap(what)} shut itself down, and you never told it to switch off. Send “off” first, then “on”.`,
          rule: 'PMBus 1.3.1 Part II, 10.7: a unit that shut down for a fault restarts only after off, then on.',
          suggestions: [{ label: 'Off first', patch: { value: 0x00 } }],
          decode: d,
        });
      }
      const words = {
        on: { main: 'ON', tease: `This switches ${what} on.`, say: `${cap(what)} is on.${effect.restarted ? ' Going off and on also wipes the old flags.' : ''}` },
        off: { main: 'OFF', tease: `This switches ${what} off at once.`, say: `${cap(what)} is off. Lights out.` },
        gentle: { main: 'OFF', tease: `This ramps ${what} down gently.`, say: `${cap(what)} ramped down gently and is off.` },
        low: { main: 'TEST LOW', tease: `This runs ${what} a little low, to test it.`, say: `${cap(what)} is running a little low, on VOUT_MARGIN_LOW. Engineers do this to test a design.` },
        high: { main: 'TEST HIGH', tease: `This runs ${what} a little high, to test it.`, say: `${cap(what)} is running a little high, on VOUT_MARGIN_HIGH. Engineers do this to test a design.` },
      }[effect.mode];
      const plural_ = what === 'both rails';
      const fix = (s: string) => (plural_ ? s.replace('Both rails is', 'Both rails are') : s);
      return story({
        board: { main: words.main, sub: boardPlace(chip, 0x01) },
        tone: 'good',
        mood: effect.mode === 'off' || effect.mode === 'gentle' ? 'surprised' : 'happy',
        tease: willZap + fix(words.tease),
        say: zapNote + fix(words.say),
        rule: 'PMBus 1.3.1 Part II, 12.1, Table 9: OPERATION.',
        suggestions: [{ label: 'How many volts now?', patch: { dir: 'ask', cmd: 0x8b, zap: null } }],
        decode: d,
      });
    }
    case 'clear':
      if (effect.back) {
        return story({
          board: { main: 'BACK AGAIN', sub: effect.all ? 'TROUBLE IS STILL HERE' : 'SOME FLAGS STILL UP' },
          tone: 'note',
          mood: 'worried',
          say: effect.all
            ? 'The flags went down and popped straight back up. Clearing a flag does not fix what caused it.'
            : 'Some flags are still up, either because you left them or because the trouble is still there.',
          rule: 'PMBus 1.3.1 Part II, 15.1: if the fault is still present, the bit is set again at once.',
          suggestions: [status, { label: 'Calm it down', trouble: { climate: 'normal', overload: false, brownout: false, jam: false } }],
        });
      }
      return story({
        board: { main: 'ALL CLEAR', sub: effect.nothing ? 'NOTHING WAS UP' : 'FLAGS TAKEN DOWN' },
        tone: 'good',
        mood: 'happy',
        tease: effect.nothing ? 'No flags are up, so this has nothing to clear.' : 'This takes the flags down and quiets the bell. Read them first, because it also wipes the evidence.',
        say: effect.nothing ? 'No flags were up, so there was nothing to clear.' : 'Flags down, bell quiet. The evidence is gone too, so always read flags before you clear them.',
        rule: effect.all ? 'PMBus 1.3.1 Part II, 15.1: CLEAR_FAULTS clears every status bit at once.' : 'PMBus 1.3.1 Part II, 10.2.4: writing a 1 to a status bit clears it.',
        suggestions: effect.nothing ? [{ label: 'Heat up the chip', trouble: { climate: 'hot' } }] : [status],
      });
    case 'protect':
      return story({
        board: { main: boardText(d), sub: 'WRITE PROTECT' },
        tone: 'good',
        mood: 'happy',
        tease: effect.level === 0 ? 'This unlocks every setting.' : 'This locks settings against accidents.',
        say:
          effect.level === 0
            ? 'Every setting can be changed again.'
            : effect.level === 0x80
              ? 'Locked. Now try to change the voltage and watch the ninth beats closely.'
              : effect.level === 0x40
                ? 'Mostly locked. You can still switch outputs and turn them on or off.'
                : 'Partly locked. On, off and the output voltage still work. Limits do not.',
        rule: 'PMBus 1.3.1 Part II, 11.1, Table 6.',
        suggestions: effect.level === 0 ? [] : [{ label: 'Try to change the voltage', patch: { cmd: 0x21, value: 0x0266, dir: 'tell' } }],
        decode: d,
      });
    case 'summary':
      return story({
        board: { main: 'NO CHANGE', sub: 'SUMMARY FLAGS' },
        tone: 'note',
        mood: 'thinking',
        say: 'These flags are only a summary. Clear the detail register behind each one, or use CLEAR_FAULTS.',
        rule: 'PMBus 1.3.1 Part II, 10.2.5: only BUSY and UNKNOWN can be cleared here directly.',
        suggestions: [{ label: 'Clear the flags', patch: { dir: 'tell', cmd: 0x03 } }],
      });
  }

  // Numbers: voltages, limits and fan speed.
  if (effect?.kind === 'number' && effect.held && after.kind === 'power') {
    const max = formatVolts(railLimit(after, effect.held));
    const rail = effect.held === 'max' ? 'VOUT_MAX' : 'VOUT_MIN';
    return story({
      board: { main: `${max} V`, sub: 'HELD AT THE LIMIT' },
      tone: 'note',
      mood: 'surprised',
      tease: `${willZap}That is ${effect.held === 'max' ? 'more' : 'less'} than ${rail} allows. The chip will stop at ${max} V and raise a flag.`,
      say: `${zapNote}${cmd === 0x21 ? `You asked for ${valueText(d)}.` : `${nameOf(cmd)} is now ${valueText(d)}.`} ${rail} is a guard rail, so the chip stopped at ${max} V and raised a flag.`,
      rule: `PMBus 1.3.1 Part II, ${effect.held === 'max' ? '13.5' : '13.12'}: hold at ${rail} and raise STATUS_VOUT bit 3.`,
      suggestions: [{ label: 'See the flags', patch: { dir: 'ask', cmd: 0x7a, zap: null } }],
      decode: d,
    });
  }

  const value = valueText(d);
  const info = infoFor(cmd);
  const off = chip.kind === 'power' && !isOn(chip, activeRail(chip));
  if (cmd === 0x21) {
    const counts = d.kind === 'volts' ? d.raw : 0;
    return story({
      board: { main: value.toUpperCase(), sub: `${boardPlace(chip)} SET` },
      tone: zapped ? 'bad' : 'good',
      mood: zapped ? 'surprised' : 'happy',
      tease: zapped ? `${willZap}${cap(place)} will end up at ${value}.` : `This sets ${place} to ${value}. ${off ? 'It is switched off, so nothing will show yet.' : 'Watch the lights when you send it.'}`,
      say: `${zapNote}${cap(place)} is set to ${value}: ${counts} counts.${off ? ' It is switched off, so you will not see it yet.' : ''}`,
      rule: 'PMBus 1.3.1 Part II, 13.2: VOUT_COMMAND.',
      suggestions: zapped ? [calm, { label: 'Turn PEC on', patch: { pec: true } }] : [{ label: 'Measure it', patch: { dir: 'ask', cmd: 0x8b, zap: null } }],
      decode: d,
    });
  }
  if (cmd === 0x3b) {
    return story({
      board: { main: boardText(d), sub: 'FAN TRAY SET' },
      tone: 'good',
      mood: 'happy',
      tease: `${willZap}This sets the fan to ${value}.`,
      say: `${zapNote}The fan is set to ${value}. Watch the windmill.`,
      rule: 'PMBus 1.3.1 Part II, 14.12: FAN_COMMAND_1.',
      suggestions: [{ label: 'Measure the speed', patch: { dir: 'ask', cmd: 0x90 } }],
      decode: d,
    });
  }
  const flagsNow = after.kind === 'power' && chip.kind === 'power' && after.alert && !chip.alert;
  return story({
    board: { main: boardText(d), sub: `${nameOf(cmd).replaceAll('_', ' ')}`.slice(0, 22) },
    tone: 'good',
    mood: flagsNow ? 'surprised' : 'happy',
    tease: `${willZap}${info?.tell ?? 'Set it'}: ${value}.`,
    say: flagsNow
      ? `${zapNote}Set to ${value}, and the chip is already past it. The bell is ringing.`
      : `${zapNote}Set to ${value}. ${limits(chip, cmd, value, d)}`.trim(),
    rule: chip.id === 'ti' && !zapped ? `TPS546D24A data sheet, page ${TI[cmd]?.page}.` : 'PMBus 1.3.1 Part II, sections 13 and 15: limits and thresholds.',
    suggestions: flagsNow ? [status] : [readBack],
    decode: d,
  });
}

/** What a limit does, for whichever chip has it. */
function limits(chip: Chip, cmd: number, value: string, d: Decode): string {
  if (chip.id === 'ti' && LIMITED.has(cmd)) return limitWords(chip, cmd, value);
  return LIMITS[cmd]?.(value, d.kind === 'volts' && d.raw === 0) ?? '';
}

function askedStory(trip: Trip, story: Make, calm: Suggestion): Story {
  const { msg, reply } = trip;
  const w = trip.before;
  const chip = w[trip.chip!];
  const place = placeName(chip);
  const d = decode(msg.cmd, reply, chipAt(w, msg.addr), msg.value & 0xff);
  const v = valueText(d);
  const zapped = wasZapped(trip);

  if (zapped) {
    return story({
      board: { main: boardText(d), sub: 'BUT IS IT TRUE?' },
      mood: 'surprised',
      say: `Static changed a bit, and without PEC nobody noticed. The host believes ${v}.`,
      rule: 'Every byte was acknowledged. An ACK says a byte arrived, not that it arrived unchanged.',
      suggestions: [{ label: 'Turn PEC on', patch: { pec: true } }, calm],
      decode: d,
    });
  }
  if (msg.extra > 0) {
    return story({
      board: { main: reply.map((b) => hex(b)).slice(0, 4).join(' '), sub: 'ONE BONUS BYTE' },
      tone: 'note',
      mood: 'thinking',
      say: `The extra byte, ${hex(reply.at(-1)!)}, is not junk. This chip knows PEC, so when you keep listening it sends its check byte.`,
      rule: 'SMBus 3.3.1, 6.4: PEC is one more byte after the data. The host decides whether to read it.',
      suggestions: [{ label: 'Fix the length', patch: { extra: 0 } }, { label: 'Turn PEC on', patch: { extra: 0, pec: true } }],
      decode: d,
    });
  }
  if (msg.extra < 0) {
    return story({
      board: { main: reply.map((b) => hex(b)).slice(0, 4).join(' ') || 'NOTHING', sub: 'HALF AN ANSWER' },
      tone: 'note',
      mood: 'thinking',
      say: 'You stopped listening one byte early. The chip does not mind, but half an answer can look like a whole one.',
      rule: 'PMBus 1.3.1 Part II, 10.8.4: stopping early is preferred not to count as a fault.',
      suggestions: [{ label: 'Fix the length', patch: { extra: 0 } }],
      decode: d,
    });
  }

  const ok = (say: string, more: Partial<Story> = {}): Story =>
    story({
      board: { main: boardText(d), sub: boardPlace(chip, msg.cmd) },
      tone: 'good',
      mood: 'happy',
      say,
      decode: d,
      ...more,
    });
  const go = (label: string, cmd: number, more: Partial<Message> = {}): Suggestion => ({ label, patch: { dir: 'ask', cmd, ...more } });
  const off = chip.kind === 'power' && !isOn(chip, activeRail(chip));
  const own = chip.id === 'ti' ? tiAsked(chip, msg.cmd, msg.value & 0xff, reply, d, ok) : null;
  if (own) return own;

  switch (msg.cmd) {
    case 0x8b: {
      if (off) return ok(`Zero volts. ${cap(place)} is switched off.`, { mood: 'thinking', suggestions: chip.kind === 'power' && heeds(chip) ? [{ label: 'Switch it on', patch: { dir: 'tell', cmd: 0x01, value: 0x80 } }, go('Ask why', 0x79)] : [go('Ask why', 0x79)] });
      const n = d.kind === 'volts' ? d.raw : 0;
      return ok(`${cap(place === 'both rails' ? 'the processor rail' : place)} is making ${v}. The chip sent ${n} counts, and each count is 1/${2 ** -(d.kind === 'volts' ? d.exponent : 9)} of a volt.`, {
        suggestions: [{ label: 'Change it', patch: { dir: 'tell', cmd: 0x21 } }, go('Which ruler?', 0x20)],
      });
    }
    case 0x8c:
      return ok(off ? 'No current. The output is switched off.' : `${v} is flowing into ${loadName(chip)}.${over(chip, 'ocWarn', d) ? ' That is over the warning line.' : ''}`, {
        mood: over(chip, 'ocWarn', d) ? 'worried' : 'happy',
        suggestions: over(chip, 'ocWarn', d) ? [go('See the flags', 0x7b), go('Did volts sag?', 0x8b)] : supports(chip, 0x96) ? [go('How many watts is that?', 0x96)] : [go('And how many volts?', 0x8b)],
      });
    case 0x8d: {
      const hot = over(chip, 'otWarn', d);
      const cold = d.kind === 'linear11' && d.value < 0;
      return ok(hot ? `${v}. That is over the warning line, so the chip is ringing the bell.` : cold ? `${v}. LINEAR11 can go below zero because it keeps a sign bit.` : `${v}. Warm to the touch, and well inside its limits.`, {
        mood: hot ? 'worried' : cold ? 'surprised' : 'happy',
        suggestions: hot || cold ? [go('See the flags', 0x7d)] : [go('Where is the warning line?', 0x51)],
      });
    }
    case 0x88: {
      const lowSupply = d.kind === 'linear11' && chip.kind === 'power' && d.value < decodeLinear11(chip.vinUvWarn).value;
      return ok(lowSupply ? `Only ${v} is coming in. That is under the warning line.` : `${v} is coming in. The chip turns it into the lower ${chip.id === 'reg' ? 'voltages the town needs' : `voltage ${loadName(chip)} needs`}.`, {
        mood: lowSupply ? 'worried' : 'happy',
        suggestions: lowSupply ? [go('See the flags', 0x7c)] : [go('How many come out?', 0x8b)],
      });
    }
    case 0x96: {
      if (off || chip.kind !== 'power') return ok('No power. The output is switched off.');
      const r = activeRail(chip);
      return ok(`${v}. Watts are volts times amps: ${formatVolts(railVolts(w, chip, r))} × ${formatNumber(amps(w, chip, r))}.`, { suggestions: [go('How much current?', 0x8c)] });
    }
    case 0x90: {
      const still = d.kind === 'linear11' && d.value === 0;
      return ok(still ? 'Zero. The fan is not turning.' : `${v}. The exponent is positive this time, because fan speeds are big numbers.`, {
        mood: still ? 'worried' : 'happy',
        suggestions: still ? [go('See the flags', 0x81)] : [{ label: 'Change the speed', patch: { dir: 'tell', cmd: 0x3b } }],
      });
    }
    case 0x78:
    case 0x79:
    case 0x7a:
    case 0x7b:
    case 0x7c:
    case 0x7d:
    case 0x7e:
    case 0x81:
      return flagStory(d, msg.cmd, ok, go);
    case 0x00:
      return ok(d.kind === 'fields' && d.raw === 0xff ? 'Both outputs are selected.' : `Output ${reply[0]} is selected, so paged commands go to ${place}.`, { suggestions: [{ label: 'Choose the other one', patch: { dir: 'tell', cmd: 0x00, value: reply[0] === 0 ? 1 : 0 } }] });
    case 0x01:
      return ok(`${hex(reply[0])} means ${d.kind === 'fields' ? d.fields[0].meaning : ''}${d.kind === 'fields' && reply[0] & 0x80 ? `, with the voltage from ${d.fields[2].meaning}` : ''}.`, { suggestions: [{ label: 'Work the switch', patch: { dir: 'tell', cmd: 0x01, value: reply[0] & 0x80 ? 0x00 : 0x80 } }] });
    case 0x21:
      return ok(`It was told to make ${v}. That is the plan, not the result, so measure it too.`, { suggestions: [go('What does it really make?', 0x8b)] });
    case 0x99:
      return ok(`${cap(inWords(reply.length))} letters: ${reply.map((b) => (b === 0x20 ? 'a space' : printable(b))).join(', ')}. Every byte can be a letter if both sides agree on ASCII.`, { suggestions: [go('What model are you?', 0x9a)] });
    case 0x9a:
      return ok(`${v}. The first byte was a count, ${reply.length}, so the host knew when to stop.`, { suggestions: [go('What can you do?', 0x19)] });
    case 0x98:
      return ok(`${hex(reply[0])}: one 3 for each half of the rule book. It speaks PMBus 1.3.`);
    case 0x19:
      return ok(reply[0] & 0x80 ? 'It can check messages with PEC, run at up to 400 kHz and ring the alert bell.' : 'It runs at up to 400 kHz and can ring the bell, but it cannot check messages with PEC.', {
        suggestions: reply[0] & 0x80 ? [{ label: 'Turn PEC on', patch: { pec: true } }] : [{ label: 'Try PEC anyway', patch: { pec: true } }],
      });
    case 0x20:
      return ok(`The last five bits are the exponent. Here one count is 1/${2 ** -(d.kind === 'fields' ? exponentOf(d.raw) : 9)} of a volt. Without this ruler, a count is just a number.`, { suggestions: [go('Now read the voltage', 0x8b)] });
    case 0x1a: {
      const asked = msg.value & 0xff;
      const known = (reply[0] & 0x80) !== 0;
      return ok(known ? `Yes, it knows ${nameOf(asked)}${reply[0] & 0x40 ? (reply[0] & 0x20 ? ', for reading and writing' : ', for writing only') : ', for reading only'}.` : `No, it does not know ${isReserved(asked) ? 'that reserved code' : nameOf(asked)}. Asking first saved you a refusal.`, {
        mood: known ? 'happy' : 'thinking',
        suggestions: known ? [{ label: `Try ${nameOf(asked)}`, patch: { cmd: asked, dir: reply[0] & 0x20 ? 'ask' : 'tell' } }] : [],
      });
    }
    case 0x10:
      return ok(reply[0] === 0 ? 'Unlocked. Every setting can be changed.' : `Lock level ${hex(reply[0])}. You can always read, but most writes will do nothing.`);
    case 0x3a:
      return ok('One fan, set in rpm, that ticks twice per turn. The chip counts ticks to work out the speed.');
    case 0x3b:
      return ok(`The fan was told to run at ${v}.`, { suggestions: [go('How fast is it really?', 0x90)] });
  }
  return ok(limits(chip, msg.cmd, v, d) || `${infoFor(msg.cmd)?.ask ?? nameOf(msg.cmd)} ${cap(v)}.`, { suggestions: supports(chip, msg.cmd)?.write ? [{ label: 'Change it', patch: { dir: 'tell' } }] : [] });
}

function over(chip: Chip, key: 'ocWarn' | 'otWarn', d: Decode): boolean {
  if (chip.kind !== 'power' || d.kind !== 'linear11') return false;
  return d.value > (key === 'ocWarn' ? limitAmps(chip, activeRail(chip).ocWarn) : decodeLinear11(chip.otWarn).value);
}

/** One or two words for each summary flag, short enough to list. */
const SUMMARY_WORDS: Readonly<Record<number, string>> = {
  15: 'output voltage',
  14: 'output current',
  13: 'supply',
  11: 'power not good',
  10: 'fan',
  6: 'output off',
  5: 'voltage far too high',
  4: 'current far too high',
  3: 'supply far too low',
  2: 'temperature',
  1: 'communication',
  0: '“none of the above”',
};

function flagStory(
  d: Decode,
  cmd: number,
  ok: (say: string, more?: Partial<Story>) => Story,
  go: (label: string, cmd: number) => Suggestion,
): Story {
  if (d.kind !== 'flags') return ok('That was not enough bytes to read the flags.');
  if (d.set.length === 0) return ok(`${d.width === 16 ? 'Sixteen' : 'Eight'} flags, all down. Nothing to report.`);
  if (cmd === 0x79 || cmd === 0x78) {
    const clue = d.set.find((f) => f.next !== undefined);
    const names = d.set.map((f) => SUMMARY_WORDS[f.bit] ?? f.plain);
    return ok(
      `${cap(inWords(d.set.length))} ${d.set.length === 1 ? 'flag' : 'flags'} up: ${listed(names)}.${clue ? ` Follow the clue to ${nameOf(clue.next!)}.` : ''}`,
      {
        tone: 'note',
        mood: d.set.every((f) => f.live) ? 'thinking' : 'worried',
        suggestions: clue ? [go(`Read ${nameOf(clue.next!)}`, clue.next!)] : [{ label: 'Switch it on', patch: { dir: 'tell', cmd: 0x01, value: 0x80 } }],
      },
    );
  }
  const proof: Record<number, [string, number]> = {
    0x7a: ['Measure it', 0x8b],
    0x7b: ['Measure it', 0x8c],
    0x7c: ['Measure it', 0x88],
    0x7d: ['Measure it', 0x8d],
    0x81: ['Measure it', 0x90],
  };
  const next = proof[cmd];
  const [worst, ...others] = d.set;
  const more = others.length ? ` ${cap(inWords(others.length))} more ${others.length === 1 ? 'flag is' : 'flags are'} up too.` : '';
  return ok(`Bit ${worst.bit}, ${worst.name}: ${worst.full ?? worst.plain}.${more}`, {
    tone: 'note',
    mood: 'worried',
    suggestions: [...(next ? [go(next[0], next[1])] : []), { label: 'Clear the flags', patch: { dir: 'tell', cmd: 0x03 } }],
  });
}

// ---------------------------------------------------------------------------
// One explanation per thing on the wire, for stepping through or clicking.

export interface Note {
  /** Short tag under the wagon. */
  tag: string;
  title: string;
  text: string;
  ninth: { title: string; text: string } | null;
}

export function explain(trip: Trip, item: Item): Note {
  if (item.kind === 'byte') return explainByte(trip, item);
  if (item.kind === 'start')
    return { tag: 'START', title: 'START', text: 'The host pulls SDA low while SCL is high. Every chip on the line stops and listens.', ninth: null };
  if (item.kind === 'restart')
    return { tag: 'restart', title: 'Repeated START', text: 'The host starts again without stopping, so nobody else can grab the line. Now it is ready to listen.', ninth: null };
  return { tag: 'STOP', title: 'STOP', text: 'The host lets SDA rise while SCL is high. The line is free for the next train.', ninth: null };
}

function explainByte(trip: Trip, b: ByteItem): Note {
  const { msg } = trip;
  const wire = hex(b.wire);
  const addr = b.wire >> 1;
  const target = chipAt(trip.before, addr);
  const hit = b.zapBit !== null;
  const zap = hit ? `Static flipped bit ${b.zapBit}: ${hex(b.sent)} left, ${wire} arrived.` : '';
  const chipAck = (yes: string, no: string) => (b.ack ? { title: 'ACK', text: yes } : { title: 'NACK', text: no });
  const hostAck = b.ack
    ? { title: 'ACK from the host', text: 'The host pulls SDA low: got it, keep going.' }
    : { title: 'NACK from the host', text: 'The host leaves SDA high on purpose: that is plenty, thanks.' };

  switch (b.role) {
    case 'addrW':
    case 'addrR': {
      const read = (b.wire & 1) === 1;
      const bell = addr === 0x0c;
      return {
        tag: `0x${hex(addr)} + ${read ? 'R' : 'W'}`,
        title: read ? 'Address, then read' : 'Address, then write',
        text: hit
          ? `${zap} That reads as ${at(addr)}, then ${read ? 'read' : 'write'}.`
          : `${addr.toString(2).padStart(7, '0')} is ${bell ? 'the “who rang?” address' : at(addr)}. The last bit is ${read ? '1 for read, so the chip talks next' : '0 for write, so the host keeps talking'}.`,
        ninth: chipAck(
          bell ? 'Whoever rang the bell pulls SDA low.' : `${target ? cap(target.label) : at(addr)} pulls SDA low: I’m here.`,
          bell ? 'Nobody is ringing, so nobody answers.' : 'No chip has this address, so SDA stays high.',
        ),
      };
    }
    case 'command':
      return {
        tag: isReserved(b.wire) ? 'reserved' : nameOf(b.wire),
        title: 'Command',
        text: `${zap}${hit ? ' ' : ''}${wire} means ${isReserved(b.wire) ? 'nothing yet: the code is reserved' : nameOf(b.wire)}.${hit ? '' : plainly(b.wire, msg.dir)}`,
        ninth: chipAck('The chip knows this one.', b.acker === 'nobody' ? 'The chip thinks it should be talking, so it does not answer.' : 'The chip does not support it, so it leaves SDA high.'),
      };
    case 'count':
      return {
        tag: 'count',
        title: 'Count',
        text: hit ? `${zap} That promises ${plural(b.wire, 'byte')}.` : `${plural(b.wire, 'byte')} will follow. A count tells the listener when to stop.`,
        ninth: b.driver === 'host' ? chipAck('Got it.', 'The chip did not expect this.') : hostAck,
      };
    case 'alert':
      return {
        tag: 'who rang',
        title: 'The caller’s address',
        text: hit ? `${zap} That reads as ${at(addr)}.` : `${wire} is ${at(addr)} moved up one place. The top seven bits name the chip that rang.`,
        ninth: hostAck,
      };
    case 'pec':
      return {
        tag: 'PEC',
        title: 'PEC check byte',
        text: b.filler
          ? 'This chip has no check byte to send, so the line reads as all ones.'
          : hit
            ? `${zap} This time the checksum itself got hit.`
            : 'A checksum of every byte before it. If one bit changes on the way, the sums will not match.',
        ninth: b.driver === 'host' ? chipAck('The chip worked out the same number.', trip.result === 'bad-pec' ? 'The chip’s own sum is different, so it refuses.' : 'This chip did not expect a check byte.') : { title: 'NACK from the host', text: 'Last byte, so the host leaves SDA high: that is plenty, thanks.' },
      };
    case 'data': {
      if (b.filler)
        return { tag: 'all ones', title: 'All ones', text: `${zap}${hit ? ' ' : ''}Nobody is pulling the line low, so every bit reads as 1.`, ninth: hostAck };
      const whole = wordAround(trip, b);
      if (b.part === 'ask')
        return { tag: isReserved(b.wire) ? 'reserved' : nameOf(b.wire), title: 'The code you are asking about', text: `${zap}${hit ? ' ' : ''}${wire} is ${nameOf(b.wire)}.`, ninth: chipAck('Got it.', 'The chip did not expect this.') };
      const ninth = b.driver === 'host' ? chipAck('The chip pulls SDA low: got it.', 'The chip refuses this byte.') : hostAck;
      if (typeof b.part === 'number') {
        const said = blockByte(trip, b, b.part);
        return { ...said, text: hit ? `${zap} ${said.text}` : said.text, ninth };
      }
      // SMBALERT_MASK goes out as a word, but it is really two separate bytes.
      if (msg.cmd === 0x1b && b.driver === 'host' && msg.dir === 'tell' && (b.part === 'low' || b.part === 'high'))
        return b.part === 'low'
          ? { tag: nameOf(b.wire), title: 'Which status register', text: `${zap}${hit ? ' ' : ''}${wire} is ${nameOf(b.wire)}.`, ninth }
          : { tag: 'mask', title: 'The mask', text: `${zap}${hit ? ' ' : ''}${wire} is ${b.wire.toString(2).padStart(8, '0')}. A 1 keeps that flag from ringing the bell.`, ninth };
      const plain = {
        only: `${wire} is ${b.wire.toString(2).padStart(8, '0')} in binary.`,
        low: `The small end goes first.${whole === null ? '' : ` ${wire} is the right-hand half of 0x${hexWord(whole)}.`}`,
        high: `The big end goes second.${whole === null ? '' : ` Put it in front and you get 0x${hexWord(whole)}, which is ${whole}.`}`,
        extra: 'One byte more than the command calls for.',
      }[b.part];
      const text = hit ? `${zap}${whole === null ? '' : ` The number becomes 0x${hexWord(whole)}.`}` : plain;
      const tag = { only: 'data', low: 'low byte', high: 'high byte', extra: 'extra byte' }[b.part];
      return {
        tag,
        title: { only: 'Data', low: 'Low byte', high: 'High byte', extra: 'An extra byte' }[b.part],
        text,
        ninth,
      };
    }
  }
}

/** One byte of a block: a letter, half of a reading, or something only the data sheet explains. */
function blockByte(trip: Trip, b: ByteItem, index: number): Pick<Note, 'tag' | 'title' | 'text'> {
  const wire = hex(b.wire);
  if (infoFor(trip.msg.cmd)?.format === 'text')
    return printable(b.wire) === '·' ? { tag: 'blank', title: `Byte ${index + 1}`, text: `${wire} is not a letter. Nobody has filled this one in.` } : { tag: `“${printable(b.wire)}”`, title: `Letter ${index + 1}`, text: `${wire} is the letter ${printable(b.wire)} in ASCII.` };
  const plain = { tag: `byte ${index + 1}`, title: `Byte ${index + 1}` };
  const all = byteItems(trip).filter((i) => typeof i.part === 'number').map((i) => i.wire);
  const d = decode(trip.msg.cmd, all, chipAt(trip.before, trip.msg.addr));
  if (d.kind !== 'pieces') return { ...plain, text: `${wire} is ${b.wire.toString(2).padStart(8, '0')} in binary. The data sheet says what each bit does.` };
  let from = 0;
  const piece = d.pieces.find((p) => index < (from += p.bytes.length))!;
  const half = piece.cmd === null || piece.bytes.length < 2 ? '' : index === from - 2 ? ', low byte' : ', high byte';
  return { ...plain, text: `${piece.name}${half}. The whole of it is ${piece.bytes.map((x) => hex(x)).join(' ')}: ${piece.text}.` };
}

/** The friendly label as a full sentence, with a space in front. */
function plainly(code: number, dir: 'ask' | 'tell'): string {
  const info = infoFor(code);
  if (dir === 'ask') return info?.ask ? ` ${info.ask}` : '';
  return info?.tell ? ` ${info.tell}.` : '';
}

function wordAround(trip: Trip, b: ByteItem): number | null {
  const all = byteItems(trip).filter((i) => i.role === 'data' && i.driver === b.driver);
  const lo = all.find((i) => i.part === 'low');
  const hi = all.find((i) => i.part === 'high');
  return lo && hi ? word(lo.wire, hi.wire) : null;
}

/** One line for the trip log and for screen readers. */
export function summary(trip: Trip): string {
  const what = trip.msg.rw === 1 && trip.msg.addr === 0x0c ? 'Who rang?' : `${trip.msg.dir === 'ask' ? 'Ask' : 'Tell'} 0x${hex(trip.msg.addr)}: ${nameOf(trip.msg.cmd)}`;
  return what;
}

export const chipKnows = (w: World, addr: number, cmd: number): ReturnType<typeof supports> => {
  const c = chipAt(w, addr);
  return c ? supports(c, cmd) : null;
};
