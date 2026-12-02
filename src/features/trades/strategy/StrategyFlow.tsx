import { ArrowRightIcon } from '@/components/ui';
import { CATEGORY, strategyText } from '@/lib/strategy';
import type { StrategyCategory, StrategyStep } from '@/types/db';

// Literal class strings per category so Tailwind's scanner keeps them — never
// build these via `${color}` interpolation.
export const CAT_STYLE: Record<
  StrategyCategory,
  { block: string; ring: string; label: string; dot: string; tf: string; soft: string }
> = {
  context: {
    block: 'border-border-strong bg-raised',
    ring: 'ring-text-muted',
    label: 'text-text-dim',
    dot: 'bg-text-dim',
    tf: 'bg-border text-text-muted',
    soft: 'bg-border/60 text-text-muted',
  },
  liquidity: {
    block: 'border-tag-amber/35 bg-tag-amber/[0.08]',
    ring: 'ring-tag-amber',
    label: 'text-tag-amber/90',
    dot: 'bg-tag-amber',
    tf: 'bg-tag-amber/20 text-tag-amber',
    soft: 'bg-tag-amber/15 text-tag-amber',
  },
  confirmation: {
    block: 'border-tag-teal/35 bg-tag-teal/[0.08]',
    ring: 'ring-tag-teal',
    label: 'text-tag-teal/90',
    dot: 'bg-tag-teal',
    tf: 'bg-tag-teal/20 text-tag-teal',
    soft: 'bg-tag-teal/15 text-tag-teal',
  },
  entry: {
    block: 'border-tag-blue/35 bg-tag-blue/[0.08]',
    ring: 'ring-tag-blue',
    label: 'text-tag-blue/90',
    dot: 'bg-tag-blue',
    tf: 'bg-tag-blue/20 text-tag-blue',
    soft: 'bg-tag-blue/15 text-tag-blue',
  },
  target: {
    block: 'border-tag-pink/35 bg-tag-pink/[0.08]',
    ring: 'ring-tag-pink',
    label: 'text-tag-pink/90',
    dot: 'bg-tag-pink',
    tf: 'bg-tag-pink/20 text-tag-pink',
    soft: 'bg-tag-pink/15 text-tag-pink',
  },
};

/** One block of the chain as a small card: role on top, name below, timeframe as a badge. */
export function StepCard({ step, className = '' }: { step: StrategyStep; className?: string }) {
  const s = CAT_STYLE[step.cat];
  return (
    <span
      className={`inline-flex min-w-[4.5rem] flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-left ${s.block} ${className}`}
    >
      <span className={`text-[9px] font-semibold uppercase tracking-[0.12em] ${s.label}`}>
        {CATEGORY[step.cat].short}
      </span>
      <span className="flex items-center gap-1.5 text-[13px] font-medium leading-tight text-text">
        {step.tf && <span className={`num rounded px-1 py-px text-[10px] font-semibold ${s.tf}`}>{step.tf}</span>}
        {step.name}
      </span>
    </span>
  );
}

export function FlowArrow({ small }: { small?: boolean }) {
  return (
    <span aria-hidden className="flex items-center text-text-dim">
      <span className={`h-px bg-border-strong ${small ? 'w-1.5' : 'w-2.5'}`} />
      <ArrowRightIcon width={small ? 11 : 13} height={small ? 11 : 13} className="-ml-1" />
    </span>
  );
}

interface StrategyFlowProps {
  steps: StrategyStep[];
  /** 'card' for the detail page, 'compact' for table rows and lists. */
  variant?: 'card' | 'compact';
  /** Compact only: keep to one line and fade out what doesn't fit (table rows). */
  singleLine?: boolean;
}

/** Read-only rendering of a strategy chain. */
export function StrategyFlow({ steps, variant = 'card', singleLine = false }: StrategyFlowProps) {
  if (steps.length === 0) return null;
  if (variant === 'compact') {
    // On one line the context (bias, killzone) would push out the part that
    // tells trades apart — liquidity and confirmation. The title keeps it all.
    const shown = singleLine && steps.some((s) => s.cat !== 'context') ? steps.filter((s) => s.cat !== 'context') : steps;
    return (
      <span
        className={
          singleLine
            ? 'flex max-w-full items-center overflow-hidden [mask-image:linear-gradient(to_right,black_85%,transparent)]'
            : 'inline-flex flex-wrap items-center gap-y-1'
        }
        title={strategyText(steps)}
      >
        {shown.map((step, i) => (
          // Arrow and block wrap together, so a line never ends on a dangling arrow.
          <span key={i} className="inline-flex shrink-0 items-center gap-1 pr-1">
            {i > 0 && <FlowArrow small />}
            <span
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ${CAT_STYLE[step.cat].soft}`}
            >
              {step.tf && <span className="num opacity-75">{step.tf}</span>}
              {step.name}
            </span>
          </span>
        ))}
      </span>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-y-2">
      {steps.map((step, i) => (
        <span key={i} className="inline-flex items-center">
          {i > 0 && <FlowArrow />}
          <StepCard step={step} />
        </span>
      ))}
    </div>
  );
}
