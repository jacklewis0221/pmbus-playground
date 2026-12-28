import { useMemo, useState } from 'react';
import { hex } from '../engine/bits.ts';
import { infoFor, isReserved, nameOf } from '../engine/commands.ts';
import { supports } from '../engine/device.ts';
import { TABLE_31, type Transfer } from '../engine/table31.ts';
import { sheetOf } from '../content/sheets.ts';
import { madeUp, type Chip, type ChipId, type World } from '../engine/world.ts';
import './CommandMap.css';

const TRANSFER: Record<Exclude<Transfer, null>, string> = {
  send: 'send the command, no data',
  byte: '1 byte',
  word: '2 bytes',
  block: 'a counted block',
  call: 'block write, then block read',
  read32: '4 bytes',
  mfr: 'set by the maker',
  ext: 'extended command',
};

const WHO: Readonly<Partial<Record<ChipId, string>>> = { fan: 'Fan tray 0x58', reg: 'Regulator 0x5A', light: 'Lighthouse 0x5B' };

interface Props {
  world: World;
  current: number;
  target: Chip | null;
  hidden: ReadonlySet<ChipId>;
  onLoad: (cmd: number, dir: 'ask' | 'tell') => void;
}

const kindOf = (code: number, known: boolean): string => (known ? 'known' : isReserved(code) ? 'reserved' : /MFR|USER/.test(nameOf(code)) ? 'maker' : 'defined');

/** All 256 codes at a glance, from Table 31 of the PMBus specification. */
export function CommandMap({ world, current, target, hidden, onLoad }: Props) {
  const [look, setLook] = useState<number | null>(null);
  const code = look ?? current;
  const all = madeUp(world);
  const kinds = useMemo(() => TABLE_31.map((_, c) => kindOf(c, all.some((chip) => supports(chip, c)))), [all]);
  const count = (k: string) => kinds.filter((x) => x === k).length;

  const [, write, read] = TABLE_31[code];
  const info = infoFor(code);
  const users = all.filter((c) => supports(c, code));
  const dir = info?.ask || (!info?.tell && read) ? 'ask' : write ? 'tell' : 'ask';

  return (
    <section className="section map paper" id="commands">
      <div className="section__in">
        <header className="section__head">
          <h2 className="section__title">All 256 command codes</h2>
          <p className="section__lead">Eight levers make 256 codes. PMBus gives most of them a meaning and leaves it to each chip to choose a few dozen. Tap a square, then try it.</p>
        </header>
        <div className="map__in">
          <div className="map__grid" onPointerLeave={() => setLook(null)}>
            <span className="map__corner" />
            {Array.from({ length: 16 }, (_, i) => (
              <span key={i} className="map__axis mono" aria-hidden="true">
                _{hex(i, 1)}
              </span>
            ))}
            {Array.from({ length: 16 }, (_, r) => [
              <span key={`r${r}`} className="map__axis mono" aria-hidden="true">
                {hex(r, 1)}_
              </span>,
              ...Array.from({ length: 16 }, (_, c) => {
                const n = r * 16 + c;
                const mine = target !== null && target.id !== 'ti' && supports(target, n) !== null;
                return (
                  <button
                    key={n}
                    type="button"
                    className="map__cell mono"
                    data-kind={kinds[n]}
                    data-mine={mine || undefined}
                    data-now={n === current || undefined}
                    data-look={n === code || undefined}
                    tabIndex={n === code ? 0 : -1}
                    onPointerEnter={(e) => e.pointerType === 'mouse' && setLook(n)}
                    onFocus={() => setLook(n)}
                    onClick={() => setLook(n)}
                    onDoubleClick={() => onLoad(n, dir)}
                    onKeyDown={(e) => {
                      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 16, ArrowUp: -16 }[e.key];
                      if (!step) return;
                      e.preventDefault();
                      const to = n + step;
                      if (to >= 0 && to < 256) e.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-code="${to}"]`)?.focus();
                    }}
                    data-code={n}
                    aria-label={`${hex(n)} ${nameOf(n)}`}
                  >
                    {hex(n)}
                  </button>
                );
              }),
            ])}
          </div>

          <aside className="map__card" aria-live="polite">
            <p className="map__code mono">{hex(code)}</p>
            <h3 className="map__name mono">{nameOf(code)}</h3>
            <p className="map__plain">{info?.ask ?? (info?.tell ? `${info.tell}.` : isReserved(code) ? 'Saved for a future version. No chip should answer to it.' : 'Defined by PMBus. None of the three made-up chips uses it.')}</p>
            <dl>
              <div>
                <dt>To write</dt>
                <dd>{write ? TRANSFER[write] : 'not allowed'}</dd>
              </div>
              <div>
                <dt>To read</dt>
                <dd>{read ? TRANSFER[read] : 'not allowed'}</dd>
              </div>
              <div>
                <dt>Known by</dt>
                <dd>{users.length ? users.map((c) => (hidden.has(c.id) ? 'a chip you have not found yet' : WHO[c.id])).join(', ') : 'none of the made-up chips'}</dd>
              </div>
              <div>
                <dt>And the real one?</dt>
                <dd>
                  <a href={sheetOf('ti').href} target="_blank" rel="noopener noreferrer">
                    Look in Table 7-6
                  </a>
                </dd>
              </div>
            </dl>
            <button type="button" className="btn btn--gold" onClick={() => onLoad(code, dir)}>
              Put it on the levers
            </button>
          </aside>
        </div>
        <ul className="map__key">
          <li data-kind="known">{count('known')} used by the made-up chips</li>
          <li data-kind="defined">{count('defined')} defined by PMBus</li>
          <li data-kind="maker">{count('maker')} left to makers and users</li>
          <li data-kind="reserved">{count('reserved')} reserved</li>
        </ul>
      </div>
    </section>
  );
}
