import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './hooks.ts';
import './Board.css';

const REEL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.';
const MAIN = 11;
const SUB = 22;

export type BoardStatus = 'preview' | 'guess' | 'moving' | 'arrived';

const STATUS: Record<BoardStatus, string> = {
  preview: 'Preview',
  guess: 'Your guess?',
  moving: 'On the line',
  arrived: 'Arrived',
};

interface Props {
  main: string;
  sub: string;
  status: BoardStatus;
  tone: 'good' | 'note' | 'bad' | 'idle';
  ringing: boolean;
  onBell: () => void;
}

export function Board({ main, sub, status, tone, ringing, onBell }: Props) {
  return (
    <div className="board" data-tone={tone} data-status={status}>
      <span className="board__post" />
      <span className="board__post" />
      <div className="board__case">
        <div className="board__head">
          <span className="board__title">Arrivals</span>
          <button type="button" className="board__bell" data-ringing={ringing || undefined} onClick={onBell} disabled={!ringing} title={ringing ? 'Someone is pulling SMBALERT# low' : 'SMBALERT# is quiet'}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2.5a1.6 1.6 0 0 1 1.6 1.6v.6a6.2 6.2 0 0 1 4.6 6v4.2l1.7 2.4c.4.6 0 1.4-.7 1.4H4.8c-.7 0-1.1-.8-.7-1.4l1.7-2.4v-4.2a6.2 6.2 0 0 1 4.6-6v-.6A1.6 1.6 0 0 1 12 2.5z" />
              <path d="M9.6 20.2h4.8a2.4 2.4 0 0 1-4.8 0z" />
            </svg>
            <span className="sr-only">{ringing ? 'The alarm bell is ringing. Ask who rang.' : 'The alarm bell is quiet.'}</span>
            {ringing && <span aria-hidden="true">Who rang?</span>}
          </button>
          <span className="board__status">{STATUS[status]}</span>
        </div>
        <Flaps text={main} cells={MAIN} className="flaps flaps--main" />
        <Flaps text={sub} cells={SUB} className="flaps flaps--sub" />
      </div>
    </div>
  );
}

/** Centre text in a fixed number of cells. */
function centre(text: string, cells: number): string {
  const t = text.toUpperCase().replace('0X', '0x').slice(0, cells);
  const left = Math.floor((cells - t.length) / 2);
  return `${' '.repeat(left)}${t}`.padEnd(cells);
}

function Flaps({ text, cells, className }: { text: string; cells: number; className: string }) {
  const target = centre(text, cells);
  return (
    <div className={className} role="img" aria-label={text}>
      {[...target].map((ch, i) => (
        <Flap key={i} ch={ch} index={i} />
      ))}
    </div>
  );
}

/** One split-flap cell. It riffles through a few letters before it lands. */
function Flap({ ch, index }: { ch: string; index: number }) {
  const calm = useReducedMotion();
  const [shown, setShown] = useState(ch);
  const [turn, setTurn] = useState(0);
  const now = useRef(ch);

  useEffect(() => {
    if (now.current === ch) return;
    const land = () => {
      now.current = ch;
      setShown(ch);
      setTurn((n) => n + 1);
    };
    if (calm) {
      land();
      return;
    }
    const stops = 2 + (index % 3);
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    for (let i = 0; i < stops; i++)
      timers.push(
        setTimeout(() => {
          const next = REEL[(index * 7 + i * 11 + ch.charCodeAt(0)) % REEL.length];
          now.current = next;
          setShown(next);
          setTurn((n) => n + 1);
        }, index * 9 + i * 58),
      );
    timers.push(setTimeout(land, index * 9 + stops * 58));
    return () => timers.forEach(clearTimeout);
  }, [ch, index, calm]);

  return (
    <span className="flap" aria-hidden="true">
      <span key={turn} className="flap__leaf">
        {shown}
      </span>
    </span>
  );
}
