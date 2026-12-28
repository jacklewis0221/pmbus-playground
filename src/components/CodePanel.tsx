import { useMemo, useState, type ReactNode } from 'react';
import { jobOf, LANGUAGES, shorthand, type Language } from '../content/code/index.ts';
import type { Trip } from '../engine/simulate.ts';
import { Pick } from './Controls.tsx';
import { Icon } from './Icon.tsx';
import { useCopy } from './hooks.ts';
import './CodePanel.css';

type Tab = Language | 'bytes';

const TABS = [...LANGUAGES.map(({ id, label }) => ({ value: id as Tab, label })), { value: 'bytes' as Tab, label: 'Bytes' }];

export function CodePanel({ trip, mode, covered }: { trip: Trip; mode: number; covered: boolean }) {
  const [tab, setTab] = useState<Tab>('python');
  const [copied, copy] = useCopy();
  const job = useMemo(() => jobOf(trip, mode, covered), [trip, mode, covered]);
  const language = LANGUAGES.find((l) => l.id === tab);
  const text = useMemo(() => language?.write(job) ?? shorthand(trip), [language, job, trip]);
  // The bytes would give the reply away. So would code for a block of the wrong length.
  const hide = covered && (!language || (job.kind === 'ask' && job.shape.kind === 'block' && job.off !== 0));

  return (
    <section className="section section--sand code paper" id="code">
      <div className="section__in code__in">
        <header className="section__head code__head">
          <h2 className="section__title">The same message in real code</h2>
          <p className="section__lead">Whatever is on the levers, written for a Raspberry Pi or any Linux board. Flip a lever and the code changes with it.</p>
          <ul className="code__notes">
            <li>
              Three of the chips here are made up. For a real one, take the address and the commands from its <a href="#sheets">data sheet</a>.
            </li>
            <li>Try reads before writes. A wrong VOUT_COMMAND can damage whatever the rail feeds.</li>
            <li>
              Python needs <span className="mono">smbus2</span> and C needs <span className="mono">libi2c</span>. C# needs the .NET 10 SDK, which fetches Microsoft’s I²C library by itself. C++ needs nothing extra.
            </li>
            <li>Compare the tabs. Python and C let a library put the two bytes in order. C++ and C# do it in plain sight.</li>
            {trip.msg.zap && <li>Nobody writes code for static. It just happens, so it does not appear here.</li>}
          </ul>
        </header>
        <div className="code__box">
          <div className="code__bar">
            <Pick label="Language" value={tab} onChange={setTab} options={TABS} />
            <button type="button" className="chip" onClick={() => copy(text)} disabled={hide}>
              <Icon name={copied === 'yes' ? 'check' : 'file'} size={13} />
              <span aria-live="polite">{copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Copy was blocked' : 'Copy'}</span>
            </button>
          </div>
          <pre className="code__pre mono" tabIndex={0} role="region" aria-label={`Code for this message: ${language?.label ?? 'bytes'}`}>
            {hide ? `Send the train to see its ${language ? 'code' : 'bytes'}.` : language ? <Tinted text={text} token={TOKENS[language.id]} /> : text}
          </pre>
        </div>
      </div>
    </section>
  );
}

/** Libraries are only plumbing, so those lines get the quiet colour of a comment. */
const tokens = (comment: string, words: string): RegExp =>
  new RegExp(`(?<comment>${comment}|#include <[^>]+>|#:package .*)|(?<text>[f$]?"(?:[^"\\\\]|\\\\.)*")|(?<word>\\b(?:${words})\\b)|(?<num>\\b0x[0-9A-F]+\\b|\\b\\d+(?:\\.\\d+)?\\b)`, 'g');

const TOKENS: Readonly<Record<Language, RegExp>> = {
  python: tokens('#.*', 'from|import|with|as|def|return|if|for|in|else|or|print|raise'),
  c: tokens('/\\*.*?\\*/', 'int|int32_t|uint8_t|uint16_t|double|struct|enum|static|const|void|return|if|for|while|size_t|sizeof|char|unsigned'),
  cpp: tokens('//.*', 'auto|catch|class|const|constexpr|delete|double|explicit|for|if|int|long|public|return|static_cast|throw|try|using|void'),
  csharp: tokens('//.*', 'byte|const|double|enum|for|foreach|if|in|int|new|return|static|throw|using|var'),
};

/** Enough colour to read by, without a highlighting library. */
function Tinted({ text, token }: { text: string; token: RegExp }) {
  const out: ReactNode[] = [];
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
