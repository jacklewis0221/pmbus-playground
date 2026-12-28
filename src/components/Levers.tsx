import { useRef, type KeyboardEvent } from 'react';
import { flip, has, hex } from '../engine/bits.ts';
import './Levers.css';

interface Props {
  /** Spoken name of the bank, such as "Address". */
  label: string;
  value: number;
  bits: number;
  onChange: (value: number) => void;
  /** Small label over each lever. Its place value unless told otherwise. */
  caption?: (bit: number) => string;
  /** Fuller name for a lever, for screen readers and tooltips. */
  describe?: (bit: number) => string;
  /** Notes under each group of four, high group first. */
  notes?: readonly string[];
}

/** A row of levers, one per bit, grouped in fours so each group is one hex digit. */
export function Levers({ label, value, bits, onChange, caption, describe, notes }: Props) {
  const bank = useRef<HTMLDivElement>(null);
  const groups: number[][] = [];
  for (let b = bits - 1; b >= 0; b--) {
    if (b % 4 === 3 || b === bits - 1) groups.push([]);
    groups.at(-1)!.push(b);
  }

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, bit: number) => {
    const to = e.key === 'ArrowLeft' ? bit + 1 : e.key === 'ArrowRight' ? bit - 1 : e.key === 'Home' ? bits - 1 : e.key === 'End' ? 0 : null;
    if (to !== null) {
      e.preventDefault();
      bank.current?.querySelector<HTMLButtonElement>(`[data-bit="${Math.max(0, Math.min(bits - 1, to))}"]`)?.focus();
      return;
    }
    if ((e.key === 'ArrowUp' && !has(value, bit)) || (e.key === 'ArrowDown' && has(value, bit))) onChange(flip(value, bit));
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') e.preventDefault();
  };

  return (
    <div className="levers" role="group" aria-label={`${label}, now ${hex(value, Math.ceil(bits / 4))} in hex`} ref={bank} data-bits={bits}>
      {groups.map((group, g) => {
        const lowest = group.at(-1)!;
        return (
          <div className="levers__nibble" key={lowest} style={{ flexGrow: group.length }}>
            <span className="levers__hex mono" aria-hidden="true">
              {hex((value >> lowest) & (group.length === 4 ? 15 : (1 << group.length) - 1), 1)}
            </span>
            <div className="levers__row">
              {group.map((bit) => {
                const on = has(value, bit);
                const name = describe?.(bit) ?? `worth ${2 ** bit}`;
                return (
                  <button key={bit} type="button" role="switch" aria-checked={on} aria-label={`${label} bit ${bit}, ${name}`} title={describe ? `Bit ${bit}: ${name}` : undefined} data-bit={bit} className="lever" onClick={() => onChange(flip(value, bit))} onKeyDown={(e) => onKey(e, bit)}>
                    <span className="lever__cap">{caption ? caption(bit) : 2 ** bit}</span>
                    <span className="lever__slot">
                      <span className="lever__knob" />
                    </span>
                    <span className="lever__digit mono">{on ? 1 : 0}</span>
                  </button>
                );
              })}
            </div>
            {notes?.[g] && <span className="levers__note">{notes[g]}</span>}
          </div>
        );
      })}
    </div>
  );
}
