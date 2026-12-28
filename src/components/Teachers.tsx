import { useState } from 'react';
import teach from '../assets/art/pip-teach.webp';
import { MISSIONS, missionNumber } from '../content/missions.ts';
import { SOURCES, STANDARDS } from '../content/sources.ts';
import { Mark } from './Header.tsx';
import { Icon } from './Icon.tsx';
import { useCopy } from './hooks.ts';
import './Teachers.css';

const PLAN = [
  ['0 to 5', 'Hook', 'Ask: how could you question a chip with only two wires? Everyone sends the first train (mission 1).'],
  ['5 to 15', 'Who and which', 'Missions 2 and 3. Pairs swap driver and navigator after mission 2.'],
  ['15 to 25', 'Change something', 'Missions 4 and 5, filling in part A of the worksheet on the way.'],
  ['25 to 33', 'Noise', 'Mission 6. Let them get fooled first, then talk about how a check byte spots the damage.'],
  ['33 to 41', 'By hand', 'Part B of the worksheet, with “Predict first” switched on to check the answers.'],
  ['41 to 45', 'Exit ticket', 'Finish the sentence: an ACK proves that… but it does not prove that…'],
] as const;

const FILES = [
  ['student-worksheet.pdf', 'Student worksheet', 'Two pages. Bits, hex, volts and static, first with the levers and then by hand.'],
  ['answer-key.pdf', 'Answer key', 'Every answer with its working, and what common wrong answers mean.'],
  ['lesson-plan.pdf', 'Lesson plan', 'A 45-minute class, a 75-minute college lab, and what to listen for.'],
  ['fan1-data-sheet.pdf', 'FAN1 data sheet', 'One page for the made-up fan controller.'],
  ['reg2-data-sheet.pdf', 'REG2 data sheet', 'One page for the made-up two-output regulator.'],
  ['lite1-data-sheet.pdf', 'LITE1 data sheet', 'One page for the made-up lighthouse supply. Mission 13 needs it.'],
] as const;

export function Teachers() {
  const [pick, setPick] = useState(MISSIONS[0].id);
  const [copied, copy] = useCopy();
  return (
    <section className="section section--night teachers" id="teachers">
      <div className="section__in">
        <div className="teachers__top">
          <header className="section__head">
            <h2 className="section__title">For teachers</h2>
            <p className="section__lead">Everything runs in the browser, with no accounts and nothing to install. What students do here is not saved or sent anywhere. The first screen fits a school laptop.</p>
          </header>
          <img src={teach} width={980} height={706} alt="Pip points at a chalkboard showing a clock signal and eight bits." loading="lazy" />
        </div>

        <div className="teachers__grid">
          <div>
            <h3 className="teachers__title">A 45-minute class</h3>
            <ol className="plan">
              {PLAN.map(([when, what, how]) => (
                <li key={when}>
                  <span className="plan__when">{when}</span>
                  <p>
                    <b>{what}.</b> {how}
                  </p>
                </li>
              ))}
            </ol>
            <h3 className="teachers__title">With more time</h3>
            <p className="teachers__p">
              Missions 7 to 12 go deeper. Missions 13 to 18 teach students to read a <a href="#sheets">data sheet</a> and predict what a chip will say. The lesson plan has a 75-minute lab that uses both.
            </p>
            <h3 className="teachers__title">Send a class to one spot</h3>
            <p className="teachers__p">“Share this” at the top copies a link to exactly what is on your levers, static and trouble included. Or link to a mission:</p>
            <div className="teachers__link">
              <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Mission to link to">
                {MISSIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {missionNumber(m.id)}. {m.title}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn--gold" onClick={() => copy(`${window.location.href.split('#')[0]}#mission=${pick}`)}>
                <Icon name={copied === 'yes' ? 'check' : 'link'} size={15} />
                <span aria-live="polite">{copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Copy was blocked' : 'Copy link'}</span>
              </button>
            </div>
          </div>
          <div>
            <h3 className="teachers__title">Print these</h3>
            <ul className="files">
              {FILES.map(([file, name, note]) => (
                <li key={file}>
                  <a href={`./print/${file}`} target="_blank" rel="noopener noreferrer">
                    <Icon name="file" size={26} />
                    <span>
                      <b>{name}</b>
                      <small>{note}</small>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <h3 className="teachers__title">Where it fits</h3>
        <ul className="standards">
          {STANDARDS.map((s) => (
            <li key={s.name}>
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {s.name}
              </a>
              <p>{s.used}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const CHOICES = [
  ['A locked setting', 'gets an ACK for every byte and is quietly ignored, as on the MAX34440. The specification does not say how it should look.'],
  ['Writing to a read-only command', 'raises STATUS_CML bit 7, as on the TPS546D24A. The specification leaves the exact flag open.'],
  ['Reading while PAGE is FF', 'returns output 0, as on the LTC3880.'],
  ['A fault shutdown', 'latches off until you send off, then on. Real parts can also be set to retry or carry on.'],
] as const;

export function Footer() {
  return (
    <footer className="foot">
      <div className="foot__in">
        <section>
          <h2>What is real and what is made up</h2>
          <p>FAN1, REG2 and LITE1 are invented for teaching, along with their addresses and readings. The rules they follow are real, and come from PMBus 1.3.1. Where the specification leaves a choice to the maker, they copy a real part:</p>
          <ul className="foot__choices">
            {CHOICES.map(([what, how]) => (
              <li key={what}>
                <b>{what}</b> {how}
              </li>
            ))}
          </ul>
          <p>The TPS546D24A is a real part. Its address, commands, formats, start values and limits come from TI’s data sheet, SLUSDN0A, revised November 2020. This is a simulation written from that document, not a recording of a chip. Its load, supply and temperature are invented.</p>
          <p>Not simulated: arbitration between hosts, clock stretching, timeouts, group commands, zones and electrical effects. Before you touch a real board, read its data sheet.</p>
        </section>
        <section>
          <h2>Sources</h2>
          <ul className="foot__sources">
            {SOURCES.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.name}
                </a>
                : {s.used}
              </li>
            ))}
          </ul>
        </section>
        <div className="foot__end">
          <span className="foot__brand">
            <Mark /> Power Rail Express
          </span>
          <a href="https://github.com/jacklewis0221/pmbus-playground" target="_blank" rel="noopener noreferrer">
            Source code on GitHub
          </a>
          <span>PMBus and SMBus are marks of SMIF, Inc., the System Management Interface Forum. TPS546D24A is a Texas Instruments part. This free, non-commercial site is not affiliated with either of them.</span>
        </div>
      </div>
    </footer>
  );
}
