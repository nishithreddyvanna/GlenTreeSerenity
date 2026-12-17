import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cx } from './controls';

/**
 * Centered glass modal (z-50): backdrop blur, Esc / click-outside to close, light focus trap,
 * focus restored to the previously focused element on close.
 */
export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  icon,
  children,
  widthClass = 'max-w-3xl',
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  icon?: ReactNode;
  children: ReactNode;
  widthClass?: string;
  footer?: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    panel?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key === 'Tab' && panel) {
        const nodes = panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      prev?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="hud-anim-fade fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/55 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cx(
          'glass hud-anim-rise flex max-h-[min(88vh,900px)] w-full flex-col overflow-hidden rounded-2xl outline-none',
          widthClass,
        )}
      >
        <header className="flex items-start justify-between gap-4 px-6 pb-4 pt-5">
          <div className="flex items-start gap-3">
            {icon && <div className="mt-1 rounded-xl border border-gold/30 bg-gold/10 p-2 text-gold">{icon}</div>}
            <div>
              {eyebrow && <div className="eyebrow">{eyebrow}</div>}
              <h2 className="font-display text-[1.75rem] font-medium leading-tight text-ivory">{title}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-2 text-slate-warm transition-colors hover:bg-white/10 hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            <X size={18} />
          </button>
        </header>
        <div className="gold-hairline mx-6" />
        <div className="hud-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <>
            <div className="gold-hairline mx-6" />
            <div className="px-6 py-3">{footer}</div>
          </>
        )}
      </div>
    </div>
  );
}
