import type { ButtonHTMLAttributes, ReactNode } from 'react';
import './hud.css';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/** Round/square glass icon button with optional label. */
export function HudButton({
  active = false,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex h-9 items-center justify-center gap-2 rounded-full px-3 text-[0.78rem] font-medium transition-colors duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60',
        active ? 'bg-gold text-navy shadow-[0_0_0_1px_rgba(201,168,106,0.6)]' : 'text-ivory/85 hover:bg-white/[0.07] hover:text-ivory',
        'disabled:cursor-not-allowed disabled:opacity-40',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Filter chip. `color` renders a leading status dot. */
export function Chip({
  selected,
  onClick,
  children,
  color,
  title,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  color?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={selected}
      onClick={onClick}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[0.72rem] font-medium transition-all duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60',
        selected
          ? 'border-gold bg-gold/15 text-gold-soft shadow-[inset_0_0_0_1px_rgba(201,168,106,0.25)]'
          : 'border-white/10 bg-white/[0.03] text-ivory/75 hover:border-gold/40 hover:text-ivory',
      )}
    >
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color, boxShadow: `0 0 6px ${color}` }} />}
      {children}
    </button>
  );
}

/** iOS-style switch row. */
export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled = false,
  icon,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  return (
    <label
      className={cx(
        'flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors duration-200',
        disabled ? 'cursor-not-allowed opacity-40' : 'hover:bg-white/[0.04]',
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        {icon && <span className="text-gold/90">{icon}</span>}
        <span className="min-w-0">
          <span className="block text-[0.8rem] text-ivory">{label}</span>
          {hint && <span className="block truncate text-[0.68rem] text-slate-warm">{hint}</span>}
        </span>
      </span>
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden="true"
        className={cx(
          'relative h-5 w-9 shrink-0 rounded-full border transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-gold/60',
          checked ? 'border-gold bg-gold/80' : 'border-white/15 bg-white/10',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-3.5 w-3.5 rounded-full bg-ivory shadow transition-transform duration-200',
            checked ? 'translate-x-[18px]' : 'translate-x-0.5',
          )}
        />
      </span>
    </label>
  );
}

/** Segmented control. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  size = 'md',
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div role="radiogroup" className={cx('inline-flex rounded-full border border-white/10 bg-navy-deep/60 p-0.5', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cx(
              'inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60',
              size === 'sm' ? 'px-2.5 py-1 text-[0.7rem]' : 'px-3.5 py-1.5 text-[0.76rem]',
              on ? 'bg-gold text-navy shadow' : 'text-ivory/70 hover:text-ivory',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <span className="eyebrow">{children}</span>
      {right}
    </div>
  );
}
