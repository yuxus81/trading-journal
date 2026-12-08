import { useMemo, useState, type ReactNode } from 'react';
import { TAG_COLOR_LIST, swatchClass, type TagColor } from './Tag';
import { ConfirmDialog } from './ConfirmDialog';
import { IMPACT_LABEL, NEWS_IMPACTS, joinNews, splitNews, tagBaseColor, tagFolders, withFolders, type NewsImpact } from '@/lib/newsImpact';
import { CheckIcon, ChevronDownIcon, PencilIcon, PlusIcon, SearchIcon, TrashIcon } from './icons';

interface TagOption {
  id?: string;
  name: string;
  color: string;
}

interface TagPickerProps {
  label: string;
  options: TagOption[];
  mode: 'single' | 'multi';
  value: string[];
  onChange: (names: string[]) => void;
  onCreate: (name: string, color: string) => void;
  /** Enables edit mode (pencil in the header): a click on a tag then opens its editor. */
  onUpdate?: (id: string, patch: { name: string; color: string }, prevName: string) => void;
  /** Enables the delete button inside the editor. */
  onDelete?: (id: string, name: string) => void;
  placeholder?: string;
  /**
   * Splits options into rows: those with a unique-to-a-group leading "HH:MM"
   * in their name (one row per time, sorted) and everything else — no time,
   * or a time used by one tag only — under "Sonstiges", sorted alphabetically.
   */
  groupByTime?: boolean;
  /** Shows a filter input at the top of the panel once there are enough tags to search. */
  searchable?: boolean;
  /** Each tag can be picked as a red and/or orange folder via the dots on its chip. */
  impactFolders?: boolean;
}

type Editor =
  | { kind: 'create' }
  | { kind: 'edit'; id: string; prevName: string };

function asTagColor(c: string): TagColor {
  const base = tagBaseColor(c);
  return (TAG_COLOR_LIST as string[]).includes(base) ? (base as TagColor) : 'gray';
}

// Selected chip per colour. Literal strings only, so Tailwind keeps them.
const CHIP_ON: Record<TagColor, string> = {
  gray: 'border-text-dim/60 bg-border/70 text-text',
  red: 'border-tag-red/50 bg-tag-red/[0.13] text-tag-red',
  orange: 'border-tag-orange/50 bg-tag-orange/[0.13] text-tag-orange',
  amber: 'border-tag-amber/50 bg-tag-amber/[0.13] text-tag-amber',
  green: 'border-tag-green/50 bg-tag-green/[0.13] text-tag-green',
  teal: 'border-tag-teal/50 bg-tag-teal/[0.13] text-tag-teal',
  blue: 'border-tag-blue/50 bg-tag-blue/[0.13] text-tag-blue',
  violet: 'border-tag-violet/50 bg-tag-violet/[0.13] text-tag-violet',
  pink: 'border-tag-pink/50 bg-tag-pink/[0.13] text-tag-pink',
};
const CHIP_OFF = 'border-border bg-card text-text-muted hover:border-border-strong hover:text-text';

const IMPACT_ON: Record<NewsImpact, string> = {
  red: 'bg-tag-red text-white',
  orange: 'bg-tag-orange text-white',
};

const NEWS_COLORS: TagColor[] = ['gray', 'orange', 'red'];

const TIME_RE = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;
const NO_NEWS_RE = /no\s*news|keine\s*news/i;

function extractTime(name: string): string | null {
  const m = name.match(TIME_RE);
  if (!m) return null;
  return `${m[1]!.padStart(2, '0')}:${m[2]}`;
}

export function TagPicker({
  label,
  options,
  mode,
  value,
  onChange,
  onCreate,
  onUpdate,
  onDelete,
  placeholder,
  groupByTime,
  searchable,
  impactFolders,
}: TagPickerProps) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftColor, setDraftColor] = useState<TagColor>('gray');
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null);
  const [search, setSearch] = useState('');
  const [othersOpen, setOthersOpen] = useState(false);
  const [draftFolders, setDraftFolders] = useState<NewsImpact[]>([]);
  const [manage, setManage] = useState(false);
  const baseOf = (entry: string) => (impactFolders ? splitNews(entry).name : entry);

  const toggle = (name: string) => {
    if (mode === 'single') {
      onChange(value[0] === name ? [] : [name]);
      return;
    }
    onChange(value.includes(name) ? value.filter((n) => n !== name) : [...value, name]);
  };

  const openCreate = () => {
    setDraftName('');
    setDraftColor('gray');
    setDraftFolders([]);
    setEditor({ kind: 'create' });
  };

  const openEdit = (o: TagOption) => {
    if (!o.id) return;
    setDraftName(o.name);
    setDraftColor(asTagColor(o.color));
    setDraftFolders(tagFolders(o.color));
    setEditor({ kind: 'edit', id: o.id, prevName: o.name });
  };

  const close = () => setEditor(null);

  const submit = () => {
    const name = draftName.trim();
    if (!name) return;
    const color = impactFolders ? withFolders(draftColor, draftFolders) : draftColor;
    if (editor?.kind === 'edit') {
      onUpdate?.(editor.id, { name, color }, editor.prevName);
    } else {
      onCreate(name, color);
      toggle(name);
    }
    close();
  };

  const editingId = editor?.kind === 'edit' ? editor.id : null;
  const canManage = !!onUpdate;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? options.filter((o) => o.name.toLowerCase().includes(q)) : options;
  }, [options, search]);

  const { clusters, noNews, others } = useMemo(() => {
    if (!groupByTime) return { clusters: [] as { time: string; options: TagOption[] }[], noNews: [] as TagOption[], others: filtered };

    const noNewsTags = filtered.filter((o) => NO_NEWS_RE.test(o.name)).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const rest = filtered.filter((o) => !NO_NEWS_RE.test(o.name));

    const timeCounts = new Map<string, number>();
    rest.forEach((o) => {
      const t = extractTime(o.name);
      if (t) timeCounts.set(t, (timeCounts.get(t) ?? 0) + 1);
    });

    const clusterTimes = [...timeCounts.entries()]
      .filter(([, count]) => count > 1)
      .map(([t]) => t)
      .sort();
    const clusteredTags = clusterTimes.map((time) => ({
      time,
      options: rest
        .filter((o) => extractTime(o.name) === time)
        .sort((a, b) => a.name.localeCompare(b.name, 'de')),
    }));

    const rest2 = rest
      .filter((o) => {
        const t = extractTime(o.name);
        return t === null || timeCounts.get(t) === 1;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));

    return { clusters: clusteredTags, noNews: noNewsTags, others: rest2 };
  }, [filtered, groupByTime]);

  const isSelected = (o: TagOption) => value.some((v) => baseOf(v) === o.name);
  const selectedCount = new Set(value.map(baseOf)).size;
  // A search always shows its hits, even inside the collapsed group.
  const showOthers = othersOpen || search.trim() !== '';
  const othersSelected = others.filter(isSelected);

  const toggleEntry = (entry: string) =>
    onChange(value.includes(entry) ? value.filter((v) => v !== entry) : [...value, entry]);

  /** The time is already the row label — don't repeat it on every chip. */
  const chipLabel = (name: string, rowTime?: string) => {
    if (!rowTime) return name;
    const stripped = name.replace(TIME_RE, '').replace(/\s{2,}/g, ' ').trim();
    return stripped || name;
  };

  const renderChip = (o: TagOption, rowTime?: string) => {
    const entries = impactFolders ? value.filter((v) => splitNews(v).name === o.name) : [];
    const impacts = entries.map((e) => splitNews(e).impact);
    const active = NEWS_IMPACTS.filter((i) => impacts.includes(i));
    const folders = impactFolders ? tagFolders(o.color) : [];
    const dots = NEWS_IMPACTS.filter((i) => folders.includes(i) || active.includes(i));
    const selected = isSelected(o);
    const color: TagColor = active[0] ?? asTagColor(o.color);
    const editing = editingId === o.id;

    const onMain = () => {
      if (manage) return openEdit(o);
      if (!impactFolders) return toggle(o.name);
      if (selected) return onChange(value.filter((v) => splitNews(v).name !== o.name));
      // A tag that offers folders is always picked as one: the first folder it has.
      onChange([...value, dots.length > 0 ? joinNews(o.name, dots[0]!) : o.name]);
    };

    return (
      <span
        key={o.id ?? o.name}
        className={`inline-flex h-7 items-stretch overflow-hidden rounded-lg border text-xs font-medium transition-colors duration-150 ${
          selected ? CHIP_ON[color] : CHIP_OFF
        } ${manage && canManage && o.id ? 'border-dashed' : ''} ${editing ? 'ring-1 ring-brand' : ''}`}
      >
        <button
          type="button"
          aria-pressed={selected}
          title={o.name}
          onClick={onMain}
          className="inline-flex items-center gap-1.5 whitespace-nowrap px-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-brand"
        >
          {manage && canManage && o.id ? (
            <PencilIcon width={11} height={11} className="opacity-70" />
          ) : selected ? (
            <CheckIcon width={11} height={11} strokeWidth={2.4} />
          ) : (
            <span className={`h-1.5 w-1.5 rounded-full ${swatchClass(asTagColor(o.color))}`} />
          )}
          {chipLabel(o.name, rowTime)}
        </button>
        {dots.length > 0 && !manage && (
          <span className="flex items-center gap-0.5 border-l px-1" style={{ borderColor: 'color-mix(in srgb, currentColor 22%, transparent)' }}>
            {dots.map((imp) => {
              const on = active.includes(imp);
              return (
                <button
                  key={imp}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${o.name} als ${IMPACT_LABEL[imp]}`}
                  title={IMPACT_LABEL[imp]}
                  onClick={() => toggleEntry(joinNews(o.name, imp))}
                  className={`grid h-[18px] w-[18px] place-items-center rounded-[5px] transition-colors ${
                    on ? IMPACT_ON[imp] : 'hover:bg-white/5'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${on ? 'bg-white' : swatchClass(imp)} ${on ? '' : 'opacity-70'}`} />
                </button>
              );
            })}
          </span>
        )}
      </span>
    );
  };

  const row = (key: string, rowLabel: ReactNode, chips: ReactNode) => (
    <div key={key} className="grid grid-cols-[4.25rem_1fr] items-start gap-2 sm:grid-cols-[5rem_1fr]">
      <div className="pt-1.5 text-[11px] leading-4 text-text-dim">{rowLabel}</div>
      <div className="flex flex-wrap gap-1.5">{chips}</div>
    </div>
  );

  const addChip = !editor && !manage && (
    <button
      type="button"
      onClick={openCreate}
      className="inline-flex h-7 items-center gap-1 rounded-lg border border-dashed border-border px-2 text-xs text-text-dim transition-colors hover:border-border-strong hover:text-text-muted"
    >
      <PlusIcon width={11} height={11} />
      Neu
    </button>
  );

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-text-muted">{label}</span>
        <div className="flex items-center gap-2">
          {selectedCount > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="group/clear rounded-md px-1.5 text-xs text-text-dim transition-colors hover:text-text"
              title="Auswahl leeren"
            >
              <span className="num">{selectedCount}</span> gewählt
              <span className="text-text-dim/70 group-hover/clear:text-loss"> · leeren</span>
            </button>
          )}
          {canManage && options.some((o) => o.id) && (
            <button
              type="button"
              aria-pressed={manage}
              aria-label={`${label} bearbeiten`}
              title="Tags bearbeiten"
              onClick={() => {
                setManage((m) => !m);
                close();
              }}
              className={`grid h-6 w-6 place-items-center rounded-md transition-colors ${
                manage ? 'bg-brand/15 text-brand' : 'text-text-dim hover:bg-raised hover:text-text'
              }`}
            >
              <PencilIcon width={12} height={12} />
            </button>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-card border border-border bg-bg">
        {searchable && options.length > 6 && (
          <div className="relative border-b border-border">
            <SearchIcon
              width={13}
              height={13}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-dim"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`${label} durchsuchen…`}
              className="h-9 w-full bg-transparent pl-8 pr-3 text-xs text-text placeholder:text-text-dim focus:outline-none"
            />
          </div>
        )}

        <div className="flex flex-col gap-2 p-2.5">
          {!groupByTime && (
            <div className="flex flex-wrap gap-1.5">
              {others.map((o) => renderChip(o))}
              {addChip}
            </div>
          )}

          {groupByTime && (
            <>
              {clusters.map((c) =>
                row(
                  c.time,
                  <span className="num font-medium text-text-muted">{c.time}</span>,
                  c.options.map((o) => renderChip(o, c.time)),
                ),
              )}

              {noNews.length > 0 && row('no-news', 'Ohne News', noNews.map((o) => renderChip(o)))}

              {others.length > 0 &&
                row(
                  'others',
                  <button
                    type="button"
                    onClick={() => setOthersOpen((v) => !v)}
                    aria-expanded={showOthers}
                    className="inline-flex items-center gap-1 text-left transition-colors hover:text-text-muted"
                  >
                    Sonstiges
                    <ChevronDownIcon
                      width={11}
                      height={11}
                      className={`shrink-0 transition-transform duration-200 ${showOthers ? 'rotate-180' : ''}`}
                    />
                  </button>,
                  showOthers ? (
                    others.map((o) => renderChip(o))
                  ) : (
                    <>
                      {othersSelected.map((o) => renderChip(o))}
                      <button
                        type="button"
                        onClick={() => setOthersOpen(true)}
                        className="inline-flex h-7 items-center rounded-lg px-1.5 text-xs text-text-dim transition-colors hover:text-text-muted"
                      >
                        {othersSelected.length > 0
                          ? `+ ${others.length - othersSelected.length} weitere`
                          : `${others.length} anzeigen`}
                      </button>
                    </>
                  ),
                )}

              {filtered.length === 0 && search && (
                <p className="px-1 py-1 text-xs text-text-dim">Nichts gefunden für „{search}".</p>
              )}

              {addChip && <div className="pt-0.5">{addChip}</div>}
            </>
          )}
        </div>

        {manage && !editor && (
          <p className="border-t border-border bg-card/60 px-3 py-2 text-[11px] text-text-dim">
            Klick auf einen Tag zum Umbenennen, Umfärben oder Löschen.
          </p>
        )}

        {editor && (
          <div className="flex animate-pop-in flex-wrap items-center gap-2 border-t border-border bg-card p-2.5">
            <input
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit();
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  close();
                }
              }}
              placeholder={placeholder ?? 'Name'}
              className="h-8 min-w-[8rem] flex-1 rounded-md border border-border bg-bg px-2 text-sm text-text placeholder:text-text-dim focus:border-brand focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              {(impactFolders ? NEWS_COLORS : TAG_COLOR_LIST).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDraftColor(c)}
                  aria-label={c}
                  className={`h-5 w-5 rounded-full ${swatchClass(c)} ${draftColor === c ? 'ring-2 ring-text ring-offset-2 ring-offset-card' : ''}`}
                />
              ))}
            </div>
            {impactFolders && (
              <div className="flex items-center gap-1">
                {NEWS_IMPACTS.map((imp) => {
                  const on = draftFolders.includes(imp);
                  return (
                    <button
                      key={imp}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setDraftFolders((cur) => (cur.includes(imp) ? cur.filter((f) => f !== imp) : [...cur, imp]))
                      }
                      className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors ${on ? IMPACT_ON[imp] : 'border border-dashed border-border text-text-dim hover:text-text-muted'}`}
                    >
                      <span className={`h-2 w-2 rounded-full ${on ? 'bg-white' : swatchClass(imp)}`} />
                      {IMPACT_LABEL[imp]}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="ml-auto flex items-center gap-1">
              {editor.kind === 'edit' && onDelete && (
                <button
                  type="button"
                  aria-label="Löschen"
                  onClick={() => setConfirmDelete({ id: editor.id, name: editor.prevName })}
                  className="grid h-8 w-8 place-items-center rounded-md text-text-dim hover:bg-loss/10 hover:text-loss"
                >
                  <TrashIcon width={15} height={15} />
                </button>
              )}
              <button type="button" onClick={close} className="h-8 rounded-md px-2 text-xs text-text-dim hover:text-text-muted">
                Abbrechen
              </button>
              <button
                type="button"
                onClick={submit}
                className="h-8 rounded-md bg-accent px-3 text-xs font-medium text-accent-ink transition-opacity hover:opacity-90"
              >
                {editor.kind === 'edit' ? 'Speichern' : 'Erstellen'}
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!confirmDelete}
        title="Tag löschen"
        message={
          confirmDelete
            ? `„${confirmDelete.name}" wird aus der Auswahl entfernt. Bereits erfasste Trades behalten die Bezeichnung.`
            : ''
        }
        confirmLabel="Löschen"
        danger
        onConfirm={() => {
          if (confirmDelete) {
            onDelete?.(confirmDelete.id, confirmDelete.name);
            if (value.some((v) => baseOf(v) === confirmDelete.name)) {
              onChange(value.filter((v) => baseOf(v) !== confirmDelete.name));
            }
          }
          setConfirmDelete(null);
          close();
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
