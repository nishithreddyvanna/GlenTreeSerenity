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
