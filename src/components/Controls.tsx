// Small shared controls: an on/off switch and a pick-one row.
import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon.tsx';
import './Controls.css';

export function Switch({ label, on, onChange, icon, tone, title }: { label: string; on: boolean; onChange: (on: boolean) => void; icon?: IconName; tone?: 'danger'; title?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="switch" data-tone={tone} title={title} onClick={() => onChange(!on)}>
      <span className="switch__track">
        <span className="switch__dot" />
      </span>
      {icon && <Icon name={icon} size={15} />}
      <span>{label}</span>
    </button>
  );
}

interface Option<T extends string | number> {
  value: T;
  label: ReactNode;
  title?: string;
}

export function Pick<T extends string | number>({ label, showLabel = false, value, options, onChange, size }: { label: string; showLabel?: boolean; value: T; options: ReadonlyArray<Option<T>>; onChange: (v: T) => void; size?: 'big' }) {
  const id = useId();
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = (Math.max(0, i) + step + options.length) % options.length;
    onChange(options[next].value);
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };
  const none = !options.some((o) => o.value === value);
  return (
    <div className="pick" data-size={size}>
      <span id={id} className={showLabel ? 'pick__label' : 'sr-only'}>
        {label}
      </span>
      <div className="pick__row" role="radiogroup" aria-labelledby={id} onKeyDown={onKey}>
        {options.map((o, i) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value || (none && i === 0) ? 0 : -1} title={o.title} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
