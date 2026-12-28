import { useEffect, useRef, type Ref } from 'react';
import cpuDark from '../assets/art/town-cpu-dark.webp';
import cpuLit from '../assets/art/town-cpu-lit.webp';
import lightDark from '../assets/art/town-io-dark.webp';
import lightLit from '../assets/art/town-io-lit.webp';
import memDark from '../assets/art/town-mem-dark.webp';
import memLit from '../assets/art/town-mem-lit.webp';
import millDark from '../assets/art/windmill-dark.webp';
import millLit from '../assets/art/windmill-lit.webp';
import mastDark from '../assets/art/town-radio-dark.webp';
import mastLit from '../assets/art/town-radio-lit.webp';
import nobody from '../assets/art/nobody.webp';
import { hex } from '../engine/bits.ts';
import { fanRpm, railVolts, type ChipId, type World } from '../engine/world.ts';
import { Icon, type IconName } from './Icon.tsx';
import { useReducedMotion } from './hooks.ts';
import './Town.css';

interface Props {
  world: World;
  /** The address the levers point at, and the chip that owns it. A secret is one the page will not comment on yet. */
  addr: number;
  target: ChipId | 'bell' | 'secret' | null;
  hidden: ReadonlySet<ChipId>;
  onVisit: (addr: number) => void;
  /** The real chip has not been found yet, so go and look it up. */
  onLookUp: () => void;
}

const px = (n: number): string => `calc(${n} * var(--px))`;

/** 0 is dark, 1 is the normal voltage, and a little more is a little brighter. */
const glow = (v: number, normal: number) => {
  const r = v / normal;
  return { '--lit': Math.max(0, Math.min(1, (r - 0.45) / 0.5)).toFixed(3), '--bright': Math.max(0.6, Math.min(1.7, 1 + (r - 1) * 2.4)).toFixed(3) } as React.CSSProperties;
};

export function Town({ world, addr, target, hidden, onVisit, onLookUp }: Props) {
  const { reg, light, ti, fan, trouble } = world;
  const [cpu, mem] = reg.rails;
  const rpm = fanRpm(world);
  const lamp = railVolts(world, light, light.rails[0]);

  const plate = (id: ChipId, address: number) => (hidden.has(id) ? '0x??' : `0x${hex(address)}`);
  const visit = (id: ChipId, address: number) => () => !hidden.has(id) && onVisit(address);
  const hint = (id: ChipId) => <span className="sr-only">. {hidden.has(id) ? 'Address not found yet.' : 'Point the address levers here.'}</span>;

  return (
    <div className="town" data-empty={target === null || undefined}>
      <button type="button" className="place" data-on={target === 'fan' || undefined} style={{ left: px(378), width: px(100) }} onClick={visit('fan', fan.address)}>
        <Building dark={millDark} lit={millLit} w={82} h={139} style={glow(1, 1)} />
        <Rotor rpm={rpm} />
        <span className="plate">
          <b className="mono">{plate('fan', fan.address)}</b> <span className="plate__name">Fan</span>
          {trouble.jam && <Badge icon="wrench" />}
        </span>
        {hint('fan')}
      </button>

      <button type="button" className="place" data-on={target === 'reg' || undefined} style={{ left: px(482), width: px(317) }} onClick={visit('reg', reg.address)}>
        <span className="place__pair">
          <Building dark={cpuDark} lit={cpuLit} w={131} h={159} style={glow(railVolts(world, reg, cpu), 0.9)} />
          <Building dark={memDark} lit={memLit} w={182} h={106} style={glow(railVolts(world, reg, mem), 1.25)} flicker={trouble.overload} />
        </span>
        <span className="plate plate--wide">
          <span className="plate__page" data-on={reg.page !== 1 || undefined}>
            <b className="mono">00</b> Processor
          </span>{' '}
          <span className="plate__addr">
            <b className="mono">{plate('reg', reg.address)}</b>
            {trouble.climate === 'hot' && <Badge icon="flame" />}
            {trouble.climate === 'cold' && <Badge icon="snow" cool />}
            {trouble.brownout && <Badge icon="battery" />}
          </span>{' '}
          <span className="plate__page" data-on={reg.page !== 0 || undefined}>
            <b className="mono">01</b> Memory
            {trouble.overload && <Badge icon="weight" />}
          </span>
        </span>
        {hint('reg')}
      </button>

      <button type="button" className="place" data-on={target === 'light' || undefined} style={{ left: px(798), width: px(112) }} onClick={visit('light', light.address)}>
        <span className="beam" style={{ opacity: Math.max(0, Math.min(1, (lamp - 1.5) / 1.8)) }} />
        <Building dark={lightDark} lit={lightLit} w={107} h={164} style={glow(lamp, 3.3)} />
        <span className="plate">
          <b className="mono">{plate('light', light.address)}</b> <span className="plate__name">Lighthouse</span>
        </span>
        {hint('light')}
      </button>

      <button type="button" className="place" data-on={target === 'ti' || undefined} style={{ left: px(921), width: px(88) }} onClick={hidden.has('ti') ? onLookUp : visit('ti', ti.address)} title={hidden.has('ti') ? 'A real TPS546D24A. Look up its address.' : undefined}>
        <Building dark={mastDark} lit={mastLit} w={82} h={172} style={glow(railVolts(world, ti, ti.rails[0]), 0.8)} />
        <Waves on={railVolts(world, ti, ti.rails[0]) > 0} />
        <span className="plate">
          <b className="mono">{plate('ti', ti.address)}</b> <span className="plate__name">Radio</span>
        </span>
        <span className="sr-only">. {hidden.has('ti') ? 'A real TPS546D24A. Its address is in its data sheet.' : 'Point the address levers here.'}</span>
      </button>

      <div className="nobody" data-up={target === null || undefined} aria-hidden="true">
        <img src={nobody} width={480} height={286} alt="" draggable={false} />
        <span className="nobody__sign mono">0x{hex(addr)}</span>
      </div>
    </div>
  );
}

function Building({ dark, lit, w, h, style, flicker = false }: { dark: string; lit: string; w: number; h: number; style: React.CSSProperties; flicker?: boolean }) {
  return (
    <span className="building" style={{ ...style, width: px(w), height: px(h) }}>
      <img src={dark} alt="" draggable={false} />
      <img className="building__lit" data-flicker={flicker || undefined} src={lit} alt="" draggable={false} />
    </span>
  );
}

/** Radio waves, for as long as the mast has power. */
function Waves({ on }: { on: boolean }) {
  return (
    <svg className="waves" viewBox="-50 -30 100 60" data-on={on || undefined} aria-hidden="true">
      {[23, 33, 43].map((r) => {
        const [x, y] = [(r * 0.82).toFixed(1), (r * 0.57).toFixed(1)];
        const d = `M${x}-${y}A${r} ${r} 0 0 1 ${x} ${y}M-${x}-${y}A${r} ${r} 0 0 0-${x} ${y}`;
        return (
          <g key={r}>
            <path className="waves__edge" d={d} />
            <path d={d} />
          </g>
        );
      })}
    </svg>
  );
}

function Badge({ icon, cool = false }: { icon: IconName; cool?: boolean }) {
  return (
    <span className="badge" data-cool={cool || undefined}>
      <Icon name={icon} size="100%" />
    </span>
  );
}

/** Sails that spin with the real rpm. The speed changes smoothly instead of jumping. */
function Rotor({ rpm }: { rpm: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const spin = useRef<Animation | null>(null);
  const calm = useReducedMotion();

  useEffect(() => {
    if (calm || !ref.current) return;
    const a = ref.current.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 2400, iterations: Infinity });
    spin.current = a;
    return () => {
      a.cancel();
      spin.current = null;
    };
  }, [calm]);

  useEffect(() => {
    const a = spin.current;
    if (!a) return;
    const goal = rpm / 4200;
    const from = a.playbackRate;
    const t0 = performance.now();
    let frame = 0;
    const ease = (t: number) => {
      const k = Math.min(1, (t - t0) / 900);
      a.playbackRate = from + (goal - from) * (1 - (1 - k) ** 2);
      if (k < 1) frame = requestAnimationFrame(ease);
    };
    frame = requestAnimationFrame(ease);
    return () => cancelAnimationFrame(frame);
  }, [rpm, calm]);

  return <Sails ref={ref} className="rotor" />;
}

/** Four sails and a hub, drawn around their own centre. */
export function Sails({ className, ref }: { className: string; ref?: Ref<SVGSVGElement> }) {
  return (
    <svg ref={ref} className={className} viewBox="-60 -60 120 120" aria-hidden="true">
      {[0, 90, 180, 270].map((a) => (
        <g key={a} transform={`rotate(${a + 20})`} stroke="#08212e" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
          <path d="M0-6V-57" strokeWidth="4.4" />
          <path d="M1.500-14H15V-56H1.500Z" fill="#fcf0d2" />
          <path d="M1.500-24.500H15M1.500-35H15M1.500-45.500H15M8.200-14V-56" strokeWidth="1.5" stroke="#8e6d3a" />
          <path d="M1.500-14H15V-56H1.500Z" fill="none" />
        </g>
      ))}
      <circle r="7.500" fill="#f7bb42" stroke="#08212e" strokeWidth="2.6" />
    </svg>
  );
}
