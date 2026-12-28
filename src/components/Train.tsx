import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import caboose from '../assets/art/caboose.webp';
import { bitsOf, hex } from '../engine/bits.ts';
import { nameOf } from '../engine/commands.ts';
import { planTrip, type ByteItem, type Ghost, type Item, type Role, type Trip } from '../engine/simulate.ts';
import { explain, type Mood } from '../engine/story.ts';
import type { Phase } from '../state.ts';
import { Icon } from './Icon.tsx';
import { Pip } from './Pip.tsx';
import './Train.css';

/** Milliseconds each kind of car takes to cross the line. */
export const PACE = { start: 260, restart: 170, stop: 200, bit: 17, ninth: 120 } as const;
export const timeFor = (item: Item): number => (item.kind === 'byte' ? PACE.bit * 8 + PACE.ninth : PACE[item.kind]);

type CarState = 'draft' | 'next' | 'now' | 'past' | 'done';

interface Props {
  /** Changes when a new mission starts, which brings the train back to the platform. */
  scene: string;
  trip: Trip;
  phase: Phase;
  cursor: number;
  picked: number | null;
  mood: Mood;
  /** Predict first: show the plan, not what the chip will do with it. */
  blind: boolean;
  /** Static is on, so the windows choose which bit gets hit. */
  zapping: boolean;
  onPick: (id: number) => void;
  onZap: (byte: number, bit: number) => void;
}

export function Train({ scene, trip, phase, cursor, picked, mood, blind, zapping, onPick, onZap }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  const moving = phase === 'running' || phase === 'stepping';

  const stateOf = (index: number): CarState => (phase === 'draft' ? 'draft' : phase === 'done' ? 'done' : index < cursor ? 'past' : index === cursor ? 'now' : 'next');

  // While guessing, only what has already happened is real. The rest is Pip's plan.
  const real = blind ? (phase === 'draft' ? trip.items.slice(0, 1) : trip.items.slice(0, cursor + 1)) : trip.items;
  const guesses = blind && phase !== 'done' && real.at(-1)?.kind !== 'stop' ? planTrip(trip.before, trip.msg).slice(real.length - 1) : [];
  const stop = trip.items.at(-1)!;
  const stopState = guesses.length ? 'next' : stateOf(trip.items.length - 1);

  let byte = -1;

  // Keep the car on the move in view, and know when there is more to scroll to.
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const measure = () => {
      setEdge({ left: box.scrollLeft > 4, right: box.scrollLeft + box.clientWidth < box.scrollWidth - 4 });
      // Cars that have rolled behind the engine drop out of sight, tags and all.
      const [engine, ...cars] = box.querySelectorAll<HTMLElement>('.train__row > .car');
      const cover = engine.getBoundingClientRect().right - engine.offsetWidth * 0.38;
      for (const car of cars) car.toggleAttribute('data-behind', car.getBoundingClientRect().left < cover);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    if (box.firstElementChild) ro.observe(box.firstElementChild);
    box.addEventListener('scroll', measure, { passive: true });
    return () => {
      ro.disconnect();
      box.removeEventListener('scroll', measure);
    };
  }, []);

  useEffect(() => {
    const box = scroller.current;
    if (!box || phase === 'draft') return;
    if (phase !== 'done' && cursor === 0) box.scrollTo({ left: 0, behavior: 'smooth' });
    else show(box, box.querySelector<HTMLElement>('[data-state="now"]'));
  }, [cursor, phase]);

  // Flip a lever and the car it changes comes into view, which matters on a phone.
  const last = useRef({ scene, trip });
  useEffect(() => {
    const was = last.current;
    last.current = { scene, trip };
    const box = scroller.current;
    if (!box || phase !== 'draft' || was.trip === trip) return;
    if (was.scene !== scene) {
      box.scrollTo({ left: 0 });
      return;
    }
    const at = trip.items.findIndex((item, i) => {
      const old = was.trip.items[i];
      return old?.kind !== item.kind || (item.kind === 'byte' && old.kind === 'byte' && old.wire !== item.wire);
    });
    if (at > 0) show(box, box.querySelectorAll<HTMLElement>('.train__row > .car')[at]);
  }, [scene, trip, phase]);

  return (
    <div className="train" data-phase={phase} data-more-left={edge.left || undefined} data-more-right={edge.right || undefined}>
      <div className="train__scroll" ref={scroller}>
        <ol className="train__row" aria-label="The message, one car per byte">
          <li className="car car--loco">
            <Pip mood={mood} rolling={phase === 'running'} />
            <button type="button" className="car__hit" data-picked={picked === 0 || undefined} onClick={() => onPick(0)} aria-label="START. What does it do?" />
            <span className="tag tag--event">START</span>
          </li>

          {real.slice(1, real.at(-1)?.kind === 'stop' ? -1 : undefined).map((item, i) => {
            const state = stateOf(i + 1);
            if (item.kind === 'byte') byte++;
            return item.kind === 'byte' ? (
              <Wagon key={item.id} trip={trip} item={item} index={byte} state={state} picked={picked === item.id} zapping={zapping} onPick={onPick} onZap={onZap} />
            ) : (
              <li key={item.id} className="car car--sign" data-state={state}>
                <span className="sign mono">Sr</span>
                <button type="button" className="car__hit" data-picked={picked === item.id || undefined} onClick={() => onPick(item.id)} aria-label="Repeated START. What does it do?" />
              </li>
            );
          })}

          {guesses.map((g, i) => {
            if (g.kind === 'byte') byte++;
            return <GhostCar key={`g${i}`} ghost={g} guess index={byte} zapping={zapping} zapBit={trip.msg.zap?.byte === byte ? trip.msg.zap.bit : null} onZap={onZap} />;
          })}

          <li className="car car--stop" data-state={stopState}>
            <img src={caboose} width={480} height={304} alt="" draggable={false} />
            <span className="car__stop" aria-hidden="true">
              STOP
            </span>
            <button type="button" className="car__hit" data-picked={picked === stop.id || undefined} onClick={() => onPick(stop.id)} aria-label="STOP. What does it do?" />
          </li>

          {!blind && trip.ghosts.length > 0 && (
            <li className="lost" aria-label={`Never sent: ${trip.ghosts.filter((g) => g.kind === 'byte').length} more bytes`}>
              <span className="lost__label">Never sent</span>
              <ol className="lost__row" aria-hidden="true">
                {trip.ghosts.map((g, i) => (
                  <GhostCar key={i} ghost={g} index={-1} />
                ))}
              </ol>
            </li>
          )}
        </ol>
      </div>
      {moving && <span className="sr-only">The train is moving.</span>}
    </div>
  );
}

/** Bring one car into the clear part of the line, but only if it is not there already. */
function show(box: HTMLElement, car: HTMLElement | null | undefined) {
  if (!car) return;
  const from = car.offsetLeft;
  const room = box.clientWidth;
  if (from + car.offsetWidth * 1.6 > box.scrollLeft + room || from < box.scrollLeft + room * 0.3) box.scrollTo({ left: from - room * 0.45, behavior: 'smooth' });
}

const ghostTag = (g: Ghost): string => {
  const names: Record<Role, string> = { addrW: 'address + W', addrR: 'address + R', command: g.value === null ? 'command' : nameOf(g.value), count: 'count', data: 'data', pec: 'PEC', alert: 'who rang' };
  if (g.role === 'addrW' || g.role === 'addrR') return g.value === null ? names[g.role] : `0x${hex(g.value >> 1)} + ${g.value & 1 ? 'R' : 'W'}`;
  if (g.role === 'data' && (g.part === 'low' || g.part === 'high')) return `${g.part} byte`;
  return names[g.role ?? 'data'];
};

function GhostCar({ ghost: g, guess = false, index, zapping = false, zapBit = null, onZap }: { ghost: Ghost; guess?: boolean; index: number; zapping?: boolean; zapBit?: number | null; onZap?: (byte: number, bit: number) => void }) {
  if (g.kind === 'restart')
    return (
      <li className="car car--sign" data-state={guess ? 'draft' : 'lost'}>
        <span className="sign mono">Sr</span>
      </li>
    );
  return (
    <li className="car" data-state={guess ? 'draft' : 'lost'}>
      <div className="wagon" data-driver={g.driver} data-empty={g.value === null || undefined}>
        <Windows value={g.value} byte={index} zapBit={zapBit} zapping={zapping && guess} onZap={onZap} />
        <span className="wagon__plate mono">{g.value === null ? '??' : hex(g.value)}</span>
        <Running />
      </div>
      <Signal ack={null} />
      <span className="tag" data-driver={g.driver}>
        {ghostTag(g)}
      </span>
    </li>
  );
}

function Wagon({ trip, item, index, state, picked, zapping, onPick, onZap }: { trip: Trip; item: ByteItem; index: number; state: CarState; picked: boolean; zapping: boolean; onPick: (id: number) => void; onZap: (byte: number, bit: number) => void }) {
  const note = explain(trip, item);
  const waiting = state === 'next';
  const hidden = waiting && item.driver !== 'host';
  const ninth = item.ack ? 'acknowledged' : 'not acknowledged';
  return (
    <li className="car" data-state={state}>
      <div className="wagon" data-driver={item.driver} data-picked={picked || undefined} data-zapped={item.zapBit !== null || undefined}>
        <Windows value={waiting ? null : item.wire} byte={index} zapBit={item.zapBit} zapping={zapping && !waiting} onZap={onZap} />
        <span className="wagon__plate mono">
          {item.zapBit !== null && !waiting && <s>{hex(item.sent)}</s>}
          {hidden ? '??' : hex(waiting ? item.sent : item.wire)}
        </span>
        <Running />
        <button type="button" className="wagon__hit" onClick={() => onPick(item.id)} aria-pressed={picked} aria-label={`${note.tag}: ${hex(item.wire)}, sent by the ${item.driver === 'host' ? 'host' : 'chip'}, ${ninth}. Explain this byte.`} />
      </div>
      <Signal ack={waiting ? null : item.ack} />
      <span className="tag" data-driver={item.driver}>
        {note.tag}
      </span>
    </li>
  );
}

const Running = () => (
  <>
    <span className="wagon__frame" />
    <span className="wagon__wheel" />
    <span className="wagon__wheel" />
  </>
);

/** The ninth beat: arm down for ACK, arm out for NACK. */
function Signal({ ack }: { ack: boolean | null }) {
  return (
    <span className="signal" data-ack={ack === null ? 'wait' : ack ? 'yes' : 'no'} aria-hidden="true">
      <span className="signal__post" />
      <span className="signal__arm" />
      <span className="signal__lamp mono">{ack === null ? '' : ack ? 'A' : 'N'}</span>
    </span>
  );
}

interface WindowsProps {
  value: number | null;
  byte: number;
  zapBit: number | null;
  zapping: boolean;
  onZap?: (byte: number, bit: number) => void;
}

function Windows({ value, byte, zapBit, zapping, onZap }: WindowsProps) {
  const bits = value === null ? null : bitsOf(value);

  const move = (e: KeyboardEvent, bit: number) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...(e.currentTarget.closest('.train__row')?.querySelectorAll<HTMLButtonElement>('button.win') ?? [])];
    const here = all.indexOf(e.currentTarget as HTMLButtonElement);
    const next = all[here + step];
    next?.focus();
    next?.click();
    void bit;
  };

  return (
    <span className="wagon__bits" role={zapping ? 'radiogroup' : undefined} aria-label={zapping ? `Byte ${byte + 1}: choose the bit that static will flip` : undefined}>
      {Array.from({ length: 8 }, (_, i) => {
        const bit = 7 - i;
        const on = bits?.[i];
        const props = { className: 'win', 'data-on': on === undefined ? undefined : on, 'data-zap': zapBit === bit || undefined, style: { '--i': i } as React.CSSProperties };
        const inside = (
          <>
            <span className="win__digit">{on ?? ''}</span>
            {zapBit === bit && (
              <span className="win__bolt">
                <Icon name="bolt" size="100%" />
              </span>
            )}
          </>
        );
        return zapping && onZap ? (
          <button key={bit} type="button" {...props} role="radio" aria-checked={zapBit === bit} tabIndex={zapBit === bit ? 0 : -1} aria-label={`Bit ${bit}`} onClick={() => onZap(byte, bit)} onKeyDown={(e) => move(e, bit)}>
            {inside}
          </button>
        ) : (
          <span key={bit} {...props} aria-hidden="true">
            {inside}
          </span>
        );
      })}
    </span>
  );
}
