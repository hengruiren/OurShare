import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useStore } from '../store';
import { paymentsForRecord, fmt, fmtDate, itemCancellationError, pct, pendingTransferFor, sharesAfterBuyout, transferParticipants } from '../logic';
import { Avatar, Empty, ShareBar, StatusChip, useToast } from '../components/ui';
import { PaymentActions, SettlementSources } from './Payments';

export default function RecordDetail() {
  const { id } = useParams();
  const { state, dispatch, me, memberById, busy } = useStore();
  const toast = useToast();
  const [cancelItemId, setCancelItemId] = useState<string | null>(null);
  const rec = state.records.find((r) => r.id === id);
  if (!rec || !me) return <Empty title="This record does not exist."><Link to="/records">Back to items & expenses</Link></Empty>;

  const obs = paymentsForRecord(state, rec.id);
  const pending = pendingTransferFor(state, rec.id);
  const participants = pending ? transferParticipants(pending, rec) : [];
  const isItem = rec.kind === 'item';
  const cancelError = itemCancellationError(state, rec.id);

  return (
    <div className="page">
      <Link to={isItem ? '/records' : '/records?tab=expenses'} className="back">
        ← {isItem ? 'Shared items' : 'Expenses'}
      </Link>
      <div className="page-head">
        <div>
          <h1>{rec.title}</h1>
          <p className="muted">
            {rec.category} · {isItem ? 'Shared item' : 'Expense'} · bought {fmtDate(rec.date)}
          </p>
        </div>
        <span className="price big">{fmt(rec.amount)}</span>
      </div>

      {pending && (
        <section className="card banner-card">
          <h2>Change awaiting confirmation</h2>
          <p>
            {memberById(pending.createdBy)?.name} proposed{' '}
            {pending.type === 'buyout'
              ? `that ${memberById(pending.buyerId)?.name} buys ${memberById(pending.sellerId)?.name}'s ${pct(rec.shares[pending.sellerId!] ?? 0)} share. Agreed item value: ${fmt(pending.value)}.`
              : `selling the whole item for ${fmt(pending.value)}. ${memberById(pending.receiverId)?.name} receives the money.`}
          </p>
          <ul className="lines">
            {pending.payouts.map((p, i) => (
              <li key={i}>
                <span>
                  {memberById(p.fromId)?.name} pays {memberById(p.toId)?.name}
                </span>
                <strong>{fmt(p.amount)}</strong>
              </li>
            ))}
          </ul>
          {pending.type === 'buyout' && (
            <>
              <h3>Ownership after the change</h3>
              <ShareBar shares={sharesAfterBuyout(rec, pending.sellerId!, pending.buyerId!)} members={state.members} />
            </>
          )}
          <h3>Confirmations</h3>
          <ul className="approvals">
            {participants.map((pid) => (
              <li key={pid}>
                <Avatar member={memberById(pid)} size={22} /> {memberById(pid)?.name}
                <span className={pending.approvals[pid] ? 'ok-text' : 'muted'}>{pending.approvals[pid] ? 'Confirmed' : 'Waiting'}</span>
              </li>
            ))}
          </ul>
          {participants.includes(me.id) && !pending.approvals[me.id] ? (
            <div className="row-actions">
              <button
                className="btn btn-ghost"
                disabled={busy}
                onClick={async () => {
                  if (!await dispatch({ type: 'declineTransfer', id: pending.id })) return;
                  toast('Change declined');
                }}
              >
                Decline
              </button>
              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={async () => {
                  const last = participants.filter((p) => !pending.approvals[p]).length === 1;
                  if (!await dispatch({ type: 'approveTransfer', id: pending.id })) return;
                  toast(last ? 'Everyone confirmed. Records updated.' : 'Your confirmation was recorded');
                }}
              >
                Confirm change
              </button>
            </div>
          ) : (
            <p className="hint">
              {participants.includes(me.id)
                ? 'You have confirmed. Records update when everyone involved confirms.'
                : 'Only the roommates involved need to confirm.'}
            </p>
          )}
        </section>
      )}

      <div className="grid-2">
        {isItem && (
          <section className="card">
            <h2>Ownership</h2>
            {rec.status === 'cancelled' ? (
              <p className="muted">This item was cancelled. Ownership and unpaid payments have been removed.</p>
            ) : rec.status === 'sold' ? (
              <p className="muted">This item was sold. Nobody in the household owns it now.</p>
            ) : (
              <>
                <ShareBar shares={rec.shares} members={state.members} />
                <table className="table">
                  <thead>
                    <tr>
                      <th>Owner</th>
                      <th>Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.members
                      .filter((m) => (rec.shares[m.id] ?? 0) > 1e-9)
                      .map((m) => (
                        <tr key={m.id}>
                          <td>
                            <Avatar member={m} size={20} /> {m.name}
                          </td>
                          <td>{pct(rec.shares[m.id])}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {!pending && (
                  <div className="row-actions wrap">
                    <Link className="btn btn-secondary" to={`/records/${rec.id}/transfer?type=buyout`}>
                      Buy out a share
                    </Link>
                    <Link className="btn btn-secondary" to={`/records/${rec.id}/transfer?type=sale`}>
                      Sell the item
                    </Link>
                  </div>
                )}
              </>
            )}
            {rec.status === 'owned' && rec.payerId === me.id && (
              <div className="cancel-item">
                {cancelItemId === rec.id && !cancelError ? (
                  <div role="group" aria-label="Confirm item cancellation">
                    <p>Cancel {rec.title}? Its ownership shares and unpaid payments will be removed. The purchase details and history will be kept.</p>
                    <div className="row-actions wrap">
                      <button className="btn btn-secondary" onClick={() => setCancelItemId(null)}>Keep item</button>
                      <button
                        className="btn btn-danger"
                        disabled={busy}
                        onClick={async () => {
                          if (!await dispatch({ type: 'cancelItem', id: rec.id })) return;
                          setCancelItemId(null);
                          toast(`${rec.title} cancelled`);
                        }}
                      >
                        Confirm cancellation
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button className="btn btn-ghost" disabled={busy || !!cancelError} aria-describedby={cancelError ? 'cancel-item-reason' : undefined} onClick={() => setCancelItemId(rec.id)}>Cancel item</button>
                    {cancelError && <p id="cancel-item-reason" className="hint">{cancelError}</p>}
                  </>
                )}
              </div>
            )}
          </section>
        )}

        <section className="card">
          <h2>Purchase details</h2>
          <dl className="kv">
            <dt>Total</dt>
            <dd>{fmt(rec.amount)}</dd>
            <dt>Paid by</dt>
            <dd>{memberById(rec.payerId)?.name}</dd>
            <dt>Split</dt>
            <dd>{rec.splitMode === 'equal' ? 'Equally' : rec.splitMode === 'amount' ? 'By amount' : 'By percentage'}</dd>
            {Object.entries(rec.splits).map(([mid, c]) => (
              <div key={mid} className="kv-row">
                <dt>{memberById(mid)?.name}'s part of the cost</dt>
                <dd>{fmt(c)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section className="card">
        <h2>Payments</h2>
        {obs.length === 0 ? (
          <p className="muted">No repayments needed for this record.</p>
        ) : (
          <ul className="pay-list">
            {obs.map((o) => (
              <li key={o.id}>
                <div className="pay-who">
                  <Avatar member={memberById(o.fromId)} size={24} />
                  <span>
                    <strong>
                      {memberById(o.fromId)?.name} → {memberById(o.toId)?.name}
                    </strong>
                    <small className="muted">{o.source !== 'purchase' ? o.reason : 'Share of the purchase'}</small>
                    <SettlementSources o={o} />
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
        <h2>History</h2>
        <ol className="timeline">
          {rec.history.map((h, i) => (
            <li key={i}>
              <time>{fmtDate(h.date)}</time>
              <span>{h.text}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
