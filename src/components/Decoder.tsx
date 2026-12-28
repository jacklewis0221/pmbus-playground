import { useState, type ReactNode } from 'react';
import { bitsOf, formatNumber, formatVolts, hex, hexWord, printable, word } from '../engine/bits.ts';
import { infoFor, nameOf } from '../engine/commands.ts';
import { minus, percent, type Decode } from '../engine/decode.ts';
import type { Trip } from '../engine/simulate.ts';
import type { Suggestion } from '../engine/story.ts';
import { Switch } from './Controls.tsx';
import { Icon } from './Icon.tsx';
import './Decoder.css';

interface Props {
  trip: Trip;
  decode: Decode | null;
  sealed: boolean;
  /** The reply has not arrived and the student asked to predict it. */
  guessing: boolean;
  onSuggest: (s: Suggestion) => void;
}

export function Decoder({ trip, decode: d, sealed, guessing, onSuggest }: Props) {
  const name = nameOf(trip.msg.cmd);
  const covered = sealed || guessing;
  return (
    <section className="section decode paper" id="decode">
      <div className="section__in">
        <header className="section__head">
          <h2 className="section__title">What do those bytes mean?</h2>
          <p className="section__lead">Bytes carry no labels. The command tells you how to read them, so the same two bytes could be volts, degrees or sixteen little flags.</p>
        </header>
        {covered ? (
          <Empty>
            <p>{sealed ? 'This one is your puzzle, so the worked answer stays covered until you solve it.' : 'You chose to predict first. Send the train and the steps appear here.'}</p>
          </Empty>
        ) : !d ? (
          <Empty>
            <p>{trip.msg.dir === 'tell' && trip.result === 'ok' ? `${name} carries no data, so there is nothing to decode.` : trip.reply.length ? 'Those bytes are not a reading, so there is nothing to work out here.' : 'That message brought no data back, so there is nothing to decode yet.'}</p>
            <button type="button" className="btn btn--gold" onClick={() => onSuggest({ label: '', patch: { addr: 0x5a, rw: 0, dir: 'ask', cmd: 0x8b, extra: 0, zap: null } })}>
              Load a voltage reading
            </button>
          </Empty>
        ) : (
          <>
            <p className="decode__what">
              {trip.msg.dir === 'ask' ? 'Reading' : 'Sending'} <b className="mono">{name}</b>
              {FORMATS[d.kind === 'share' ? 'share' : (infoFor(trip.msg.cmd)?.format ?? '')]}
            </p>
            <Worked key={d.kind} d={d} onSuggest={onSuggest} />
          </>
        )}
      </div>
    </section>
  );
}

const FORMATS: Readonly<Record<string, string>> = { volts: ' in ULINEAR16 format', nudge: ' in SLINEAR16 format, which keeps a sign', share: ' in ULINEAR16 format, as a share of VOUT_COMMAND', linear11: ' in LINEAR11 format' };

const Empty = ({ children }: { children: ReactNode }) => <div className="decode__empty">{children}</div>;

function Worked({ d, onSuggest }: { d: Decode; onSuggest: (s: Suggestion) => void }) {
  switch (d.kind) {
    case 'volts':
      return <Volts d={d} />;
    case 'share':
      return <Share d={d} />;
    case 'pieces':
      return <Pieces d={d} />;
    case 'linear11':
      return <Linear d={d} />;
    case 'flags':
      return <Flags d={d} onSuggest={onSuggest} />;
    case 'text':
      return <Text bytes={d.bytes} />;
    case 'fields':
      return <Fields d={d} />;
    case 'raw':
      return (
        <Empty>
          <p>
            <span className="mono">{d.bytes.map((b) => hex(b)).join(' ') || 'No bytes'}</span>. Without a full reply and a known format, bytes are only bytes.
          </p>
        </Empty>
      );
  }
}

function Step({ n, title, bad = false, note, children }: { n: number; title: string; bad?: boolean; note?: ReactNode; children: ReactNode }) {
  return (
    <li className="step" data-bad={bad || undefined}>
      <h3>
        <span className="step__n">{n}</span>
        {title}
      </h3>
      <div className="step__body">{children}</div>
      {note && <p className="step__note">{note}</p>}
    </li>
  );
}

const Tile = ({ children, tone }: { children: ReactNode; tone?: 'low' | 'high' | 'exp' | 'man' | 'gold' | 'bad' }) => (
  <span className="tile mono" data-tone={tone}>
    <span>{children}</span>
  </span>
);

const TWO = (e: number) => (
  <>
    2<sup>{minus(e)}</sup>
  </>
);

/** Sixteen bits with the place values of the ones that count. */
function Sum({ raw }: { raw: number }) {
  const parts = bitsOf(raw, 16).flatMap((b, i) => (b ? [2 ** (15 - i)] : []));
  const shown = parts.length > 7 ? [...parts.slice(0, 6), '…', parts.at(-1)!] : parts;
  return <span>{parts.length === 0 ? 'No bits are up, so the count is 0.' : parts.length === 1 ? `Only the ${parts[0]} bit is up.` : `${shown.join(' + ')} = ${raw}`}</span>;
}

function Bits16({ raw, split = false }: { raw: number; split?: boolean }) {
  return (
    <span className="bits mono" data-split={split || undefined} aria-label={raw.toString(2).padStart(16, '0')} role="img">
      {bitsOf(raw, 16).map((b, i) => (
        <span key={i} data-on={b} data-part={split ? (i < 5 ? 'exp' : 'man') : undefined}>
          {b}
        </span>
      ))}
    </span>
  );
}

function Volts({ d }: { d: Extract<Decode, { kind: 'volts' }> }) {
  const [unswapped, setUnswapped] = useState(false);
  const [ruler, setRuler] = useState(false);
  const raw = unswapped ? word(d.hi, d.lo) : d.raw;
  // Only VOUT_TRIM keeps a sign, and then the top bit counts for minus 32768.
  const signed = d.count !== d.raw;
  const count = signed && raw > 0x7fff ? raw - 0x10000 : raw;
  const right = d.exponent;
  const e = ruler ? (right === -9 ? -12 : -9) : right;
  const volts = count * 2 ** e;
  const wrong = (unswapped && raw !== d.raw) || ruler;
  return (
    <>
      <Mistakes>
        <Switch label="Forget to swap the bytes" tone="danger" on={unswapped} onChange={setUnswapped} />
        <Switch label={`Borrow the wrong ruler (1/${2 ** -(right === -9 ? -12 : -9)})`} tone="danger" on={ruler} onChange={setRuler} />
      </Mistakes>
      <ol className="steps steps--five">
        <Step n={1} title="Catch the bytes" note="The low byte always travels first.">
          <Tile tone="low">{hex(d.lo)}</Tile>
          <Tile tone="high">{hex(d.hi)}</Tile>
        </Step>
        <Step n={2} title={unswapped ? 'Not swapped' : 'Swap them'} bad={unswapped} note={unswapped ? 'This reads the small end as the big end.' : 'Write the high byte in front.'}>
          <Tile tone={unswapped ? 'bad' : undefined}>0x{hexWord(raw)}</Tile>
        </Step>
        <Step n={3} title="Count" note={count === raw ? <Sum raw={raw} /> : `The top bit is up, so this is negative: ${raw} − 65536 = ${minus(count)}.`}>
          <Bits16 raw={raw} />
          <Tile>{minus(count)}</Tile>
        </Step>
        <Step n={4} title="Use the ruler" bad={ruler} note={ruler ? 'Another chip’s VOUT_MODE. Same count, different size of step.' : <>VOUT_MODE says each count is {TWO(e)} V, or 1/{2 ** -e} V.</>}>
          <Tile tone={ruler ? 'bad' : undefined}>
            {minus(count)} ÷ {2 ** -e}
          </Tile>
        </Step>
        <Step n={5} title="Read the answer" bad={wrong} note={wrong ? verdict(volts, d.value) : 'The mode byte is not part of this message. You read VOUT_MODE once, then remember it.'}>
          <Tile tone={wrong ? 'bad' : 'gold'}>{minus(formatVolts(volts))} V</Tile>
        </Step>
      </ol>
    </>
  );
}

/** A limit that follows the voltage around. VOUT_MODE bit 7 is what tells you. */
function Share({ d }: { d: Extract<Decode, { kind: 'share' }> }) {
  const [plain, setPlain] = useState(false);
  const ruler = 2 ** -d.exponent;
  return (
    <>
      <Mistakes>
        <Switch label="Miss bit 7 of VOUT_MODE" tone="danger" on={plain} onChange={setPlain} />
      </Mistakes>
      <ol className="steps steps--five">
        <Step n={1} title="Catch the bytes" note="The low byte always travels first.">
          <Tile tone="low">{hex(d.lo)}</Tile>
          <Tile tone="high">{hex(d.hi)}</Tile>
        </Step>
        <Step n={2} title="Swap and count" note="Write the high byte in front, then turn it into a plain number.">
          <Tile>0x{hexWord(d.raw)}</Tile>
          <Tile>{d.raw}</Tile>
        </Step>
        <Step n={3} title="Use the ruler" note={<>VOUT_MODE says each count is {TWO(d.exponent)}, or 1/{ruler}.</>}>
          <Tile>
            {d.raw} ÷ {ruler}
          </Tile>
          <Tile>{formatNumber(d.raw / ruler)}</Tile>
        </Step>
        <Step n={4} title={plain ? 'Call it volts' : 'A share, not volts'} bad={plain} note={plain ? 'It looks like a voltage, so nothing warns you.' : 'Bit 7 of VOUT_MODE is up, so limits are shares of VOUT_COMMAND.'}>
          <Tile tone={plain ? 'bad' : undefined}>{plain ? `${formatVolts(d.share)} V` : percent(d.share)}</Tile>
        </Step>
        <Step n={5} title="Multiply" bad={plain} note={plain ? `Really ${formatVolts(d.value)} V. This mistake is how a safe limit turns into an unsafe one.` : `VOUT_COMMAND is ${formatVolts(d.of)} V now. Change it and this limit moves along.`}>
          <Tile tone={plain ? 'bad' : 'gold'}>{formatVolts(plain ? d.share : d.value)} V</Tile>
        </Step>
      </ol>
    </>
  );
}

/** A block that packs several things together. */
const Pieces = ({ d }: { d: Extract<Decode, { kind: 'pieces' }> }) => (
  <dl className="fields__list fields__list--wide">
    {d.pieces.map((p, i) => (
      <div key={i}>
        <dt>
          <span className="tile mono">{p.bytes.map((b) => hex(b)).join(' ')}</span>
          <span className={p.cmd === null ? undefined : 'mono'}>{p.name}</span>
        </dt>
        <dd>{p.text}</dd>
      </div>
    ))}
  </dl>
);

function verdict(got: number, real: number): string {
  if (Math.abs(got - real) < 0.0005) return 'Lucky. This time the mistake makes no difference.';
  const ratio = real === 0 ? Infinity : got / real;
  if (ratio > 3) return `Really ${formatVolts(real)} V. Believe this one and you might switch off a healthy board.`;
  return `Really ${formatVolts(real)} V. A wrong number that looks sensible is the dangerous kind.`;
}

function Linear({ d }: { d: Extract<Decode, { kind: 'linear11' }> }) {
  const [unswapped, setUnswapped] = useState(false);
  const [unsigned, setUnsigned] = useState(false);
  const raw = unswapped ? word(d.hi, d.lo) : d.raw;
  const e5 = (raw >> 11) & 31;
  const m11 = raw & 0x7ff;
  const e = unsigned || e5 < 16 ? e5 : e5 - 32;
  const m = unsigned || m11 < 1024 ? m11 : m11 - 2048;
  const value = m * 2 ** e;
  const wrong = Math.abs(value - d.value) > 1e-9;
  const big = Math.abs(value) >= 1e7;
  return (
    <>
      <Mistakes>
        <Switch label="Forget to swap the bytes" tone="danger" on={unswapped} onChange={setUnswapped} />
        <Switch label="Forget the minus signs" tone="danger" on={unsigned} onChange={setUnsigned} />
      </Mistakes>
      <ol className="steps steps--five">
        <Step n={1} title="Catch the bytes" note="The low byte always travels first.">
          <Tile tone="low">{hex(d.lo)}</Tile>
          <Tile tone="high">{hex(d.hi)}</Tile>
        </Step>
        <Step n={2} title={unswapped ? 'Not swapped' : 'Swap them'} bad={unswapped} note={unswapped ? 'Now the split lands in the wrong place.' : 'Write the high byte in front.'}>
          <Tile tone={unswapped ? 'bad' : undefined}>0x{hexWord(raw)}</Tile>
        </Step>
        <Step n={3} title="Split 5 and 11" note="Five bits of exponent, then eleven bits of count.">
          <Bits16 raw={raw} split />
        </Step>
        <Step
          n={4}
          title="Mind the signs"
          bad={unsigned}
          note={
            unsigned
              ? 'Taken as plain numbers, with no two’s complement.'
              : e5 < 16 && m11 < 1024
                ? 'Both parts start with 0, so both are positive.'
                : `${e5 >= 16 ? `${e5} − 32 = ${minus(e)}` : `${e5} stays ${e}`}. ${m11 >= 1024 ? `${m11} − 2048 = ${minus(m)}` : `${m11} stays ${m}`}.`
          }
        >
          <Tile tone="exp">{minus(e)}</Tile>
          <Tile tone="man">{minus(m)}</Tile>
        </Step>
        <Step n={5} title="Multiply" bad={wrong} note={wrong ? `Really ${minus(formatNumber(d.value))} ${d.unit}.` : e < 0 ? `Dividing by ${2 ** -e} is the same as multiplying by 2 to the ${minus(e)}.` : `Each count is worth ${2 ** e} ${d.unit}.`}>
          <Tile>
            {minus(m)} × {TWO(e)}
          </Tile>
          <Tile tone={wrong ? 'bad' : 'gold'}>{big ? 'Nonsense' : `${minus(formatNumber(value))} ${d.unit}`}</Tile>
        </Step>
      </ol>
    </>
  );
}

const Mistakes = ({ children }: { children: ReactNode }) => (
  <div className="mistakes" role="group" aria-label="Make a mistake on purpose">
    <span className="mistakes__title">Make a mistake on purpose</span>
    {children}
  </div>
);

/** Long names may wrap, but only after an underscore. */
const breakable = (name: string) => name.split(/(?<=_)/).map((part, i) => [i > 0 && <wbr key={i} />, part]);

function Flags({ d, onSuggest }: { d: Extract<Decode, { kind: 'flags' }>; onSuggest: (s: Suggestion) => void }) {
  const rows = d.width === 16 ? [d.flags.slice(0, 8), d.flags.slice(8)] : [d.flags];
  return (
    <div className="flags">
      {rows.map((row, r) => (
        <div key={r}>
          {d.width === 16 && <h3 className="flags__byte">{r === 0 ? `High byte: ${hex(d.raw >> 8)}, arrives second` : `Low byte: ${hex(d.raw & 0xff)}, arrives first`}</h3>}
          <ul className="flags__row">
            {row.map((f) => {
              const up = (d.raw >> f.bit) & 1;
              const inside = (
                <>
                  <span className="flag__pole" aria-hidden="true">
                    <span className="flag__cloth" />
                  </span>
                  <span className="flag__bit mono">bit {f.bit}</span>
                  <span className="flag__name mono">{breakable(f.name)}</span>
                  <span className="flag__plain">{f.plain}</span>
                </>
              );
              return (
                <li key={f.bit} className="flag" data-up={up || undefined}>
                  {f.next ? (
                    <button type="button" onClick={() => onSuggest({ label: '', patch: { dir: 'ask', cmd: f.next } })} title={`Read ${nameOf(f.next)}`}>
                      {inside}
                      <span className="sr-only">{up ? 'up' : 'down'}</span>
                      <span className="flag__next">
                        Read {hex(f.next)} <Icon name="next" size={10} />
                      </span>
                    </button>
                  ) : (
                    <div>
                      {inside}
                      <span className="sr-only">{up ? 'up' : 'down'}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Text({ bytes }: { bytes: number[] }) {
  return (
    <ol className="steps steps--letters">
      {bytes.map((b, i) => (
        <Step key={i} n={i + 1} title={`Byte ${i + 1}`} note={`${b} in the ASCII table`}>
          <Tile tone="low">{hex(b)}</Tile>
          <Tile tone="gold">{printable(b)}</Tile>
        </Step>
      ))}
    </ol>
  );
}

function Fields({ d }: { d: Extract<Decode, { kind: 'fields' }> }) {
  return (
    <div className="fields">
      <div className="fields__byte">
        <Tile tone="low">{hex(d.raw)}</Tile>
        <span className="bits mono" aria-hidden="true">
          {bitsOf(d.raw).map((b, i) => (
            <span key={i} data-on={b}>
              {b}
            </span>
          ))}
        </span>
      </div>
      <dl className="fields__list">
        {d.fields.map((f) => (
          <div key={f.bits}>
            <dt>
              <span className="mono fields__bits">
                {f.bits.includes(':') ? 'bits' : 'bit'} {f.bits}
              </span>
              <span className="tile mono">{f.value}</span>
              {f.name}
            </dt>
            <dd>{f.meaning}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
