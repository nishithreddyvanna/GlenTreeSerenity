import { useEffect, useState, type CSSProperties } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';

/**
 * Phones: side panels become bottom sheets that can be minimised to a slim strip, so the map or
 * the walk view stays visible. `resetKey` re-expands the sheet when its content changes.
 */
export function useSheet(resetKey?: unknown) {
  const [mini, setMini] = useState(false);
  useEffect(() => setMini(false), [resetKey]);
  return { mini, toggle: () => setMini((m) => !m) };
}

/** Position of a panel shown as a bottom sheet on a narrow screen. */
export function sheetStyle(mini: boolean, height = '62vh'): CSSProperties {
  return { left: 12, right: 12, bottom: 12, top: 'auto', ...(mini ? {} : { height, maxHeight: height }) };
}

/** Grab bar of a bottom sheet: tap to minimise or expand; shows the title while minimised. */
export function SheetGrip({ title, mini, onToggle, onClose }: { title: string; mini: boolean; onToggle: () => void; onClose?: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1 px-2 pt-1.5">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!mini}
        aria-label={mini ? `Expand ${title}` : `Minimise ${title}`}
        className="flex min-h-[40px] min-w-0 flex-1 flex-col items-center justify-center rounded-xl px-2 text-ivory/80 transition-colors hover:bg-white/[0.05]"
      >
        <span className="h-1 w-10 rounded-full bg-white/25" />
        <span className="mt-1 flex max-w-full items-center gap-1 text-[0.7rem] font-semibold">
          {mini ? <ChevronUp size={14} className="shrink-0 text-gold" /> : <ChevronDown size={14} className="shrink-0 text-gold" />}
          <span className="truncate">{mini ? title : 'Minimise'}</span>
        </span>
      </button>
      {mini && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-warm transition-colors hover:bg-white/10 hover:text-ivory"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}
