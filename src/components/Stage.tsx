import { useEffect, useMemo } from 'react';
import type { Item } from '../engine/simulate.ts';
import { tellStory, type Mood, type Suggestion } from '../engine/story.ts';
import { alerting, chipAt, type ChipId } from '../engine/world.ts';
import { isSealed, type Action, type State } from '../state.ts';
import type { Trip } from '../engine/simulate.ts';
import { Board, type BoardStatus } from './Board.tsx';
import { Bubble } from './Bubble.tsx';
import { Town } from './Town.tsx';
import { Train, timeFor } from './Train.tsx';
import { useNarrow, useReducedMotion } from './hooks.ts';
import './Stage.css';

interface Props {
  state: State;
  trip: Trip;
  /** Chips whose address the current mission is keeping secret. */
  hidden: ReadonlySet<ChipId>;
  dispatch: (a: Action) => void;
}

export function Stage({ state, trip, hidden, dispatch }: Props) {
  const { phase, cursor, picked, world, msg, predict } = state;
  const calm = useReducedMotion();
  const narrow = useNarrow();
  const sealed = isSealed(state);
  const blind = predict || sealed;
  const story = useMemo(() => tellStory(trip), [trip]);
  const running = phase === 'running';
  const done = phase === 'done';

  // Roll the train along, one car at a time.
  useEffect(() => {
    if (!running) return;
    if (calm) {
      dispatch({ type: 'arrive' });
      return;
    }
    const item = trip.items[cursor];
    const t = setTimeout(() => dispatch({ type: 'cursor', to: cursor + 1 }), item ? timeFor(item) : 0);
    return () => clearTimeout(t);
  }, [running, cursor, trip, calm, dispatch]);

  const item: Item | null = phase === 'stepping' ? (trip.items[cursor] ?? null) : picked === null ? null : (trip.items.find((i) => i.id === picked) ?? null);

  const mood: Mood = item || running ? 'happy' : done ? (sealed ? 'thinking' : story.mood) : blind ? 'thinking' : story.mood;

  const status: BoardStatus = running || phase === 'stepping' ? 'moving' : done ? 'arrived' : blind ? 'guess' : 'preview';
  const waiting = status === 'moving' || (status === 'guess' && !done);
  const words = sealed && done ? { main: 'YOU TELL ME', sub: 'DECODE THE WAGONS' } : waiting ? { main: status === 'moving' ? '. . .' : '?', sub: status === 'moving' ? 'LISTENING' : 'WHAT WILL IT SAY' } : story.board;

  // Which door the address levers are knocking on.
  const owner = chipAt(world, msg.addr);
  // Predict first: neither a lit house nor an empty platform may say who is home at an address you have not found.
  const secret = predict && !done && (!owner || hidden.has(owner.id));
  const target: ChipId | 'bell' | 'secret' | null = msg.addr === 0x0c && msg.rw === 1 ? 'bell' : secret ? 'secret' : (owner?.id ?? null);
  const suggest = (s: Suggestion) => dispatch({ type: 'suggest', patch: s.patch, trouble: s.trouble });

  const bubble = <Bubble trip={trip} story={story} phase={phase} item={item} blind={blind} sealed={sealed} onSuggest={suggest} onClose={() => dispatch({ type: 'pick', id: null })} />;

  return (
    <>
      <section className="stage" data-moving={running || undefined} aria-label="The line">
        <Sky />
        <div className="stage__hills" />
        <div className="stage__track" aria-hidden="true" />
        <div className="stage__in">
          <Town world={world} addr={msg.addr} target={target} hidden={hidden} onVisit={(addr) => dispatch({ type: 'patch', patch: { addr, rw: 0 } })} onLookUp={() => document.getElementById('sheets')?.scrollIntoView({ block: 'start' })} />
          <Board main={words.main} sub={words.sub} status={status} tone={done && !sealed ? story.tone : 'idle'} ringing={alerting(world).length > 0} onBell={() => dispatch({ type: 'patch', patch: { addr: 0x0c, rw: 1 } })} />
          <Train scene={state.missionId ?? 'free'} trip={trip} phase={phase} cursor={cursor} picked={picked} mood={mood} blind={blind && !done} zapping={msg.zap !== null} onPick={(id) => dispatch({ type: 'pick', id })} onZap={(byte, bit) => dispatch({ type: 'patch', patch: { zap: { byte, bit } } })} />
          {!narrow && bubble}
        </div>
      </section>
      {narrow && <div className="said">{bubble}</div>}
    </>
  );
}

const STARS = [
  [6, 18, 2.2], [13, 42, 1.4], [21, 12, 1.7], [31, 30, 1.3], [37, 9, 2.4], [44, 22, 1.4], [49, 38, 1.7], [54, 11, 1.5], [70, 14, 1.4], [77, 34, 1.8], [84, 9, 2.3], [91, 24, 1.5], [96, 44, 1.8], [66, 46, 1.2], [27, 52, 1.2],
] as const;

function Sky() {
  return (
    <div className="sky" aria-hidden="true">
      {STARS.map(([x, y, r], i) => (
        <i key={x} className="sky__star" style={{ left: `${x}%`, top: `${y}%`, width: r * 2, height: r * 2, animationDelay: `${(i * 1.7) % 6}s` }} />
      ))}
      <svg className="sky__moon" viewBox="0 0 100 100">
        <defs>
          <mask id="crescent">
            <circle cx="50" cy="50" r="40" fill="#fff" />
            <circle cx="36" cy="43" r="35" fill="#000" />
          </mask>
        </defs>
        <circle cx="50" cy="50" r="40" fill="#8fb0b8" opacity=".26" />
        <circle cx="50" cy="50" r="40" fill="#fbefcb" mask="url(#crescent)" />
      </svg>
    </div>
  );
}
