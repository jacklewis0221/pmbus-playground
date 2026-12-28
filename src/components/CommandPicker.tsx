import { useEffect, useMemo, useRef, useState } from 'react';
import { hex } from '../engine/bits.ts';
import { sheetOf } from '../content/sheets.ts';
import { GROUPS, KNOWN, MORE, type CommandInfo } from '../engine/commands.ts';
import { supports } from '../engine/device.ts';
import type { Chip } from '../engine/world.ts';
import { Icon } from './Icon.tsx';
import './CommandPicker.css';

interface Props {
  open: boolean;
  chip: Chip | null;
  dir: 'ask' | 'tell';
  current: number;
  onPick: (cmd: number, dir: 'ask' | 'tell') => void;
  onClose: () => void;
}

/** Every command the chips in town know, in plain words. It never says which ones the real chip knows. */
export function CommandPicker({ open, chip, dir, current, onPick, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setText('');
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);

  const groups = useMemo(() => {
    const q = text.trim().toLowerCase().replace(/^0x/, '');
    const rows = (list: readonly CommandInfo[]) => GROUPS.map((g) => ({ ...g, list: list.filter((c) => c.group === g.id && hit(c)) })).filter((g) => g.list.length);
    const hit = (c: CommandInfo) => !q || c.name.toLowerCase().includes(q) || c.name.toLowerCase().replaceAll('_', ' ').includes(q) || hex(c.code).toLowerCase() === q || (c.ask ?? '').toLowerCase().includes(q) || (c.tell ?? '').toLowerCase().includes(q);
    return { known: rows(KNOWN), more: rows(MORE), searching: q !== '' };
  }, [text]);
  const real = chip?.id === 'ti';

  /** Keep the direction if the command can be used that way. Otherwise switch to the one that works. */
  const way = (c: CommandInfo): 'ask' | 'tell' => (c[dir] ? dir : c.ask ? 'ask' : 'tell');

  const show = (g: { id: string; label: string; list: CommandInfo[] }) => (
    <section key={g.id}>
      <h3>{g.label}</h3>
      <ul>
        {g.list.map((c) => {
          const known = real || !chip || supports(chip, c.code) !== null;
          const to = way(c);
          return (
            <li key={c.code}>
              <button type="button" className="cmd" data-known={known || undefined} aria-current={c.code === current || undefined} onClick={() => onPick(c.code, to)}>
                <span className="cmd__code mono">{hex(c.code)}</span>
                <span className="cmd__text">
                  <span>{c[to]}</span>
                  <span className="cmd__name mono">{c.name}</span>
                </span>
                {!known && <span className="cmd__no">not on this chip</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <dialog ref={ref} className="picker paper" aria-labelledby="picker-title" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="picker__in">
        <header className="picker__head">
          <h2 id="picker-title">Pick a command</h2>
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search: volts, fan, 8B" aria-label="Search commands" />
          <button type="button" className="picker__close" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        <div className="picker__body">
          {real && (
            <p className="picker__real">
              This list does not say which commands the TPS546D24A knows. <a href={sheetOf('ti').href} target="_blank" rel="noopener noreferrer">Table 7-6 of its data sheet</a> does.
            </p>
          )}
          <div className="picker__groups">
            {groups.known.map(show)}
            {groups.known.length + groups.more.length === 0 && <p className="picker__none">No match here. The full map further down the page has all 256 codes.</p>}
          </div>
          {groups.more.length > 0 && (
            <details className="picker__more" open={groups.searching || real || MORE.some((c) => c.code === current)}>
              <summary>More commands, for working from a data sheet</summary>
              <div className="picker__groups">{groups.more.map(show)}</div>
            </details>
          )}
        </div>
      </div>
    </dialog>
  );
}
