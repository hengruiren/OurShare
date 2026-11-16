import { createContext, useContext, useEffect, useReducer, type ReactNode } from 'react';
import type { AppState, ID, Member, Obligation, PurchaseRecord, Transfer } from './types';
import {
  equalSplit,
  fmt,
  obligationsForPurchase,
  sharesAfterBuyout,
  sharesFromSplits,
  today,
  transferParticipants,
  uid,
} from './logic';

const STORAGE_KEY = 'ourshare-prototype-v1';
const COLORS = ['#1f6f5c', '#c4622d', '#4b55c4', '#a8336f', '#6c7f1f', '#2d7fb0'];

/* ---------- Seed data (fictional household for the prototype) ---------- */

function seedRecord(
  id: string,
  kind: PurchaseRecord['kind'],
  title: string,
  category: string,
  amount: number,
  payerId: ID,
  date: string,
  splitMode: PurchaseRecord['splitMode'],
  splits: Record<ID, number>,
): PurchaseRecord {
  return {
    id,
    kind,
    title,
    category,
    amount,
    payerId,
    date,
    splitMode,
    splits,
    shares: kind === 'item' ? sharesFromSplits(splits, amount) : {},
    status: 'owned',
    history: [{ date, text: `Added by ${payerId === 'm1' ? 'Alex' : payerId === 'm2' ? 'Jordan' : 'Sam'}, who paid ${fmt(amount)}` }],
  };
}

function seedState(): AppState {
  const members: Member[] = [
    { id: 'm1', name: 'Alex', email: 'alex@example.com', color: COLORS[0] },
    { id: 'm2', name: 'Jordan', email: 'jordan@example.com', color: COLORS[1] },
    { id: 'm3', name: 'Sam', email: 'sam@example.com', color: COLORS[2] },
  ];
  const all = ['m1', 'm2', 'm3'];
  const records: PurchaseRecord[] = [
    seedRecord('r1', 'item', 'Sofa', 'Furniture', 45000, 'm1', '2026-08-22', 'equal', equalSplit(45000, all)),
    seedRecord('r2', 'item', 'Dining table', 'Furniture', 20000, 'm3', '2026-08-24', 'equal', { m1: 10000, m3: 10000 }),
    seedRecord('r3', 'item', 'Microwave', 'Appliance', 9000, 'm2', '2026-08-25', 'equal', { m1: 4500, m2: 4500 }),
    seedRecord('r4', 'item', 'Vacuum cleaner', 'Appliance', 12000, 'm2', '2026-09-03', 'percent', { m1: 3000, m2: 6000, m3: 3000 }),
    seedRecord('r5', 'expense', 'Cleaning supplies', 'Cleaning', 2745, 'm3', '2026-11-02', 'equal', equalSplit(2745, all)),
    seedRecord('r6', 'expense', 'Internet – November', 'Utilities', 6000, 'm1', '2026-11-05', 'equal', equalSplit(6000, all)),
  ];
  const status: Record<string, Obligation['status']> = {
    'r1:m2': 'confirmed',
    'r1:m3': 'sent',
    'r2:m1': 'confirmed',
    'r3:m1': 'unpaid',
    'r4:m1': 'confirmed',
    'r4:m3': 'unpaid',
    'r5:m1': 'unpaid',
    'r5:m2': 'confirmed',
    'r6:m2': 'unpaid',
    'r6:m3': 'sent',
  };
  const obligations: Obligation[] = records.flatMap((r) =>
    obligationsForPurchase(r).map((p) => ({
      id: `o-${r.id}-${p.fromId}`,
      ...p,
      recordId: r.id,
      source: 'purchase' as const,
      reason: r.title,
      status: status[`${r.id}:${p.fromId}`] ?? 'unpaid',
      createdAt: r.date,
    })),
  );
  return {
    household: { name: 'Apt 4B', inviteCode: 'APT4B-7Q2', invites: [] },
    members,
    currentUserId: null,
    pendingAccount: null,
    records,
    obligations,
    transfers: [],
    activity: [
      { id: 'a3', date: '2026-11-05', text: 'Alex added Internet – November ($60.00)' },
      { id: 'a2', date: '2026-11-02', text: 'Sam added Cleaning supplies ($27.45)' },
      { id: 'a1', date: '2026-09-03', text: 'Jordan added Vacuum cleaner ($120.00)' },
    ],
  };
}

/* ---------- Actions ---------- */

export type Action =
  | { type: 'login'; userId: ID }
  | { type: 'logout' }
  | { type: 'switchUser'; userId: ID }
  | { type: 'startRegistration'; name: string; email: string }
  | { type: 'joinHousehold' }
  | { type: 'createHousehold'; name: string }
  | { type: 'invite'; email: string }
  | { type: 'addRecord'; record: PurchaseRecord }
  | { type: 'markSent'; id: ID }
  | { type: 'confirmReceived'; id: ID }
  | { type: 'rejectPayment'; id: ID }
  | { type: 'proposeTransfer'; transfer: Transfer }
  | { type: 'approveTransfer'; id: ID }
  | { type: 'declineTransfer'; id: ID }
  | { type: 'reset' };

function name(state: AppState, id: ID | null | undefined): string {
  return state.members.find((m) => m.id === id)?.name ?? 'Someone';
}

function log(state: AppState, text: string): AppState {
  return { ...state, activity: [{ id: uid(), date: today(), text }, ...state.activity].slice(0, 30) };
}

function applyTransfer(state: AppState, t: Transfer): AppState {
  const rec = state.records.find((r) => r.id === t.itemId);
  if (!rec) return state;
  const date = today();
  let updated: PurchaseRecord;
  let summary: string;
  if (t.type === 'buyout') {
    updated = {
      ...rec,
      shares: sharesAfterBuyout(rec, t.sellerId!, t.buyerId!),
      history: [
        ...rec.history,
        { date, text: `${name(state, t.buyerId)} bought ${name(state, t.sellerId)}'s share (item valued at ${fmt(t.value)})` },
      ],
    };
    summary = `${name(state, t.buyerId)} bought ${name(state, t.sellerId)}'s share of ${rec.title}`;
  } else {
    updated = {
      ...rec,
      status: 'sold',
      history: [...rec.history, { date, text: `Sold for ${fmt(t.value)}; ${name(state, t.receiverId)} received the money` }],
    };
    summary = `${rec.title} was sold for ${fmt(t.value)}`;
  }
  const reason = t.type === 'buyout' ? `${rec.title}: share buyout` : `${rec.title}: sale proceeds`;
  const newObs: Obligation[] = t.payouts
    .filter((p) => p.amount > 0)
    .map((p) => ({ id: uid(), ...p, recordId: rec.id, source: 'transfer', reason, status: 'unpaid', createdAt: date }));
  return log(
    {
      ...state,
      records: state.records.map((r) => (r.id === rec.id ? updated : r)),
      obligations: [...state.obligations, ...newObs],
      transfers: state.transfers.map((x) => (x.id === t.id ? { ...t, status: 'completed' } : x)),
    },
    summary,
  );
}

function reducer(state: AppState, action: Action): AppState {
  const me = state.currentUserId;
  switch (action.type) {
    case 'login':
    case 'switchUser':
      return { ...state, currentUserId: action.userId };
    case 'logout':
      return { ...state, currentUserId: null };
    case 'startRegistration':
      return { ...state, pendingAccount: { name: action.name, email: action.email } };
    case 'joinHousehold': {
      if (!state.pendingAccount) return state;
      const m: Member = {
        id: uid(),
        name: state.pendingAccount.name,
        email: state.pendingAccount.email,
        color: COLORS[state.members.length % COLORS.length],
      };
      return log(
        { ...state, members: [...state.members, m], currentUserId: m.id, pendingAccount: null },
        `${m.name} joined ${state.household.name}`,
      );
    }
    case 'createHousehold': {
      if (!state.pendingAccount) return state;
      const m: Member = { id: uid(), name: state.pendingAccount.name, email: state.pendingAccount.email, color: COLORS[0] };
      const code = `${action.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase() || 'HOME'}-${uid().slice(0, 3).toUpperCase()}`;
      return {
        household: { name: action.name, inviteCode: code, invites: [] },
        members: [m],
        currentUserId: m.id,
        pendingAccount: null,
        records: [],
        obligations: [],
        transfers: [],
        activity: [{ id: uid(), date: today(), text: `${m.name} created ${action.name}` }],
      };
    }
    case 'invite':
      return log(
        { ...state, household: { ...state.household, invites: [...state.household.invites, action.email] } },
        `${name(state, me)} invited ${action.email}`,
      );
    case 'addRecord': {
      const r = action.record;
      const obs: Obligation[] = obligationsForPurchase(r).map((p) => ({
        id: uid(),
        ...p,
        recordId: r.id,
        source: 'purchase',
        reason: r.title,
        status: 'unpaid',
        createdAt: r.date,
      }));
      return log(
        { ...state, records: [r, ...state.records], obligations: [...state.obligations, ...obs] },
        `${name(state, me)} added ${r.title} (${fmt(r.amount)})`,
      );
    }
    case 'markSent': {
      const o = state.obligations.find((x) => x.id === action.id);
      if (!o) return state;
      return log(
        { ...state, obligations: state.obligations.map((x) => (x.id === o.id ? { ...x, status: 'sent' } : x)) },
        `${name(state, o.fromId)} marked ${fmt(o.amount)} to ${name(state, o.toId)} as sent`,
      );
    }
    case 'confirmReceived': {
      const o = state.obligations.find((x) => x.id === action.id);
      if (!o) return state;
      return log(
        { ...state, obligations: state.obligations.map((x) => (x.id === o.id ? { ...x, status: 'confirmed' } : x)) },
        `${name(state, o.toId)} confirmed receiving ${fmt(o.amount)} from ${name(state, o.fromId)}`,
      );
    }
    case 'rejectPayment': {
      const o = state.obligations.find((x) => x.id === action.id);
      if (!o) return state;
      return log(
        { ...state, obligations: state.obligations.map((x) => (x.id === o.id ? { ...x, status: 'unpaid' } : x)) },
        `${name(state, o.toId)} has not received ${fmt(o.amount)} from ${name(state, o.fromId)}`,
      );
    }
    case 'proposeTransfer': {
      const rec = state.records.find((r) => r.id === action.transfer.itemId);
      const t = action.transfer;
      const next = log(
        { ...state, transfers: [...state.transfers, t] },
        `${name(state, me)} proposed ${t.type === 'buyout' ? 'a share buyout' : 'selling'} for ${rec?.title ?? 'an item'}`,
      );
      if (rec && transferParticipants(t, rec).every((id) => t.approvals[id])) return applyTransfer(next, t);
      return next;
    }
    case 'approveTransfer': {
      const t = state.transfers.find((x) => x.id === action.id);
      const rec = state.records.find((r) => r.id === t?.itemId);
      if (!t || !rec || !me) return state;
      const updated: Transfer = { ...t, approvals: { ...t.approvals, [me]: true } };
      const next = log(
        { ...state, transfers: state.transfers.map((x) => (x.id === t.id ? updated : x)) },
        `${name(state, me)} confirmed the change to ${rec.title}`,
      );
      if (transferParticipants(updated, rec).every((id) => updated.approvals[id])) return applyTransfer(next, updated);
      return next;
    }
    case 'declineTransfer': {
      const t = state.transfers.find((x) => x.id === action.id);
      const rec = state.records.find((r) => r.id === t?.itemId);
      if (!t) return state;
      return log(
        { ...state, transfers: state.transfers.map((x) => (x.id === t.id ? { ...x, status: 'declined' } : x)) },
        `${name(state, me)} declined the change to ${rec?.title ?? 'an item'}`,
      );
    }
    case 'reset':
      return seedState();
  }
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as AppState;
  } catch {
    /* storage unavailable: fall back to seed data */
  }
  return seedState();
}

interface StoreValue {
  state: AppState;
  dispatch: (a: Action) => void;
  me: Member | undefined;
  memberById: (id: ID | undefined) => Member | undefined;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [state]);
  const memberById = (id: ID | undefined) => state.members.find((m) => m.id === id);
  const value: StoreValue = { state, dispatch, me: memberById(state.currentUserId ?? undefined), memberById };
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(StoreContext);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}
