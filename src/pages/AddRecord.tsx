import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import type { ID, PurchaseRecord, RecordKind, SplitMode } from '../types';
import { completeSplitInputs, equalSplit, fmt, obligationsForPurchase, parseMoney, parseSplitInput, percentSplit, sharesFromSplits, today, uid } from '../logic';
import { Avatar, ShareBar, useToast } from '../components/ui';

const CATEGORIES: Record<RecordKind, string[]> = {
  item: ['Furniture', 'Appliance', 'Electronics', 'Kitchenware', 'Other'],
  expense: ['Utilities', 'Groceries', 'Cleaning', 'Rent', 'Other'],
};

export default function AddRecord() {
  const { state, dispatch, me, memberById, busy } = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const members = state.members;

  const [kind, setKind] = useState<RecordKind>('item');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES.item[0]);
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(today());
  const [payerId, setPayerId] = useState<ID>(me?.id ?? members[0].id);
  const [selected, setSelected] = useState<ID[]>(members.map((m) => m.id));
  const [mode, setMode] = useState<SplitMode>('equal');
  const [amountInputs, setAmountInputs] = useState<Record<ID, string>>({});
  const [percentInputs, setPercentInputs] = useState<Record<ID, string>>({});
  const [automaticId, setAutomaticId] = useState<ID | null>(null);
  const [touched, setTouched] = useState(false);

  const total = parseMoney(amountStr);
  const totalValid = Number.isFinite(total) && total > 0;
  const people = members.filter((m) => selected.includes(m.id));
  const balanced = completeSplitInputs(people.map((p) => p.id), mode === 'percent' ? percentInputs : amountInputs, automaticId, mode === 'percent' ? 'percent' : 'amount', total);

  const result = useMemo(() => {
    const errors: string[] = [];
    let splits: Record<ID, number> = {};
    if (people.length === 0) errors.push('Choose at least one person who shares the cost.');
    if (!totalValid) return { splits, errors, remaining: null as number | null };
    if (mode === 'equal') {
      splits = equalSplit(total, people.map((p) => p.id));
      return { splits, errors, remaining: 0 };
    }
    if (balanced.remaining === null) {
      errors.push(mode === 'amount' ? 'Enter an amount for the other people (use 0 if needed).' : 'Enter percentages with up to two decimal places for the other people (use 0 if needed).');
      return { splits, errors, remaining: null };
    }
    if (balanced.remaining < 0) {
      errors.push(mode === 'amount' ? `Assigned amounts are ${fmt(-balanced.remaining)} over the total.` : `Percentages are ${-balanced.remaining / 100}% over 100%.`);
      return { splits, errors, remaining: mode === 'amount' ? balanced.remaining : balanced.remaining / 100 };
    }
    const values = Object.fromEntries(people.map((p) => [p.id, parseSplitInput(balanced.values[p.id], mode)]));
    splits = mode === 'amount' ? values : percentSplit(total, Object.fromEntries(Object.entries(values).map(([id, value]) => [id, value / 100])));
    return { splits, errors, remaining: 0 };
  }, [people, totalValid, total, mode, balanced]);

  const allErrors = [
    ...(title.trim() ? [] : ['Enter a name for the purchase.']),
    ...(totalValid ? [] : ['Enter a total amount greater than $0.']),
    ...result.errors,
  ];
  const canSave = allErrors.length === 0;

  const preview: PurchaseRecord | null =
    canSave
      ? {
          id: uid(),
          kind,
          title: title.trim(),
          category,
          amount: total,
          payerId,
          date,
          splitMode: mode,
          splits: result.splits,
          shares: kind === 'item' ? sharesFromSplits(result.splits, total) : {},
          status: 'owned',
          history: [{ date, text: `Added by ${memberById(payerId)?.name}, who paid ${fmt(total)}` }],
        }
      : null;

  function changeMode(next: SplitMode) {
    setAutomaticId(people.at(-1)?.id ?? null);
    if (totalValid && people.length) {
      const eq = equalSplit(total, people.map((p) => p.id));
      if (next === 'amount') setAmountInputs(Object.fromEntries(people.map((p) => [p.id, (eq[p.id] / 100).toFixed(2)])));
      if (next === 'percent') {
        const base = Math.floor((10000 / people.length)) / 100;
        const vals = people.map((_, i) => (i === 0 ? Math.round((100 - base * (people.length - 1)) * 100) / 100 : base));
        setPercentInputs(Object.fromEntries(people.map((p, i) => [p.id, String(vals[i])])));
      }
    }
    setMode(next);
  }

  function changeSplit(id: ID, value: string) {
    if (id === balanced.automaticId && people.length > 1) setAutomaticId(people.filter((p) => p.id !== id).at(-1)!.id);
    const next = { ...balanced.values, [id]: value };
    if (mode === 'amount') setAmountInputs(next);
    else setPercentInputs(next);
  }

  function toggle(id: ID) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!preview) return;
    const result = await dispatch({ type: 'addRecord', record: preview });
    if (!result) return;
    toast(`${preview.title} added`);
    navigate(`/records/${result.recordId}`);
  }

  const payouts = preview ? obligationsForPurchase(preview) : [];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Add a purchase or expense</h1>
          <p className="muted">Record who paid and how the cost is shared.</p>
        </div>
      </div>

      <form className="add-layout" onSubmit={submit} noValidate>
        <div className="card form">
          <fieldset className="field">
            <legend>What are you adding?</legend>
            <div className="choice-cards">
              <button
                type="button"
                className={`choice${kind === 'item' ? ' selected' : ''}`}
                aria-pressed={kind === 'item'}
                onClick={() => {
                  setKind('item');
                  setCategory(CATEGORIES.item[0]);
                }}
              >
                <strong>Shared item</strong>
                <span>Furniture, appliances. Keeps a record of who owns what share.</span>
              </button>
              <button
                type="button"
                className={`choice${kind === 'expense' ? ' selected' : ''}`}
                aria-pressed={kind === 'expense'}
                onClick={() => {
                  setKind('expense');
                  setCategory(CATEGORIES.expense[0]);
                }}
              >
                <strong>Daily expense</strong>
                <span>Bills, groceries, supplies. Only payments are recorded.</span>
              </button>
            </div>
          </fieldset>

          <div className="field-row">
            <label className="field grow">
              <span>Name</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'item' ? 'e.g. Desk lamp' : 'e.g. Electricity – November'} />
            </label>
            <label className="field">
              <span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES[kind].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="field-row">
            <label className="field grow">
              <span>Total amount</span>
              <div className="money-input">
                <span>$</span>
                <input inputMode="decimal" value={amountStr} onChange={(e) => setAmountStr(e.target.value)} placeholder="0.00" />
              </div>
            </label>
            <label className="field">
              <span>Date</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>

          <label className="field">
            <span>Paid by</span>
            <select value={payerId} onChange={(e) => setPayerId(e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.id === me?.id ? ' (you)' : ''}
                </option>
              ))}
            </select>
          </label>

          <fieldset className="field">
            <legend>Shared by</legend>
            <div className="toggle-chips">
              {members.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  className={`toggle-chip${selected.includes(m.id) ? ' on' : ''}`}
                  aria-pressed={selected.includes(m.id)}
                  onClick={() => toggle(m.id)}
                >
                  <Avatar member={m} size={22} /> {m.name}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="field">
            <legend>How is it split?</legend>
            <div className="segmented" role="radiogroup">
              {(['equal', 'amount', 'percent'] as SplitMode[]).map((m) => (
                <button type="button" key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => changeMode(m)}>
                  {m === 'equal' ? 'Equally' : m === 'amount' ? 'By amount' : 'By percentage'}
                </button>
              ))}
            </div>
          </fieldset>

          {mode !== 'equal' && (
            <div className="split-inputs">
              {people.map((p) => (
                <label key={p.id} className="split-row">
                  <span className="split-name">
                    <Avatar member={p} size={22} /> {p.name}
                    {p.id === balanced.automaticId && <small className="hint">Auto</small>}
                  </span>
                  <div className="money-input small">
                    {mode === 'amount' && <span>$</span>}
                    <input
                      inputMode="decimal"
                      value={balanced.values[p.id] ?? ''}
                      readOnly={people.length === 1}
                      onChange={(e) => changeSplit(p.id, e.target.value)}
                      aria-label={`${p.name} ${mode === 'amount' ? 'amount' : 'percentage'}`}
                    />
                    {mode === 'percent' && <span>%</span>}
                  </div>
                </label>
              ))}
              {people.length > 0 && <p className="hint">The remaining share is calculated automatically.</p>}
              {totalValid && result.remaining !== null && (
                <p className={`remaining ${result.remaining === 0 ? 'ok' : 'bad'}`}>
                  {mode === 'amount'
                    ? result.remaining === 0
                      ? `All ${fmt(total)} assigned`
                      : result.remaining > 0
                        ? `${fmt(result.remaining)} left to assign`
                        : `${fmt(-result.remaining)} over the total`
                    : result.remaining === 0
                      ? 'Adds up to 100%'
                      : `${Math.round((100 - result.remaining) * 100) / 100}% assigned · must total 100%`}
                </p>
              )}
            </div>
          )}

          {touched && allErrors.length > 0 && (
            <ul className="error-list" role="alert">
              {allErrors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>

        <aside className="card preview">
          <h2>Review before saving</h2>
          {!preview ? (
            <p className="muted">Fill in the name, total, and split to see who pays whom.</p>
          ) : (
            <>
              <dl className="kv">
                <dt>{preview.title}</dt>
                <dd>{fmt(preview.amount)}</dd>
                <dt>Paid by</dt>
                <dd>{memberById(payerId)?.name}</dd>
              </dl>
              <h3>Each person's part of the cost</h3>
              <ul className="lines">
                {people.map((p) => (
                  <li key={p.id}>
                    <span>
                      <Avatar member={p} size={20} /> {p.name}
                    </span>
                    <strong>{fmt(result.splits[p.id] ?? 0)}</strong>
                  </li>
                ))}
              </ul>
              <h3>Repayments this creates</h3>
              {payouts.length === 0 ? (
                <p className="muted">None. The payer covers their own share.</p>
              ) : (
                <ul className="lines">
                  {payouts.map((p) => (
                    <li key={p.fromId}>
                      <span>
                        {memberById(p.fromId)?.name} → {memberById(p.toId)?.name}
                      </span>
                      <strong>{fmt(p.amount)}</strong>
                    </li>
                  ))}
                </ul>
              )}
              {kind === 'item' && (
                <>
                  <h3>Ownership after saving</h3>
                  <ShareBar shares={preview.shares} members={members} />
                  <p className="hint">Ownership follows each person's share of the cost and stays after repayments.</p>
                </>
              )}
            </>
          )}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy} onClick={() => setTouched(true)}>
            {kind === 'item' ? 'Save shared item' : 'Save expense'}
          </button>
        </aside>
      </form>
    </div>
  );
}
