import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ConfirmDialog,
  PencilIcon,
  PlusIcon,
  TAG_COLOR_LIST,
  TrashIcon,
  UndoIcon,
  CloseIcon,
  useToast,
} from '@/components/ui';
import { DEFAULT_TIMEFRAMES, newCategoryKey, nextCategory, sortTimeframes } from '@/lib/strategy';
import {
  useCreateStrategyBlock,
  useCreateStrategyCategory,
  useDeleteStrategyBlock,
  useDeleteStrategyCategory,
  useRenameStrategyBlock,
  useReorderStrategyCategories,
  useSaveTimeframes,
  useStrategyLibrary,
  useUpdateStrategyBlockColor,
  useUpdateStrategyCategory,
} from '../useStrategyBlocks';
import { COLOR_STYLE, FlowArrow, StepCard, isTagColor, styleForColor, useBlockStyle, useStrategyCategories } from './StrategyFlow';
import type { StrategyBlock, StrategyCategoryDef, StrategyStep } from '@/types/db';

interface StrategyBuilderProps {
  value: StrategyStep[];
  onChange: (steps: StrategyStep[]) => void;
}

/** Colours a new category gets, in order — skipping green (profit) and violet (selected). */
const NEW_CATEGORY_COLORS = ['blue', 'amber', 'teal', 'pink', 'orange', 'red', 'gray'];

/**
 * Builds a trade's strategy as a chain of blocks. The palette below the chain
 * offers the block library by category; a click appends the block to the end
 * of the chain and selects it, so the timeframe row for it is right there.
 * After a block the palette moves on to the next category, so a typical chain
 * is a handful of clicks without touching the tabs.
 *
 * The pencil switches to edit mode: categories, blocks and the timeframe list
 * all belong to the user and are edited in place.
 */
export function StrategyBuilder({ value, onChange }: StrategyBuilderProps) {
  const toast = useToast();
  const { data: library } = useStrategyLibrary();
  const { categories, byKey } = useStrategyCategories();
  const createBlock = useCreateStrategyBlock();
  const deleteBlock = useDeleteStrategyBlock();
  const updateColor = useUpdateStrategyBlockColor();
  const renameBlock = useRenameStrategyBlock();
  const createCategory = useCreateStrategyCategory();
  const updateCategory = useUpdateStrategyCategory();
  const reorderCategories = useReorderStrategyCategories();
  const deleteCategory = useDeleteStrategyCategory();
  const saveTimeframes = useSaveTimeframes();
  const styleOf = useBlockStyle();

  const [tabState, setTab] = useState<string>(() => {
    const last = value[value.length - 1];
    return last ? nextCategory(categories, last.cat) : 'liquidity';
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [manage, setManage] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<StrategyBlock | null>(null);
  const [confirmDeleteCat, setConfirmDeleteCat] = useState<StrategyCategoryDef | null>(null);
  // Edit mode: the block whose name / colour / deletion is being edited.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [undo, setUndo] = useState<StrategyStep[] | null>(null);
  // Enter submits and unmounts the input, which can fire blur with the stale
  // draft still in the closure — the ref makes the second submit a no-op.
  const draftDone = useRef(false);

  const blocks = library?.blocks ?? [];
  const editable = library?.editable ?? false;
  const configEditable = library?.configEditable ?? false;
  const timeframes = library?.timeframes ?? DEFAULT_TIMEFRAMES;
  // The remembered tab may have been deleted meanwhile.
  const tab = byKey.has(tabState) ? tabState : (categories[0]?.key ?? '');
  const tabCat = byKey.get(tab);
  const tabBlocks = blocks.filter((b) => b.category === tab);
  const editing = editingId ? (blocks.find((b) => b.id === editingId) ?? null) : null;
  const sel = selected !== null && selected < value.length ? selected : null;
  const selStep = sel !== null ? value[sel] : null;
  // A step keeps its timeframe even after it was removed from the list.
  const stepTimeframes = selStep?.tf && !timeframes.includes(selStep.tf) ? [...timeframes, selStep.tf] : timeframes;

  const failed = (what: string) => () => toast(`${what} nicht gespeichert — fehlt das Datenbank-Update (2026-12-03)?`, 'error');

  const addBlock = (b: { name: string; category: string }) => {
    const step: StrategyStep = { cat: b.category, name: b.name, tf: null };
    // Always appended: the chain is built in the order things happened, and
    // a selected step (selected to set its timeframe) must not redirect where
    // the next block lands. The arrows in the step editor reorder.
    onChange([...value, step]);
    setSelected(value.length);
    setTab(nextCategory(categories, b.category));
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
    if (manage) {
      // Edit mode only fills the library; the chain is left alone.
      if (existing) toast(`„${existing.name}" gibt es in dieser Kategorie schon.`, 'error');
      else if (editable)
        createBlock.mutate({ name, category: tab }, { onError: () => toast('Block konnte nicht gespeichert werden.', 'error') });
    } else if (existing) {
      addBlock(existing);
    } else if (editable) {
      createBlock.mutate({ name, category: tab }, { onError: () => toast('Block konnte nicht gespeichert werden.', 'error') });
      addBlock({ name, category: tab });
    } else {
      // Pre-migration: the block still lands in this trade's chain, it just
      // can't be kept in the library yet.
      addBlock({ name, category: tab });
    }
    setDraft('');
    setAdding(false);
  };

  // ── Edit mode actions ─────────────────────────────────────────────────

  const renameEditingBlock = (b: StrategyBlock, name: string) => {
    if (!b.id || name === b.name) return;
    if (blocks.some((x) => x.category === b.category && x.id !== b.id && x.name.toLowerCase() === name.toLowerCase())) {
      toast(`„${name}" gibt es in dieser Kategorie schon.`, 'error');
      return;
    }
    // The open trade's chain follows at once; saved trades follow via the mutation.
    onChange(value.map((s) => (s.cat === b.category && s.name === b.name ? { ...s, name } : s)));
    renameBlock.mutate(
      { id: b.id, category: b.category, oldName: b.name, name },
      { onError: () => toast('Umbenennen nicht vollständig gespeichert — bitte neu laden und prüfen.', 'error') },
    );
  };

  const setBlockColor = (b: StrategyBlock, color: string | null) => {
    if (!b.id) return;
    updateColor.mutate(
      { id: b.id, color },
      { onError: () => toast('Farbe nicht gespeichert — fehlt das Datenbank-Update (2026-12-02b)?', 'error') },
    );
  };

  const renameCategory = (c: StrategyCategoryDef, name: string) => {
    if (name === c.name) return;
    updateCategory.mutate({ key: c.key, patch: { name } }, { onError: failed('Name') });
  };

  const recolorCategory = (c: StrategyCategoryDef, color: string) => {
    updateCategory.mutate({ key: c.key, patch: { color } }, { onError: failed('Farbe') });
  };

  const moveCategory = (c: StrategyCategoryDef, dir: -1 | 1) => {
    const keys = categories.map((x) => x.key);
    const i = keys.indexOf(c.key);
    const to = i + dir;
    if (i < 0 || to < 0 || to >= keys.length) return;
    [keys[i], keys[to]] = [keys[to]!, keys[i]!];
    reorderCategories.mutate(keys, { onError: failed('Reihenfolge') });
  };

  const addCategory = (name: string) => {
    setAddingCategory(false);
    if (!name) return;
    if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      toast(`Kategorie „${name}" gibt es schon.`, 'error');
      return;
    }
    const used = new Set(categories.map((c) => c.color));
    const color = NEW_CATEGORY_COLORS.find((c) => !used.has(c)) ?? 'gray';
    const position = categories.reduce((m, c) => Math.max(m, c.position), -1) + 1;
    const def: StrategyCategoryDef = { key: newCategoryKey(), name, color, position };
    createCategory.mutate(def, { onError: failed('Kategorie') });
    setTab(def.key);
  };

  const removeTimeframe = (tf: string) => {
    saveTimeframes.mutate((list) => list.filter((t) => t !== tf), { onError: failed('Timeframes') });
  };

  const addTimeframe = (raw: string) => {
    const tf = raw.trim().replace(/\s+/g, '');
    if (!tf) return;
    if (timeframes.includes(tf)) {
      toast(`${tf} ist schon in der Liste.`, 'error');
      return;
    }
    saveTimeframes.mutate((list) => (list.includes(tf) ? list : sortTimeframes([...list, tf])), {
      onError: failed('Timeframes'),
    });
  };

  const canManage = editable || configEditable;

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
              {[null, ...stepTimeframes].map((tf) => {
                const on = (selStep.tf ?? null) === tf;
                return (
                  <button
                    key={tf ?? 'none'}
                    type="button"
                    aria-pressed={on}
                    onClick={() => patchSelected({ tf })}
                    className={`num h-6 rounded-md px-1.5 text-[11px] font-medium transition-colors ${
                      on ? styleOf(selStep).tf : 'text-text-muted hover:bg-raised hover:text-text'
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
              {categories.map((c) => {
                const on = tab === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => {
                      setTab(c.key);
                      setAdding(false);
                      setEditingId(null);
                    }}
                    className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
                      on ? 'bg-raised text-text ring-1 ring-inset ring-border-strong' : 'text-text-dim hover:text-text-muted'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${styleForColor(c.color).dot}`} />
                    {c.name}
                  </button>
                );
              })}
              {manage &&
                configEditable &&
                (addingCategory ? (
                  <InlineInput
                    placeholder="Neue Kategorie"
                    onSubmit={addCategory}
                    onCancel={() => setAddingCategory(false)}
                    className="h-7 w-36 rounded-full px-2.5 text-xs"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingCategory(true)}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-dashed border-border px-2.5 text-xs text-text-dim transition-colors hover:border-border-strong hover:text-text-muted"
                  >
                    <PlusIcon width={11} height={11} />
                    Kategorie
                  </button>
                ))}
            </div>
            {canManage && (
              <button
                type="button"
                aria-pressed={manage}
                aria-label={manage ? 'Bearbeiten beenden' : 'Kategorien, Blöcke und Timeframes bearbeiten'}
                title={manage ? 'Bearbeiten beenden' : 'Kategorien, Blöcke und Timeframes bearbeiten'}
                onClick={() => {
                  setManage((m) => !m);
                  setEditingId(null);
                  setAddingCategory(false);
                  setAdding(false);
                }}
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-md transition-colors ${
                  manage ? 'bg-brand/15 text-brand' : 'text-text-dim hover:bg-raised hover:text-text'
                }`}
              >
                <PencilIcon width={13} height={13} />
              </button>
            )}
          </div>

          {/* Edit mode: the open category itself. */}
          {manage && configEditable && tabCat && (
            <EditPanel title="Kategorie">
              <InlineName
                key={`cat:${tabCat.key}`}
                value={tabCat.name}
                label="Name der Kategorie"
                onCommit={(name) => renameCategory(tabCat, name)}
              />
              <ColorRow value={tabCat.color} onPick={(c) => c && recolorCategory(tabCat, c)} />
              <div className="ml-auto flex items-center gap-0.5">
                <IconButton
                  label="Kategorie nach links"
                  disabled={categories[0]?.key === tabCat.key}
                  onClick={() => moveCategory(tabCat, -1)}
                >
                  <ChevronLeftIcon width={14} height={14} />
                </IconButton>
                <IconButton
                  label="Kategorie nach rechts"
                  disabled={categories[categories.length - 1]?.key === tabCat.key}
                  onClick={() => moveCategory(tabCat, 1)}
                >
                  <ChevronRightIcon width={14} height={14} />
                </IconButton>
                <IconButton
                  label="Kategorie löschen"
                  danger
                  disabled={categories.length <= 1}
                  onClick={() => setConfirmDeleteCat(tabCat)}
                >
                  <TrashIcon width={14} height={14} />
                </IconButton>
              </div>
            </EditPanel>
          )}

          <div className="flex flex-wrap gap-1.5">
            {tabBlocks.map((b) => (
              <button
                key={`${b.category}:${b.name}`}
                type="button"
                aria-pressed={manage ? editingId === b.id : undefined}
                onClick={() =>
                  manage ? b.id && setEditingId(editingId === b.id ? null : b.id) : addBlock(b)
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] transition-all duration-150 ease-out ${
                  manage
                    ? editingId === b.id
                      ? 'border-brand bg-brand/10 text-text'
                      : 'border-dashed border-border-strong text-text-muted hover:border-text-dim hover:text-text'
                    : 'border-border bg-bg text-text-muted hover:-translate-y-px hover:border-border-strong hover:text-text active:translate-y-0'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${styleOf({ cat: b.category, name: b.name }).dot}`} />
                {b.name}
              </button>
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
                placeholder={tabCat ? `Neuer Block in ${tabCat.name}` : 'Neuer Block'}
                className="h-8 w-52 rounded-lg border border-brand/60 bg-bg px-2.5 text-[13px] text-text placeholder:text-text-dim focus:outline-none"
              />
            ) : (
              tabCat &&
              (!manage || editable) && (
                <button
                  type="button"
                  onClick={() => {
                    draftDone.current = false;
                    setAdding(true);
                    setEditingId(null);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-dashed border-border px-2.5 text-xs text-text-dim transition-colors hover:border-border-strong hover:text-text-muted"
                >
                  <PlusIcon width={12} height={12} />
                  {manage ? 'Block' : 'Eigener Block'}
                </button>
              )
            )}
          </div>

          {manage && !editing && editable && tabBlocks.length > 0 && (
            <p className="text-[11px] text-text-dim">Klick auf einen Block, um ihn umzubenennen, umzufärben oder zu entfernen.</p>
          )}
          {manage && editing && editing.category === tab && (
            <EditPanel title="Block">
              <InlineName
                key={`block:${editing.id}`}
                value={editing.name}
                label="Name des Blocks"
                onCommit={(name) => renameEditingBlock(editing, name)}
              />
              <ColorRow
                value={isTagColor(editing.color) ? editing.color : null}
                inherit={tabCat?.color ?? 'gray'}
                onPick={(c) => setBlockColor(editing, c)}
              />
              <div className="ml-auto flex items-center gap-1">
                <IconButton label="Block entfernen" danger onClick={() => setConfirmDelete(editing)}>
                  <TrashIcon width={14} height={14} />
                </IconButton>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="h-7 rounded-md px-2 text-xs text-text-dim transition-colors hover:text-text"
                >
                  Fertig
                </button>
              </div>
            </EditPanel>
          )}

          {/* Edit mode: which timeframes the step editor offers. */}
          {manage && configEditable && (
            <div className="flex flex-col gap-1.5 border-t border-border pt-2.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-text-dim">
                Timeframes zur Auswahl
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {timeframes.map((tf) => (
                  <span
                    key={tf}
                    className="num inline-flex h-7 items-center gap-1 rounded-md border border-border bg-bg pl-2 pr-1 text-xs text-text"
                  >
                    {tf}
                    <button
                      type="button"
                      aria-label={`${tf} entfernen`}
                      title={`${tf} entfernen`}
                      onClick={() => removeTimeframe(tf)}
                      className="grid h-5 w-5 place-items-center rounded text-text-dim transition-colors hover:bg-loss/10 hover:text-loss"
                    >
                      <CloseIcon width={11} height={11} />
                    </button>
                  </span>
                ))}
                <TimeframeAdder onAdd={addTimeframe} />
              </div>
              <p className="text-[11px] text-text-dim">
                z. B. 30s, 2m, 10m, 2h, D, W — sortiert sich selbst. Entfernen ändert keine gespeicherten Trades.
              </p>
            </div>
          )}

          {manage && !configEditable && library && (
            <p className="text-[11px] text-text-dim">
              Kategorien und Timeframes lassen sich bearbeiten, sobald das Datenbank-Update (2026-12-03) eingespielt ist.
            </p>
          )}
          {!editable && library && (
            <p className="text-[11px] text-text-dim">
              Eigene Blöcke werden gespeichert, sobald das Datenbank-Update (2026-12-02) eingespielt ist.
            </p>
          )}
        </div>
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
          setEditingId(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
      <ConfirmDialog
        open={!!confirmDeleteCat}
        title="Kategorie löschen"
        message={
          confirmDeleteCat
            ? (() => {
                const n = blocks.filter((b) => b.category === confirmDeleteCat.key).length;
                return `„${confirmDeleteCat.name}"${n > 0 ? ` und ihre ${n} ${n === 1 ? 'Block' : 'Blöcke'}` : ''} verschwinden aus dem Baukasten. Trades, die sie schon nutzen, behalten ihre Schritte (dann in Grau).`;
              })()
            : ''
        }
        confirmLabel="Löschen"
        danger
        onConfirm={() => {
          if (confirmDeleteCat) deleteCategory.mutate(confirmDeleteCat.key, { onError: failed('Löschen') });
          setConfirmDeleteCat(null);
          setEditingId(null);
        }}
        onCancel={() => setConfirmDeleteCat(null)}
      />
    </div>
  );
}

function EditPanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex animate-pop-in flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-bg p-2.5">
      <span className="w-full text-[10px] font-semibold uppercase tracking-[0.12em] text-text-dim">{title}</span>
      {children}
    </div>
  );
}

/** Text field that saves on Enter or when it loses focus; Escape restores. */
function InlineName({ value, label, onCommit }: { value: string; label: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    const v = text.trim();
    if (!v) return setText(value);
    if (v !== value) onCommit(v);
  };
  return (
    <input
      aria-label={label}
      value={text}
      maxLength={40}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          setText(value);
        }
      }}
      className="h-8 w-full min-w-0 rounded-md border border-border bg-card px-2.5 text-[13px] font-medium text-text transition-colors focus:border-brand/60 focus:outline-none sm:w-56"
    />
  );
}

/**
 * Colour swatches. With `inherit` the first swatch means "no own colour —
 * follow the category" and picks null.
 */
function ColorRow({
  value,
  inherit,
  onPick,
}: {
  value: string | null;
  inherit?: string;
  onPick: (c: string | null) => void;
}) {
  const ring = 'ring-2 ring-text ring-offset-2 ring-offset-bg';
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Farbe">
      {inherit !== undefined && (
        <button
          type="button"
          aria-pressed={value === null}
          aria-label="Kategorie-Farbe"
          title="Farbe der Kategorie"
          onClick={() => onPick(null)}
          className={`grid h-5 w-5 place-items-center rounded-full border border-dashed border-text-dim ${value === null ? ring : ''}`}
        >
          <span className={`h-2 w-2 rounded-full ${styleForColor(inherit).dot}`} />
        </button>
      )}
      {TAG_COLOR_LIST.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={value === c}
          aria-label={c}
          title={c}
          onClick={() => onPick(c)}
          className={`h-5 w-5 rounded-full ${COLOR_STYLE[c].dot} ${value === c ? ring : ''}`}
        />
      ))}
    </div>
  );
}

/** Autofocused one-shot input: Enter / blur submits once, Escape cancels. */
function InlineInput({
  placeholder,
  onSubmit,
  onCancel,
  className = '',
}: {
  placeholder: string;
  onSubmit: (v: string) => void;
  onCancel: () => void;
  className?: string;
}) {
  const [text, setText] = useState('');
  const done = useRef(false);
  const submit = () => {
    if (done.current) return;
    done.current = true;
    onSubmit(text.trim());
  };
  return (
    <input
      autoFocus
      value={text}
      maxLength={40}
      onChange={(e) => setText(e.target.value)}
      onBlur={submit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          done.current = true;
          onCancel();
        }
      }}
      placeholder={placeholder}
      className={`border border-brand/60 bg-bg text-text placeholder:text-text-dim focus:outline-none ${className}`}
    />
  );
}

/** "+ TF" chip that turns into a short input; stays open for adding several in a row. */
function TimeframeAdder({ onAdd }: { onAdd: (tf: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-7 items-center gap-1 rounded-md border border-dashed border-border px-2 text-xs text-text-dim transition-colors hover:border-border-strong hover:text-text-muted"
      >
        <PlusIcon width={11} height={11} />
        Timeframe
      </button>
    );
  }
  return (
    <input
      autoFocus
      value={text}
      maxLength={6}
      aria-label="Neuer Timeframe"
      placeholder="z. B. 2m"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text.trim()) onAdd(text);
        setText('');
        setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (text.trim()) onAdd(text);
          setText('');
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          setText('');
          setOpen(false);
        }
      }}
      className="num h-7 w-20 rounded-md border border-brand/60 bg-bg px-2 text-xs text-text placeholder:text-text-dim focus:outline-none"
    />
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
