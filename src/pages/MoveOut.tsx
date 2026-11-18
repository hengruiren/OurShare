import { Link, useSearchParams } from 'react-router-dom';
import { useStore } from '../store';
import type { Payout } from '../types';
import { isOpenPayment, fmt, pct, pendingTransferFor, transferParticipants } from '../logic';
import { Avatar, StatusChip } from '../components/ui';
import { PaymentActions } from './Payments';

export default function MoveOut() {
  const { state, me, memberById } = useStore();
  const [params, setParams] = useSearchParams();
  if (!me) return null;
  const leaverId = params.get('member') ?? me.id;
  const leaver = memberById(leaverId) ?? me;
  const back = encodeURIComponent(`/move-out?member=${leaver.id}`);

  const open = state.obligations.filter((o) => isOpenPayment(o) && (o.fromId === leaver.id || o.toId === leaver.id));
  const toPay = open.filter((o) => o.fromId === leaver.id);
  const toReceive = open.filter((o) => o.toId === leaver.id);
  const items = state.records.filter((r) => r.kind === 'item' && r.status === 'owned' && (r.shares[leaver.id] ?? 0) > 1e-9);
  const pendingFor = items.map((r) => pendingTransferFor(state, r.id));

  const step1Done = open.length === 0;
  const step2Done = items.length === 0;
  const handled = items.filter((_, i) => pendingFor[i]).length;

  // Expected amounts from changes still awaiting confirmation (not yet recorded as payments).
  const expected: Payout[] = pendingFor.flatMap((t) => (t ? t.payouts.filter((p) => p.fromId === leaver.id || p.toId === leaver.id) : []));
  const payList = [...toPay.map((o) => ({ key: o.id, who: o.toId, amount: o.amount, label: o.reason, pending: false })), ...expected.filter((p) => p.fromId === leaver.id).map((p, i) => ({ key: `e${i}`, who: p.toId, amount: p.amount, label: 'Awaiting confirmation', pending: true }))];
  const receiveList = [...toReceive.map((o) => ({ key: o.id, who: o.fromId, amount: o.amount, label: o.reason, pending: false })), ...expected.filter((p) => p.toId === leaver.id).map((p, i) => ({ key: `r${i}`, who: p.fromId, amount: p.amount, label: 'Awaiting confirmation', pending: true }))];
  const total = (xs: { amount: number }[]) => xs.reduce((a, b) => a + b.amount, 0);
  const isMe = leaver.id === me.id;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Move-out checklist</h1>
          <p className="muted">Review payments and shared items before {isMe ? 'you move' : `${leaver.name} moves`} out.</p>
        </div>
        <label className="field inline">
          <span>Who is moving out?</span>
          <select value={leaver.id} onChange={(e) => setParams({ member: e.target.value })}>
            {state.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.id === me.id ? ' (you)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ol className="steps">
        <li className={step1Done ? 'done' : 'current'}>Settle open payments</li>
        <li className={step2Done ? 'done' : step1Done ? 'current' : ''}>Decide on shared items</li>
        <li className={step1Done && step2Done ? 'done' : ''}>Review totals</li>
      </ol>

      <section className="card">
        <div className="section-head">
          <h2>1. Open payments</h2>
          {step1Done ? <span className="ok-text">All settled</span> : <span className="muted">{open.length} open</span>}
        </div>
        {open.length === 0 ? (
          <p className="muted">No open payments involving {leaver.name}.</p>
        ) : (
          <ul className="pay-list">
            {open.map((o) => (
              <li key={o.id}>
                <div className="pay-who">
                  <Avatar member={memberById(o.fromId)} size={24} />
                  <span>
                    <strong>
                      {memberById(o.fromId)?.name} → {memberById(o.toId)?.name}
                    </strong>
                    <small className="muted">{o.reason}</small>
                  </span>
                </div>
                <strong className="pay-amt">{fmt(o.amount)}</strong>
                <StatusChip status={o.status} />
                <PaymentActions o={o} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <h2>2. Shared items</h2>
          {step2Done ? <span className="ok-text">Nothing left</span> : <span className="muted">{handled} of {items.length} in progress</span>}
        </div>
        <p className="muted small">For each item, another roommate can buy {leaver.name}'s entire share, or the owners can sell the whole item and divide the money.</p>
        {items.length === 0 ? (
          <p className="muted">{leaver.name} does not own a share of any item.</p>
        ) : (
          <ul className="moveout-items">
            {items.map((r, i) => {
              const t = pendingFor[i];
              return (
                <li key={r.id}>
                  <div>
                    <Link to={`/records/${r.id}`}>
                      <strong>{r.title}</strong>
                    </Link>
                    <span className="muted small">
                      {leaver.name} owns {pct(r.shares[leaver.id])} · bought for {fmt(r.amount)}
                    </span>
                  </div>
                  {t ? (
                    <div className="moveout-status">
                      <span className="chip chip-tone-wait">
                        {t.type === 'buyout' ? `${memberById(t.buyerId)?.name} buying share` : `Selling for ${fmt(t.value)}`}
                      </span>
                      <small className="muted">
                        Waiting for {transferParticipants(t, r).filter((p) => !t.approvals[p]).map((p) => memberById(p)?.name).join(', ')}
                      </small>
                    </div>
                  ) : (
                    <div className="row-actions wrap">
                      <Link className="btn btn-small btn-secondary" to={`/records/${r.id}/transfer?type=buyout&seller=${leaver.id}&back=${back}`}>
                        Arrange buyout
                      </Link>
                      <Link className="btn btn-small btn-secondary" to={`/records/${r.id}/transfer?type=sale&back=${back}`}>
                        Sell item
                      </Link>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>3. Totals for {leaver.name}</h2>
        <p className="muted small">Use Payments to offset your balances with each roommate before settling the difference.</p>
        <div className="grid-2 tight">
          <div className="total-box">
            <h3>To pay</h3>
            <ul className="lines">
              {payList.length === 0 && <li className="muted">Nothing</li>}
              {payList.map((x) => (
                <li key={x.key} className={x.pending ? 'pending-line' : ''}>
                  <span>
                    to {memberById(x.who)?.name} · <small>{x.label}</small>
                  </span>
                  <strong>{fmt(x.amount)}</strong>
                </li>
              ))}
            </ul>
            <p className="total-line">
              Total <strong className="due">{fmt(total(payList))}</strong>
            </p>
          </div>
          <div className="total-box">
            <h3>To receive</h3>
            <ul className="lines">
              {receiveList.length === 0 && <li className="muted">Nothing</li>}
              {receiveList.map((x) => (
                <li key={x.key} className={x.pending ? 'pending-line' : ''}>
                  <span>
                    from {memberById(x.who)?.name} · <small>{x.label}</small>
                  </span>
                  <strong>{fmt(x.amount)}</strong>
                </li>
              ))}
            </ul>
            <p className="total-line">
              Total <strong className="ok">{fmt(total(receiveList))}</strong>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
