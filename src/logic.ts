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

export function parseSplitInput(input: string, mode: 'amount' | 'percent'): number {
  if (mode === 'percent' && !/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(input.trim())) return NaN;
  return parseMoney(input);
}

export function completeSplitInputs(ids: ID[], inputs: Record<ID, string>, preferredId: ID | null, mode: 'amount' | 'percent', total: number) {
  const automaticId = preferredId && ids.includes(preferredId) ? preferredId : ids.at(-1);
  const values = Object.fromEntries(ids.map((id) => [id, inputs[id] ?? '']));
  const budget = mode === 'percent' ? 10000 : total;
  if (!automaticId) return { values, automaticId, remaining: null };
  values[automaticId] = '';
  if (!Number.isSafeInteger(budget) || budget <= 0) return { values, automaticId, remaining: null };
  let assigned = 0;
  for (const id of ids) {
    if (id === automaticId) continue;
    const value = parseSplitInput(values[id], mode);
    if (!Number.isSafeInteger(value) || value < 0) return { values, automaticId, remaining: null };
    assigned += value;
  }
  const remaining = budget - assigned;
  if (remaining >= 0) values[automaticId] = mode === 'amount' ? (remaining / 100).toFixed(2) : String(remaining / 100);
  return { values, automaticId, remaining };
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
  const ids = owners(rec);
  const sum = ids.reduce((total, id) => total + rec.shares[id], 0);
  const parts = ids.map((id) => {
    const exact = price * rec.shares[id] / sum;
    return { id, amount: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  const rest = price - parts.reduce((total, part) => total + part.amount, 0);
  const ranked = [...parts].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < rest; i += 1) ranked[i].amount += 1;
  return parts.filter((part) => part.id !== receiverId).map((part) => ({ fromId: receiverId, toId: part.id, amount: part.amount }));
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
  const obs = state.obligations.filter((o) => o.recordId === recordId);
  const open = obs.filter((o) => o.status !== 'confirmed');
  if (open.length === 0 && pendingTransferFor(state, recordId)) return { label: 'Change awaiting confirmation', tone: 'wait' };
  if (obs.length === 0) return { label: 'No repayments needed', tone: 'ok' };
  if (open.length === 0) return { label: 'Fully repaid', tone: 'ok' };
  const unpaid = open.filter((o) => o.status === 'unpaid').length;
  if (unpaid === 0) return { label: `${open.length} awaiting confirmation`, tone: 'wait' };
  return { label: `${open.length} of ${obs.length} repayments open`, tone: 'due' };
}

export function pendingTransferFor(state: AppState, itemId: ID): Transfer | undefined {
  return state.transfers.find((t) => t.itemId === itemId && t.status === 'pending');
}

export function recordSettlement(state: AppState, record: PurchaseRecord): 'unsettled' | 'settled' | 'cancelled' {
  if (record.status === 'cancelled') return 'cancelled';
  if (pendingTransferFor(state, record.id) || state.obligations.some((o) => o.recordId === record.id && o.status !== 'confirmed')) return 'unsettled';
  return 'settled';
}

export function groupRecordsBySettlement(state: AppState, records: PurchaseRecord[]) {
  const groups: Record<ReturnType<typeof recordSettlement>, PurchaseRecord[]> = { unsettled: [], settled: [], cancelled: [] };
  for (const record of records) groups[recordSettlement(state, record)].push(record);
  return groups;
}

export function itemCancellationError(state: AppState, itemId: ID): string | null {
  const rec = state.records.find((r) => r.id === itemId);
  if (!rec || rec.kind !== 'item' || rec.status !== 'owned') return 'Only an active shared item can be cancelled.';
  if (!state.currentUserId || state.currentUserId !== rec.payerId) return 'Only the person who paid for this item can cancel it.';
  if (state.obligations.some((o) => o.recordId === itemId && o.status !== 'unpaid'))
    return 'This item cannot be cancelled because a repayment has been sent or received.';
  if (state.transfers.some((t) => t.itemId === itemId && t.status !== 'declined'))
    return 'This item cannot be cancelled while a buyout or sale is pending or has been completed.';
  return null;
}
