import { useMemo } from 'react';
import { ArrowRightIcon, TAG_COLOR_LIST, type TagColor } from '@/components/ui';
import { DEFAULT_CATEGORIES, strategyText } from '@/lib/strategy';
import { useStrategyLibrary } from '../useStrategyBlocks';
import type { StrategyCategoryDef, StrategyStep } from '@/types/db';

export interface BlockStyle {
  block: string;
  ring: string;
  label: string;
  dot: string;
  tf: string;
  soft: string;
}

// Literal class strings per colour so Tailwind's scanner keeps them — never
// build these via `${color}` interpolation.
export const COLOR_STYLE: Record<TagColor, BlockStyle> = {
  gray: {
    block: 'border-border-strong bg-raised',
    ring: 'ring-text-muted',
    label: 'text-text-dim',
    dot: 'bg-text-dim',
    tf: 'bg-border text-text-muted',
    soft: 'bg-border/60 text-text-muted',
  },
  red: {
    block: 'border-tag-red/35 bg-tag-red/[0.08]',
    ring: 'ring-tag-red',
    label: 'text-tag-red/90',
    dot: 'bg-tag-red',
    tf: 'bg-tag-red/20 text-tag-red',
    soft: 'bg-tag-red/15 text-tag-red',
  },
  orange: {
    block: 'border-tag-orange/35 bg-tag-orange/[0.08]',
    ring: 'ring-tag-orange',
    label: 'text-tag-orange/90',
    dot: 'bg-tag-orange',
    tf: 'bg-tag-orange/20 text-tag-orange',
    soft: 'bg-tag-orange/15 text-tag-orange',
  },
  amber: {
    block: 'border-tag-amber/35 bg-tag-amber/[0.08]',
    ring: 'ring-tag-amber',
    label: 'text-tag-amber/90',
    dot: 'bg-tag-amber',
    tf: 'bg-tag-amber/20 text-tag-amber',
    soft: 'bg-tag-amber/15 text-tag-amber',
  },
  green: {
    block: 'border-tag-green/35 bg-tag-green/[0.08]',
    ring: 'ring-tag-green',
    label: 'text-tag-green/90',
    dot: 'bg-tag-green',
    tf: 'bg-tag-green/20 text-tag-green',
    soft: 'bg-tag-green/15 text-tag-green',
  },
  teal: {
    block: 'border-tag-teal/35 bg-tag-teal/[0.08]',
    ring: 'ring-tag-teal',
    label: 'text-tag-teal/90',
    dot: 'bg-tag-teal',
    tf: 'bg-tag-teal/20 text-tag-teal',
    soft: 'bg-tag-teal/15 text-tag-teal',
  },
  blue: {
    block: 'border-tag-blue/35 bg-tag-blue/[0.08]',
    ring: 'ring-tag-blue',
    label: 'text-tag-blue/90',
    dot: 'bg-tag-blue',
    tf: 'bg-tag-blue/20 text-tag-blue',
    soft: 'bg-tag-blue/15 text-tag-blue',
  },
  violet: {
    block: 'border-tag-violet/35 bg-tag-violet/[0.08]',
    ring: 'ring-tag-violet',
    label: 'text-tag-violet/90',
    dot: 'bg-tag-violet',
    tf: 'bg-tag-violet/20 text-tag-violet',
    soft: 'bg-tag-violet/15 text-tag-violet',
  },
  pink: {
    block: 'border-tag-pink/35 bg-tag-pink/[0.08]',
    ring: 'ring-tag-pink',
    label: 'text-tag-pink/90',
    dot: 'bg-tag-pink',
    tf: 'bg-tag-pink/20 text-tag-pink',
    soft: 'bg-tag-pink/15 text-tag-pink',
  },
};

export function isTagColor(c: unknown): c is TagColor {
  return typeof c === 'string' && (TAG_COLOR_LIST as string[]).includes(c);
}

/** Style for a stored colour name; anything unknown falls back to gray. */
export function styleForColor(c: unknown): BlockStyle {
  return isTagColor(c) ? COLOR_STYLE[c] : COLOR_STYLE.gray;
}

/** The user's categories (sorted by position) plus a lookup by key. */
export function useStrategyCategories(): {
  categories: StrategyCategoryDef[];
  byKey: Map<string, StrategyCategoryDef>;
} {
  const { data } = useStrategyLibrary();
  return useMemo(() => {
    const categories = data?.categories ?? DEFAULT_CATEGORIES;
    return { categories, byKey: new Map(categories.map((c) => [c.key, c])) };
  }, [data]);
}

/**
 * Resolves a block's look: its own colour from the library if it has one,
 * otherwise its category's. Trades store block names, not colours, so a
 * recolour shows up on every past trade too. A step whose category was
 * deleted shows in gray.
 */
export function useBlockStyle(): (step: { cat: string; name: string }) => BlockStyle {
  const { data } = useStrategyLibrary();
  return useMemo(() => {
    const own = new Map<string, TagColor>();
    for (const b of data?.blocks ?? []) if (isTagColor(b.color)) own.set(`${b.category}:${b.name}`, b.color);
    const catColor = new Map((data?.categories ?? DEFAULT_CATEGORIES).map((c) => [c.key, c.color]));
    return (step) => {
      const c = own.get(`${step.cat}:${step.name}`);
      return c ? COLOR_STYLE[c] : styleForColor(catColor.get(step.cat));
    };
  }, [data]);
}

/** One block of the chain as a small card: role on top, name below, timeframe as a badge. */
export function StepCard({ step, style, className = '' }: { step: StrategyStep; style: BlockStyle; className?: string }) {
  const { byKey } = useStrategyCategories();
  const label = byKey.get(step.cat)?.name;
  return (
    <span
      className={`inline-flex min-w-[4.5rem] flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-left ${style.block} ${className}`}
    >
      {label && (
        <span className={`max-w-[10rem] truncate text-[9px] font-semibold uppercase tracking-[0.12em] ${style.label}`}>
          {label}
        </span>
      )}
      <span className="flex items-center gap-1.5 text-[13px] font-medium leading-tight text-text">
        {step.tf && <span className={`num rounded px-1 py-px text-[10px] font-semibold ${style.tf}`}>{step.tf}</span>}
        {step.name}
      </span>
    </span>
  );
}

/** Small pill form of a block, for lists, filters and the dashboard. */
export function StepPill({ step, style, className = '' }: { step: StrategyStep; style: BlockStyle; className?: string }) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ${style.soft} ${className}`}
    >
      {step.tf && <span className="num opacity-75">{step.tf}</span>}
      <span className="truncate">{step.name}</span>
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
  const styleOf = useBlockStyle();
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
            <StepPill step={step} style={styleOf(step)} />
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
          <StepCard step={step} style={styleOf(step)} />
        </span>
      ))}
    </div>
  );
}
