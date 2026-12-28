import { useState } from 'react';
import cheer from '../assets/art/pip-cheer.webp';
import { MISSIONS, missionById, missionNumber, nextMission } from '../content/missions.ts';
import type { Action, State } from '../state.ts';
import { Icon } from './Icon.tsx';
import { Rich } from './Rich.tsx';
import { useNarrow } from './hooks.ts';
import './MissionStrip.css';

/** The ticket between the scene and the console: what to try, and how far along you are. */
export function MissionStrip({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const mission = missionById(state.missionId);
  const [guess, setGuess] = useState('');
  const narrow = useNarrow();

  if (!mission)
    return (
      <section className="strip strip--free" aria-label="Free play">
        <div className="strip__in">
          <span className="strip__no">Free play</span>
          <p className="strip__brief">Toggle anything. The board shows what each message would do before you send it.</p>
          <button type="button" className="chip" onClick={() => dispatch({ type: 'mission', id: nextMission('', state.stamped)?.id ?? MISSIONS[0].id })}>
            {state.stamped.length ? 'Next mission' : 'Start mission 1'}
          </button>
        </div>
      </section>
    );

  const n = missionNumber(mission.id);

  if (state.fresh === mission.id) {
    const next = nextMission(mission.id, state.stamped);
    return (
      <section className="strip strip--won" aria-label="Mission complete">
        <div className="strip__in">
          <img className="strip__pip" src={cheer} width={640} height={615} alt="" />
          <span className="strip__stamp">Stamped</span>
          <p className="strip__brief" aria-live="polite">
            <Rich>{mission.learned}</Rich>
          </p>
          <span className="strip__acts">
            {next ? (
              <button type="button" className="chip chip--dark" onClick={() => dispatch({ type: 'mission', id: next.id })}>
                Mission {missionNumber(next.id)} <Icon name="next" size={12} />
              </button>
            ) : (
              <b className="strip__all">All eighteen done</b>
            )}
            <button type="button" className="chip chip--why" onClick={() => dispatch({ type: 'dismiss' })}>
              Keep playing
            </button>
          </span>
        </div>
      </section>
    );
  }

  const finished = state.stamped.includes(mission.id) && mission.steps.every((s) => state.seen.includes(s.id)) && (!mission.puzzle || state.solved);
  const hint = state.hints > 0 ? mission.hints[state.hints - 1] : null;
  const puzzleReady = mission.puzzle && !state.solved && mission.steps.every((s) => state.seen.includes(s.id));

  // Where one row would squeeze the text, the steps go under it.
  const long = narrow || mission.steps.length > 3 || (mission.sheet !== undefined && mission.steps.length > 1);

  return (
    <section className="strip" data-long={long || undefined} aria-label={`Mission ${n}: ${mission.title}`}>
      <div className="strip__in">
        <span className="strip__no">
          Mission {n}
          <small>of {MISSIONS.length}</small>
        </span>
        <p className="strip__brief" aria-live="polite">
          <b>{hint ? `Hint ${state.hints}.` : /[?]$/.test(mission.title) ? mission.title : `${mission.title}.`}</b> {hint ? <Rich>{hint}</Rich> : mission.brief}
        </p>
        {puzzleReady ? (
          <span className="strip__puzzle">
            <label htmlFor="puzzle">{mission.puzzle!.ask}</label>
            <input
              id="puzzle"
              className="mono"
              inputMode="text"
              autoComplete="off"
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                submit();
              }}
              aria-describedby="puzzle-note"
            />
            <span className="mono">{mission.puzzle!.unit}</span>
            <button type="button" className="chip" onClick={submit}>
              Check
            </button>
            <span id="puzzle-note" className="strip__wrong" role="status">
              {state.wrong > 0 && (state.wrong < 3 ? 'Not yet' : 'Try a hint')}
            </span>
          </span>
        ) : (
          <ol className="strip__steps">
            {mission.steps.map((s) => {
              const met = state.seen.includes(s.id);
              return (
                <li key={s.id} data-met={met || undefined}>
                  <span className="strip__box">{met && <Icon name="check" size={12} />}</span>
                  {s.text}
                  {met && <span className="sr-only"> (done)</span>}
                </li>
              );
            })}
          </ol>
        )}
        <span className="strip__acts">
          {mission.sheet && (
            <a className="chip" href={mission.sheet.href} target="_blank" rel="noopener noreferrer">
              <Icon name="file" size={13} /> {mission.sheet.label}
            </a>
          )}
          {!finished && state.hints < mission.hints.length && (
            <button type="button" className="chip" onClick={() => dispatch({ type: 'hint' })}>
              {state.hints ? 'Another hint' : 'Hint'}
            </button>
          )}
          <button type="button" className="chip chip--why" onClick={() => dispatch({ type: 'mission', id: null })}>
            Free play
          </button>
        </span>
      </div>
    </section>
  );

  function submit() {
    // Accept 12.5, 12,5, "12.5 A" and a real minus sign.
    const n = Number.parseFloat(guess.replace('−', '-').replace(',', '.').trim());
    if (Number.isFinite(n)) dispatch({ type: 'answer', value: n });
  }
}
