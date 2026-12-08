import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { useUiStore } from '@/store/uiStore';
import { useCreateTrade, useUpdateTrade, useTrades, useTradeImages } from './useTrades';
import { useSignedUrls } from './useSignedUrls';
import { useSetups } from './useSetups';
import { useAccounts } from '@/features/accounts/useAccounts';
import { joinNews, splitNews } from '@/lib/newsImpact';
import { useCreateNewsTag, useDeleteNewsTag, useNewsTags, useUpdateNewsTag } from './useNewsTags';
import {
  useCreateWeekEvent,
  useDeleteWeekEvent,
  useUpdateWeekEvent,
  useWeekEvents,
} from './useWeekEvents';
import { ImageUploader } from './ImageUploader';
import { StrategyBuilder } from './strategy/StrategyBuilder';
import { uploadImage, removeImages } from '@/api/storage';
import { addTradeImage, deleteTradeImage } from '@/api/tradeImages';
import { MissingMigrationError } from '@/api/trades';
import { isNoTrade } from '@/features/metrics/calc';
import { categoryLabel } from '@/lib/strategy';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  Button,
  CheckIcon,
  CloseIcon,
  Combobox,
  Input,
  LightbulbIcon,
  Segmented,
  Select,
  RatingScale,
  Slider,
  Tag,
  TagPicker,
  Textarea,
  useToast,
} from '@/components/ui';
import type { Direction, NewTrade, StrategyStep, Trade, UpdateTrade } from '@/types/db';

const DEFAULT_ASSETS = ['MNQ', 'MES'];

/**
 * What the entry is. A Learning (stored as kind 'missed') covers a missed
 * trade and a day without a position alike: no asset, no result, never counted.
 * Old "No Trade" rows (asset = "No Trade") open as Learning too.
 */
type EntryKind = 'trade' | 'learning';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

interface TradeFormProps {
  initial?: Trade;
  onDone: () => void;
  onCancel: () => void;
}

export function TradeForm({ initial, onDone, onCancel }: TradeFormProps) {
  const { user } = useAuth();
  const activeAccountId = useUiStore((s) => s.activeAccountId);
  const create = useCreateTrade();
  const update = useUpdateTrade();
  const { data: setups } = useSetups();
  const { data: newsTags } = useNewsTags();
  const createNewsTag = useCreateNewsTag();
  const updateNewsTag = useUpdateNewsTag();
  const deleteNewsTag = useDeleteNewsTag();
  const { data: weekEventTags } = useWeekEvents();
  const createWeekEvent = useCreateWeekEvent();
  const updateWeekEvent = useUpdateWeekEvent();
  const deleteWeekEvent = useDeleteWeekEvent();
  const { data: trades } = useTrades(activeAccountId);
  const toast = useToast();
  const queryClient = useQueryClient();

  const initialIsLearning = !!initial && (initial.kind === 'missed' || isNoTrade(initial));
  const [kind, setKind] = useState<EntryKind>(initialIsLearning ? 'learning' : 'trade');
  const [title, setTitle] = useState(initial?.title ?? '');
  // Only an existing entry can be moved; a new one goes to the active account.
  const { data: accounts } = useAccounts();
  const [accountId, setAccountId] = useState(initial?.account_id ?? '');
  const [asset, setAsset] = useState(initial && !initialIsLearning ? initial.asset : '');
  const [tradeDate, setTradeDate] = useState(initial?.trade_date ?? today());
  const [execTime, setExecTime] = useState(initial?.exec_time?.slice(0, 5) ?? '');
  const [pnl, setPnl] = useState(initial && !(initial.kind === 'missed' && initial.pnl === 0) ? String(initial.pnl) : '');
  const [rating, setRating] = useState<number | null>(initial?.rating ?? null);
  const [news, setNews] = useState<string[]>(initial?.news ?? []);
  const [weekEvents, setWeekEvents] = useState<string[]>(initial?.week_events ?? []);
  const [images, setImages] = useState<File[]>([]);

  const { data: existingImages } = useTradeImages(initial?.id);
  const [removedImageIds, setRemovedImageIds] = useState<string[]>([]);
  const remainingImages = (existingImages ?? []).filter((img) => !removedImageIds.includes(img.id));
  const existingUrls = useSignedUrls(remainingImages.map((i) => i.storage_path));

  const [direction, setDirection] = useState<Direction | null>(initial?.direction ?? null);
  const [rMultiple, setRMultiple] = useState(initial?.r_multiple != null ? String(initial.r_multiple) : '');
  // Setup tags are the pre-builder way of naming a strategy. They stay on the
  // trades that have them (still filterable) and can be removed here, but new
  // strategies are built as a chain.
  const [legacySetups, setLegacySetups] = useState<string[]>(initial?.setups ?? []);
  const [strategy, setStrategy] = useState<StrategyStep[]>(initial?.strategy ?? []);
  const [smt, setSmt] = useState(initial?.smt ?? false);
  const [confidence, setConfidence] = useState(initial?.confidence ?? 5);
  const [notes, setNotes] = useState(initial?.notes ?? '');

  const [saving, setSaving] = useState(false);

  const isTrade = kind === 'trade';
  const isLearning = kind === 'learning';

  const sourceAccount = accounts?.find((a) => a.id === initial?.account_id);
  const targetAccount = accounts?.find((a) => a.id === accountId);
  const moved = !!initial && accountId !== initial.account_id;

  const assetSuggestions = useMemo(() => {
    const used = new Set(DEFAULT_ASSETS);
    trades?.forEach((t) => {
      if (t.kind === 'trade' && !isNoTrade(t) && t.asset.trim()) used.add(t.asset);
    });
    return [...used];
  }, [trades]);

  // Typing help for the strategy blocks: what was written on earlier trades.
  const strategySuggestions = useMemo(() => {
    const categories: string[] = [];
    const names: string[] = [];
    for (const t of trades ?? [])
      for (const st of t.strategy) {
        const c = categoryLabel(st).trim();
        if (c) categories.push(c);
        names.push(st.name);
      }
    return { categories, names };
  }, [trades]);

  const submit = async () => {
    if (isTrade && !asset.trim()) return toast('Bitte ein Asset angeben.', 'error');
    if (!tradeDate) return toast('Bitte ein Datum angeben.', 'error');
    if (isTrade && (pnl.trim() === '' || Number.isNaN(Number(pnl)))) return toast('Bitte einen gültigen PnL angeben.', 'error');
    if (!initial && !activeAccountId) return toast('Kein Konto gewählt.', 'error');

    // A Learning records what was seen, not a result: no asset, PnL, R,
    // confidence or rating to fill in. Values an older entry already has are
    // kept as they are; nothing typed in trade mode leaks into a Learning.
    const kept = initialIsLearning ? initial : null;
    const fields = {
      kind: isLearning ? ('missed' as const) : ('trade' as const),
      title: title.trim() || null,
      asset: isLearning ? (kept && !isNoTrade(kept) ? kept.asset : '') : asset.trim(),
      trade_date: tradeDate,
      exec_time: execTime ? execTime : null,
      pnl: isLearning ? (kept?.pnl ?? 0) : Number(pnl),
      rating: isLearning ? (kept?.rating ?? null) : rating,
      news,
      week_events: weekEvents,
      direction,
      r_multiple: isLearning ? (kept?.r_multiple ?? null) : rMultiple.trim() === '' ? null : Number(rMultiple),
      setups: legacySetups,
      strategy,
      smt,
      confidence: isLearning ? (kept?.confidence ?? null) : confidence,
      notes: notes.trim() || null,
    };

    setSaving(true);
    try {
      let tradeId = initial?.id;
      if (initial) {
        const patch = moved ? { ...fields, account_id: accountId } : fields;
        await update.mutateAsync({ id: initial.id, patch: patch as UpdateTrade });
      } else {
        const created = await create.mutateAsync({ account_id: activeAccountId as string, ...fields } as NewTrade);
        tradeId = created.id;
      }

      if (removedImageIds.length > 0 && existingImages && tradeId) {
        const toDelete = existingImages.filter((i) => removedImageIds.includes(i.id));
        await removeImages(toDelete.map((i) => i.storage_path));
        await Promise.all(toDelete.map((i) => deleteTradeImage(i.id)));
        queryClient.invalidateQueries({ queryKey: ['tradeImages'] });
      }

      if (images.length > 0 && user && tradeId) {
        for (const file of images) {
          const path = await uploadImage(user.id, tradeId, file);
          await addTradeImage(tradeId, path);
        }
        queryClient.invalidateQueries({ queryKey: ['tradeImages', tradeId] });
      }

      const done = moved
        ? `Nach „${targetAccount?.name ?? 'anderes Konto'}“ verschoben.`
        : initial
          ? 'Eintrag aktualisiert.'
          : isLearning
            ? 'Learning gespeichert.'
            : 'Trade gespeichert.';
      toast(done, 'success');
      onDone();
    } catch (err) {
      if (err instanceof MissingMigrationError) {
        toast(
          err.column === 'title'
            ? 'Der Titel braucht erst das Datenbank-Update (Migration 2026-12-07).'
            : err.column === 'kind'
              ? 'Learnings brauchen erst das Datenbank-Update (Migration 2026-12-02).'
              : 'Die Strategie-Kette braucht erst das Datenbank-Update (Migration 2026-12-02).',
          'error',
        );
      } else {
        toast('Speichern fehlgeschlagen.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-2">
        <Segmented<EntryKind>
          value={kind}
          onChange={setKind}
          className="w-full sm:w-auto"
          options={[
            { value: 'trade', label: 'Trade' },
            { value: 'learning', label: 'Learning', icon: <LightbulbIcon width={14} height={14} /> },
          ]}
        />
        {isLearning && (
          <p className="animate-fade-in text-xs leading-relaxed text-text-dim">
            Verpasster Trade oder Tag ohne Position. Zählt nicht in Statistik, Kontostand und Kalender — halte fest,
            was du gesehen hast und was du daraus mitnimmst.
          </p>
        )}
      </div>

      <Input
        label="Titel (optional)"
        value={title}
        maxLength={80}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="z. B. Pre NFP"
      />

      {initial && accounts && accounts.length > 1 && (
        <div className="flex flex-col gap-1.5">
          <Select
            label="Konto"
            value={accountId}
            onChange={setAccountId}
            options={accounts.map((a) => ({ value: a.id, label: a.name, hint: a.currency }))}
          />
          {moved && (
            <p className="animate-fade-in text-xs leading-relaxed text-text-dim">
              Wird beim Speichern nach „{targetAccount?.name}“ verschoben.
              {isTrade && ' Das PnL zählt dann dort statt im bisherigen Konto.'}
              {isTrade &&
                sourceAccount &&
                targetAccount &&
                sourceAccount.currency !== targetAccount.currency &&
                ` Die Zahl wird nicht von ${sourceAccount.currency} in ${targetAccount.currency} umgerechnet.`}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        {isTrade && (
          <Combobox
            label="Asset"
            value={asset}
            onChange={setAsset}
            suggestions={assetSuggestions}
            placeholder="MNQ"
            required
          />
        )}
        {isTrade && (
          <Input
            label="PnL"
            type="number"
            inputMode="decimal"
            step="any"
            value={pnl}
            onChange={(e) => setPnl(e.target.value)}
            placeholder="z. B. 250 oder -85"
            required
          />
        )}
        <Input label="Datum" type="date" value={tradeDate} onChange={(e) => setTradeDate(e.target.value)} required />
        <Input label="Uhrzeit (optional)" type="time" value={execTime} onChange={(e) => setExecTime(e.target.value)} />
      </div>

      <div className="grid grid-cols-2 items-end gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-text-muted">Richtung</span>
          {/* Not a Segmented control: this field is tri-state — clicking the
              selected side clears it back to "no direction recorded". */}
          <div className="grid grid-cols-2 rounded-input border border-border bg-bg p-1">
            {(['long', 'short'] as Direction[]).map((d) => {
              const on = direction === d;
              const Icon = d === 'long' ? ArrowUpIcon : ArrowDownIcon;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDirection((cur) => (cur === d ? null : d))}
                  className={`flex h-8 items-center justify-center gap-1.5 rounded-[7px] px-3 text-sm font-medium transition-all duration-200 ${
                    !on
                      ? 'text-text-muted hover:text-text'
                      : d === 'long'
                        ? 'bg-profit/15 text-profit ring-1 ring-inset ring-profit/40'
                        : 'bg-loss/15 text-loss ring-1 ring-inset ring-loss/40'
                  }`}
                >
                  <Icon width={14} height={14} />
                  {d === 'long' ? 'Long' : 'Short'}
                </button>
              );
            })}
          </div>
        </div>
        {isTrade && (
          <Input
            label="R-Multiple"
            type="number"
            inputMode="decimal"
            step="any"
            value={rMultiple}
            onChange={(e) => setRMultiple(e.target.value)}
            placeholder="z. B. 2.5"
          />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <StrategyBuilder value={strategy} onChange={setStrategy} suggestions={strategySuggestions} />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={smt}
            onClick={() => setSmt((v) => !v)}
            className={`inline-flex h-7 w-fit items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              smt
                ? 'border-brand/40 bg-brand/15 text-brand'
                : 'border-border text-text-dim hover:border-border-strong hover:text-text-muted'
            }`}
          >
            <span
              className={`grid h-3.5 w-3.5 place-items-center rounded-[3px] border ${
                smt ? 'border-brand bg-brand text-bg' : 'border-border-strong'
              }`}
            >
              {smt && <CheckIcon width={9} height={9} />}
            </span>
            SMT bestätigt
          </button>
          {legacySetups.length > 0 && (
            <span className="flex flex-wrap items-center gap-1.5 text-xs text-text-dim">
              Altes Setup-Tag:
              {legacySetups.map((s) => (
                <span key={s} className="inline-flex items-center gap-0.5">
                  <Tag label={s} color={setups?.find((x) => x.name === s)?.color} />
                  <button
                    type="button"
                    aria-label={`${s} entfernen`}
                    onClick={() => setLegacySetups((cur) => cur.filter((n) => n !== s))}
                    className="grid h-5 w-5 place-items-center rounded text-text-dim hover:text-loss"
                  >
                    <CloseIcon width={10} height={10} />
                  </button>
                </span>
              ))}
            </span>
          )}
        </div>
      </div>

      <TagPicker
        label="News"
        mode="multi"
        options={newsTags ?? []}
        value={news}
        onChange={setNews}
        onCreate={(name, color) => createNewsTag.mutate({ name, color })}
        onUpdate={(id, patch, prevName) => {
          updateNewsTag.mutate({ id, ...patch, prevName });
          setNews((cur) =>
            cur.map((n) => {
              const { name, impact } = splitNews(n);
              return name === prevName ? joinNews(patch.name, impact) : n;
            }),
          );
        }}
        onDelete={(id) => deleteNewsTag.mutate(id)}
        placeholder="z. B. CPI 14:30"
        impactFolders
        groupByTime
        searchable
      />

      <TagPicker
        label="Wochen-Events"
        mode="multi"
        options={weekEventTags ?? []}
        value={weekEvents}
        onChange={setWeekEvents}
        onCreate={(name, color) => createWeekEvent.mutate({ name, color })}
        onUpdate={(id, patch, prevName) => {
          updateWeekEvent.mutate({ id, ...patch, prevName });
          setWeekEvents((cur) => cur.map((n) => (n === prevName ? patch.name : n)));
        }}
        onDelete={(id) => deleteWeekEvent.mutate(id)}
        placeholder="z. B. CPI-Week"
      />

      {isTrade && (
        <>
          <Slider label="Confidence (1–10)" min={1} max={10} value={confidence} onChange={setConfidence} />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-text-muted">Bewertung (1–10)</span>
            <RatingScale value={rating} onChange={setRating} />
          </div>
        </>
      )}

      {remainingImages.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-text-muted">Vorhandene Screenshots</span>
          <div className="flex flex-wrap gap-2">
            {remainingImages.map((img) => (
              <div
                key={img.id}
                className="relative h-20 w-20 overflow-hidden rounded-md border border-border"
              >
                {existingUrls[img.storage_path] ? (
                  <img
                    src={existingUrls[img.storage_path]}
                    alt="Screenshot"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full animate-pulse bg-border/40" />
                )}
                <button
                  type="button"
                  onClick={() => setRemovedImageIds((cur) => [...cur, img.id])}
                  aria-label="Bild entfernen"
                  className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-white hover:bg-black"
                >
                  <CloseIcon width={10} height={10} />
                </button>
              </div>
            ))}
          </div>
          <p className="text-xs text-text-dim">
            Entfernte Bilder werden erst beim Speichern endgültig gelöscht.
          </p>
        </div>
      )}

      <ImageUploader value={images} onChange={setImages} />

      <Textarea
        label={isLearning ? 'Was lerne ich daraus?' : 'Psychologie / Fehler-Notizen'}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={4}
        placeholder={isLearning ? 'z. B. Setup war da, aber ich habe auf die zweite Bestätigung gewartet …' : undefined}
      />

      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Abbrechen
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Speichern…' : 'Speichern'}
        </Button>
      </div>
    </form>
  );
}
