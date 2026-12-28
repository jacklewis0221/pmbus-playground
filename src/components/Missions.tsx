import { LINES, MISSIONS, missionNumber, type Line } from '../content/missions.ts';
import type { State } from '../state.ts';
import { Icon } from './Icon.tsx';
import './Missions.css';

/** Three lines of six stations. Each ticket starts a mission in a fresh town. */
export function Missions({ state, onStart }: { state: State; onStart: (id: string) => void }) {
  const done = state.stamped.length;
  return (
    <section className="section section--sand missions paper" id="missions">
      <div className="section__in">
        <header className="section__head">
          <h2 className="section__title">Eighteen missions</h2>
          <p className="section__lead">Each one takes two to five minutes and starts from a fresh town. {done > 0 ? `You have ${done} of ${MISSIONS.length} stamped. They stay until you close the page.` : 'Finish one and it gets a stamp.'}</p>
        </header>
        {(Object.keys(LINES) as Line[]).map((line) => (
          <div key={line} className="line" data-line={line}>
            <h3 className="line__name">
              {LINES[line].name} <small>{LINES[line].note}</small>
            </h3>
            <ol className="line__stops">
              {MISSIONS.filter((m) => m.line === line).map((m) => {
                const stamped = state.stamped.includes(m.id);
                const here = state.missionId === m.id;
                return (
                  <li key={m.id}>
                    <button type="button" className="ticket" data-here={here || undefined} data-stamped={stamped || undefined} onClick={() => onStart(m.id)}>
                      <span className="ticket__n">{missionNumber(m.id)}</span>
                      <span className="ticket__title">{m.title}</span>
                      <span className="ticket__brief">{m.brief}</span>
                      <span className="ticket__go">
                        {here ? 'You are here' : stamped ? 'Play again' : 'Start'} <Icon name="next" size={11} />
                      </span>
                      {stamped && (
                        <span className="ticket__stamp">
                          Stamped
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
