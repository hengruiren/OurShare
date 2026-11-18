import { Link, useSearchParams } from 'react-router-dom';
import { useStore } from '../store';
import type { Obligation } from '../types';
import { fmt, fmtDate, isOpenPayment, netBalances, settlementCandidates } from '../logic';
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

export function SettlementSources({ o }: { o: Obligation }) {
  const { state } = useStore();
  if (o.source !== 'settlement') return null;
  const records = state.records.filter((r) => (o.recordIds ?? [o.recordId]).includes(r.id));
  return <small className="settlement-sources muted">Includes: {records.map((record, index) => (
    <span key={record.id}>{index > 0 && ', '}<Link to={`/records/${record.id}`}>{record.title}</Link></span>
  ))}</small>;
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
            {o.source === 'settlement' ? o.reason : <Link to={`/records/${o.recordId}`}>{o.reason}</Link>} · {fmtDate(o.createdAt)}
          </small>
          <SettlementSources o={o} />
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

function SettlementOverview() {
  const { state, me, dispatch, busy } = useStore();
  const toast = useToast();
  if (!me) return null;
  const balances = netBalances(state, me.id);
  const toTransfer = balances.reduce((sum, b) => sum + Math.max(0, b.net), 0);
  const toRequest = balances.reduce((sum, b) => sum + Math.max(0, -b.net), 0);
  const settle = async (balance: (typeof balances)[number], mode: 'transfer' | 'request') => {
    if (!await dispatch({ type: 'settleBalances', mode, memberId: balance.member.id, expectedIds: balance.payments.map((o) => o.id) })) return;
    toast(balance.net === 0
      ? `Equal balances with ${balance.member.name} offset. No payment needed.`
      : mode === 'transfer'
        ? `Net transfer to ${balance.member.name} marked as sent. Waiting for their confirmation.`
        : `Requested ${fmt(-balance.net)} from ${balance.member.name}. Original bills archived.`);
  };
  return (
    <section className="card settlement-overview" aria-labelledby="settlement-title">
      <div className="section-head">
        <div>
          <h2 id="settlement-title">My settlement overview</h2>
          <p className="muted small">Your unpaid balances, offset separately with each roommate.</p>
        </div>
      </div>
      {balances.length === 0 ? <p className="muted">Invite a roommate to start sharing costs.</p> : (
        <div className="settlement-table-wrap">
          <table className="settlement-table">
            <thead><tr><th>Roommate</th><th>To pay before offset</th><th>To receive before offset</th><th>After offset</th><th>Action</th></tr></thead>
            <tbody>{balances.map((b) => (
              <tr key={b.member.id}>
                <th scope="row"><span className="settlement-member"><Avatar member={b.member} />{b.member.name}</span></th>
                <td data-label="To pay before offset">{fmt(b.toPay)}</td>
                <td data-label="To receive before offset">{fmt(b.toReceive)}</td>
                <td data-label="After offset">
                  <strong>{b.net > 0 ? `Pay ${fmt(b.net)}` : b.net < 0 ? `Receive ${fmt(-b.net)}` : b.payments.length > 0 ? 'Equal · ready to offset' : 'No unpaid balance'}</strong>
                  {b.payments.length === 1 && b.payments[0].requestedBy && <small className="muted">Payment requested</small>}
                  {b.pending.length > 0 && <small className="muted">{fmt(b.pending.reduce((sum, o) => sum + o.amount, 0))} awaiting confirmation · excluded</small>}
                </td>
                <td className="settlement-action">
                  {b.payments.length > 0 ? b.net >= 0 ? (
                    <button className="btn btn-small btn-primary" aria-label={b.net === 0 ? `Offset balances with ${b.member.name}` : `Transfer all to ${b.member.name}`} disabled={busy} onClick={() => settle(b, 'transfer')}>
                      {b.net === 0 ? 'Offset balances' : 'Transfer all'}
                    </button>
                  ) : (
                    <button className="btn btn-small btn-secondary" aria-label={`Request from ${b.member.name}`} disabled={busy || settlementCandidates(state, me.id, 'request', b.member.id).length === 0} onClick={() => settle(b, 'request')}>Request</button>
                  ) : <span className="muted">—</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="settlement-footer">
        <div><strong>To transfer: {fmt(toTransfer)}</strong><span className="muted">To request: {fmt(toRequest)}</span></div>
      </div>
      <p className="note">Each button affects only you and the roommate on that row. Transfer all records money you have already sent outside OurShare; the recipient still confirms receipt. Request creates an in-app request for that roommate’s remaining balance. Original bills move to history. Equal balances settle immediately.</p>
    </section>
  );
}

export default function Payments() {
  const { state, me } = useStore();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') ?? 'mine';
  if (!me) return null;
  const sum = (xs: Obligation[]) => xs.reduce((a, b) => a + b.amount, 0);
  const open = state.obligations.filter(isOpenPayment);
  const owe = open.filter((o) => o.fromId === me.id);
  const owed = open.filter((o) => o.toId === me.id);
  const done = state.obligations.filter((o) => o.status === 'confirmed' && (o.fromId === me.id || o.toId === me.id));

  const archived = state.obligations.filter((o) => (o.status === 'merged' || o.status === 'offset') && (view === 'all' || o.fromId === me.id || o.toId === me.id));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Payments</h1>
          <p className="muted">Payments happen outside OurShare (cash, bank transfer, payment apps). Record them here.</p>
        </div>
      </div>

      <SettlementOverview />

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
          ['owe', 'To pay'],
          ['owed', 'To receive'],
          ['all', 'Whole household'],
        ].map(([k, label]) => (
          <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => setParams(k === 'mine' ? {} : { view: k })}>
            {label}
          </button>
        ))}
      </div>

      {(view === 'mine' || view === 'owe') && <Section title="To pay" total={sum(owe)} list={owe} empty="Nothing to pay right now." />}
      {(view === 'mine' || view === 'owed') && <Section title="To receive" total={sum(owed)} list={owed} empty="Nothing to receive right now." />}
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
      <details className="card details">
        <summary>Offset and merged records ({archived.length})</summary>
        {archived.length === 0 ? <p className="muted">No bills have been offset or merged yet.</p> : <ul className="pay-list">{archived.map((o) => <PayRow key={o.id} o={o} />)}</ul>}
      </details>
    </div>
  );
}
