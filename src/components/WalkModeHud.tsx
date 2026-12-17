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
  { spot: 'terrace', label: 'Balcony', title: 'Second floor balcony' },
  { spot: 'roof', label: 'Terrace', title: 'Roof terrace' },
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
      : spec?.kind === 'out' && room.floor === 2 && /Balcony/i.test(room.name)
        ? 'terrace'
        : (['g', 'f1', 'f2'] as const)[room.floor];
  return (
    <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
      <span className="flex w-full min-w-0 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[11.5px] text-ivory sm:w-auto sm:gap-2">
        <DoorOpen className="h-3.5 w-3.5 shrink-0 text-gold" />
        <span className="whitespace-nowrap font-semibold">Villa {n}</span>
        <span className="text-gold-soft">·</span>
        <span className="truncate">{room ? `${FLOOR_LABEL[room.floor]} · ${room.name}` : 'Garden'}</span>
        {spec?.size && <span className="hidden font-mono text-[10.5px] text-gold-soft tabular-nums sm:inline">{spec.size}</span>}
      </span>
      <div role="group" aria-label="Go to" className="inline-flex flex-wrap justify-center rounded-full border border-white/10 bg-navy-deep/60 p-0.5">
        {SPOTS.map((sp) => (
          <button
            key={sp.spot}
            type="button"
            title={sp.title}
            onClick={() => onSpot(sp.spot)}
            className={
              'min-h-[32px] rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors sm:min-h-0 sm:px-3 ' +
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
        className="flex min-h-[32px] items-center gap-1.5 rounded-full border border-gold/20 bg-navy-deep/40 px-3 py-1 text-[11.5px] sm:min-h-0 text-ivory/90 transition-colors hover:border-gold/60 hover:text-gold"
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
    <div className="pointer-events-none fixed bottom-[5.25rem] left-1/2 z-30 flex w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2 justify-center sm:bottom-[5.75rem]">
      <div className="glass pointer-events-auto min-w-0 rounded-2xl px-2.5 pb-2.5 pt-0 sm:px-3">
        <VillaWalkBar n={walkVilla} />
      </div>
    </div>
  );
}
