import { useMemo, useState } from 'react';
import { c, python, shorthand } from '../content/code.ts';
import type { Trip } from '../engine/simulate.ts';
import { Pick } from './Controls.tsx';
import { Icon } from './Icon.tsx';
import { useCopy } from './hooks.ts';
import './CodePanel.css';

type Tab = 'python' | 'c' | 'bytes';

export function CodePanel({ trip, mode, covered }: { trip: Trip; mode: number; covered: boolean }) {
  const [tab, setTab] = useState<Tab>('python');
  const [copied, copy] = useCopy();
  const { msg } = trip;
  const text = useMemo(() => (tab === 'python' ? python(msg, mode) : tab === 'c' ? c(msg, mode) : shorthand(trip)), [tab, msg, mode, trip]);
  const hide = tab === 'bytes' && covered;

  return (
    <section className="section section--sand code paper" id="code">
      <div className="section__in code__in">
        <header className="section__head code__head">
          <h2 className="section__title">The same message in real code</h2>
          <p className="section__lead">Whatever is on the levers, written for a Raspberry Pi or any Linux board. Flip a lever and the code changes with it.</p>
          <ul className="code__notes">
            <li>The three chips here are made up. On a real board, take the address and the supported commands from the data sheet.</li>
            <li>Try reads before writes. A wrong VOUT_COMMAND can damage whatever the rail feeds.</li>
            <li>
              The Python version needs <span className="mono">smbus2</span>. The C version needs <span className="mono">libi2c</span>.
            </li>
            {msg.zap && <li>Nobody writes code for static. It just happens, so it does not appear here.</li>}
          </ul>
        </header>
        <div className="code__box">
          <div className="code__bar">
            <Pick
              label="Language"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'python', label: 'Python' },
                { value: 'c', label: 'C' },
                { value: 'bytes', label: 'Bytes' },
              ]}
            />
            <button type="button" className="chip" onClick={() => copy(text)} disabled={hide}>
              <Icon name={copied === 'yes' ? 'check' : 'file'} size={13} />
              <span aria-live="polite">{copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Copy was blocked' : 'Copy'}</span>
            </button>
          </div>
          <pre className="code__pre mono" tabIndex={0} role="region" aria-label="Code for this message">
            {hide ? 'Send the train to see its bytes.' : <Tinted text={text} plain={tab === 'bytes'} lang={tab} />}
          </pre>
        </div>
      </div>
    </section>
  );
}

const WORDS = { python: /\b(from|import|with|as|def|return|if|for|in|else|or|print)\b/, c: /\b(int|int32_t|uint8_t|uint16_t|double|struct|enum|static|void|return|if|for|size_t|sizeof|char|unsigned)\b/ } as const;

/** Enough colour to read by, without a highlighting library. */
function Tinted({ text, plain, lang }: { text: string; plain: boolean; lang: Tab }) {
  if (plain) return text;
  const words = WORDS[lang === 'c' ? 'c' : 'python'];
  const comment = lang === 'c' ? /\/\*.*?\*\// : /#.*/;
  const token = new RegExp(`(?<comment>${comment.source})|(?<text>f?"(?:[^"\\\\]|\\\\.)*")|(?<word>${words.source})|(?<num>\\b0x[0-9A-F]+\\b|\\b\\d+(?:\\.\\d+)?\\b)`, 'g');
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(token)) {
    out.push(text.slice(last, m.index));
    const kind = m.groups?.comment ? 'comment' : m.groups?.text ? 'text' : m.groups?.word ? 'word' : 'num';
    out.push(
      <span key={m.index} data-t={kind}>
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}
