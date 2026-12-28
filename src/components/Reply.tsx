import { useRef, type ReactNode, type Ref } from 'react';
import { formatNumber, formatVolts, hex, hexWord, printable } from '../engine/bits.ts';
import { minus, percent, valueText, type Decode } from '../engine/decode.ts';
import { answerText, judgeGuess, type Verdict } from '../engine/guess.ts';
import type { Trip } from '../engine/simulate.ts';
import './Reply.css';

interface Props {
  trip: Trip;
  decode: Decode | null;
  /** Hide the reply until it arrives, or until the puzzle is solved. */
  cover: 'none' | 'guess' | 'puzzle';
  /** What the student typed under "Predict first". Null when nobody is asked to. */
  guess: string | null;
  onGuess: (text: string) => void;
}

/** What came back, from raw bytes to meaning, in one line. */
export function Reply(props: Props) {
  const { trip, decode, cover, guess, onGuess } = props;
  const again = useRef(false);
  /** After "Try again" the cursor goes straight to the box. */
  const box = (input: HTMLInputElement | null) => {
    if (input && again.current) input.focus({ preventScroll: true });
    if (input) again.current = false;
  };
  const note = cover === 'none' && trip.reply.length > 0 && decode ? noteFor(decode) : null;
  return (
    <div className="answer">
      <Chain {...props} box={box} />
      {cover !== 'guess' && guess !== null && (
        <Marked
          trip={trip}
          guess={guess.trim()}
          onAgain={() => {
            again.current = true;
            onGuess('');
          }}
        />
      )}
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
      return 'The small end travels first, so swap the two bytes. Then turn counts into volts.';
    case 'share':
      return 'Swap the bytes and use the same ruler, but this one is a share of VOUT_COMMAND, not volts.';
    case 'pieces':
      return 'Several replies in one block, each with its own way to be read.';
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

const VERDICT: Readonly<Record<Verdict, { word: string; tone: 'good' | 'note' | 'bad'; why: (real: string) => string }>> = {
  right: { word: 'You called it.', tone: 'good', why: () => 'The reply is exactly what you predicted.' },
  swapped: { word: 'So close.', tone: 'note', why: () => 'Right digits, other way round. The small end travels first.' },
  wrong: { word: 'Not this time.', tone: 'bad', why: (real) => `It was ${real}.` },
  unreadable: { word: 'Hard to say.', tone: 'note', why: (real) => `Type two digits per byte, like 80 02, or NACK. It was ${real}.` },
};

/** How the prediction did, once the train is in. */
function Marked({ trip, guess, onAgain }: { trip: Trip; guess: string; onAgain: () => void }) {
  const { word, tone, why } = guess ? VERDICT[judgeGuess(trip, guess)] : { word: 'No guess yet.', tone: 'note', why: () => 'Type what you expect before you press Send.' };
  return (
    <div className="answer__verdict" data-tone={tone}>
      <p role="status">
        <b>{word}</b> {guess && <>You said <span className="mono">{guess.slice(0, 24)}</span>. </>}
        {why(answerText(trip))}
      </p>
      {tone !== 'good' && (
        <button type="button" className="chip" onClick={onAgain}>
          Try again
        </button>
      )}
    </div>
  );
}

function Chain({ trip, decode: d, cover, guess, onGuess, box }: Props & { box: Ref<HTMLInputElement> }) {
  if (cover === 'guess')
    return guess === null ? (
      <div className="reply reply--empty">
        <span className="reply__big">?</span>
        <p>Send it first. The bytes appear here, and the sums are yours.</p>
      </div>
    ) : (
      <div className="reply reply--empty">
        <span className="reply__big">?</span>
        <div className="predict">
          <label htmlFor="guess">Which bytes will come back?</label>
          <input id="guess" ref={box} className="mono" value={guess} onChange={(e) => onGuess(e.target.value)} placeholder="80 02" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={60} aria-describedby="guess-how" />
          <small id="guess-how">In the order they arrive, or NACK. Then press Send.</small>
        </div>
      </div>
    );
  if (cover === 'puzzle')
    return (
      <div className="reply">
        <Cells label="As it arrived">{trip.reply.map((b, i) => <Byte key={i} n={b} />)}</Cells>
        <Then label="Your turn">
          <span className="cell cell--ask mono">?</span>
        </Then>
      </div>
    );
  if (trip.result === 'alert-found')
    return (
      <div className="reply">
        <Cells label="As it arrived">
          <Byte n={trip.reply[0]} />
        </Cells>
        <Then note="÷ 2" label="Who rang">
          <span className="cell cell--gold">0x{hex(trip.reply[0] >> 1)}</span>
        </Then>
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
    case 'share':
      return (
        <div className="reply">
          <Cells label="As it arrived">
            <Byte n={d.lo} />
            <Byte n={d.hi} high />
          </Cells>
          <Then note="swap" label="Counts">
            <span className="cell mono">{d.raw}</span>
          </Then>
          <Then note={`÷ ${2 ** -d.exponent}`} label="Share">
            <span className="cell mono">{percent(d.share)}</span>
          </Then>
          <Then note={`of ${formatVolts(d.of)} V`} label="Right now">
            <span className="cell cell--gold">{formatVolts(d.value)} V</span>
          </Then>
        </div>
      );
    case 'pieces':
      return (
        <div className="reply">
          <Cells label={`${d.bytes.length} bytes, ${d.pieces.length} things`} wide>
            {d.pieces.slice(0, 5).map((p) => (
              <span key={p.name} className="cell cell--field" title={p.text}>
                <b className="mono">{p.bytes.map((b) => hex(b)).join(' ')}</b> {p.name}
              </span>
            ))}
            {d.pieces.length > 5 && <span className="cell cell--field">+{d.pieces.length - 5}</span>}
          </Cells>
        </div>
      );
    case 'volts':
      return (
        <div className="reply">
          <Cells label="As it arrived">
            <Byte n={d.lo} />
            <Byte n={d.hi} high />
          </Cells>
          <Then note="swap" label="As a number">
            <span className="cell mono">0x{hexWord(d.raw)}</span>
          </Then>
          <Then note="count" label="Counts">
            <span className="cell mono">{minus(d.count)}</span>
          </Then>
          <Then note={`÷ ${2 ** -d.exponent}`} label="Volts">
            <span className="cell cell--gold">{valueText(d)}</span>
          </Then>
        </div>
      );
    case 'linear11':
      return (
        <div className="reply">
          <Cells label="As it arrived">
            <Byte n={d.lo} />
            <Byte n={d.hi} high />
          </Cells>
          <Then note="swap" label="As a number">
            <span className="cell mono">0x{hexWord(d.raw)}</span>
          </Then>
          <Then note="split" label="In two parts">
            <span className="cell mono">
              <span>
                {minus(d.mantissa)} × 2<sup>{minus(d.exponent)}</sup>
              </span>
            </span>
          </Then>
          <Then label="Meaning">
            <span className="cell cell--gold">
              {minus(formatNumber(d.value))} {d.unit}
            </span>
          </Then>
        </div>
      );
    case 'flags':
      return (
        <div className="reply">
          <Cells label="As it arrived">{trip.reply.map((b, i) => <Byte key={i} n={b} high={i > 0} />)}</Cells>
          <Then label={d.set.length ? 'Flags that are up' : 'Flags'} wide>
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
          </Then>
        </div>
      );
    case 'text':
      return (
        <div className="reply">
          <Cells label="As it arrived">{d.bytes.slice(0, 6).map((b, i) => <Byte key={i} n={b} />)}</Cells>
          <Then note="ASCII" label="Letters">
            {d.bytes.slice(0, 6).map((b, i) => (
              <span key={i} className="cell cell--gold">
                {printable(b)}
              </span>
            ))}
          </Then>
        </div>
      );
    case 'fields':
      return (
        <div className="reply">
          <Cells label="As it arrived">
            <Byte n={d.raw} />
          </Cells>
          <Then note="split" label={d.title} wide>
            {d.fields.slice(0, 3).map((f) => (
              <span key={f.bits} className="cell cell--field" title={`${f.name}: ${f.meaning}`}>
                <b className="mono">{f.value}</b> {f.name}
              </span>
            ))}
          </Then>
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

/** An arrow and the step it leads to, kept together when the row wraps. */
const Then = ({ note, wide, ...step }: { note?: string; label: string; wide?: boolean; children: ReactNode }) => (
  <div className="reply__then" data-wide={wide || undefined}>
    <Arrow note={note} />
    <Cells wide={wide} {...step} />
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
