// What Pip says about the parts of the TPS546D24A that no made-up chip has. The
// playground does not explain every register. It sends you to the page that does.

import { exponentOf, formatVolts, hex, hexWord, word } from './bits.ts';
import { FLAGS, nameOf } from './commands.ts';
import { percent, valueText, type Decode } from './decode.ts';
import { supports, type Effect } from './device.ts';
import type { Suggestion, Story } from './story.ts';
import { SHARES, TI, tiPage, type Share } from './tps546d24a.ts';
import { cap, inWords, listed, plural } from './words.ts';
import { commanded, heeds, isCapped, isOn, limitAmps, response, ocResponse, type PowerChip } from './world.ts';

export const pageLink = (cmd: number, label = `See page ${TI[cmd].page}`): Suggestion => ({ label, href: tiPage(TI[cmd].page) });
const sheet = (page: number): string => `TPS546D24A data sheet, page ${page}.`;

const ask = (label: string, cmd: number): Suggestion => ({ label, patch: { dir: 'ask', cmd, zap: null } });

/** What a trip past each limit leads to, now that the response can be chosen. */
export function consequence(chip: PowerChip, cmd: number): string {
  const raw = { 0x40: chip.ovResponse, 0x44: chip.uvResponse, 0x46: chip.ocResponse, 0x4f: chip.otResponse, 0x55: chip.vinOvResponse }[cmd] ?? 0x80;
  const does = cmd === 0x46 ? ocResponse(raw) : response(raw);
  return { 'carry on': 'it flags a fault and keeps going', 'stay off': 'it shuts down and stays off', 'keep trying': 'it shuts down, then keeps trying to start again' }[does];
}

/** Why a value was refused, in the words of its data sheet page. */
export function refusal(cmd: number): { why: string; more: Suggestion } {
  const more = pageLink(cmd);
  const share: Share | undefined = SHARES[cmd];
  if (share) return { why: `The hardware can only do ${percent(share[0])} to ${percent(share[1])} of VOUT_COMMAND here.`, more };
  const why: Record<number, string> = {
    0x01: 'That mix of bits is not a switch position this chip has.',
    0x02: 'The top three bits have to stay at 000.',
    0x04: 'This chip works alone, so it has phase 00 and FF for all, and nothing else.',
    0x10: 'Only 00, 20, 40 and 80 are lock levels.',
    0x19: 'CAPABILITY can only be read, and TI counts writing to it as bad data.',
    0x1b: 'It only knows the detailed status registers, 7A to 80.',
    0x20: 'It takes ULINEAR16 with an exponent from −12 to −4, and nothing else.',
  };
  return { why: why[cmd] ?? `${nameOf(cmd)} does not take that value. Page ${TI[cmd].page} has the limits.`, more: cmd in why ? more : pageLink(cmd, `Open page ${TI[cmd].page}`) };
}

type Make = (s: Partial<Story> & Pick<Story, 'board' | 'say'>) => Story;

/** After a write that only this chip takes. Null when the usual words will do. */
export function tiTold(effect: Effect, cmd: number, before: PowerChip, after: PowerChip, d: Decode, story: Make): Story | null {
  const readBack: Suggestion = ask('Read it back', cmd);
  const measure = ask('Measure it', 0x8b);
  const rule = cmd in TI ? sheet(TI[cmd].page) : null;
  const good = { tone: 'good', mood: 'happy', decode: d, rule } as const;
  const note = { tone: 'note', mood: 'thinking', decode: d, rule } as const;

  switch (effect.kind) {
    case 'switch':
      if (effect.heard) return null;
      return story({
        ...note,
        board: { main: 'NO EFFECT', sub: 'NOBODY IS LISTENING' },
        tease: 'This chip will ACK that and do nothing with it. Something else decides when it switches on.',
        say: 'ACK, and nothing happened. This chip does not listen to OPERATION for on and off yet. The data sheet says which register decides.',
        rule: `Bit 7 of OPERATION only counts when another register says so. ${sheet(48)}`,
        suggestions: [pageLink(0x01, 'Open page 48'), measure],
      });
    case 'config': {
      const went = effect.was && !effect.now;
      const came = !effect.was && effect.now;
      const now = !(after.config & 0x10) ? 'It now runs whenever it has power.' : heeds(after) ? (after.config & 0x04 ? 'Now OPERATION and the enable pin both have to say on.' : 'Now only OPERATION counts.') : 'Now only the enable pin counts.';
      return story({
        ...good,
        board: { main: went ? 'OFF' : came ? 'ON' : 'SET', sub: 'ON_OFF_CONFIG' },
        mood: went ? 'surprised' : 'happy',
        tease: `This chooses what may switch the output on.${went ? ' Careful: OPERATION still says off.' : ''}`,
        say: `${now}${went ? ' OPERATION still says off, so the output just went dark.' : came ? ' The output came back on.' : ''}`,
        suggestions: went ? [{ label: 'Switch it on', patch: { dir: 'tell', cmd: 0x01, value: 0x80 } }, readBack] : [readBack, pageLink(cmd)],
      });
    }
    case 'scale': {
      const reach = `${formatVolts(after.reach ?? 0)} V`;
      return effect.took
        ? story({ ...good, board: { main: `UP TO ${reach}`, sub: 'VOUT_SCALE_LOOP' }, tease: `This changes the divider inside the chip. It could then make up to ${reach}.`, say: `Set, and the output is off, so the divider inside moved too. The chip can now make up to ${reach}.`, suggestions: [readBack, pageLink(cmd)] })
        : story({
            ...note,
            board: { main: 'STORED', sub: 'BUT NOTHING MOVED' },
            tease: 'The chip will store this, but the hardware only follows while the output is off.',
            say: 'Stored, but the hardware did not follow. It only does while the output is off, so switch off first and send this again.',
            suggestions: [pageLink(cmd), measure],
          });
    }
    case 'mode':
      return story({ ...good, board: { main: `÷ ${2 ** -exponentOf(after.mode)}`, sub: 'NEW RULER' }, tease: 'This changes the ruler. The chip then rewrites all its voltage registers to match.', say: 'New ruler. The chip rewrote every voltage register to match, so the voltages stay put while the counts change.', suggestions: [ask('Read VOUT_COMMAND', 0x21), pageLink(cmd)] });
    case 'mask': {
      const names = (FLAGS[effect.status] ?? []).filter((f) => (effect.bits >> f.bit) & 1).map((f) => f.name);
      const reg = nameOf(effect.status);
      return story({
        ...good,
        board: { main: names.length ? `${names.length} KEPT QUIET` : 'ALL MAY RING', sub: reg.replaceAll('_', ' ') },
        tease: `This chooses which flags in ${reg} may ring the bell.`,
        say: names.length ? `In ${reg}, ${listed(names)} will go up without ringing the bell.` : `Every flag in ${reg} may ring the bell again.`,
        suggestions: [{ label: 'Read it back', patch: { dir: 'ask', cmd: 0x1b, value: effect.status, zap: null } }],
      });
    }
    case 'memory':
      return effect.saved
        ? story({ ...good, board: { main: 'SAVED', sub: 'FOR GOOD' }, tease: 'This copies the present settings into memory that survives a power cut.', say: 'The present settings are now in memory that survives a power cut. On a real board, switch the output off before you do this.', suggestions: [pageLink(cmd)] })
        : story({ ...good, mood: 'surprised', board: { main: 'RESTORED', sub: 'SAVED SETTINGS' }, tease: 'This puts the saved settings back, or TI’s own if you never saved any.', say: `The ${Object.keys(before.saved).length ? 'settings you saved' : 'factory settings'} are back. The chip switches its output off while it does this.`, suggestions: [measure, pageLink(cmd)] });
    case 'kept':
      return story({
        ...note,
        board: { main: effect.dropped ? 'IGNORED' : 'STORED', sub: nameOf(cmd).replaceAll('_', ' ').slice(0, 22) },
        tease: effect.dropped ? 'The chip will ACK this and throw it away. TI says so.' : 'The chip will store this. Nothing in this playground acts on it.',
        say: effect.dropped ? 'ACK, and then straight in the bin. TI says writes here are accepted and ignored.' : 'Stored, and you can read it back. A real chip would act on it too, but this playground leaves that part out.',
        suggestions: [readBack, pageLink(cmd)],
      });
    case 'number': {
      if (cmd !== 0x46 && cmd !== 0x4a) return null;
      const real = d.kind === 'linear11' ? d.value : 0;
      const used = limitAmps(after, d.kind === 'linear11' ? d.raw : 0);
      if (used === real) return null;
      return story({ ...good, board: { main: `${used} A`, sub: 'ROUNDED UP' }, tease: `Its hardware has steps of 2 A, from 8 A up, so this ends up at ${used} A.`, say: `You sent ${valueText(d)}. Its hardware only has steps of 2 A, from 8 A up, so the limit is really ${used} A.`, rule: sheet(89), suggestions: [readBack, pageLink(0x46)] });
    }
  }
  return null;
}

/** Shut down, but set to come back by itself. */
export const tiRetrying = (story: Make, d: Decode): Story =>
  story({
    board: { main: 'SHUT DOWN', sub: 'AND KEEPS TRYING' },
    mood: 'alarm',
    tease: 'Careful. That is past a shutdown limit, so the chip will switch its output off and keep trying to start again.',
    say: 'Past the shutdown limit, so the radio mast is off. This chip is set to keep trying, so it comes back when the cause goes away.',
    rule: 'The _FAULT_RESPONSE registers choose between carrying on, staying off and trying again. TPS546D24A data sheet, pages 84 to 98.',
    suggestions: [ask('What broke?', 0x79)],
    decode: d,
  });

type Ok = (say: string, more?: Partial<Story>) => Story;

/** After a question that only this chip answers this way. Null when the usual words will do. */
export function tiAsked(chip: PowerChip, cmd: number, arg: number, reply: readonly number[], d: Decode, ok: Ok): Story | null {
  const v = valueText(d);
  const [rail] = chip.rails;
  const on = isOn(chip, rail);
  const link = pageLink(cmd);
  const change: Suggestion[] = supports(chip, cmd)?.write ? [{ label: 'Change it', patch: { dir: 'tell' } }] : [];

  switch (cmd) {
    case 0x8b:
      if (!on || !isCapped(chip, rail)) return null;
      return ok(`${v}, and no more, even though it was asked for ${formatVolts(rail.vout * 2 ** exponentOf(chip.mode))} V. No flag, no NACK. Page 68 of the data sheet shows what holds it back.`, {
        tone: 'note',
        mood: 'surprised',
        suggestions: [{ label: 'Open page 68', href: tiPage(68) }, ask('Any flags?', 0x79)],
      });
    case 0x8c:
      return on ? null : ok('No current. The output is switched off.', { suggestions: [ask('Ask why', 0x79)] });
    case 0x8d: {
      if (d.kind !== 'linear11') return null;
      if (d.value < 0) return ok(`${v}. The count is negative here, so watch the sign when you decode it.`, { mood: 'surprised' });
      if (d.value > 90) return ok(`${v}. Hot enough to burn a finger, and still under its warning line.`, { mood: 'surprised', suggestions: [ask('Where is that line?', 0x51)] });
      return null;
    }
    case 0x01: {
      if (heeds(chip) || !commanded(chip, rail)) return null;
      return ok(`${hex(reply[0])} says ${reply[0] & 0x80 ? 'on' : 'off'}, but this chip is not listening to that bit yet. ${on ? 'The output is on all the same.' : ''}`.trim(), { tone: 'note', mood: 'thinking', suggestions: [ask('Is it really on?', 0x8b), link] });
    }
    case 0x02:
      return ok(`${hex(reply[0])}: ${heeds(chip) ? (chip.config & 0x04 ? 'OPERATION and the enable pin both have to say on.' : 'only OPERATION counts.') : chip.config & 0x10 ? 'only the enable pin counts, and OPERATION’s on and off are ignored.' : 'it runs whenever it has power.'} On this board the pin is wired high.`, { suggestions: [...change, link] });
    case 0x04:
      return ok(`${hex(reply[0])} means ${reply[0] === 0xff ? 'every phase at once' : `phase ${reply[0]}`}. Up to four of these chips can share one output, but this one works alone.`, { suggestions: [link] });
    case 0x19:
      return ok('It can check messages with PEC, run at up to 1 MHz and ring the alert bell.', { suggestions: [{ label: 'Turn PEC on', patch: { pec: true } }, link] });
    case 0x1b: {
      const names = (FLAGS[arg] ?? []).filter((f) => (reply[0] >> f.bit) & 1).map((f) => f.name);
      return ok(names.length ? `In ${nameOf(arg)}, ${listed(names)} may not ring the bell. The flag still goes up.` : `Nothing is masked in ${nameOf(arg)}, so every flag there may ring the bell.`, { suggestions: [link] });
    }
    case 0x20: {
      if (d.kind !== 'fields') return null;
      const step = 2 ** -exponentOf(chip.mode);
      return ok(`The last five bits say one count is 1/${step} of a volt.${chip.mode & 0x80 ? ' Bit 7 is up too, so limits and margins are shares of VOUT_COMMAND, not volts.' : ' Bit 7 is down, so limits and margins are plain volts too.'}`, { board: { main: `÷ ${step}`, sub: chip.mode & 0x80 ? 'AND LIMITS ARE SHARES' : 'LIMITS ARE VOLTS' }, suggestions: [ask('Now read the voltage', 0x8b), link] });
    }
    case 0x22:
      return ok(d.kind === 'volts' && d.count === 0 ? 'Zero, so the output gets no extra push up or down.' : `The output gets a push of ${v} on top of VOUT_COMMAND.`, { suggestions: change });
    case 0x29:
      return ok(`${v}: the chip looks at ${d.kind === 'linear11' && d.value < 1 ? 'only a part' : 'all'} of its output voltage. This setting also limits how high it can go. Page 68 has the table.`, { suggestions: [{ label: 'Open page 68', href: tiPage(68) }, ...change] });
    case 0x99:
    case 0x9a:
    case 0x9b:
    case 0x9e:
      if (reply.some(Boolean)) return null;
      return ok(`${cap(inWords(reply.length))} bytes of 00. TI leaves these blank for whoever builds the board to fill in.`, { mood: 'thinking', suggestions: [ask('Which part is inside?', 0xad), link] });
    case 0xad:
      return ok('TI as letters, then 54 6D 24 as plain hex digits, then an A. That is how it spells TPS546D24A.', { mood: 'surprised', suggestions: [link] });
    case 0xda:
      return ok('TI calls this one READ_ALL: status, volts, amps, degrees and supply in one trip. The last four bytes are not used.', { suggestions: [link] });
    case 0xdb:
      return ok('TI calls this one STATUS_ALL: all seven detailed status registers in one trip, from STATUS_VOUT to STATUS_MFR_SPECIFIC.', { suggestions: [link] });
    case 0xfd:
      return ok(`${v}. TI’s own software looks for this. Every chip of this type gives the same answer.`, { suggestions: [link] });
  }
  if (d.kind === 'share') return ok(`${limitWords(chip, cmd, v)} Right now that is ${formatVolts(d.value)} V.`, { suggestions: [...change, link] });
  if (d.kind === 'fields' && cmd in RESPONSE_TO) return ok(`${hex(reply[0])}: on ${RESPONSE_TO[cmd]}, ${d.fields[0].meaning}${d.fields[1].meaning === 'not used' ? '' : `. Then ${d.fields[1].meaning}`}.`, { suggestions: [...change, link] });
  if (d.kind === 'raw') return ok(`${reply.length === 2 ? `0x${hexWord(word(reply[0], reply[1]))}` : plural(reply.length, 'byte')} in a layout of TI’s own. Page ${TI[cmd].page} takes it apart bit by bit.`, { mood: 'thinking', suggestions: [pageLink(cmd, `Open page ${TI[cmd].page}`), ...change] });
  return null;
}

const RESPONSE_TO: Readonly<Record<number, string>> = { 0x41: 'high voltage', 0x45: 'low voltage', 0x47: 'too much current', 0x50: 'too much heat', 0x56: 'high supply', 0x63: 'a slow start' };

/** What a limit does, as a statement. Only the ones whose effect can be chosen, or that no made-up chip has. */
export function limitWords(chip: PowerChip, cmd: number, v: string): string {
  switch (cmd) {
    case 0x25:
      return `During a high test it aims for ${v}.`;
    case 0x26:
      return `During a low test it aims for ${v}.`;
    case 0x2b:
      return `It will never aim lower than ${v}, whatever you ask for.`;
    case 0x35:
      return `It waits for ${v} of supply before it starts.`;
    case 0x36:
      return `It stops when the supply drops below ${v}.`;
    case 0x42:
      return `Above ${v} it raises a warning flag and keeps going.`;
    case 0x43:
      return `Below ${v} it raises a warning flag and keeps going.`;
    case 0x44:
      return `Below ${v} ${consequence(chip, cmd)}.`;
  }
  return `Above ${v} ${consequence(chip, cmd)}.`;
}

/** Commands whose words come from limitWords. */
export const LIMITED: ReadonlySet<number> = new Set([0x25, 0x26, 0x2b, 0x35, 0x36, 0x40, 0x42, 0x43, 0x44, 0x46, 0x4f, 0x55]);
