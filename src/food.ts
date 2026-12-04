// The food menu and half-step quantities used everywhere food is chosen.

import { CENTRE } from './centre';

export const FOODS: readonly string[] = ['Chick', 'Quail', 'Mice', 'Rabbit', 'Rat', 'Pheasant', ...CENTRE.extraFoods];
export const DEFAULT_FOOD = 'Chick';

export const QTY_STEP = 0.5;
export const QTY_MIN = 0.5;
export const QTY_MAX = 20;

/** Cuts that can be picked for the bigger foods, e.g. "Rabbit front leg + head". "whole" can't be combined. */
const STANDARD_PARTS: Record<string, readonly string[]> = {
  Rabbit: ['front leg', 'back leg', 'saddle', 'head', 'whole'],
  Pheasant: ['leg', 'wing', 'breast', 'head', 'whole'],
};
export const FOOD_PARTS: Record<string, readonly string[]> = { ...STANDARD_PARTS, ...CENTRE.foodParts };

const ALIASES: Record<string, string> = { mouse: 'Mice', mice: 'Mice', chick: 'Chick', quail: 'Quail', rabbit: 'Rabbit', rat: 'Rat', pheasant: 'Pheasant' };
for (const f of CENTRE.extraFoods) ALIASES[f.toLowerCase().replace(/s$/, '')] = f;

/** "Rabbit saddle + head" -> { base: "Rabbit", parts: ["saddle", "head"] }; null if it isn't a menu food. */
export function splitFood(food: string | null | undefined): { base: string; parts: string[] } | null {
  const t = (food ?? '').trim();
  if (!t) return null;
  const [first, ...rest] = t.split(/\s+/);
  const base = ALIASES[first.toLowerCase().replace(/s$/, '')];
  if (!base) return null;
  const tail = rest.join(' ').trim().toLowerCase();
  if (!tail) return { base, parts: [] };
  const allowed = FOOD_PARTS[base] ?? [];
  const parts = tail.split(/\s*(?:\+|,|&|\band\b)\s*/).map((x) => x.trim().replace(/s$/, '')).filter(Boolean);
  return parts.length && parts.every((x) => allowed.includes(x)) ? { base, parts } : null;
}

/** ("Rabbit", ["saddle", "head"]) -> "Rabbit saddle + head", parts kept in menu order */
export function joinFood(base: string, parts: string[]): string {
  const order = FOOD_PARTS[base] ?? [];
  const sorted = [...parts].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return sorted.length ? `${base} ${sorted.join(' + ')}` : base;
}

/** Matches typed food to the menu ("mouse" -> "Mice", "rabbit Saddle" -> "Rabbit saddle"); anything else is kept as typed. */
export function normaliseFood(text: string | null | undefined): string | null {
  const t = (text ?? '').trim();
  if (!t) return null;
  const f = splitFood(t);
  return f ? joinFood(f.base, f.parts) : t;
}

/** True for a menu food, with or without cuts ("Rabbit", "Rabbit front leg") */
export function isMenuFood(food: string | null | undefined): boolean {
  const f = splitFood(food);
  return !!f && (FOODS as readonly string[]).includes(f.base) && joinFood(f.base, f.parts) === food;
}

/** 1.5 -> "1½", 0.5 -> "½", 2 -> "2" */
export function formatQty(n: number): string {
  const whole = Math.floor(n);
  const half = n - whole >= 0.5;
  if (whole === 0) return half ? '½' : '0';
  return `${whole}${half ? '½' : ''}`;
}

/**
 * Reads a written quantity: "1½", "1 1/2", "1.5", "½", "2 ×", "2x".
 * Returns null if it isn't a plain number of items.
 */
export function parseQty(text: string | null | undefined): number | null {
  let t = (text ?? '').trim().toLowerCase().replace(/\s*[×x]$/, '').trim();
  if (!t) return null;
  t = t.replace('½', ' 1/2').trim();
  const m = t.match(/^(\d+(?:\.\d+)?)?\s*(?:(\d+)\/(\d+))?$/);
  if (!m || (!m[1] && !m[2])) return null;
  const n = Number(m[1] ?? 0) + (m[2] ? Number(m[2]) / Number(m[3]) : 0);
  if (!(n > 0)) return null;
  return Math.round(n / QTY_STEP) * QTY_STEP || QTY_STEP;
}

/** e.g. "1½ Chick" */
export function feedLabel(qty: string | null, food: string | null): string {
  return [qty, food].filter(Boolean).join(' ');
}

/**
 * Splits an amount into number + food, e.g. ("1½", "Chick") or a combined
 * top-up like "1 Chick" -> qty 1, food "Chick". Returns null if there's no
 * plain number to work with (e.g. "half leg").
 */
export function splitAmount(amount: string | null, food: string | null): { qty: number; food: string | null } | null {
  const a = (amount ?? '').trim();
  if (!a) return null;
  // Several foods in one feed ("1 Rabbit front leg, 2 Chick") aren't one amount
  if (!food && MIXED.test(a)) return null;
  if (food) {
    const qty = parseQty(a);
    return qty == null ? null : { qty, food };
  }
  const m = a.match(/^([\d.½/\s]+?)\s+(\D.*)$/);
  if (m) {
    const qty = parseQty(m[1]);
    return qty == null ? null : { qty, food: m[2].trim() };
  }
  const qty = parseQty(a);
  return qty == null ? null : { qty, food: null };
}

/** One food in a feed, e.g. { food: "Rabbit front leg", qty: 1 } */
export interface FeedItem {
  food: string;
  qty: number;
}

const MIXED = /,\s*[\d½]/;

/** What to store for a feed: one food as food + amount, several as "1 Rabbit front leg, 2 Chick" */
export function joinFeedItems(items: FeedItem[]): { food_type: string | null; amount: string } {
  const clean = items.filter((i) => i.food.trim());
  if (clean.length === 1) return { food_type: clean[0].food.trim(), amount: formatQty(clean[0].qty) };
  return { food_type: null, amount: clean.map((i) => feedLabel(formatQty(i.qty), i.food.trim())).join(', ') };
}

/** The foods in a logged or planned feed; null if it's free text like "half leg" */
export function splitFeedItems(amount: string | null, food: string | null): FeedItem[] | null {
  const a = (amount ?? '').trim();
  if (!food && MIXED.test(a)) {
    const items = a.split(/,\s*(?=[\d½])/).map((part) => splitAmount(part, null));
    return items.every((i) => i?.food) ? items.map((i) => ({ food: i!.food!, qty: i!.qty })) : null;
  }
  const one = splitAmount(amount, food);
  return one ? [{ food: one.food ?? '', qty: one.qty }] : null;
}

/** A feed's amount moved by a number of half steps, kept between ½ and the maximum */
export function nudgeAmount(amount: string | null, food: string | null, halves: number): { amount: string; food: string | null; qty: number } | null {
  const parts = splitAmount(amount, food);
  if (!parts) return null;
  const qty = Math.min(QTY_MAX, Math.max(QTY_MIN, parts.qty + halves * QTY_STEP));
  return { amount: formatQty(qty), food: parts.food, qty };
}

/** Several feeds added up, e.g. three birds on 11 Chick → "33 Chick"; free-text amounts are listed as they are. */
export function sumFeeds(feeds: { amount: string | null; food_type: string | null }[]): string {
  const totals = new Map<string, number>();
  const other: string[] = [];
  for (const f of feeds) {
    const items = splitFeedItems(f.amount, f.food_type);
    if (!items || items.some((i) => !i.food)) {
      other.push(feedLabel(f.amount, f.food_type));
      continue;
    }
    for (const i of items) totals.set(i.food, (totals.get(i.food) ?? 0) + i.qty);
  }
  return [...[...totals].map(([food, qty]) => feedLabel(formatQty(qty), food)), ...other.filter(Boolean)].join(', ');
}

/** Several feeds added up as foods, e.g. three birds on 11 Chick → [{ Chick, 33 }]; null if any is free text. */
export function totalItems(feeds: { amount: string | null; food_type: string | null }[]): FeedItem[] | null {
  const totals = new Map<string, number>();
  for (const f of feeds) {
    const items = splitFeedItems(f.amount, f.food_type);
    if (!items || items.some((i) => !i.food)) return null;
    for (const i of items) totals.set(i.food, (totals.get(i.food) ?? 0) + i.qty);
  }
  return totals.size ? [...totals].map(([food, qty]) => ({ food, qty })) : null;
}

/**
 * An aviary's food shared between `n` birds in half steps, e.g. 4 Rat for 8 kites → ½ Rat each.
 * Any odd halves go one each to the next birds in turn (so one bird doesn't get every extra).
 * A bird can end up with none of a food when there are fewer halves than birds.
 */
export function shareItems(items: FeedItem[], n: number): FeedItem[][] {
  const shares: FeedItem[][] = Array.from({ length: n }, () => []);
  let start = 0;
  for (const it of items) {
    if (!it.food.trim()) continue;
    const halves = Math.max(1, Math.round(it.qty / QTY_STEP));
    const each = Math.floor(halves / n);
    const extra = halves % n;
    for (let i = 0; i < n; i++) {
      const h = each + ((i - start + n) % n < extra ? 1 : 0);
      if (h > 0) shares[i].push({ food: it.food.trim(), qty: h * QTY_STEP });
    }
    start = (start + extra) % n;
  }
  return shares;
}

/**
 * A group's feeds changed by `delta` whole items in total (e.g. +1 chick for the aviary), one bird
 * at a time from the first, never taking a bird below the minimum. Null when the amounts aren't a
 * plain number of one food each (then − / + isn't offered).
 */
export function spreadChange<T extends { amount: string | null; food_type: string | null }>(feeds: T[], delta: number): T[] | null {
  const parsed = feeds.map((f) => splitAmount(f.amount, f.food_type));
  if (feeds.length === 0 || parsed.some((p) => !p || !p.food)) return null;
  const qty = parsed.map((p) => p!.qty);
  let left = delta;
  for (let i = 0, tries = 0; left !== 0; i = (i + 1) % qty.length) {
    const step = left > 0 ? 1 : -1;
    if (qty[i] + step >= QTY_MIN) {
      qty[i] += step;
      left -= step;
      tries = 0;
    } else if (++tries >= qty.length) return null;
  }
  return feeds.map((f, j) => ({ ...f, food_type: parsed[j]!.food, amount: formatQty(qty[j]) }));
}
