import { hex } from '../engine/bits.ts';
import { nameOf } from '../engine/commands.ts';
import type { Message, Trip } from '../engine/simulate.ts';
import type { LogEntry } from '../state.ts';
import { Icon } from './Icon.tsx';
import { useCopy } from './hooks.ts';
import './TripLog.css';

const wire = (t: Trip): string => t.items.map((i) => (i.kind === 'byte' ? `${hex(i.wire)} ${i.ack ? 'A' : 'N'}` : { start: 'S', restart: 'Sr', stop: 'P' }[i.kind])).join(' ');

const title = (t: Trip): string => {
  const { msg } = t;
  if (msg.rw === 1 && msg.addr === 0x0c) return 'Who rang?';
  return `${msg.dir === 'ask' ? 'Ask' : 'Tell'} 0x${hex(msg.addr)} ${nameOf(msg.cmd)}`;
};

const outcome = (e: LogEntry): string => (e.sealed ? 'Not solved yet' : [e.story.board.main, e.story.board.sub].filter(Boolean).join(', ').toLowerCase().replace(/(\d) v\b/g, '$1 V').replace(/(\d) a\b/g, '$1 A').replace(/(\d) w\b/g, '$1 W').replace(/°c/g, '°C').replace(/^./, (c) => c.toUpperCase()));

/** Every trip so far, ready to paste into a lab report. */
export function TripLog({ log, onAgain }: { log: LogEntry[]; onAgain: (m: Message) => void }) {
  const [copied, copy] = useCopy();
  const report = () => copy(['No.\tMessage\tOn the wire\tResult', ...[...log].reverse().map((e) => [e.id, title(e.trip), wire(e.trip), outcome(e)].join('\t'))].join('\n'));

  return (
    <section className="section log paper" id="log">
      <div className="section__in">
        <header className="section__head log__head">
          <h2 className="section__title">Trip log</h2>
          <p className="section__lead">Every train you have sent, newest first. Copy it into a lab report before you close the page, because nothing here is saved.</p>
          {log.length > 0 && (
            <button type="button" className="btn log__copy" onClick={report}>
              <Icon name={copied === 'yes' ? 'check' : 'file'} size={15} />
              <span aria-live="polite">{copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Copy was blocked' : 'Copy the log'}</span>
            </button>
          )}
        </header>
        {log.length === 0 ? (
          <p className="log__none">No trips yet. Send your first train and it will appear here.</p>
        ) : (
          <div className="log__scroll" tabIndex={0} role="group" aria-label="Trip log table">
            <table>
              <thead>
                <tr>
                  <th scope="col">No.</th>
                  <th scope="col">Message</th>
                  <th scope="col">On the wire</th>
                  <th scope="col">Result</th>
                  <th scope="col">
                    <span className="sr-only">Load again</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {log.map((e) => (
                  <tr key={e.id}>
                    <td>{e.id}</td>
                    <th scope="row">{title(e.trip)}</th>
                    <td className="mono log__wire">{wire(e.trip)}</td>
                    <td>
                      <span className="log__dot" data-tone={e.sealed ? 'note' : e.story.tone} />
                      {outcome(e)}
                    </td>
                    <td>
                      <button type="button" className="chip" onClick={() => onAgain(e.trip.msg)} aria-label={`Load trip ${e.id} again`}>
                        Load
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
