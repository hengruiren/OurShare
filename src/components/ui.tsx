import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { ID, Member, PaymentStatus } from '../types';
import { pct } from '../logic';

export function Avatar({ member, size = 28 }: { member: Member | undefined; size?: number }) {
  if (!member) return null;
  return (
    <span
      className="avatar"
      style={{ background: member.color, width: size, height: size, fontSize: size * 0.42 }}
      aria-hidden="true"
    >
      {member.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function ShareBar({
  shares,
  members,
  showLegend = true,
}: {
  shares: Record<ID, number>;
  members: Member[];
  showLegend?: boolean;
}) {
  const entries = members.filter((m) => (shares[m.id] ?? 0) > 1e-9);
  return (
    <div className="sharebar-wrap">
      <div
        className="sharebar"
        role="img"
        aria-label={`Ownership: ${entries.map((m) => `${m.name} ${pct(shares[m.id])}`).join(', ')}`}
      >
        {entries.map((m) => (
          <span key={m.id} style={{ width: `${shares[m.id] * 100}%`, background: m.color }} title={`${m.name} ${pct(shares[m.id])}`} />
        ))}
      </div>
      {showLegend && (
        <ul className="legend">
          {entries.map((m) => (
            <li key={m.id}>
              <i style={{ background: m.color }} />
              {m.name} <strong>{pct(shares[m.id])}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const STATUS_TEXT: Record<PaymentStatus, string> = {
  merged: 'Merged into settlement',
  offset: 'Offset · settled',
  unpaid: 'Not paid',
  sent: 'Sent · awaiting confirmation',
  confirmed: 'Received',
};

export function StatusChip({ status }: { status: PaymentStatus }) {
  return <span className={`chip chip-${status}`}>{STATUS_TEXT[status]}</span>;
}

export function Tone({ tone, children }: { tone: 'ok' | 'wait' | 'due' | 'neutral'; children: ReactNode }) {
  return <span className={`chip chip-tone-${tone}`}>{children}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children}
    </div>
  );
}

/* ---------- Toasts ---------- */

const ToastContext = createContext<(msg: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msgs, setMsgs] = useState<{ id: number; text: string }[]>([]);
  const push = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setMsgs((m) => [...m, { id, text }]);
    setTimeout(() => setMsgs((m) => m.filter((x) => x.id !== id)), 3200);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {msgs.map((m) => (
          <div key={m.id} className="toast">
            {m.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
