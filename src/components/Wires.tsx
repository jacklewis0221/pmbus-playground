import { useMemo, useState } from 'react';
import { hex } from '../engine/bits.ts';
import { byteItems, type ByteItem, type Item, type Trip } from '../engine/simulate.ts';
import { explain } from '../engine/story.ts';
import './Wires.css';

const BIT = 21;
const GAP = 10;
const EDGE = 32;
const HI = 0;
const LO = 34;
const SCL_Y = 62;
const SDA_Y = 128;

type Owner = 'host' | 'chip' | 'nobody';

interface Slot {
  x: number;
  w: number;
  /** Level of SDA during the clock pulse. */
  level: 0 | 1;
  owner: Owner;
  item: ByteItem;
  bit: number; // 7 to 0, or -1 for the ninth beat
}

interface Mark {
  x: number;
  w: number;
  item: Item;
}

/** Lay the whole trip out along one time axis. */
function layOut(trip: Trip) {
  let x = 10;
  let scl = '';
  const slots: Slot[] = [];
  const marks: Mark[] = [];
  const bytes: Mark[] = [];
  const sda: Array<{ d: string; owner: Owner }> = [];
  let level: 0 | 1 = 1;
  let last: Owner = 'nobody';

  const y = (v: 0 | 1) => (v ? HI : LO);
  /** SDA moves in its own colour, on whoever is holding the wire. */
  const line = (x0: number, x1: number, to: 0 | 1, owner: Owner) => {
    const lean = 4;
    const prev = sda.at(-1);
    const piece = level === to ? `L${x0} ${SDA_Y + y(to)}L${x1} ${SDA_Y + y(to)}` : `L${x0} ${SDA_Y + y(level)}L${x0 + lean} ${SDA_Y + y(to)}L${x1} ${SDA_Y + y(to)}`;
    if (prev && last === owner) prev.d += piece;
    else sda.push({ owner, d: `M${x0} ${SDA_Y + y(level)}${piece}` });
    level = to;
    last = owner;
  };
  const clock = (x0: number, w: number) => {
    const a = x0 + w * 0.3;
    const b = x0 + w * 0.78;
    scl += `L${a} ${SCL_Y + LO}L${a + 3} ${SCL_Y + HI}L${b} ${SCL_Y + HI}L${b + 3} ${SCL_Y + LO}L${x0 + w} ${SCL_Y + LO}`;
  };

  scl = `M${x} ${SCL_Y + HI}`;
  line(x, x + 8, 1, 'nobody');
  x += 8;

  for (const item of trip.items) {
    if (item.kind === 'byte') {
      bytes.push({ x, w: BIT * 9, item });
      for (let i = 0; i < 9; i++) {
        const ninth = i === 8;
        const v: 0 | 1 = ninth ? (item.ack ? 0 : 1) : ((item.wire >> (7 - i)) & 1) ? 1 : 0;
        const owner: Owner = ninth ? item.acker : item.driver;
        line(x, x + BIT, v, owner);
        clock(x, BIT);
        slots.push({ x, w: BIT, level: v, owner, item, bit: ninth ? -1 : 7 - i });
        x += BIT;
      }
      scl += `L${x + GAP} ${SCL_Y + LO}`;
      line(x, x + GAP, level, 'host');
      x += GAP;
    } else if (item.kind === 'start') {
      // SDA falls while SCL is high.
      marks.push({ x, w: EDGE, item });
      line(x, x + EDGE * 0.4, 1, 'host');
      line(x + EDGE * 0.4, x + EDGE, 0, 'host');
      scl += `L${x + EDGE * 0.75} ${SCL_Y + HI}L${x + EDGE * 0.75 + 3} ${SCL_Y + LO}L${x + EDGE} ${SCL_Y + LO}`;
      x += EDGE;
    } else if (item.kind === 'restart') {
      // Let SDA rise while SCL is low, raise SCL, then pull SDA down again.
      const w = EDGE * 1.35;
      marks.push({ x, w, item });
      line(x, x + w * 0.55, 1, 'host');
      line(x + w * 0.55, x + w, 0, 'host');
      scl += `L${x + w * 0.3} ${SCL_Y + LO}L${x + w * 0.3 + 3} ${SCL_Y + HI}L${x + w * 0.8} ${SCL_Y + HI}L${x + w * 0.8 + 3} ${SCL_Y + LO}L${x + w} ${SCL_Y + LO}`;
      x += w;
    } else if (item.kind === 'stop') {
      marks.push({ x, w: EDGE, item });
      line(x, x + EDGE * 0.6, 0, 'host');
      line(x + EDGE * 0.6, x + EDGE, 1, 'nobody');
      scl += `L${x + EDGE * 0.3} ${SCL_Y + LO}L${x + EDGE * 0.3 + 3} ${SCL_Y + HI}L${x + EDGE} ${SCL_Y + HI}`;
      x += EDGE;
    }
  }
  line(x, x + 16, 1, 'nobody');
  scl += `L${x + 16} ${SCL_Y + HI}`;
  return { width: x + 26, scl, sda, slots, marks, bytes };
}

const time = (seconds: number): string => (seconds >= 1e-3 ? `${(seconds * 1e3).toFixed(2)} ms` : `${Math.round(seconds * 1e6)} µs`);

export function Wires({ trip, covered }: { trip: Trip; covered: boolean }) {
  const plan = useMemo(() => layOut(trip), [trip]);
  const [at, setAt] = useState<number | null>(null);
  const beats = byteItems(trip).length * 9;
  const slot = at === null ? null : (plan.slots[at] ?? null);

  return (
    <section className="section section--night wires" id="wires">
      <div className="section__in">
        <header className="section__head">
          <h2 className="section__title">On the wire</h2>
          <p className="section__lead">This is what a logic analyzer would show. SCL keeps the beat and SDA carries the bits. SDA may only change while SCL is low, except to shout START or STOP.</p>
        </header>

        {covered ? (
          <p className="wires__wait">You chose to predict first. The trace appears here once the train arrives.</p>
        ) : (
          <>
            <div className="scope" tabIndex={0} role="group" aria-label="Trace of the message. Scrolls sideways.">
              <svg width={plan.width} height={196} viewBox={`0 0 ${plan.width} 196`} onPointerLeave={() => setAt(null)} role="img" aria-label={describe(trip)}>
                {plan.bytes.map((b, i) => (
                  <g key={i} className="scope__byte" data-owner={(b.item as ByteItem).driver}>
                    <path d={`M${b.x + 2} 30v-6h${BIT * 8 - 4}v6`} />
                    <text x={b.x + BIT * 4} y={17}>
                      {hex((b.item as ByteItem).wire)}
                      <tspan dx="8">{explain(trip, b.item).tag}</tspan>
                    </text>
                  </g>
                ))}
                {plan.slots.map((s, i) => (
                  <g key={i}>
                    <rect className="scope__slot" data-ninth={s.bit < 0 || undefined} data-at={at === i || undefined} x={s.x} y={38} width={s.w} height={150} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)} />
                    <text className="scope__bit" data-owner={s.owner} data-zap={s.item.zapBit === s.bit || undefined} x={s.x + s.w * 0.54} y={184}>
                      {s.bit < 0 ? (s.level ? 'N' : 'A') : s.level}
                    </text>
                  </g>
                ))}
                {plan.marks.map((m, i) => (
                  <g key={i} className="scope__event">
                    <rect x={m.x} y={38} width={m.w} height={150} />
                    <text x={m.x + m.w / 2} y={52}>
                      {m.item.kind === 'start' ? 'S' : m.item.kind === 'stop' ? 'P' : 'Sr'}
                    </text>
                  </g>
                ))}
                <path className="scope__scl" d={plan.scl} />
                {plan.sda.map((p, i) => (
                  <path key={i} className="scope__sda" data-owner={p.owner} d={p.d} />
                ))}
              </svg>
            </div>
            <div className="wires__foot">
              <ul className="wires__key">
                <li data-owner="clock">SCL, the beat</li>
                <li data-owner="host">SDA, held by the host</li>
                <li data-owner="chip">SDA, held by the chip</li>
                <li data-owner="nobody">let go, so it floats high</li>
              </ul>
              <p className="wires__say" aria-live="polite">
                {slot ? say(trip, slot) : `${byteItems(trip).length} bytes of nine beats each: ${beats} clock pulses. About ${time(beats / 100e3)} at 100 kHz, or ${time(beats / 400e3)} at 400 kHz.`}
              </p>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function say(trip: Trip, s: Slot): string {
  const tag = explain(trip, s.item).tag;
  if (s.bit < 0) return s.level ? `Ninth beat after ${tag}: SDA stays high. NACK.` : `Ninth beat after ${tag}: the ${s.owner} pulls SDA low. ACK.`;
  const zap = s.item.zapBit === s.bit ? ' Static flipped this one.' : '';
  return `${tag}, bit ${s.bit}: ${s.level ? 'SDA is let go, so it reads 1.' : `the ${s.owner} pulls SDA low, so it reads 0.`}${zap}`;
}

const describe = (trip: Trip): string =>
  trip.items
    .map((i) => (i.kind === 'byte' ? `${hex(i.wire)} ${i.ack ? 'ACK' : 'NACK'}` : i.kind === 'start' ? 'START' : i.kind === 'stop' ? 'STOP' : 'repeated START'))
    .join(', ');
