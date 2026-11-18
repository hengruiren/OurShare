export type ID = string;

export interface Member {
  id: ID;
  name: string;
  email: string;
  color: string;
}

export type RecordKind = 'item' | 'expense';
export type SplitMode = 'equal' | 'amount' | 'percent';

export interface HistoryEntry {
  date: string;
  text: string;
}

/** A shared item (furniture, appliance) or a daily expense. Money is stored in cents. */
export interface PurchaseRecord {
  id: ID;
  kind: RecordKind;
  title: string;
  category: string;
  amount: number;
  payerId: ID;
  date: string;
  splitMode: SplitMode;
  /** Each person's share of the cost, in cents. */
  splits: Record<ID, number>;
  /** Ownership fractions (sum to 1). Only meaningful for items. */
  shares: Record<ID, number>;
  status: 'owned' | 'sold' | 'cancelled';
  history: HistoryEntry[];
}

export type PaymentStatus = 'unpaid' | 'sent' | 'confirmed' | 'merged' | 'offset';

/** A payment or an archived payment included in a net settlement. */
export interface Obligation {
  id: ID;
  fromId: ID;
  toId: ID;
  amount: number;
  recordId: ID;
  source: 'purchase' | 'transfer' | 'settlement';
  recordIds?: ID[];
  mergedIntoId?: ID;
  mergedPaymentIds?: ID[];
  requestedBy?: ID;
  reason: string;
  status: PaymentStatus;
  createdAt: string;
}

export type TransferType = 'buyout' | 'sale';

export interface Payout {
  fromId: ID;
  toId: ID;
  amount: number;
}

export interface Transfer {
  id: ID;
  itemId: ID;
  type: TransferType;
  createdBy: ID;
  createdAt: string;
  /** Buyout: agreed current value of the whole item. Sale: sale price. */
  value: number;
  sellerId?: ID;
  buyerId?: ID;
  receiverId?: ID;
  payouts: Payout[];
  approvals: Record<ID, boolean>;
  status: 'pending' | 'completed' | 'declined';
}

export interface Household {
  id?: ID;
  isDemo?: boolean;
  name: string;
  inviteCode: string;
}

export interface Activity {
  id: ID;
  date: string;
  text: string;
}

export interface AppState {
  household: Household;
  members: Member[];
  currentUserId: ID | null;
  pendingAccount: { name: string; email: string } | null;
  records: PurchaseRecord[];
  obligations: Obligation[];
  transfers: Transfer[];
  activity: Activity[];
}

export type SharedState = Omit<AppState, 'currentUserId' | 'pendingAccount'>;
