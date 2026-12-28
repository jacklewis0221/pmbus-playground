import { useMemo, useState, type ReactNode } from 'react';
import { decodeLinear11, decodeULinear16, encodeLinear11, encodeULinear16, formatNumber, formatVolts, hex } from '../engine/bits.ts';
import { FLAGS, PRESETS, addressNote, infoFor, isReserved, nameOf, shapeOf } from '../engine/commands.ts';
import { decode, minus } from '../engine/decode.ts';
import type { Message, Trip } from '../engine/simulate.ts';
import { tellStory } from '../engine/story.ts';
import { chipAt, chips, type Chip, type ChipId, type Trouble, type World } from '../engine/world.ts';
import { isSealed, type Action, type State } from '../state.ts';
import { CommandPicker } from './CommandPicker.tsx';
import { Pick, Switch } from './Controls.tsx';
import { Icon } from './Icon.tsx';
import { Levers } from './Levers.tsx';
import { Reply } from './Reply.tsx';
import { useNarrow } from './hooks.ts';
import './Console.css';

interface Props {
  state: State;
  trip: Trip;
  hidden: ReadonlySet<ChipId>;
  dispatch: (a: Action) => void;
}

const SHORT: Record<ChipId, string> = { fan: 'Fan', reg: 'Regulator', light: 'Lighthouse' };

export function Console({ state, trip, hidden, dispatch }: Props) {
  const { world, msg, phase, predict } = state;
  const [picking, setPicking] = useState(false);
  const chip = chipAt(world, msg.addr);
  const set = (patch: Partial<Message>) => dispatch({ type: 'patch', patch });
  const info = infoFor(msg.cmd);
  const narrow = useNarrow();

  const story = useMemo(() => tellStory(trip), [trip]);
  const sealed = isSealed(state);
  const cover = sealed ? (phase === 'done' ? 'puzzle' : 'guess') : predict && phase !== 'done' ? 'guess' : 'none';

  const who = chip ? (hidden.has(chip.id) ? 'Somebody is home' : chip.label) : (addressNote(msg.addr) && (msg.addr === 0x0c ? 'Who rang the bell?' : 'Reserved')) || 'Nobody here';

  return (
    <form
      id="console"
      className="console paper"
      aria-label="Message console"
      onSubmit={(e) => {
        e.preventDefault();
        dispatch({ type: 'send' });
      }}
    >
      <div className="console__deck">
        <Panel n={1} title="Which chip?" side={<span data-off={!chip || undefined}>{who}</span>} area="chip">
          <div className="console__address">
            <Levers label="Address" value={msg.addr} bits={7} onChange={(addr) => set({ addr })} />
            <ReadWrite rw={msg.rw} onChange={(rw) => set({ rw })} />
          </div>
          <div className="quick" role="group" aria-label="Known chips">
            {chips(world).map((c) => {
              const lost = hidden.has(c.id);
              return (
                <button key={c.id} type="button" className="quick__btn" aria-pressed={c.address === msg.addr} disabled={lost} onClick={() => set({ addr: c.address, rw: 0 })}>
                  <b className="mono">{lost ? '??' : hex(c.address)}</b> {SHORT[c.id]}
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel n={2} title="Which command?" side={isReserved(msg.cmd) ? 'Reserved code' : info ? undefined : 'Not on these chips'} area="cmd">
          <Levers label="Command" value={msg.cmd} bits={8} onChange={(cmd) => set({ cmd })} />
          <button type="button" className="quick__cmd" onClick={() => setPicking(true)} aria-haspopup="dialog">
            <span className="quick__name mono">{nameOf(msg.cmd)}</span>
            <span className="quick__plain">{info?.[msg.dir] ?? (isReserved(msg.cmd) ? 'No chip answers to this' : 'Pick from the list')}</span>
            <Icon name="down" size={14} />
          </button>
        </Panel>

        <Panel
          n={3}
          title={
            <Pick
              label="Ask or tell"
              size="big"
              value={msg.dir}
              options={[
                { value: 'ask', label: 'Ask', title: 'Read something from the chip' },
                { value: 'tell', label: 'Tell', title: 'Write something to the chip' },
              ]}
              onChange={(dir) => set({ dir })}
            />
          }
          side={msg.dir === 'ask' ? 'and see what comes back' : 'the chip what to do'}
          area="value"
        >
          {msg.dir === 'tell' ? (
            <TellValue chip={chip} msg={msg} onChange={(value) => set({ value })} />
          ) : (
            <>
              {msg.cmd === 0x1a && <Levers label="Code to ask about" value={msg.value & 0xff} bits={8} onChange={(value) => set({ value })} notes={[`QUERY asks: do you know ${nameOf(msg.value & 0xff)}?`, '']} />}
              <Reply trip={trip} decode={story.decode} cover={cover} />
            </>
          )}
        </Panel>

        <div className="launch">
          {!narrow && <Launch state={state} dispatch={dispatch} />}
          <Switch label="Predict first" on={predict} onChange={(on) => dispatch({ type: 'predict', on })} title="Hide the answer until the train arrives" />
          <button type="button" className="launch__reset" onClick={() => dispatch({ type: 'reset' })}>
            <Icon name="reset" size={13} /> Reset the town
          </button>
        </div>
      </div>

      <div className="extras">
        <div className="extras__set" role="group" aria-label="Change the message">
          <span className="extras__title">Test it</span>
          <Switch label="PEC check byte" on={msg.pec} onChange={(pec) => set({ pec })} title="Add a checksum to the end of the message" />
          <Switch label="Static" icon="bolt" tone="danger" on={msg.zap !== null} onChange={(on) => set({ zap: on ? firstZap(trip) : null })} title="Flip one bit on the way" />
          <Pick
            label="Bytes"
            showLabel
            value={msg.extra}
            options={[
              { value: -1, label: '−1', title: 'Stop one byte early' },
              { value: 0, label: 'Right', title: 'The number of bytes the command calls for' },
              { value: 1, label: '+1', title: 'Go on for one byte too many' },
            ]}
            onChange={(extra) => set({ extra })}
          />
        </div>
        <TroubleSet world={world} onChange={(change) => dispatch({ type: 'trouble', change })} />
      </div>

      <CommandPicker
        open={picking}
        chip={chip}
        dir={msg.dir}
        current={msg.cmd}
        onClose={() => setPicking(false)}
        onPick={(cmd, dir) => {
          setPicking(false);
          set({ cmd, dir });
        }}
      />
    </form>
  );
}

/** Send, and send one car at a time. Beside the levers on a laptop, under your thumb on a phone. */
export function Launch({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const running = state.phase === 'running';
  const stepping = state.phase === 'stepping';
  return (
    <>
      <button type="submit" form="console" className="launch__send" data-running={running || undefined}>
        <span>{running ? 'Rolling' : stepping ? 'Finish' : state.phase === 'done' ? 'Send again' : 'Send'}</span>
      </button>
      <button type="button" className="btn launch__step" onClick={() => dispatch({ type: 'step' })}>
        {stepping ? 'Next car' : 'Step through'}
      </button>
    </>
  );
}

/** Aim at a data byte if there is one, since that is where static does the most interesting damage. */
function firstZap(trip: Trip): Message['zap'] {
  const bytes = trip.items.filter((i) => i.kind === 'byte');
  const data = bytes.findIndex((b) => b.role === 'data');
  return { byte: data >= 0 ? data : Math.min(1, bytes.length - 1), bit: 6 };
}

function Panel({ n, title, side, area, children }: { n: number; title: ReactNode; side?: ReactNode; area: string; children: ReactNode }) {
  return (
    <section className="panel" data-area={area}>
      <header className="panel__head">
        <span className="panel__n">{n}</span>
        <h2>{title}</h2>
        {side && <span className="panel__side">{side}</span>}
      </header>
      {children}
    </section>
  );
}

function ReadWrite({ rw, onChange }: { rw: 0 | 1; onChange: (rw: 0 | 1) => void }) {
  return (
    <div className="levers levers--rw">
      <div className="levers__nibble">
        <span className="levers__hex levers__hex--word" aria-hidden="true">
          {rw ? 'Read' : 'Write'}
        </span>
        <div className="levers__row">
          <button type="button" role="switch" aria-checked={rw === 1} aria-label="Direction bit: 0 is write, 1 is read" title="Direction bit: 0 is write, 1 is read" className="lever" onClick={() => onChange(rw ? 0 : 1)}>
            <span className="lever__cap">R/W</span>
            <span className="lever__slot">
              <span className="lever__knob" />
            </span>
            <span className="lever__digit mono">{rw}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function TroubleSet({ world, onChange }: { world: World; onChange: (t: Partial<Trouble>) => void }) {
  const t = world.trouble;
  return (
    <div className="extras__set" role="group" aria-label="Stir up trouble in the town">
      <span className="extras__title">Stir up trouble</span>
      <Pick
        label="Weather"
        value={t.climate}
        options={[
          { value: 'cold', label: 'Cold' },
          { value: 'normal', label: 'Normal' },
          { value: 'hot', label: 'Hot' },
        ]}
        onChange={(climate) => onChange({ climate })}
      />
      <Switch label="Heavy load" tone="danger" on={t.overload} onChange={(overload) => onChange({ overload })} title="Memory draws 21 A instead of 12.5 A" />
      <Switch label="Weak supply" tone="danger" on={t.brownout} onChange={(brownout) => onChange({ brownout })} title="The 12 V supply sags to 10.25 V" />
      <Switch label="Jam the fan" tone="danger" on={t.jam} onChange={(jam) => onChange({ jam })} title="Something is stuck in the sails" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// The data a "tell" message carries.

interface Range {
  min: number;
  max: number;
  step: number;
  unit: string;
}

function rangeFor(cmd: number, chip: Chip | null): Range | null {
  const info = infoFor(cmd);
  if (info?.format === 'volts') {
    const page = chip?.kind === 'power' ? chip.page : 1;
    const max = chip?.id === 'light' ? 4 : page === 0 ? 1.3 : 1.8;
    return { min: 0, max, step: 0.005, unit: 'V' };
  }
  if (info?.format !== 'linear11') return null;
  switch (info.unit) {
    case 'rpm':
      return { min: 0, max: 7000, step: 40, unit: 'rpm' };
    case '°C':
      return { min: -40, max: 150, step: 1, unit: '°C' };
    case 'A':
      return { min: 0, max: 60, step: 0.5, unit: 'A' };
    default:
      return { min: 0, max: 15, step: 0.25, unit: 'V' };
  }
}

const EXPONENT: Record<string, number> = { rpm: 3, '°C': -2, A: -2, V: -4 };

function TellValue({ chip, msg, onChange }: { chip: Chip | null; msg: Message; onChange: (value: number) => void }) {
  const { cmd, value } = msg;
  const shape = shapeOf(cmd, 'tell');
  const info = infoFor(cmd);
  const mode = chip?.kind === 'power' ? chip.mode : 0x17;
  const flags = FLAGS[cmd];

  if (shape.bytes === 0)
    return (
      <div className="tell tell--none">
        <span className="tell__stamp">No data</span>
        <p>
          The command is the whole message. <span className="mono">{nameOf(cmd)}</span> says it all.
        </p>
      </div>
    );

  const wide = shape.bytes > 1;
  const range = wide ? rangeFor(cmd, chip) : null;
  const presets = PRESETS[cmd];
  const real = info?.format === 'volts' ? decodeULinear16(value, mode) : decodeLinear11(value).value;
  const encode = (v: number) => (info?.format === 'volts' ? encodeULinear16(v, mode) : encodeLinear11(v, EXPONENT[range?.unit ?? 'V']));
  const shown = range?.unit === 'V' && info?.format === 'volts' ? formatVolts(real) : minus(formatNumber(real));

  return (
    <div className="tell">
      <Levers
        label="Data"
        value={wide ? value : value & 0xff}
        bits={wide ? 16 : 8}
        onChange={onChange}
        caption={wide ? (bit) => String(bit) : undefined}
        describe={flags ? (bit) => flags.find((f) => f.bit === bit)?.plain ?? 'not used' : undefined}
      />
      {wide && (
        <div className="tell__order" aria-hidden="true">
          <span>High byte, sent second</span>
          <span>Low byte, sent first</span>
        </div>
      )}
      {range ? (
        <div className="tell__dial">
          <button type="button" className="tell__nudge" onClick={() => onChange(Math.max(0, value - 1) & 0xffff)} aria-label="One count down">
            −
          </button>
          <input type="range" min={range.min} max={range.max} step={range.step} value={Math.min(range.max, Math.max(range.min, real))} onChange={(e) => onChange(encode(Number(e.target.value)))} aria-label={info?.tell ?? 'Value'} aria-valuetext={`${shown} ${range.unit}`} style={{ '--at': `${(100 * (Math.min(range.max, Math.max(range.min, real)) - range.min)) / (range.max - range.min)}%` } as React.CSSProperties} />
          <button type="button" className="tell__nudge" onClick={() => onChange((value + 1) & 0xffff)} aria-label="One count up">
            +
          </button>
          <output className="tell__value">
            {shown} {range.unit}
            {info?.format === 'volts' && <small>{value} counts</small>}
          </output>
        </div>
      ) : presets ? (
        <div className="quick" role="group" aria-label="Ready-made values">
          {presets.map((p) => (
            <button key={p.value} type="button" className="quick__btn" aria-pressed={p.value === (value & 0xff)} onClick={() => onChange(p.value)}>
              <b className="mono">{hex(p.value)}</b> {p.label}
            </button>
          ))}
        </div>
      ) : (
        <p className="tell__plain">{describeRaw(cmd, value, wide, mode)}</p>
      )}
    </div>
  );
}

function describeRaw(cmd: number, value: number, wide: boolean, mode: number): string {
  if (!infoFor(cmd)) return 'These chips do not use this command, so any data is just a guess.';
  const d = decode(cmd, wide ? [value & 0xff, value >> 8] : [value & 0xff], mode);
  if (d.kind === 'flags') return d.set.length ? `Bits up: ${d.set.map((f) => f.bit).join(', ')}` : 'No bits up, so nothing would be cleared.';
  return 'This one is for asking. Send it anyway and see what the chip says.';
}
