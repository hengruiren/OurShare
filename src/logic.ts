import type { AppState, ID, Obligation, Payout, PurchaseRecord, Transfer } from './types';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function fmt(cents: number): string {
  return usd.format(cents / 100);
}

/** Parses "12.5" or "$1,200.00" into cents. Returns NaN when invalid. */
export function parseMoney(input: string): number {
  const cleaned = input.replace(/[$,\s]/g, '');
  if (cleaned === '' || !/^\d*(\.\d{0,2})?$/.test(cleaned)) return NaN;
  return Math.round(parseFloat(cleaned) * 100);
}

export function pct(fraction: number): string {
  const v = Math.round(fraction * 1000) / 10;
  return `${Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1)}%`;
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Splits a total into equal parts; leftover cents go to the first people in the list. */
export function equalSplit(total: number, ids: ID[]): Record<ID, number> {
  const out: Record<ID, number> = {};
  if (ids.length === 0) return out;
  const base = Math.floor(total / ids.length);
  let rest = total - base * ids.length;
  for (const id of ids) {
    out[id] = base + (rest > 0 ? 1 : 0);
    if (rest > 0) rest -= 1;
  }
  return out;
}

/** Converts percentages to cents so the parts add up exactly to the total. */
export function percentSplit(total: number, percents: Record<ID, number>): Record<ID, number> {
  const ids = Object.keys(percents);
  const out: Record<ID, number> = {};
  let assigned = 0;
  for (const id of ids) {
    out[id] = Math.floor((total * percents[id]) / 100);
    assigned += out[id];
  }
  let rest = total - assigned;
  for (const id of ids) {
    if (rest <= 0) break;
    out[id] += 1;
    rest -= 1;
  }
  return out;
}

export function sharesFromSplits(splits: Record<ID, number>, total: number): Record<ID, number> {
  const shares: Record<ID, number> = {};
  if (total <= 0) return shares;
  for (const [id, c] of Object.entries(splits)) if (c > 0) shares[id] = c / total;
  return shares;
}

/** Everyone except the payer owes the payer their part of the cost. */
export function obligationsForPurchase(rec: PurchaseRecord): Payout[] {
  return Object.entries(rec.splits)
    .filter(([id, c]) => id !== rec.payerId && c > 0)
    .map(([id, c]) => ({ fromId: id, toId: rec.payerId, amount: c }));
}

export function owners(rec: PurchaseRecord): ID[] {
  return Object.entries(rec.shares)
    .filter(([, s]) => s > 1e-9)
    .map(([id]) => id);
}

export function buyoutPayouts(rec: PurchaseRecord, sellerId: ID, buyerId: ID, value: number): Payout[] {
  const share = rec.shares[sellerId] ?? 0;
  return [{ fromId: buyerId, toId: sellerId, amount: Math.round(value * share) }];
}

export function salePayouts(rec: PurchaseRecord, receiverId: ID, price: number): Payout[] {
  return owners(rec)
    .filter((id) => id !== receiverId)
    .map((id) => ({ fromId: receiverId, toId: id, amount: Math.round(price * rec.shares[id]) }));
}

export function transferParticipants(t: Transfer, rec: PurchaseRecord): ID[] {
  if (t.type === 'buyout') return [t.buyerId!, t.sellerId!];
  return owners(rec);
}

export function sharesAfterBuyout(rec: PurchaseRecord, sellerId: ID, buyerId: ID): Record<ID, number> {
  const next = { ...rec.shares };
  const moved = next[sellerId] ?? 0;
  delete next[sellerId];
  next[buyerId] = (next[buyerId] ?? 0) + moved;
  return next;
}

export function purchaseObligations(state: AppState, recordId: ID): Obligation[] {
  return state.obligations.filter((o) => o.recordId === recordId && o.source === 'purchase');
}

export function paymentSummary(state: AppState, recordId: ID): { label: string; tone: 'ok' | 'wait' | 'due' } {
  const obs = purchaseObligations(state, recordId);
  if (obs.length === 0) return { label: 'No repayments needed', tone: 'ok' };
  const open = obs.filter((o) => o.status !== 'confirmed');
  if (open.length === 0) return { label: 'Fully repaid', tone: 'ok' };
  const unpaid = open.filter((o) => o.status === 'unpaid').length;
  if (unpaid === 0) return { label: `${open.length} awaiting confirmation`, tone: 'wait' };
  return { label: `${open.length} of ${obs.length} repayments open`, tone: 'due' };
}

export function pendingTransferFor(state: AppState, itemId: ID): Transfer | undefined {
  return state.transfers.find((t) => t.itemId === itemId && t.status === 'pending');
}
