import cpuDark from '../assets/art/town-cpu-dark.webp';
import cpuLit from '../assets/art/town-cpu-lit.webp';
import lightDark from '../assets/art/town-io-dark.webp';
import lightLit from '../assets/art/town-io-lit.webp';
import mastDark from '../assets/art/town-radio-dark.webp';
import mastLit from '../assets/art/town-radio-lit.webp';
import millDark from '../assets/art/windmill-dark.webp';
import millLit from '../assets/art/windmill-lit.webp';
import { missionNumber } from '../content/missions.ts';
import { sheetOf, TI_ADDRESSES, TI_LIST } from '../content/sheets.ts';
import { hex } from '../engine/bits.ts';
import type { ChipId, World } from '../engine/world.ts';
import { Icon } from './Icon.tsx';
import { Sails } from './Town.tsx';
import './Sheets.css';

const STEPS = [
  ['Its address', 'Which number does it answer to? On some chips, a resistor on the board decides.'],
  ['Its command list', 'Is your command in there at all? May you read it, write it, or both?'],
  ['The format', 'How many bytes come back, and what turns them into volts, amps or degrees?'],
  ['The start value', 'What does it hold before anyone changes it? That is your prediction.'],
] as const;

const MADE_UP: ReadonlyArray<{ id: Exclude<ChipId, 'ti'>; what: string; note: string; dark: string; lit: string }> = [
  { id: 'fan', what: 'Fan controller', note: 'The smallest of the four, with 14 commands and no PEC. A good first sheet to read.', dark: millDark, lit: millLit },
  { id: 'reg', what: 'Two-output regulator', note: 'One address, two outputs, and a PAGE command to choose between them.', dark: cpuDark, lit: cpuLit },
  { id: 'light', what: 'Single-output supply', note: 'A finer voltage ruler than REG2, so the same count means something else.', dark: lightDark, lit: lightLit },
];

const PAGES: ReadonlyArray<readonly [page: number, what: string]> = [
  [TI_LIST, 'Table 7-6: the commands it knows, and what each one starts with'],
  [TI_ADDRESSES, 'Table 7-14: which resistor gives which address'],
  [48, 'OPERATION, and two pages on, the register that can overrule it'],
  [65, 'VOUT_MODE: the ruler for volts, and what bit 7 does to limits'],
  [68, 'Table 7-34: how high the output can really go'],
];

interface Props {
  world: World;
  found: boolean;
  onTry: () => void;
  onMission: (id: string) => void;
}

/** One data sheet per chip, and how to read one. */
export function Sheets({ world, found, onTry, onMission }: Props) {
  const real = sheetOf('ti');
  return (
    <section className="section sheets paper" id="sheets">
      <div className="section__in">
        <header className="section__head">
          <h2 className="section__title">Data sheets</h2>
          <p className="section__lead">
            You do not have to guess what a chip will say. Its maker wrote it down. Look for these four things, and you can predict a reply before you send anything.
          </p>
        </header>

        <ol className="hunt">
          {STEPS.map(([what, how], i) => (
            <li key={what}>
              <span className="hunt__n">{i + 1}</span>
              <p>
                <b>{what}</b> {how}
              </p>
            </li>
          ))}
        </ol>
        <div className="hunt__example">
          <p>
            <b>For example,</b> the LITE1 sheet lists OT_WARN_LIMIT as code <span className="mono">51</span>, two bytes of LINEAR11, starting at <span className="mono">F154h</span>. Data sheets print the big end first, and the wire sends the small end first. So expect <span className="mono">54 F1</span>, which is 85 °C.
          </p>
          <p>
            <b>Settings you can predict exactly. Readings you can only estimate.</b> READ_VOUT should land close to the voltage the chip was set to. READ_IOUT depends on what is plugged into the board, so look for a sensible range instead.
          </p>
          <button type="button" className="btn btn--gold" onClick={onTry}>
            Check it on the levers
          </button>
        </div>

        <ul className="sheets__row">
          {MADE_UP.map(({ id, what, note, dark, lit }) => {
            const sheet = sheetOf(id);
            return (
              <li key={id} className="sheet">
                <Art dark={dark} lit={lit} sails={id === 'fan'} />
                <div className="sheet__body">
                  <span className="sheet__tag">Made up</span>
                  <h3 className="sheet__part">{sheet.part}</h3>
                  <p className="sheet__what">
                    {what} at <span className="mono">0x{hex(world[id].address)}</span>
                  </p>
                  <p className="sheet__note">{note}</p>
                  <a className="btn" href={sheet.href} target="_blank" rel="noopener noreferrer">
                    <Icon name="file" size={16} /> {sheet.label}
                  </a>
                </div>
              </li>
            );
          })}
        </ul>

        <article className="sheet sheet--real">
          <Art dark={mastDark} lit={mastLit} />
          <div className="sheet__body">
            <span className="sheet__tag">Real part</span>
            <h3 className="sheet__part">TPS546D24A</h3>
            <p className="sheet__what">
              A 40 A buck converter from Texas Instruments, at <span className="mono">{found ? `0x${hex(world.ti.address)}` : '0x??'}</span>
            </p>
            <p className="sheet__note">
              {found ? 'You found it. Everything else you want to know is in the same PDF.' : 'The page will not tell you its address or its commands. Its ADRSEL pin is not connected, and that is all the clue you need.'}
            </p>
            <div className="sheet__acts">
              <a className="btn btn--gold" href={real.href} target="_blank" rel="noopener noreferrer">
                <Icon name="file" size={16} /> TI’s data sheet
              </a>
              <button type="button" className="btn" onClick={() => onMission('meet-a-real-chip')}>
                Start mission {missionNumber('meet-a-real-chip')}
              </button>
            </div>
          </div>
          <div className="sheet__pages">
            <h4>It has 179 pages. Start with these.</h4>
            <ul>
              {PAGES.map(([page, what]) => (
                <li key={page}>
                  <a href={sheetOf('ti', page).href} target="_blank" rel="noopener noreferrer">
                    Page {page}
                  </a>
                  <span>{what}</span>
                </li>
              ))}
            </ul>
            <p>If the PDF opens at its first page, type the number yourself.</p>
          </div>
          <dl className="sheet__truth">
            <div>
              <dt>From TI</dt>
              <dd>Every command, size, format, start value and limit, from the November 2020 data sheet.</dd>
            </div>
            <div>
              <dt>Made up for this board</dt>
              <dd>12 V in, 20 A out, 46 °C, an enable pin held high, and the few details TI leaves open, such as how a locked setting reacts.</dd>
            </div>
            <div>
              <dt>Left out</dt>
              <dd>Phases, timing, frequency, tuning, calibration and moving to a new address. It keeps those settings and says so, but nothing happens.</dd>
            </div>
          </dl>
        </article>
      </div>
    </section>
  );
}

const Art = ({ dark, lit, sails = false }: { dark: string; lit: string; sails?: boolean }) => (
  <span className="sheet__art" data-sails={sails || undefined} aria-hidden="true">
    <img src={dark} alt="" loading="lazy" draggable={false} />
    <img src={lit} alt="" loading="lazy" draggable={false} />
    {sails && <Sails className="sheet__sails" />}
  </span>
);
