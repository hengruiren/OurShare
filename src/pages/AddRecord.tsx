import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import type { ID, PurchaseRecord, RecordKind, SplitMode } from '../types';
import { equalSplit, fmt, obligationsForPurchase, parseMoney, percentSplit, sharesFromSplits, today, uid } from '../logic';
import { Avatar, ShareBar, useToast } from '../components/ui';

const CATEGORIES: Record<RecordKind, string[]> = {
  item: ['Furniture', 'Appliance', 'Electronics', 'Kitchenware', 'Other'],
  expense: ['Utilities', 'Groceries', 'Cleaning', 'Rent', 'Other'],
};

export default function AddRecord() {
  const { state, dispatch, me, memberById } = useStore();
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
  const [touched, setTouched] = useState(false);

  const total = parseMoney(amountStr);
  const totalValid = Number.isFinite(total) && total > 0;
  const people = members.filter((m) => selected.includes(m.id));

  const result = useMemo(() => {
    const errors: string[] = [];
    let splits: Record<ID, number> = {};
    if (people.length === 0) errors.push('Choose at least one person who shares the cost.');
    if (!totalValid) return { splits, errors, remaining: null as number | null };
    if (mode === 'equal') {
      splits = equalSplit(total, people.map((p) => p.id));
      return { splits, errors, remaining: 0 };
    }
    if (mode === 'amount') {
      let sum = 0;
      let bad = false;
      for (const p of people) {
        const v = parseMoney(amountInputs[p.id] ?? '');
        if (!Number.isFinite(v)) bad = true;
        else {
          splits[p.id] = v;
          sum += v;
        }
      }
      if (bad) errors.push('Enter an amount for every person (use 0 if needed).');
      const remaining = total - sum;
      if (!bad && remaining !== 0)
        errors.push(remaining > 0 ? `${fmt(remaining)} still needs to be assigned.` : `Assigned amounts are ${fmt(-remaining)} over the total.`);
      return { splits, errors, remaining };
    }
    let sumPct = 0;
    let bad = false;
    const percents: Record<ID, number> = {};
    for (const p of people) {
      const raw = (percentInputs[p.id] ?? '').trim();
      const v = Number(raw);
      if (raw === '' || !Number.isFinite(v) || v < 0) bad = true;
      else {
        percents[p.id] = v;
        sumPct += v;
      }
    }
    if (bad) errors.push('Enter a percentage for every person (use 0 if needed).');
    const diff = Math.round((100 - sumPct) * 100) / 100;
    if (!bad && diff !== 0) errors.push(`Percentages add up to ${Math.round(sumPct * 100) / 100}%. They must add up to 100%.`);
    if (!bad && diff === 0) splits = percentSplit(total, percents);
    return { splits, errors, remaining: diff };
  }, [people, totalValid, total, mode, amountInputs, percentInputs]);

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

  function toggle(id: ID) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!preview) return;
    dispatch({ type: 'addRecord', record: preview });
    toast(`${preview.title} added`);
    navigate(`/records/${preview.id}`);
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
                  </span>
                  <div className="money-input small">
                    {mode === 'amount' && <span>$</span>}
                    <input
                      inputMode="decimal"
                      value={(mode === 'amount' ? amountInputs : percentInputs)[p.id] ?? ''}
                      onChange={(e) =>
                        mode === 'amount'
                          ? setAmountInputs({ ...amountInputs, [p.id]: e.target.value })
                          : setPercentInputs({ ...percentInputs, [p.id]: e.target.value })
                      }
                      aria-label={`${p.name} ${mode === 'amount' ? 'amount' : 'percentage'}`}
                    />
                    {mode === 'percent' && <span>%</span>}
                  </div>
                </label>
              ))}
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
          <button className="btn btn-primary btn-block" type="submit" onClick={() => setTouched(true)}>
            {kind === 'item' ? 'Save shared item' : 'Save expense'}
          </button>
        </aside>
      </form>
    </div>
  );
}
