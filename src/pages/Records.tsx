import { Link, useSearchParams } from 'react-router-dom';
import { useStore } from '../store';
import { fmt, fmtDate, paymentSummary, pendingTransferFor } from '../logic';
import { Empty, ShareBar, Tone } from '../components/ui';

export default function Records() {
  const { state, memberById } = useStore();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'expenses' ? 'expenses' : 'items';
  const items = state.records.filter((r) => r.kind === 'item');
  const expenses = state.records.filter((r) => r.kind === 'expense');

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Items & expenses</h1>
          <p className="muted">Shared items keep ownership shares. Expenses only keep payment records.</p>
        </div>
        <Link to="/add" className="btn btn-primary hide-mobile">
          + Add purchase
        </Link>
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'items'} className={tab === 'items' ? 'on' : ''} onClick={() => setParams({})}>
          Shared items <span className="count">{items.length}</span>
        </button>
        <button role="tab" aria-selected={tab === 'expenses'} className={tab === 'expenses' ? 'on' : ''} onClick={() => setParams({ tab: 'expenses' })}>
          Expenses <span className="count">{expenses.length}</span>
        </button>
      </div>

      {tab === 'items' ? (
        items.length === 0 ? (
          <Empty title="No shared items yet">
            <Link to="/add" className="btn btn-primary">Add your first item</Link>
          </Empty>
        ) : (
          <div className="item-grid">
            {items.map((r) => {
              const pay = paymentSummary(state, r.id);
              const pending = pendingTransferFor(state, r.id);
              return (
                <Link key={r.id} to={`/records/${r.id}`} className={`item-card${r.status === 'sold' ? ' sold' : ''}`}>
                  <div className="item-top">
                    <div>
                      <h3>{r.title}</h3>
                      <p className="muted small">
                        {r.category} · paid by {memberById(r.payerId)?.name} · {fmtDate(r.date)}
                      </p>
                    </div>
                    <span className="price">{fmt(r.amount)}</span>
                  </div>
                  {r.status === 'sold' ? (
                    <p className="muted small">Sold — no longer owned by the household.</p>
                  ) : (
                    <ShareBar shares={r.shares} members={state.members} />
                  )}
                  <div className="item-tags">
                    <Tone tone={pay.tone}>{pay.label}</Tone>
                    {pending && <Tone tone="wait">Change awaiting confirmation</Tone>}
                    {r.status === 'sold' && <Tone tone="neutral">Sold</Tone>}
                  </div>
                </Link>
              );
            })}
          </div>
        )
      ) : expenses.length === 0 ? (
        <Empty title="No expenses yet">
          <Link to="/add" className="btn btn-primary">Add an expense</Link>
        </Empty>
      ) : (
        <div className="card table-card">
          <ul className="expense-list">
            {expenses.map((r) => {
              const pay = paymentSummary(state, r.id);
              return (
                <li key={r.id}>
                  <Link to={`/records/${r.id}`}>
                    <div>
                      <strong>{r.title}</strong>
                      <span className="muted small">
                        {r.category} · paid by {memberById(r.payerId)?.name} · {fmtDate(r.date)}
                      </span>
                    </div>
                    <div className="expense-right">
                      <strong>{fmt(r.amount)}</strong>
                      <Tone tone={pay.tone}>{pay.label}</Tone>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
