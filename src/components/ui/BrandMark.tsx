/** Stylised Glentree pine glyph (gold hairline strokes), echoing the brochure masthead. */
export function PineGlyph({ className = '', strokeWidth = 1.6 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 48 56" className={className} fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 4v48" />
        <path d="M17 14l7-7 7 7" />
        <path d="M14 22l10-9 10 9" />
        <path d="M11 30l13-11 13 11" />
        <path d="M8 38l16-13 16 13" />
        <path d="M18 52h12" opacity="0.6" />
      </g>
    </svg>
  );
}

/** "GLENTREE / HOMES" lockup with the pine glyph. */
export function GlentreeLockup({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const glyph = size === 'lg' ? 'h-14 w-12' : size === 'md' ? 'h-9 w-8' : 'h-6 w-5';
  const word = size === 'lg' ? 'text-[2.1rem] tracking-[0.18em]' : size === 'md' ? 'text-lg tracking-[0.16em]' : 'text-sm tracking-[0.14em]';
  const homes = size === 'lg' ? 'text-[0.68rem] tracking-[0.5em]' : 'text-[0.5rem] tracking-[0.42em]';
  return (
    <div className="flex flex-col items-center text-ivory">
      <PineGlyph className={`${glyph} text-gold`} />
      <div className={`mt-1 font-semibold leading-none ${word}`}>GLENTREE</div>
      <div className={`mt-1 self-end pr-[0.2em] font-medium text-gold-soft/90 ${homes}`}>HOMES</div>
    </div>
  );
}

/** "GLENTREE SERENITY" wordmark — display serif with spaced capitals. */
export function SerenityWordmark({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-col items-center leading-none ${className}`}>
      <span className="text-[0.7em] font-semibold tracking-[0.42em] text-gold-soft">GLENTREE</span>
      <span className="mt-[0.18em] font-display text-[1.9em] font-medium tracking-[0.2em] text-ivory">SERENITY</span>
    </div>
  );
}
