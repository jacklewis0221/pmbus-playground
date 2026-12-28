import type { ReactNode } from 'react';
import { formatNumber, hex, hexWord, printable } from '../engine/bits.ts';
import { minus, valueText, type Decode } from '../engine/decode.ts';
import type { Trip } from '../engine/simulate.ts';
import './Reply.css';

interface Props {
  trip: Trip;
  decode: Decode | null;
  /** Hide the reply until it arrives, or until the puzzle is solved. */
  cover: 'none' | 'guess' | 'puzzle';
}

/** What came back, from raw bytes to meaning, in one line. */
export function Reply(props: Props) {
  const { trip, decode, cover } = props;
  const note = cover === 'none' && trip.reply.length > 0 && decode ? noteFor(decode) : null;
  return (
    <div className="answer">
      <Chain {...props} />
      {note && (
        <p className="answer__note">
          {note} <a href="#decode">See every step</a>
        </p>
      )}
      {cover === 'none' && trip.result === 'alert-found' && <p className="answer__note">An address fills the top seven bits of the byte, so move it down one place.</p>}
    </div>
  );
}

function noteFor(d: Decode): string {
  switch (d.kind) {
    case 'volts':
      return 'The small end travels first, so swap the two bytes. Then count in steps of the ruler.';
    case 'linear11':
      return 'The first five bits say how far to shift. The other eleven are the count.';
    case 'flags':
      return d.set.length ? 'Each bit is one flag, and 1 means it is up.' : 'Each bit is one flag, and 0 means it is down.';
    case 'text':
      return 'Each byte stands for one letter.';
    case 'fields':
      return 'One byte, cut into smaller pieces that each mean something.';
    case 'raw':
      return 'Without a rule for reading them, bytes are only bytes.';
  }
}

function Chain({ trip, decode: d, cover }: Props) {
  if (cover === 'guess')
    return (
      <div className="reply reply--empty">
        <span className="reply__big">?</span>
        <p>Say what you expect out loud, or write it down. Then send it.</p>
      </div>
    );
  if (cover === 'puzzle')
    return (
      <div className="reply">
        <Cells label="As it arrived">{trip.reply.map((b, i) => <Byte key={i} n={b} />)}</Cells>
        <Arrow />
        <Cells label="Your turn">
          <span className="cell cell--ask mono">?</span>
        </Cells>
      </div>
    );
  if (trip.result === 'alert-found')
    return (
      <div className="reply">
        <Cells label="As it arrived">
          <Byte n={trip.reply[0]} />
        </Cells>
        <Arrow note="÷ 2" />
        <Cells label="Who rang">
          <span className="cell cell--gold">0x{hex(trip.reply[0] >> 1)}</span>
        </Cells>
      </div>
    );
  if (trip.reply.length && !d)
    return (
      <div className="reply">
        <Cells label="As it arrived">
          {trip.reply.slice(0, 8).map((b, i) => (
            <Byte key={i} n={b} />
          ))}
        </Cells>
        <p className="reply__odd">Not a reading you can trust. Pip’s bubble says why.</p>
      </div>
    );
  if (!d)
    return (
      <div className="reply reply--empty">
        <span className="reply__big">0</span>
        <p>No data came back. Pip’s bubble says why.</p>
      </div>
    );

  switch (d.kind) {
    case 'volts':
      return (
        <div className="reply">
          <Cells label="As it arrived">
            <Byte n={d.lo} />
            <Byte n={d.hi} high />
          </Cells>
          <Arrow note="swap" />
          <Cells label="As a number">
            <span className="cell mono">0x{hexWord(d.raw)}</span>
          </Cells>
          <Arrow note="count" />
          <Cells label={`Counts of 1/${2 ** -d.exponent} V`}>
            <span className="cell mono">{d.raw}</span>
          </Cells>
          <Arrow note={`÷ ${2 ** -d.exponent}`} />
          <Cells label="Volts">
            <span className="cell cell--gold">{valueText(d)}</span>
          </Cells>
        </div>
      );
    case 'linear11':
      return (
        <div className="reply">
          <Cells label="As it arrived">
            <Byte n={d.lo} />
            <Byte n={d.hi} high />
          </Cells>
          <Arrow note="swap" />
          <Cells label="As a number">
            <span className="cell mono">0x{hexWord(d.raw)}</span>
          </Cells>
          <Arrow note="split" />
          <Cells label="Count and exponent">
            <span className="cell mono">
              <span>
                {minus(d.mantissa)} × 2<sup>{minus(d.exponent)}</sup>
              </span>
            </span>
          </Cells>
          <Arrow />
          <Cells label="Meaning">
            <span className="cell cell--gold">
              {minus(formatNumber(d.value))} {d.unit}
            </span>
          </Cells>
        </div>
      );
    case 'flags':
      return (
        <div className="reply">
          <Cells label="As it arrived">{trip.reply.map((b, i) => <Byte key={i} n={b} high={i > 0} />)}</Cells>
          <Arrow />
          <Cells label={d.set.length ? 'Flags that are up' : 'Flags'} wide>
            {d.set.length ? (
              d.set.slice(0, 4).map((f) => (
                <span key={f.bit} className="cell cell--flag">
                  {f.name}
                </span>
              ))
            ) : (
              <span className="cell cell--good">All {d.width} down</span>
            )}
            {d.set.length > 4 && <span className="cell">+{d.set.length - 4}</span>}
          </Cells>
        </div>
      );
    case 'text':
      return (
        <div className="reply">
          <Cells label="As it arrived">{d.bytes.slice(0, 6).map((b, i) => <Byte key={i} n={b} />)}</Cells>
          <Arrow note="ASCII" />
          <Cells label="Letters">
            {d.bytes.slice(0, 6).map((b, i) => (
              <span key={i} className="cell cell--gold">
                {printable(b)}
              </span>
            ))}
          </Cells>
        </div>
      );
    case 'fields':
      return (
        <div className="reply">
          <Cells label="As it arrived">
            <Byte n={d.raw} />
          </Cells>
          <Arrow note="split" />
          <Cells label={d.title} wide>
            {d.fields.slice(0, 3).map((f) => (
              <span key={f.bits} className="cell cell--field" title={`${f.name}: ${f.meaning}`}>
                <b className="mono">{f.value}</b> {f.name}
              </span>
            ))}
          </Cells>
        </div>
      );
    case 'raw':
      return (
        <div className="reply">
          <Cells label="As it arrived">{d.bytes.slice(0, 8).map((b, i) => <Byte key={i} n={b} />)}</Cells>
        </div>
      );
  }
}

const Byte = ({ n, high = false }: { n: number; high?: boolean }) => (
  <span className="cell cell--byte mono" data-high={high || undefined}>
    {hex(n)}
  </span>
);

const Cells = ({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) => (
  <div className="reply__step" data-wide={wide || undefined}>
    <span className="reply__label">{label}</span>
    <span className="reply__cells">{children}</span>
  </div>
);

const Arrow = ({ note }: { note?: string }) => (
  <span className="reply__arrow" aria-hidden="true">
    {note && <span>{note}</span>}
    <svg viewBox="0 0 34 12">
      <path d="M1 6h28M24 1.500 30.500 6 24 10.500" fill="none" stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
);
