import { DoorOpen, Info } from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { getPlan } from '../scene/interior/layout';
import type { VillaSpot } from '../types/serenity';

const FLOOR_LABEL = ['Ground floor', 'First floor', 'Second floor', 'Roof'];
const SPOTS: { spot: VillaSpot; label: string; title: string }[] = [
  { spot: 'street', label: 'Street', title: 'Stand at the front gate' },
  { spot: 'g', label: 'G', title: 'Ground floor' },
  { spot: 'f1', label: '1', title: 'First floor' },
  { spot: 'f2', label: '2', title: 'Second floor' },
  { spot: 'balcony', label: 'Balcony', title: 'First floor balcony' },
  { spot: 'terrace', label: 'Terrace', title: 'Second floor terrace' },
  { spot: 'roof', label: 'Roof', title: 'Roof terrace' },
];

/** In a villa: where you are, and one-tap jumps to the street, each floor, the balcony and terrace. */
function VillaWalkBar({ n }: { n: number }) {
  const data = useTourStore((s) => s.data);
  const room = useTourStore((s) => s.walkRoom);
  const v = data?.villaByNumber.get(n);
  if (!v) return null;
  const plan = getPlan(v.sizeClass);
  const spec = room && plan?.rooms.find((r) => r.floor === room.floor && r.name === room.name);
  const st = useTourStore.getState;
  const onSpot = (spot: VillaSpot) => st().enterVilla(n, spot);
  const current: VillaSpot | null = !room
    ? 'street'
    : room.floor === 3
      ? 'roof'
      : spec?.kind === 'out' && room.floor === 1
        ? 'balcony'
        : /Terrace/i.test(room.name)
          ? 'terrace'
          : (['g', 'f1', 'f2'] as const)[room.floor];
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2">
      <span className="flex min-w-0 items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[11.5px] text-ivory">
        <DoorOpen className="h-3.5 w-3.5 shrink-0 text-gold" />
        <span className="font-semibold">Villa {n}</span>
        <span className="text-gold-soft">·</span>
        <span className="truncate">{room ? `${FLOOR_LABEL[room.floor]} · ${room.name}` : 'Garden'}</span>
        {spec?.size && <span className="font-mono text-[10.5px] text-gold-soft tabular-nums">{spec.size}</span>}
      </span>
      <div role="group" aria-label="Go to" className="inline-flex flex-wrap rounded-full border border-white/10 bg-navy-deep/60 p-0.5">
        {SPOTS.map((sp) => (
          <button
            key={sp.spot}
            type="button"
            title={sp.title}
            onClick={() => onSpot(sp.spot)}
            className={
              'rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ' +
              (current === sp.spot ? 'bg-gold text-navy' : 'text-ivory/75 hover:text-gold')
            }
          >
            {sp.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => st().selectVilla(n, { fly: false })}
        className="flex items-center gap-1.5 rounded-full border border-gold/20 bg-navy-deep/40 px-3 py-1 text-[11.5px] text-ivory/90 transition-colors hover:border-gold/60 hover:text-gold"
      >
        <Info className="h-3 w-3 text-gold" /> Details
      </button>
    </div>
  );
}

/** At eye level: no instruction panel — only, inside a villa, a compact bar with the floor jumps. */
export function WalkModeHud() {
  const viewMode = useTourStore((s) => s.viewMode);
  const walkVilla = useTourStore((s) => s.walkVilla);
  if (viewMode !== 'streetWalk' || walkVilla == null) return null;

  return (
    <div className="pointer-events-none fixed bottom-[5.75rem] left-1/2 z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 justify-center">
      <div className="glass pointer-events-auto rounded-2xl px-3 pb-2.5 pt-0">
        <VillaWalkBar n={walkVilla} />
      </div>
    </div>
  );
}
