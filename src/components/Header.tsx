import { useState } from 'react';
import { toHash } from '../link.ts';
import type { State } from '../state.ts';
import { Icon } from './Icon.tsx';
import { useCopy } from './hooks.ts';
import './Header.css';

const LINKS = [
  ['missions', 'Missions'],
  ['sheets', 'Data sheets'],
  ['decode', 'Decode'],
  ['wires', 'On the wire'],
  ['commands', 'All 256 codes'],
  ['code', 'Real code'],
  ['teachers', 'For teachers'],
] as const;

export function Header({ state }: { state: State }) {
  const [open, setOpen] = useState(false);
  const [copied, copy] = useCopy();
  const share = () => {
    const hash = state.missionId ? `#mission=${state.missionId}` : toHash(state.msg, state.world.trouble, state.predict);
    copy(`${window.location.href.split('#')[0]}${hash}`);
  };
  return (
    <header className="bar">
      <a className="skip" href="#play">
        Skip to the console
      </a>
      <div className="bar__in">
        <a className="bar__brand" href="#play">
          <Mark />
          <h1>PMBus Playground</h1>
          <span className="bar__series">Power Rail Express</span>
        </a>
        <button type="button" className="bar__menu" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>
          <Icon name="menu" size={22} />
          <span className="sr-only">Menu</span>
        </button>
        <nav id="nav" className="bar__nav" data-open={open || undefined} aria-label="Sections">
          {LINKS.map(([id, label]) => (
            <a key={id} href={`#${id}`} onClick={() => setOpen(false)}>
              {label}
            </a>
          ))}
          <button type="button" className="chip" onClick={share}>
            <Icon name={copied === 'yes' ? 'check' : 'link'} size={14} />
            <span aria-live="polite">{copied === 'yes' ? 'Link copied' : copied === 'failed' ? 'Copy was blocked' : 'Share this'}</span>
          </button>
        </nav>
      </div>
    </header>
  );
}

/** The series mark, redrawn from the posters. */
export function Mark() {
  return (
    <svg className="mark" viewBox="70 42 98 68" aria-hidden="true">
      <path d="M76 66h86M83 76h72M90 86h58" stroke="#8dd4f2" strokeWidth="5" strokeLinecap="round" />
      <circle cx="119" cy="76" r="28" fill="#f7bb42" stroke="#08212e" strokeWidth="3" />
      <circle cx="119" cy="76" r="22" fill="#112f3e" />
      <path transform="translate(119 76) scale(.5667)" d="M7-29-21 5H-3L-12 29 22-8H4L15-29Z" fill="#f7bb42" stroke="#f7bb42" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}
