import { Link, useSearchParams } from 'react-router-dom';
import { useStore } from '../store';
import type { Obligation } from '../types';
import { fmt, fmtDate } from '../logic';
import { Avatar, Empty, StatusChip, useToast } from '../components/ui';

export function PaymentActions({ o }: { o: Obligation }) {
  const { dispatch, me, memberById, busy } = useStore();
  const toast = useToast();
  if (!me) return <span />;
  if (o.status === 'unpaid' && o.fromId === me.id)
    return (
      <div className="row-actions">
        <button
          className="btn btn-small btn-primary"
          disabled={busy}
          onClick={async () => {
            if (!await dispatch({ type: 'markSent', id: o.id })) return;
            toast(`Marked as sent. ${memberById(o.toId)?.name} will be asked to confirm.`);
          }}
        >
          Mark as sent
        </button>
      </div>
    );
  if (o.status === 'sent' && o.toId === me.id)
    return (
      <div className="row-actions">
        <button
          className="btn btn-small btn-primary"
          disabled={busy}
          onClick={async () => {
            if (!await dispatch({ type: 'confirmReceived', id: o.id })) return;
            toast(`Confirmed ${fmt(o.amount)} from ${memberById(o.fromId)?.name}`);
          }}
        >
          Confirm received
        </button>
      </div>
    );
  if (o.status === 'sent' && o.fromId === me.id) return <span className="hint">Waiting for {memberById(o.toId)?.name}</span>;
  return <span />;
}

function PayRow({ o }: { o: Obligation }) {
  const { memberById } = useStore();
  return (
    <li>
      <div className="pay-who">
        <Avatar member={memberById(o.fromId)} size={24} />
        <span>
          <strong>
            {memberById(o.fromId)?.name} → {memberById(o.toId)?.name}
          </strong>
          <small className="muted">
            <Link to={`/records/${o.recordId}`}>{o.reason}</Link> · {fmtDate(o.createdAt)}
          </small>
        </span>
      </div>
      <strong className="pay-amt">{fmt(o.amount)}</strong>
      <StatusChip status={o.status} />
      <PaymentActions o={o} />
    </li>
  );
}

function Section({ title, total, list, empty }: { title: string; total?: number; list: Obligation[]; empty: string }) {
  return (
    <section className="card">
      <div className="section-head">
        <h2>{title}</h2>
        {total !== undefined && <strong>{fmt(total)}</strong>}
      </div>
      {list.length === 0 ? <p className="muted">{empty}</p> : <ul className="pay-list">{list.map((o) => <PayRow key={o.id} o={o} />)}</ul>}
    </section>
  );
}

export default function Payments() {
  const { state, me } = useStore();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') ?? 'mine';
  if (!me) return null;
  const sum = (xs: Obligation[]) => xs.reduce((a, b) => a + b.amount, 0);
  const open = state.obligations.filter((o) => o.status !== 'confirmed');
  const owe = open.filter((o) => o.fromId === me.id);
  const owed = open.filter((o) => o.toId === me.id);
  const done = state.obligations.filter((o) => o.status === 'confirmed' && (o.fromId === me.id || o.toId === me.id));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Payments</h1>
          <p className="muted">Payments happen outside OurShare (cash, bank transfer, payment apps). Record them here.</p>
        </div>
      </div>

      <div className="status-legend">
        <StatusChip status="unpaid" />
        <span>→ payer marks as sent →</span>
        <StatusChip status="sent" />
        <span>→ receiver confirms →</span>
        <StatusChip status="confirmed" />
      </div>

      <div className="tabs" role="tablist">
        {[
          ['mine', 'Involving me'],
          ['owe', 'You owe'],
          ['owed', 'Owed to you'],
          ['all', 'Whole household'],
        ].map(([k, label]) => (
          <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => setParams(k === 'mine' ? {} : { view: k })}>
            {label}
          </button>
        ))}
      </div>

      {(view === 'mine' || view === 'owe') && <Section title="You owe" total={sum(owe)} list={owe} empty="You do not owe anyone right now." />}
      {(view === 'mine' || view === 'owed') && <Section title="Owed to you" total={sum(owed)} list={owed} empty="Nobody owes you right now." />}
      {view === 'mine' && (
        <details className="card details">
          <summary>Completed payments ({done.length})</summary>
          {done.length === 0 ? <p className="muted">None yet.</p> : <ul className="pay-list">{done.map((o) => <PayRow key={o.id} o={o} />)}</ul>}
        </details>
      )}
      {view === 'all' &&
        (state.obligations.length === 0 ? (
          <Empty title="No payments recorded yet." />
        ) : (
          <>
            <Section title="Open" list={open} empty="Everything is settled." />
            <Section title="Completed" list={state.obligations.filter((o) => o.status === 'confirmed')} empty="None yet." />
          </>
        ))}
      <p className="note">Each amount is listed separately. OurShare does not offset what two roommates owe each other.</p>
    </div>
  );
}
