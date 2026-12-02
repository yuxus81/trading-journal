import { useMemo, useRef, useState } from 'react';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ConfirmDialog,
  PencilIcon,
  PlusIcon,
  TAG_COLOR_LIST,
  TrashIcon,
  UndoIcon,
  useToast,
} from '@/components/ui';
import { CATEGORIES, CATEGORY, TF_CATEGORIES, TIMEFRAMES, strategySignature } from '@/lib/strategy';
import {
  useCreateStrategyBlock,
  useDeleteStrategyBlock,
  useStrategyBlocks,
  useUpdateStrategyBlockColor,
} from '../useStrategyBlocks';
import { CAT_STYLE, COLOR_STYLE, FlowArrow, StepCard, StrategyFlow, isTagColor, useBlockStyle } from './StrategyFlow';
import type { StrategyBlock, StrategyCategory, StrategyStep, Trade } from '@/types/db';

interface StrategyBuilderProps {
  value: StrategyStep[];
  onChange: (steps: StrategyStep[]) => void;
  /** Trades of the active account — the source for "recently used" chains. */
  history?: Trade[];
}

/**
 * Builds a trade's strategy as a chain of blocks. The palette below the chain
 * offers the block library by category; a click appends the block to the end
 * of the chain and selects it, so the timeframe row for it is right there.
 * After a block the palette moves on to the category that usually follows
 * (liquidity → confirmation, entry → target), so a typical chain is a handful
 * of clicks without touching the tabs.
 */
export function StrategyBuilder({ value, onChange, history }: StrategyBuilderProps) {
  const toast = useToast();
  const { data: library } = useStrategyBlocks();
  const createBlock = useCreateStrategyBlock();
  const deleteBlock = useDeleteStrategyBlock();
  const updateColor = useUpdateStrategyBlockColor();
  const styleOf = useBlockStyle();

  const [tab, setTab] = useState<StrategyCategory>(() => {
    const last = value[value.length - 1];
    return last ? CATEGORY[last.cat].next : 'liquidity';
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [manage, setManage] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<StrategyBlock | null>(null);
  // Manage mode: the block whose colour / deletion is being edited.
  const [editing, setEditing] = useState<StrategyBlock | null>(null);
  const [undo, setUndo] = useState<StrategyStep[] | null>(null);
  // Enter submits and unmounts the input, which can fire blur with the stale
  // draft still in the closure — the ref makes the second submit a no-op.
  const draftDone = useRef(false);

  const blocks = library?.blocks ?? [];
  const editable = library?.editable ?? false;
  const tabBlocks = blocks.filter((b) => b.category === tab);
  const sel = selected !== null && selected < value.length ? selected : null;
  const selStep = sel !== null ? value[sel] : null;

  // Up to three distinct chains from the latest trades, newest first.
  const recent = useMemo(() => {
    const seen = new Set<string>([strategySignature(value)]);
    const out: StrategyStep[][] = [];
    for (const t of history ?? []) {
      if (t.strategy.length === 0) continue;
      const sig = strategySignature(t.strategy);
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push(t.strategy);
      if (out.length === 3) break;
    }
    return out;
  }, [history, value]);

  const setColor = (b: StrategyBlock, color: string | null) => {
    if (!b.id) return;
    setEditing({ ...b, color });
    updateColor.mutate(
      { id: b.id, color },
      {
        onError: () => {
          setEditing(b);
          toast('Farbe nicht gespeichert — fehlt das Datenbank-Update (2026-12-02b)?', 'error');
        },
      },
    );
  };

  const addBlock = (b: StrategyBlock) => {
    const step: StrategyStep = { cat: b.category, name: b.name, tf: null };
    // Always appended: the chain is built in the order things happened, and
    // a selected step (selected to set its timeframe) must not redirect where
    // the next block lands. The arrows in the step editor reorder.
    onChange([...value, step]);
    setSelected(value.length);
    setTab(CATEGORY[b.category].next);
  };

  const patchSelected = (patch: Partial<StrategyStep>) => {
    if (sel === null) return;
    onChange(value.map((s, i) => (i === sel ? { ...s, ...patch } : s)));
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
    onChange(value.filter((_, i) => i !== sel));
    setSelected(value.length > 1 ? Math.max(0, sel - 1) : null);
  };

  const applyChain = (chain: StrategyStep[]) => {
    setUndo(value);
    onChange(chain.map((s) => ({ ...s })));
    setSelected(null);
    setTab(CATEGORY[chain[chain.length - 1]!.cat].next);
  };

  const clearChain = () => {
    setUndo(value);
    onChange([]);
    setSelected(null);
    setTab('liquidity');
  };

  const submitDraft = () => {
    if (draftDone.current) return;
    draftDone.current = true;
    const name = draft.trim();
    if (!name) return setAdding(false);
    const existing = tabBlocks.find((b) => b.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      addBlock(existing);
    } else if (editable) {
      createBlock.mutate(
        { name, category: tab },
        { onError: () => toast('Block konnte nicht gespeichert werden.', 'error') },
      );
      addBlock({ name, category: tab });
    } else {
      // Pre-migration: the block still lands in this trade's chain, it just
      // can't be kept in the library yet.
      addBlock({ name, category: tab });
    }
    setDraft('');
    setAdding(false);
  };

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
                setSelected(null);
              }}
              className="inline-flex items-center gap-1 text-xs text-text-dim transition-colors hover:text-text"
            >
              <UndoIcon width={12} height={12} />
              Rückgängig
            </button>
          )}
          {value.length > 0 && (
            <button
              type="button"
              onClick={clearChain}
              className="text-xs text-text-dim transition-colors hover:text-loss"
            >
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
                Baue den Ablauf des Trades: erst die Liquidität, dann was sie ausgelöst hat, am Ende den Entry.
                Klick unten auf einen Block.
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
                    onClick={() => setSelected(sel === i ? null : i)}
                    className={`rounded-lg transition-transform duration-150 ease-out hover:-translate-y-px ${
                      sel === i ? `ring-2 ring-offset-2 ring-offset-bg ${styleOf(step).ring}` : ''
                    }`}
                  >
                    <StepCard step={step} style={styleOf(step)} />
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

        {/* ── Editor for the selected step ─────────────────────── */}
        {selStep && sel !== null && (
          <div className="flex animate-pop-in flex-wrap items-center gap-x-3 gap-y-2 border-t border-border bg-card px-3 py-2">
            <span className="flex items-center gap-1.5 text-xs text-text-muted">
              <span className={`h-1.5 w-1.5 rounded-full ${styleOf(selStep).dot}`} />
              {selStep.name}
            </span>
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Timeframe">
              {[null, ...TIMEFRAMES].map((tf) => {
                const on = (selStep.tf ?? null) === tf;
                return (
                  <button
                    key={tf ?? 'none'}
                    type="button"
                    aria-pressed={on}
                    onClick={() => patchSelected({ tf })}
                    className={`num h-6 rounded-md px-1.5 text-[11px] font-medium transition-colors ${
                      on
                        ? styleOf(selStep).tf
                        : TF_CATEGORIES.includes(selStep.cat)
                          ? 'text-text-muted hover:bg-raised hover:text-text'
                          : 'text-text-dim hover:bg-raised hover:text-text-muted'
                    }`}
                  >
                    {tf ?? 'ohne TF'}
                  </button>
                );
              })}
            </div>
            <div className="ml-auto flex items-center gap-0.5">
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
          </div>
        )}

        {/* ── Block palette ─────────────────────────────────────── */}
        <div className="flex flex-col gap-2.5 border-t border-border bg-card/60 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="Block-Kategorie">
              {CATEGORIES.map((c) => {
                const on = tab === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => {
                      setTab(c.id);
                      setAdding(false);
                    }}
                    className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
                      on ? 'bg-raised text-text ring-1 ring-inset ring-border-strong' : 'text-text-dim hover:text-text-muted'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${CAT_STYLE[c.id].dot}`} />
                    {c.label}
                  </button>
                );
              })}
            </div>
            {editable && (
              <button
                type="button"
                aria-pressed={manage}
                aria-label="Blöcke verwalten"
                title="Blöcke verwalten"
                onClick={() => {
                  setManage((m) => !m);
                  setEditing(null);
                }}
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-md transition-colors ${
                  manage ? 'bg-brand/15 text-brand' : 'text-text-dim hover:bg-raised hover:text-text'
                }`}
              >
                <PencilIcon width={13} height={13} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {tabBlocks.map((b) => (
              <span key={`${b.category}:${b.name}`} className="relative inline-flex">
                <button
                  type="button"
                  onClick={() => (manage ? b.id && setEditing(editing?.id === b.id ? null : b) : addBlock(b))}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] transition-all duration-150 ease-out ${
                    manage
                      ? editing?.id === b.id
                        ? 'border-brand bg-brand/10 text-text'
                        : 'border-dashed border-border-strong text-text-muted hover:border-text-dim hover:text-text'
                      : 'border-border bg-bg text-text-muted hover:-translate-y-px hover:border-border-strong hover:text-text active:translate-y-0'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${styleOf({ cat: b.category, name: b.name }).dot}`} />
                  {b.name}
                </button>
              </span>
            ))}

            {adding ? (
              <input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={submitDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    submitDraft();
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    draftDone.current = true;
                    setDraft('');
                    setAdding(false);
                  }
                }}
                placeholder={`Neuer ${CATEGORY[tab].label}-Block`}
                className="h-8 w-48 rounded-lg border border-brand/60 bg-bg px-2.5 text-[13px] text-text placeholder:text-text-dim focus:outline-none"
              />
            ) : (
              !manage && (
                <button
                  type="button"
                  onClick={() => {
                    draftDone.current = false;
                    setAdding(true);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-dashed border-border px-2.5 text-xs text-text-dim transition-colors hover:border-border-strong hover:text-text-muted"
                >
                  <PlusIcon width={12} height={12} />
                  Eigener Block
                </button>
              )
            )}
          </div>

          {manage && !editing && (
            <p className="text-[11px] text-text-dim">
              Klick auf einen Block, um seine Farbe zu ändern oder ihn zu entfernen.
            </p>
          )}
          {manage && editing && editing.category === tab && (
            <div className="flex animate-pop-in flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-bg p-2.5">
              <span className="text-xs font-medium text-text">{editing.name}</span>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Farbe">
                {/* First swatch = no own colour: the block follows its category. */}
                <button
                  type="button"
                  aria-pressed={!isTagColor(editing.color)}
                  aria-label="Kategorie-Farbe"
                  title={`Kategorie-Farbe (${CATEGORY[editing.category].label})`}
                  onClick={() => setColor(editing, null)}
                  className={`grid h-5 w-5 place-items-center rounded-full border border-dashed border-text-dim ${
                    !isTagColor(editing.color) ? 'ring-2 ring-text ring-offset-2 ring-offset-bg' : ''
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${CAT_STYLE[editing.category].dot}`} />
                </button>
                {TAG_COLOR_LIST.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={editing.color === c}
                    aria-label={c}
                    title={c}
                    onClick={() => setColor(editing, c)}
                    className={`h-5 w-5 rounded-full ${COLOR_STYLE[c].dot} ${
                      editing.color === c ? 'ring-2 ring-text ring-offset-2 ring-offset-bg' : ''
                    }`}
                  />
                ))}
              </div>
              <div className="ml-auto flex items-center gap-1">
                <IconButton label="Block entfernen" danger onClick={() => setConfirmDelete(editing)}>
                  <TrashIcon width={14} height={14} />
                </IconButton>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="h-7 rounded-md px-2 text-xs text-text-dim transition-colors hover:text-text"
                >
                  Fertig
                </button>
              </div>
            </div>
          )}
          {!editable && library && (
            <p className="text-[11px] text-text-dim">
              Eigene Blöcke werden gespeichert, sobald das Datenbank-Update (2026-12-02) eingespielt ist.
            </p>
          )}
        </div>

        {/* ── Recently used chains ─────────────────────────────── */}
        {recent.length > 0 && (
          <div className="flex flex-col gap-1.5 border-t border-border p-3">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-text-dim">
              Zuletzt verwendet
            </span>
            <div className="flex flex-col gap-1">
              {recent.map((chain) => (
                <button
                  key={strategySignature(chain)}
                  type="button"
                  onClick={() => applyChain(chain)}
                  className="group flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-raised"
                >
                  <span className="min-w-0 flex-1 sm:hidden">
                    <StrategyFlow steps={chain} variant="compact" singleLine />
                  </span>
                  <span className="hidden sm:block">
                    <StrategyFlow steps={chain} variant="compact" />
                  </span>
                  <span className="shrink-0 text-[11px] text-text-dim opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    Übernehmen
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!confirmDelete}
        title="Block entfernen"
        message={
          confirmDelete
            ? `„${confirmDelete.name}" verschwindet aus der Bibliothek. Trades, die ihn schon nutzen, behalten ihn.`
            : ''
        }
        confirmLabel="Entfernen"
        danger
        onConfirm={() => {
          if (confirmDelete?.id) deleteBlock.mutate(confirmDelete.id);
          setConfirmDelete(null);
          setEditing(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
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
