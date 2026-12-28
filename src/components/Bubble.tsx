import { useState } from 'react';
import type { Item, Trip } from '../engine/simulate.ts';
import { explain, type Story, type Suggestion } from '../engine/story.ts';
import type { Phase } from '../state.ts';
import { Icon } from './Icon.tsx';
import './Bubble.css';

interface Props {
  trip: Trip;
  story: Story;
  phase: Phase;
  /** The item Pip is explaining, if any. */
  item: Item | null;
  /** Predict first: Pip keeps his mouth shut until the train arrives. */
  blind: boolean;
  /** A puzzle is open, so Pip will not give the answer away. */
  sealed: boolean;
  onSuggest: (s: Suggestion) => void;
  onClose: () => void;
}

export function Bubble({ trip, story, phase, item, blind, sealed, onSuggest, onClose }: Props) {
  const [why, setWhy] = useState<Trip | null>(null);
  const stepping = phase === 'stepping';

  if (item) {
    const note = explain(trip, item);
    return (
      <div className="bubble" data-kind="note" aria-live={stepping ? 'polite' : undefined}>
        <p className="bubble__title">{note.title}</p>
        <p>{note.text}</p>
        {note.ninth && (
          <p className="bubble__ninth">
            <b>{note.ninth.title}.</b> {note.ninth.text}
          </p>
        )}
        {!stepping && (
          <button type="button" className="bubble__close" onClick={onClose} aria-label="Close this note">
            <Icon name="close" size={13} />
          </button>
        )}
      </div>
    );
  }

  const done = phase === 'done';
  const showWhy = done && why === trip && story.rule;
  const text = sealed
    ? done
      ? 'The bytes are in, and I am not saying what they mean. Work it out and type your answer below.'
      : 'This one is yours to decode. Send it, then read the wagons.'
    : done
      ? story.say
      : blind
        ? 'What do you think the chip will say? Decide first, then send it.'
        : story.tease;

  return (
    <div className="bubble" data-tone={done ? story.tone : undefined}>
      <p aria-live="polite">{showWhy ? story.rule : text}</p>
      {(done || (!blind && !sealed && story.suggestions.length > 0 && story.tone === 'bad')) && !sealed && (
        <div className="bubble__foot">
          {story.suggestions.slice(0, 2).map((s) =>
            s.href ? (
              <a key={s.label} className="chip" href={s.href} target="_blank" rel="noopener noreferrer">
                <Icon name="file" size={13} /> {s.label}
              </a>
            ) : (
              <button key={s.label} type="button" className="chip" onClick={() => onSuggest(s)}>
                {s.label}
              </button>
            ),
          )}
          {done && story.rule && (
            <button type="button" className="chip chip--why" aria-pressed={!!showWhy} onClick={() => setWhy(showWhy ? null : trip)}>
              {showWhy ? 'Back' : 'The rule'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
