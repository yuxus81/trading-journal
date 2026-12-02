import { useState } from 'react';

interface RatingScaleProps {
  value: number | null;
  /** Called with the picked value, or null when the selected value is clicked again. */
  onChange?: (value: number | null) => void;
  readOnly?: boolean;
}

const STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/**
 * 1–10 rating. Editable: a row of ten numbered cells that fill up to the
 * value, with a hover preview. Read-only: the number plus a ten-bar meter, so
 * a column of ratings can be compared at a glance.
 */
export function RatingScale({ value, onChange, readOnly = false }: RatingScaleProps) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;

  if (readOnly || !onChange) {
    if (value == null) return <span className="text-text-dim">—</span>;
    return (
      <span className="inline-flex items-center gap-1.5" aria-label={`${value} von 10`} title={`${value}/10`}>
        <span className="num w-5 text-right text-sm font-medium text-text">{value}</span>
        <span aria-hidden className="flex items-end gap-px">
          {STEPS.map((s) => (
            <span
              key={s}
              className={`w-[3px] rounded-full ${s <= value ? 'bg-star' : 'bg-border-strong'}`}
              style={{ height: `${5 + s * 0.6}px` }}
            />
          ))}
        </span>
      </span>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <div className="grid flex-1 grid-cols-10 gap-1" onMouseLeave={() => setHover(null)} role="group" aria-label="Bewertung">
        {STEPS.map((s) => {
          const on = s <= shown;
          return (
            <button
              key={s}
              type="button"
              aria-label={`${s} von 10`}
              aria-pressed={value === s}
              onMouseEnter={() => setHover(s)}
              onClick={() => onChange(value === s ? null : s)}
              className={`num h-8 min-w-0 rounded-md text-xs font-medium transition-colors duration-150 ${
                on
                  ? `bg-star text-accent-ink ${hover !== null && s === hover ? '' : value === s ? 'ring-1 ring-inset ring-white/40' : ''}`
                  : 'border border-border bg-bg text-text-dim hover:border-border-strong hover:text-text-muted'
              }`}
              style={on ? { opacity: 0.55 + s * 0.045 } : undefined}
            >
              {s}
            </button>
          );
        })}
      </div>
      <span className="num w-10 shrink-0 text-right text-xs text-text-dim">{value != null ? `${value}/10` : '—'}</span>
    </div>
  );
}
