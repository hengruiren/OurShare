import { Link } from 'react-router-dom';
import { useStore } from '../store';
import { isOpenPayment, fmt, fmtDate, transferParticipants } from '../logic';
import { Avatar, useToast } from '../components/ui';

export default function Dashboard() {
  const { state, dispatch, me, memberById, busy } = useStore();
  const toast = useToast();
  if (!me) return null;

  const open = state.obligations.filter((o) => isOpenPayment(o));
  const iOwe = open.filter((o) => o.fromId === me.id);
  const owedToMe = open.filter((o) => o.toId === me.id);
  const toConfirm = owedToMe.filter((o) => o.status === 'sent');
  const toSend = iOwe.filter((o) => o.status === 'unpaid');
  const transfers = state.transfers.filter((t) => {
    if (t.status !== 'pending') return false;
    const rec = state.records.find((r) => r.id === t.itemId);
    return rec && transferParticipants(t, rec).includes(me.id) && !t.approvals[me.id];
  });
  const sum = (xs: { amount: number }[]) => xs.reduce((a, b) => a + b.amount, 0);
  const actionCount = toConfirm.length + transfers.length;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Hi, {me.name}</h1>
          <p className="muted">{state.household.name} · {state.members.length} roommates</p>
        </div>
        <Link to="/add" className="btn btn-primary hide-mobile">
          + Add purchase
        </Link>
      </div>

      <section className="stats">
        <Link to="/payments?view=owe" className="stat">
          <span className="stat-label">To pay</span>
          <span className="stat-value due">{fmt(sum(iOwe))}</span>
          <span className="stat-sub">{iOwe.length} open {iOwe.length === 1 ? 'payment' : 'payments'}</span>
        </Link>
        <Link to="/payments?view=owed" className="stat">
          <span className="stat-label">To receive</span>
          <span className="stat-value ok">{fmt(sum(owedToMe))}</span>
          <span className="stat-sub">{owedToMe.length} open {owedToMe.length === 1 ? 'payment' : 'payments'}</span>
        </Link>
        <div className="stat">
          <span className="stat-label">Needs your action</span>
          <span className="stat-value">{actionCount}</span>
          <span className="stat-sub">confirmations</span>
        </div>
      </section>
      <p className="note">Use Payments to offset balances with each roommate and settle the difference.</p>

      <section className="card">
        <h2>To do</h2>
        {actionCount === 0 && toSend.length === 0 && <p className="muted">Nothing needs your attention right now.</p>}
        <ul className="todo">
          {transfers.map((t) => {
            const rec = state.records.find((r) => r.id === t.itemId)!;
            return (
              <li key={t.id}>
                <div>
                  <strong>Confirm change to {rec.title}</strong>
                  <span className="muted">
                    {memberById(t.createdBy)?.name} proposed {t.type === 'buyout' ? `that ${memberById(t.buyerId)?.name} buys ${memberById(t.sellerId)?.name}'s share` : `selling it for ${fmt(t.value)}`}
                  </span>
                </div>
                <Link className="btn btn-small btn-primary" to={`/records/${rec.id}`}>
                  Review
                </Link>
              </li>
            );
          })}
          {toConfirm.map((o) => (
            <li key={o.id}>
              <div>
                <strong>
                  Did you receive {fmt(o.amount)} from {memberById(o.fromId)?.name}?
                </strong>
                <span className="muted">For {o.reason} · marked as sent</span>
              </div>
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
            </li>
          ))}
          {toSend.map((o) => (
            <li key={o.id}>
              <div>
                <strong>
                  Pay {memberById(o.toId)?.name} {fmt(o.amount)}
                </strong>
                <span className="muted">For {o.reason}</span>
              </div>
              <Link className="btn btn-small btn-secondary" to="/payments?view=owe">
                Open payments
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>Recent activity</h2>
        <ul className="activity">
          {state.activity.slice(0, 6).map((a) => (
            <li key={a.id}>
              <span>{a.text}</span>
              <time className="muted">{fmtDate(a.date)}</time>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>Roommates</h2>
        <div className="people">
          {state.members.map((m) => (
            <span key={m.id} className="person">
              <Avatar member={m} /> {m.name}
              {m.id === me.id && <small className="muted"> (you)</small>}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
