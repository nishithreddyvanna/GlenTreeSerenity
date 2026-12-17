import { useTourStore } from '../store/useTourStore';
import { HUD, useHudInsets } from './ui/layout';

const TICKS = Array.from({ length: 24 }, (_, i) => i * 15);

/**
 * Live North compass. compassHeadingDeg is the camera heading (0 = looking North, 90 = East),
 * so the dial rotates by -heading to keep "N" pointing at true north on screen.
 * Click → snap the view North-up.
 */
export function CompassWidget() {
  const heading = useTourStore((s) => s.compassHeadingDeg);
  const requestNorthSnap = useTourStore((s) => s.requestNorthSnap);
  const { right, narrow } = useHudInsets();
  const cardinal = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(heading / 45) % 8];

  return (
    <div
      className="pointer-events-none fixed z-30 transition-[right] duration-300 ease-out"
      style={{ top: narrow ? HUD.top + 4 : HUD.top + 4, right }}
    >
      <button
        type="button"
        onClick={requestNorthSnap}
        title="Snap view to North"
        aria-label={`Compass, heading ${Math.round(heading)} degrees ${cardinal}. Click to face north.`}
        className="glass group pointer-events-auto relative flex h-[68px] w-[68px] items-center justify-center rounded-full transition-transform duration-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
      >
        <svg viewBox="-50 -50 100 100" className="absolute inset-0 h-full w-full" style={{ transform: `rotate(${-heading}deg)` }}>
          <circle r="40" fill="none" stroke="rgba(201,168,106,0.28)" strokeWidth="0.8" />
          {TICKS.map((a) => (
            <line
              key={a}
              x1="0"
              y1={-40}
              x2="0"
              y2={a % 90 === 0 ? -34 : -37}
              stroke={a === 0 ? '#C9A86A' : 'rgba(248,246,242,0.35)'}
              strokeWidth={a % 90 === 0 ? 1.4 : 0.8}
              transform={`rotate(${a})`}
            />
          ))}
          {/* needle */}
          <path d="M0 -27 L5.5 0 L0 -4 L-5.5 0 Z" fill="#C9A86A" />
          <path d="M0 27 L5.5 0 L0 4 L-5.5 0 Z" fill="rgba(148,163,184,0.55)" />
          <circle r="2.4" fill="#0B1636" stroke="#C9A86A" strokeWidth="1" />
          {(
            [
              ['N', 0, '#E3CB98'],
              ['E', 90, 'rgba(248,246,242,0.6)'],
              ['S', 180, 'rgba(248,246,242,0.6)'],
              ['W', 270, 'rgba(248,246,242,0.6)'],
            ] as const
          ).map(([l, a, c]) => {
            const r = (a * Math.PI) / 180;
            return (
              <text
                key={l}
                x={Math.sin(r) * 43.5}
                y={-Math.cos(r) * 43.5 + 3}
                textAnchor="middle"
                fontSize={l === 'N' ? 10 : 7.5}
                fontWeight={l === 'N' ? 700 : 500}
                fill={c}
                transform={`rotate(${heading} ${Math.sin(r) * 43.5} ${-Math.cos(r) * 43.5})`}
                style={{ fontFamily: 'Inter Variable, Inter, sans-serif' }}
              >
                {l}
              </text>
            );
          })}
        </svg>
        <span className="pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-navy-deep/80 px-2 py-0.5 font-mono text-[0.6rem] tabular-nums text-gold-soft opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          {Math.round(heading)}° {cardinal}
        </span>
      </button>
    </div>
  );
}
