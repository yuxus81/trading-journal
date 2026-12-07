import { useId, useMemo, useRef, useState } from 'react';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  TAG_COLOR_LIST,
  TrashIcon,
  UndoIcon,
  type TagColor,
} from '@/components/ui';
import { categoryLabel, stepColor } from '@/lib/strategy';
import { COLOR_STYLE, FlowArrow, StepCard, isTagColor, stepStyle } from './StrategyFlow';
import type { StrategyStep } from '@/types/db';

interface StrategyBuilderProps {
  value: StrategyStep[];
  onChange: (steps: StrategyStep[]) => void;
  /**
   * Categories and block names from the user's own earlier trades. Only
   * offered as typing suggestions — nothing is prefilled or kept in a library.
   */
  suggestions?: { categories: string[]; names: string[] };
}

/** Colours handed to a new category in turn, so neighbouring categories differ. */
const AUTO_COLORS: TagColor[] = ['amber', 'teal', 'blue', 'pink', 'orange', 'red', 'violet', 'green', 'gray'];

interface Draft {
  cat: string;
  name: string;
  tf: string;
  color: TagColor;
  /** The colour was picked by hand — don't overwrite it from the category any more. */
  colorTouched: boolean;
}

const norm = (v: string) => v.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Builds a trade's strategy as a chain of blocks. There is no library: every
 * block is written freshly — category, name, colour, timeframe — and lands at
 * the end of the chain. A block in the chain can be clicked to change it,
 * move it or remove it, in the same form.
 */
export function StrategyBuilder({ value, onChange, suggestions }: StrategyBuilderProps) {
  const ids = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const [undo, setUndo] = useState<StrategyStep[] | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const catRef = useRef<HTMLInputElement>(null);

  const sel = selected !== null && selected < value.length ? selected : null;

  /** Colour a block of this category should get: the one it already has in this chain, else the next free one. */
  const colorFor = (cat: string, chain: StrategyStep[], ignore: number | null = null): TagColor => {
    const same = chain.find((s, i) => i !== ignore && norm(categoryLabel(s)) === norm(cat) && norm(cat) !== '');
    if (same && isTagColor(stepColor(same))) return stepColor(same) as TagColor;
    const used = new Set(chain.map(stepColor));
    return AUTO_COLORS.find((c) => !used.has(c)) ?? 'gray';
  };

  const blank = (chain: StrategyStep[]): Draft => ({ cat: '', name: '', tf: '', color: colorFor('', chain), colorTouched: false });
  const fromStep = (s: StrategyStep): Draft => {
    const c = stepColor(s);
    return { cat: categoryLabel(s), name: s.name, tf: s.tf ?? '', color: isTagColor(c) ? c : 'gray', colorTouched: true };
  };

  const [draft, setDraft] = useState<Draft>(() => blank(value));

  const patchDraft = (patch: Partial<Draft>) =>
    setDraft((d) => {
      const next = { ...d, ...patch };
      // Typing the category of a block that is already in the chain gives it
      // that block's colour, so one category keeps one colour.
      if (patch.cat !== undefined && !next.colorTouched) next.color = colorFor(next.cat, value, sel);
      return next;
    });

  const select = (i: number | null) => {
    setSelected(i);
    setDraft(i === null ? blank(value) : fromStep(value[i]!));
  };

  const draftStep = (): StrategyStep | null => {
    const name = draft.name.trim();
    if (!name) return null;
    return { cat: draft.cat.trim(), name, tf: draft.tf.trim().replace(/\s+/g, '') || null, color: draft.color };
  };

  const submit = () => {
    const step = draftStep();
    if (!step) {
      nameRef.current?.focus();
      return;
    }
    if (sel !== null) {
      onChange(value.map((s, i) => (i === sel ? step : s)));
      setSelected(null);
      setDraft(blank(value));
    } else {
      const next = [...value, step];
      onChange(next);
      setDraft(blank(next));
    }
    catRef.current?.focus();
  };

  const move = (dir: -1 | 1) => {
    if (sel === null) return;
    const to = sel + dir;
    if (to < 0 || to >= value.length) return;
    const next = [...value];
    [next[sel], next[to]] = [next[to]!, next[sel]!];
    onChange(next);
    setSelected(to);
  };

  const removeSelected = () => {
    if (sel === null) return;
    const next = value.filter((_, i) => i !== sel);
    onChange(next);
    setSelected(null);
    setDraft(blank(next));
  };

  const clearChain = () => {
    setUndo(value);
    onChange([]);
    setSelected(null);
    setDraft(blank([]));
  };

  const preview = draftStep() ?? { cat: draft.cat.trim(), name: 'Name', tf: draft.tf.trim() || null, color: draft.color };
  const catList = useMemo(() => [...new Set(suggestions?.categories ?? [])], [suggestions]);
  const nameList = useMemo(() => [...new Set(suggestions?.names ?? [])], [suggestions]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
    if (e.key === 'Escape' && sel !== null) {
      e.preventDefault();
      select(null);
    }
  };

  const field =
    'h-9 w-full min-w-0 rounded-md border border-border bg-bg px-2.5 text-[13px] text-text placeholder:text-text-dim transition-colors focus:border-brand/60 focus:outline-none';
  const label = 'text-[10px] font-semibold uppercase tracking-[0.12em] text-text-dim';

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-text-muted">Strategie</span>
        <div className="flex items-center gap-3">
          {undo && (
            <button
              type="button"
              onClick={() => {
                onChange(undo);
                setUndo(null);
                select(null);
              }}
              className="inline-flex items-center gap-1 text-xs text-text-dim transition-colors hover:text-text"
            >
              <UndoIcon width={12} height={12} />
              Rückgängig
            </button>
          )}
          {value.length > 0 && (
            <button type="button" onClick={clearChain} className="text-xs text-text-dim transition-colors hover:text-loss">
              Leeren
            </button>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-card border border-border bg-bg">
        {/* ── The chain ─────────────────────────────────────────── */}
        <div className="bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.045)_1px,transparent_0)] bg-[length:14px_14px] p-3">
          {value.length === 0 ? (
            <div className="flex min-h-[3.25rem] items-center gap-3">
              <span className="grid h-[3.25rem] w-24 shrink-0 place-items-center rounded-lg border border-dashed border-border-strong text-text-dim">
                <PlusIcon width={16} height={16} />
              </span>
              <p className="text-xs leading-relaxed text-text-dim">
                Schreib den Ablauf des Trades Block für Block: erst die Liquidität, dann was sie ausgelöst hat, am Ende
                den Entry.
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-y-2">
              {value.map((step, i) => (
                <span key={i} className="inline-flex items-center">
                  {i > 0 && <FlowArrow />}
                  <button
                    type="button"
                    aria-pressed={sel === i}
                    aria-label={`Schritt ${i + 1}: ${step.tf ? `${step.tf} ` : ''}${step.name} bearbeiten`}
                    onClick={() => select(sel === i ? null : i)}
                    className={`rounded-lg transition-transform duration-150 ease-out hover:-translate-y-px ${
                      sel === i ? `ring-2 ring-offset-2 ring-offset-bg ${stepStyle(step).ring}` : ''
                    }`}
                  >
                    <StepCard step={step} style={stepStyle(step)} />
                  </button>
                </span>
              ))}
              <span aria-hidden className="inline-flex items-center">
                <FlowArrow />
                <span className="grid h-[3.25rem] w-10 place-items-center rounded-lg border border-dashed border-border-strong text-text-dim">
                  <PlusIcon width={14} height={14} />
                </span>
              </span>
            </div>
          )}
        </div>

        {/* ── Block form: new block, or the selected one ───────── */}
        <div className="flex flex-col gap-3 border-t border-border bg-card/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className={label}>{sel !== null ? `Schritt ${sel + 1} ändern` : 'Neuer Block'}</span>
            {sel !== null && (
              <div className="flex items-center gap-0.5">
                <IconButton label="Nach links" disabled={sel === 0} onClick={() => move(-1)}>
                  <ChevronLeftIcon width={14} height={14} />
                </IconButton>
                <IconButton label="Nach rechts" disabled={sel === value.length - 1} onClick={() => move(1)}>
                  <ChevronRightIcon width={14} height={14} />
                </IconButton>
                <IconButton label="Schritt entfernen" danger onClick={removeSelected}>
                  <TrashIcon width={14} height={14} />
                </IconButton>
              </div>
            )}
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_5.5rem]">
            <input
              ref={catRef}
              aria-label="Kategorie"
              value={draft.cat}
              maxLength={30}
              list={catList.length ? `${ids}-cats` : undefined}
              onChange={(e) => patchDraft({ cat: e.target.value })}
              onKeyDown={onKey}
              placeholder="Kategorie, z. B. Liquidity"
              className={`${field} order-1`}
            />
            <input
              ref={nameRef}
              aria-label="Name"
              value={draft.name}
              maxLength={40}
              list={nameList.length ? `${ids}-names` : undefined}
              onChange={(e) => patchDraft({ name: e.target.value })}
              onKeyDown={onKey}
              placeholder="Name, z. B. Asia Session High"
              className={`${field} order-3 col-span-2 sm:order-2 sm:col-span-1`}
            />
            <input
              aria-label="Timeframe"
              value={draft.tf}
              maxLength={6}
              onChange={(e) => patchDraft({ tf: e.target.value })}
              onKeyDown={onKey}
              placeholder="TF"
              title="Timeframe, z. B. 5m, 1h, D"
              className={`${field} num order-2 sm:order-3`}
            />
          </div>
          {catList.length > 0 && (
            <datalist id={`${ids}-cats`}>
              {catList.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          )}
          {nameList.length > 0 && (
            <datalist id={`${ids}-names`}>
              {nameList.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Farbe">
              {TAG_COLOR_LIST.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={draft.color === c}
                  aria-label={c}
                  title={c}
                  onClick={() => setDraft((d) => ({ ...d, color: c, colorTouched: true }))}
                  className={`h-5 w-5 rounded-full ${COLOR_STYLE[c].dot} ${
                    draft.color === c ? 'ring-2 ring-text ring-offset-2 ring-offset-card' : ''
                  }`}
                />
              ))}
            </div>
            <div className="ml-auto flex items-center gap-3">
              <span aria-hidden className={draft.name.trim() ? '' : 'opacity-40'}>
                <StepCard step={preview} style={stepStyle(preview)} />
              </span>
              <div className="flex flex-col items-stretch gap-1">
                <button
                  type="button"
                  onClick={submit}
                  disabled={!draft.name.trim()}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-brand px-3 text-sm font-medium text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  {sel !== null ? (
                    'Übernehmen'
                  ) : (
                    <>
                      <PlusIcon width={13} height={13} />
                      Hinzufügen
                    </>
                  )}
                </button>
                {sel !== null && (
                  <button
                    type="button"
                    onClick={() => select(null)}
                    className="text-[11px] text-text-dim transition-colors hover:text-text"
                  >
                    Abbrechen
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-7 w-7 place-items-center rounded-md text-text-dim transition-colors disabled:pointer-events-none disabled:opacity-30 ${
        danger ? 'hover:bg-loss/10 hover:text-loss' : 'hover:bg-raised hover:text-text'
      }`}
    >
      {children}
    </button>
  );
}
