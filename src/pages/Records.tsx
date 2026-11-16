import { Link, useSearchParams } from 'react-router-dom';
import { useStore } from '../store';
import type { PurchaseRecord } from '../types';
import { fmt, fmtDate, groupRecordsBySettlement, paymentSummary, pendingTransferFor } from '../logic';
import { Empty, ShareBar, Tone } from '../components/ui';

function RecordList({ records, kind }: { records: PurchaseRecord[]; kind: 'items' | 'expenses' }) {
  const { state, memberById } = useStore();
  if (kind === 'expenses') return (
    <div className="card table-card">
      <ul className="expense-list">
        {records.map((record) => {
          const pay = paymentSummary(state, record.id);
          return (
            <li key={record.id}>
              <Link to={`/records/${record.id}`}>
                <div>
                  <strong>{record.title}</strong>
                  <span className="muted small">{record.category} · paid by {memberById(record.payerId)?.name} · {fmtDate(record.date)}</span>
                </div>
                <div className="expense-right">
                  <strong>{fmt(record.amount)}</strong>
                  <Tone tone={pay.tone}>{pay.label}</Tone>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <div className="item-grid">
      {records.map((record) => {
        const pay = paymentSummary(state, record.id);
        const pending = pendingTransferFor(state, record.id);
        return (
          <Link key={record.id} to={`/records/${record.id}`} className={`item-card${record.status !== 'owned' ? ' sold' : ''}`}>
            <div className="item-top">
              <div>
                <h3>{record.title}</h3>
                <p className="muted small">{record.category} · paid by {memberById(record.payerId)?.name} · {fmtDate(record.date)}</p>
              </div>
              <span className="price">{fmt(record.amount)}</span>
            </div>
            {record.status === 'cancelled' ? (
              <p className="muted small">Cancelled — ownership and unpaid payments removed.</p>
            ) : record.status === 'sold' ? (
              <p className="muted small">Sold — no longer owned by the household.</p>
            ) : (
              <ShareBar shares={record.shares} members={state.members} />
            )}
            <div className="item-tags">
              {record.status === 'cancelled' ? <Tone tone="neutral">Cancelled</Tone> : <Tone tone={pay.tone}>{pay.label}</Tone>}
              {pending && pay.label !== 'Change awaiting confirmation' && <Tone tone="wait">Change awaiting confirmation</Tone>}
              {record.status === 'sold' && <Tone tone="neutral">Sold</Tone>}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export default function Records() {
  const { state } = useStore();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'expenses' ? 'expenses' : 'items';
  const items = state.records.filter((record) => record.kind === 'item');
  const expenses = state.records.filter((record) => record.kind === 'expense');
  const records = tab === 'items' ? items : expenses;
  const groups = groupRecordsBySettlement(state, records);
  const noun = tab === 'items' ? 'shared items' : 'expenses';

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Items & expenses</h1>
          <p className="muted">Shared items keep ownership shares. Expenses only keep payment records.</p>
        </div>
        <Link to="/add" className="btn btn-primary hide-mobile">+ Add purchase</Link>
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'items'} className={tab === 'items' ? 'on' : ''} onClick={() => setParams({})}>
          Shared items <span className="count">{items.length}</span>
        </button>
        <button role="tab" aria-selected={tab === 'expenses'} className={tab === 'expenses' ? 'on' : ''} onClick={() => setParams({ tab: 'expenses' })}>
          Expenses <span className="count">{expenses.length}</span>
        </button>
      </div>

      {records.length === 0 ? (
        <Empty title={tab === 'items' ? 'No shared items yet' : 'No expenses yet'}>
          <Link to="/add" className="btn btn-primary">{tab === 'items' ? 'Add your first item' : 'Add an expense'}</Link>
        </Empty>
      ) : (
        <>
          <section className="record-group" aria-label={`Unsettled ${noun}`}>
            <h2 className="record-group-title">Unsettled <span className="count">{groups.unsettled.length}</span></h2>
            {groups.unsettled.length > 0 ? <RecordList records={groups.unsettled} kind={tab} /> : <p className="muted">No unsettled {noun}.</p>}
          </section>
          <section className="record-group" aria-label={`Settled ${noun}`}>
            <h2 className="record-group-title">Settled <span className="count">{groups.settled.length}</span></h2>
            {groups.settled.length > 0 ? <RecordList records={groups.settled} kind={tab} /> : <p className="muted">No settled {noun} yet.</p>}
          </section>
          {groups.cancelled.length > 0 && (
            <section className="record-group" aria-label={`Cancelled ${noun}`}>
              <h2 className="record-group-title">Cancelled <span className="count">{groups.cancelled.length}</span></h2>
              <RecordList records={groups.cancelled} kind={tab} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
