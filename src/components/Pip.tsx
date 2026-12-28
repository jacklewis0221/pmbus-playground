import loco from '../assets/art/loco.webp';
import wheel from '../assets/art/wheel.webp';
import type { Mood } from '../engine/story.ts';
import './Pip.css';

const INK = '#08212e';

/** Hub centres on the trimmed 1402 by 930 artwork. */
const HUBS = [
  [370.6, 819.2],
  [611.2, 818.6],
  [850.6, 822.4],
  [1091.7, 823],
] as const;

export function Pip({ mood, rolling }: { mood: Mood; rolling: boolean }) {
  return (
    <div className="pip" data-rolling={rolling || undefined}>
      <img className="pip__art" src={loco} width={720} height={478} alt="" draggable={false} />
      {HUBS.map(([x, y]) => (
        <img key={x} className="pip__wheel" src={wheel} width={160} height={160} alt="" draggable={false} style={{ left: `${(x / 1402) * 100}%`, top: `${(y / 930) * 100}%` }} />
      ))}
      <svg className="pip__face" viewBox="0 0 1402 930" aria-hidden="true">
        <g transform="translate(1023 243) rotate(9.4)">
          <circle cx="-74" cy="34" r="17" fill="#f3a17c" opacity=".75" />
          <circle cx="74" cy="34" r="17" fill="#f3a17c" opacity=".75" />
          <Eyes mood={mood} />
          <Mouth mood={mood} />
        </g>
      </svg>
    </div>
  );
}

function Eyes({ mood }: { mood: Mood }) {
  if (mood === 'proud')
    return (
      <g fill="none" stroke={INK} strokeWidth="9" strokeLinecap="round">
        <path d="M-66 8q16-22 32 0M34 8q16-22 32 0" />
      </g>
    );
  const wide = mood === 'surprised' || mood === 'alarm';
  const look = mood === 'thinking' ? [-5, -7] : [0, 0];
  return (
    <>
      <g className="pip__eyes">
        {[-50, 50].map((x) => (
          <g key={x} transform={`translate(${x} 4)`}>
            {wide && <ellipse rx="21" ry="25" fill="#fffdf7" stroke={INK} strokeWidth="6" />}
            <ellipse cx={look[0]} cy={look[1]} rx={wide ? 9 : 13} ry={wide ? 11 : 17} fill={INK} />
            <circle cx={look[0] + 4} cy={look[1] - 6} r={wide ? 3 : 4.6} fill="#fffdf7" />
          </g>
        ))}
      </g>
      {(mood === 'worried' || mood === 'alarm') && (
        <g stroke={INK} strokeWidth="8" strokeLinecap="round">
          <path d="M-70-27l30-11M70-27l-30-11" />
        </g>
      )}
      {mood === 'thinking' && <path d="M34-24q16-9 31-1" fill="none" stroke={INK} strokeWidth="8" strokeLinecap="round" />}
    </>
  );
}

function Mouth({ mood }: { mood: Mood }) {
  switch (mood) {
    case 'thinking':
      return <path d="M-14 46q14-7 30 1" fill="none" stroke={INK} strokeWidth="8" strokeLinecap="round" />;
    case 'surprised':
      return <ellipse cx="0" cy="48" rx="11" ry="14" fill={INK} />;
    case 'worried':
      return <path d="M-22 52q11-13 22-3t22-3" fill="none" stroke={INK} strokeWidth="8" strokeLinecap="round" />;
    case 'alarm':
      return <path d="M-24 62q0-26 24-26t24 26z" fill={INK} />;
    default:
      return (
        <g>
          <path d="M-29 32h58q-2 34-29 34t-29-34z" fill={INK} />
          <path d="M-15 55q15-13 30 0-6 9-15 9t-15-9z" fill="#ef6b3f" />
        </g>
      );
  }
}
