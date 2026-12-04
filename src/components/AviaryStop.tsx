import { I } from './Icon';
import { useState } from 'react';
import { aviaryLabel } from '../aviary';
import { has } from '../centre';
import { QTY_MIN, feedLabel, joinFeedItems, shareItems, spreadChange, sumFeeds, totalItems, type FeedItem } from '../food';
import { leftoverTrend } from '../leftovers';
import { birdStatus, needsFeeding, quickFeedEntry, type BirdState } from '../status';
import { useStore } from '../store';
import { formatTime } from '../time';
import type { Bird } from '../types';
import { BirdRow } from './BirdCard';
import { FeedItemsEditor } from './FoodPicker';
import { LeftoverLine, LeftoverSheet } from './Leftovers';

/**
 * A shared aviary's feed today: who still needs feeding, the total, and one FED for all of them.
 * `override` is the aviary's food as changed on the stop (totals, e.g. 4 Rat); null = everyone's usual.
 */
export function useAviaryStop(birds: Bird[], override: FeedItem[] | null = null) {
  const { todayLogs, today, aviaries, logFeeds, leftovers } = useStore();
  const aviary = aviaries.find((a) => a.id === birds[0].aviary_id);
  const title = aviary ? aviaryLabel(aviary) : birds[0].name;
  const statuses = birds.map((b) => ({ bird: b, status: birdStatus(b, todayLogs.filter((l) => l.bird_id === b.id), today) }));
  const toFeed = statuses.filter((s) => needsFeeding(s.status.state));
  const usualEntries = toFeed.map((s) => quickFeedEntry(s.bird, s.status));
  const usualItems = totalItems(usualEntries);
  const entries = override && usualEntries.length ? aviaryEntries(usualEntries, usualItems, override) : usualEntries;
  const total = sumFeeds(entries);
  const usualTotal = sumFeeds(usualEntries);
  let state: BirdState;
  if (toFeed.length === 0) state = statuses.every((s) => s.status.state === 'fastday' || s.status.state === 'fasting') ? 'fastday' : 'fed';
  else state = toFeed.length < birds.length ? 'part' : 'todo';
  const lastFed = statuses
    .map((s) => s.status.last)
    .filter((l) => l?.status === 'fed')
    .sort((a, b) => a!.logged_at.localeCompare(b!.logged_at))
    .at(-1);
  const leavingFood = has('leftovers') && leftoverTrend(birds.map((b) => b.id), leftovers, today).flagged;
  // "½ Rat each" when every bird gets the same
  const first = entries[0];
  const each =
    entries.length > 1 && first?.amount && entries.every((e) => e.amount === first.amount && e.food_type === first.food_type)
      ? feedLabel(first.amount, first.food_type)
      : null;
  return {
    title,
    state,
    total,
    usualTotal,
    nudged: override != null && total !== usualTotal,
    each,
    /** The aviary's food as totals, for the food buttons and − / +; null if the usual is free text */
    items: override ?? usualItems,
    toFeed: toFeed.map((s) => s.bird),
    lastFed,
    leavingFood,
    feed: () => logFeeds(entries, `${title} fed – ${total}`, { alsoCheck: true }),
  };
}

/** Each bird's feed for an aviary total: the same food just more or less keeps each bird's usual, otherwise shared out evenly */
function aviaryEntries<T extends { amount: string | null; food_type: string | null; notes: string | null }>(
  usual: T[],
  usualItems: FeedItem[] | null,
  items: FeedItem[],
): T[] {
  const one = usualItems?.length === 1 && items.length === 1 && items[0].food === usualItems[0].food;
  const diff = one ? items[0].qty - usualItems![0].qty : NaN;
  const nudged = Number.isInteger(diff) ? spreadChange(usual, diff) : null;
  if (nudged) return nudged;
  const shares = shareItems(items, usual.length);
  const label = sumFeeds([joinFeedItems(items)]);
  return usual.map((e, i) =>
    shares[i].length
      ? { ...e, ...joinFeedItems(shares[i]) }
      : // Fewer pieces than birds: still logged as fed, with what the aviary had
        { ...e, food_type: null, amount: null, notes: `Shared aviary feed: ${label}` },
  );
}

/** e.g. "3 Steller's sea eagles" or "Bruce, Azura" */
export function birdsLabel(birds: Bird[]): string {
  const species = new Set(birds.map((b) => b.species));
  // Birds without a real name were called after their species ("Mottled owl 2")
  const named = birds.filter((b) => b.name !== b.species && !(b.species && b.name.startsWith(`${b.species} `)));
  if (named.length === birds.length) return birds.map((b) => b.name).join(', ');
  if (named.length > 0) return `${named.map((b) => b.name).join(', ')} + ${birds.length - named.length}`;
  if (species.size === 1) return `${birds.length} ${plural(birds[0].species ?? 'bird')}`;
  return `${birds.length} birds`;
}

const plural = (s: string) => (s.endsWith('s') ? s : `${s}s`);

/** Compact row for a shared aviary on Today: one FED for every bird in it. Tap to open. */
export function AviaryRow({ birds }: { birds: Bird[] }) {
  const [open, setOpen] = useState(false);
  const stop = useAviaryStop(birds);
  const right = needsFeeding(stop.state) ? (
    <button
      className="row-fed"
      onClick={(e) => {
        e.stopPropagation();
        stop.feed();
      }}
      aria-label={`${stop.title} fed: ${stop.total}`}
    >
      FED
    </button>
  ) : stop.state === 'fastday' ? (
    <span className="row-status muted">Fast day</span>
  ) : (
    <span className="row-status ok">Fed {stop.lastFed ? formatTime(stop.lastFed.logged_at) : ''}</span>
  );

  return (
    <div className={`bird-row-wrap${open ? ' open' : ''}`}>
      <div
        className={`bird-row state-${stop.state}`}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setOpen((o) => !o)}
      >
        <span className="row-dot" aria-hidden="true" />
        <span className="row-name">
          {birdsLabel(birds)} <span className="row-shared">· shared</span>
        </span>
        {birds[0].aviary_id && <AviaryNumber birds={birds} />}
        {stop.leavingFood && <span className="row-flag flag-left" aria-label="Keeps leaving food"><I n="left" size={17} /></span>}
        <span className="row-right">{right}</span>
      </div>
      {open && <AviaryCard birds={birds} />}
    </div>
  );
}

function AviaryNumber({ birds }: { birds: Bird[] }) {
  const { aviaries } = useStore();
  const n = aviaries.find((a) => a.id === birds[0].aviary_id)?.number;
  return n != null ? <span className="row-num">{n}</span> : null;
}

/** The whole aviary: total feed, FED for all, food left; each bird below for anything individual. */
export function AviaryCard({ birds }: { birds: Bird[] }) {
  const [override, setOverride] = useState<FeedItem[] | null>(null);
  const stop = useAviaryStop(birds, override);
  const [leftOpen, setLeftOpen] = useState(false);
  return (
    <article className={`bird-card aviary-card state-${stop.state}`}>
      <div className="bird-title">
        <div className="bird-name">{stop.title}</div>
        <div className="species">Fed together: {birds.map((b) => b.name).join(', ')}</div>
      </div>
      {has('leftovers') && <LeftoverLine birds={birds} />}
      <div className="card-actions">
        {needsFeeding(stop.state) && (
          <AviaryFeed
            key={birds.map((b) => b.id).join()}
            stop={stop}
            birds={birds}
            setOverride={setOverride}
            onFed={() => {
              stop.feed();
              setOverride(null);
            }}
          />
        )}
        <div className="card-actions-row">
          {has('leftovers') && (
            <button className="btn btn-outline btn-lg" onClick={() => setLeftOpen(true)}>
              <I n="left" /> Food left
            </button>
          )}
        </div>
      </div>
      <details className="aviary-birds">
        <summary>Each bird (weights, concerns, medication)</summary>
        {birds.map((b) => (
          <BirdRow key={b.id} bird={b} />
        ))}
      </details>
      {leftOpen && <LeftoverSheet birds={birds} title={stop.title} onClose={() => setLeftOpen(false)} />}
    </article>
  );
}

/**
 * − FED + for a whole aviary, with the same food buttons as a single bird. The food and − / + are
 * the aviary's total (e.g. 4 Rat); FED shares it between everyone still to feed (½ Rat each).
 */
export function AviaryFeed({
  stop,
  birds,
  setOverride,
  onFed,
  extra,
}: {
  stop: ReturnType<typeof useAviaryStop>;
  birds: Bird[];
  setOverride: (items: FeedItem[] | null) => void;
  onFed: () => void;
  extra?: string;
}) {
  const [active, setActive] = useState(0);
  const items = stop.items;
  const at = items ? Math.min(active, items.length - 1) : -1;
  const current = items?.[at];
  const nudge = (d: 1 | -1) => {
    if (!items || !current) return;
    // Whole items for an aviary, with ½ as the smallest
    const qty = d > 0 ? (current.qty < 1 ? 1 : current.qty + 1) : current.qty > 1 ? current.qty - 1 : QTY_MIN;
    setOverride(items.map((it, i) => (i === at ? { ...it, qty } : it)));
  };
  const pickerItems = items ?? [{ food: '', qty: stop.toFeed.length || 1 }];
  const several = stop.toFeed.length > 1;
  return (
    <>
      <div className="round-fed-row">
        {current && (
          <button className="btn btn-outline qty-nudge" onClick={() => nudge(-1)} disabled={current.qty <= QTY_MIN} aria-label="One less for the aviary">
            −
          </button>
        )}
        <button className={`btn btn-feed btn-xl round-fed${stop.nudged ? ' nudged' : ''}`} onClick={onFed}>
          <span className="btn-main">FED</span>
          <span className="btn-sub">
            {stop.total}
            {stop.nudged ? ` (usual ${stop.usualTotal})` : stop.toFeed.length < birds.length ? ` (${stop.toFeed.map((b) => b.name).join(', ')})` : extra ?? ''}
          </span>
        </button>
        {current && (
          <button className="btn btn-outline qty-nudge" onClick={() => nudge(1)} aria-label="One more for the aviary">
            +
          </button>
        )}
      </div>
      {several && stop.nudged && <p className="aviary-each muted">{stop.each ? `${stop.each} each` : `Shared between ${stop.toFeed.length} birds`}</p>}
      <div className="round-food">
        <FeedItemsEditor items={pickerItems} active={Math.max(0, at)} onActive={setActive} onChange={setOverride} showQty={false} />
      </div>
    </>
  );
}
