import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../store';
import type { ID, Transfer as TransferT, TransferType } from '../types';
import { buyoutPayouts, fmt, owners, parseMoney, pct, pendingTransferFor, salePayouts, sharesAfterBuyout, today, transferParticipants, uid } from '../logic';
import { Avatar, Empty, ShareBar, useToast } from '../components/ui';

export default function Transfer() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { state, dispatch, me, memberById, busy } = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const rec = state.records.find((r) => r.id === id);

  const ownerIds = rec ? owners(rec) : [];
  const initialSeller = params.get('seller') && ownerIds.includes(params.get('seller')!) ? params.get('seller')! : ownerIds.find((o) => o !== me?.id) ?? ownerIds[0];
  const [type, setType] = useState<TransferType>(params.get('type') === 'sale' ? 'sale' : 'buyout');
  const [sellerId, setSellerId] = useState<ID>(initialSeller ?? '');
  const [buyerId, setBuyerId] = useState<ID>(() => {
    const others = state.members.filter((m) => m.id !== initialSeller);
    return others.find((m) => m.id === me?.id)?.id ?? others[0]?.id ?? '';
  });
  const [valueStr, setValueStr] = useState('');
  const [receiverId, setReceiverId] = useState<ID>(ownerIds.includes(me?.id ?? '') ? me!.id : ownerIds[0] ?? '');
  const [touched, setTouched] = useState(false);
  const back = params.get('back');

  if (!rec || !me) return <Empty title="Item not found."><Link to="/records">Back</Link></Empty>;
  if (rec.status === 'sold') return <Empty title="This item has already been sold."><Link to={`/records/${rec.id}`}>Back to item</Link></Empty>;
  if (rec.status === 'cancelled') return <Empty title="This item has been cancelled."><Link to={`/records/${rec.id}`}>Back to item</Link></Empty>;
  if (pendingTransferFor(state, rec.id))
    return (
      <Empty title="A change to this item is already waiting for confirmation.">
        <Link className="btn btn-primary" to={`/records/${rec.id}`}>Review it</Link>
      </Empty>
    );

  const value = parseMoney(valueStr);
  const valueOk = Number.isFinite(value) && (type === 'buyout' ? value >= 0 : value > 0);
  const buyerOk = type === 'sale' || (buyerId && buyerId !== sellerId);
  const errors = [
    ...(valueOk ? [] : [type === 'buyout' ? 'Enter the agreed current value of the whole item.' : 'Enter the sale price.']),
    ...(buyerOk ? [] : ['Choose a buyer who is not the seller.']),
  ];
  const payouts = valueOk ? (type === 'buyout' ? buyoutPayouts(rec, sellerId, buyerId, value) : salePayouts(rec, receiverId, value)) : [];
  const draft: TransferT = {
    id: uid(),
    itemId: rec.id,
    type,
    createdBy: me.id,
    createdAt: today(),
    value: valueOk ? value : 0,
    ...(type === 'buyout' ? { sellerId, buyerId } : { receiverId }),
    payouts,
    approvals: {},
    status: 'pending',
  };
  const participants = transferParticipants(draft, rec);
  if (participants.includes(me.id)) draft.approvals[me.id] = true;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (errors.length) return;
    if (!await dispatch({ type: 'proposeTransfer', transfer: draft })) return;
    const waiting = participants.filter((p) => !draft.approvals[p]);
    toast(waiting.length ? `Sent to ${waiting.map((w) => memberById(w)?.name).join(', ')} for confirmation` : 'Records updated');
    navigate(back ?? `/records/${draft.itemId}`);
  }

  const sellerShare = rec.shares[sellerId] ?? 0;

  return (
    <div className="page">
      <Link to={back ?? `/records/${rec.id}`} className="back">
        ← {back ? 'Move-out checklist' : rec.title}
      </Link>
      <div className="page-head">
        <div>
          <h1>Transfer or sell: {rec.title}</h1>
          <p className="muted">Bought for {fmt(rec.amount)}. Enter the value you agreed on together.</p>
        </div>
      </div>

      <div className="card">
        <h2>Current ownership</h2>
        <ShareBar shares={rec.shares} members={state.members} />
      </div>

      <form className="add-layout" onSubmit={submit} noValidate>
        <div className="card form">
          <fieldset className="field">
            <legend>What happens to the item?</legend>
            <div className="choice-cards">
              <button type="button" className={`choice${type === 'buyout' ? ' selected' : ''}`} aria-pressed={type === 'buyout'} onClick={() => setType('buyout')}>
                <strong>One roommate buys a share</strong>
                <span>The buyer pays the seller for their entire share. The item stays in the household.</span>
              </button>
              <button type="button" className={`choice${type === 'sale' ? ' selected' : ''}`} aria-pressed={type === 'sale'} onClick={() => setType('sale')}>
                <strong>Sell the whole item</strong>
                <span>The sale money is divided among all owners by their shares.</span>
              </button>
            </div>
          </fieldset>

          {type === 'buyout' ? (
            <>
              <label className="field">
                <span>Whose share is being sold?</span>
                <select
                  value={sellerId}
                  onChange={(e) => {
                    setSellerId(e.target.value);
                    if (buyerId === e.target.value) setBuyerId(state.members.find((m) => m.id !== e.target.value)?.id ?? '');
                  }}
                >
                  {ownerIds.map((oid) => (
                    <option key={oid} value={oid}>
                      {memberById(oid)?.name} ({pct(rec.shares[oid])})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Who buys it?</span>
                <select value={buyerId} onChange={(e) => setBuyerId(e.target.value)}>
                  {state.members
                    .filter((m) => m.id !== sellerId)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {m.id === me.id ? ' (you)' : ''}
                      </option>
                    ))}
                </select>
              </label>
              <label className="field">
                <span>Agreed current value of the whole item</span>
                <div className="money-input">
                  <span>$</span>
                  <input inputMode="decimal" value={valueStr} onChange={(e) => setValueStr(e.target.value)} placeholder="0.00" />
                </div>
                <small className="hint">The value of the entire item today, not just the share.</small>
              </label>
            </>
          ) : (
            <>
              <label className="field">
                <span>Sale price</span>
                <div className="money-input">
                  <span>$</span>
                  <input inputMode="decimal" value={valueStr} onChange={(e) => setValueStr(e.target.value)} placeholder="0.00" />
                </div>
              </label>
              <label className="field">
                <span>Who receives the money from the buyer?</span>
                <select value={receiverId} onChange={(e) => setReceiverId(e.target.value)}>
                  {ownerIds.map((oid) => (
                    <option key={oid} value={oid}>
                      {memberById(oid)?.name}
                    </option>
                  ))}
                </select>
                <small className="hint">This person then pays each other owner their part.</small>
              </label>
            </>
          )}

          {touched && errors.length > 0 && (
            <ul className="error-list" role="alert">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>

        <aside className="card preview">
          <h2>Review before sending</h2>
          {!valueOk ? (
            <p className="muted">Enter {type === 'buyout' ? 'the agreed value' : 'the sale price'} to see the calculation.</p>
          ) : (
            <>
              <h3>Calculation</h3>
              {type === 'buyout' ? (
                <p className="calc">
                  {fmt(value)} × {memberById(sellerId)?.name}'s share {pct(sellerShare)} = <strong>{fmt(payouts[0].amount)}</strong>
                </p>
              ) : (
                <ul className="lines">
                  {ownerIds.map((oid) => (
                    <li key={oid}>
                      <span>
                        {memberById(oid)?.name}: {fmt(value)} × {pct(rec.shares[oid])}
                      </span>
                      <strong>{fmt(Math.round(value * rec.shares[oid]))}</strong>
                    </li>
                  ))}
                </ul>
              )}
              <h3>Payments this creates</h3>
              {payouts.length === 0 ? (
                <p className="muted">None.</p>
              ) : (
                <ul className="lines">
                  {payouts.map((p, i) => (
                    <li key={i}>
                      <span>
                        {memberById(p.fromId)?.name} pays {memberById(p.toId)?.name}
                      </span>
                      <strong>{fmt(p.amount)}</strong>
                    </li>
                  ))}
                </ul>
              )}
              <h3>After confirmation</h3>
              {type === 'buyout' ? (
                <ShareBar shares={sharesAfterBuyout(rec, sellerId, buyerId)} members={state.members} />
              ) : (
                <p className="muted">The item is marked as sold and no longer owned by the household.</p>
              )}
            </>
          )}
          <h3>Who must confirm</h3>
          <ul className="approvals">
            {participants.map((pid) => (
              <li key={pid}>
                <Avatar member={memberById(pid)} size={22} /> {memberById(pid)?.name}
                <span className="muted">{pid === me.id ? 'You (confirmed by sending)' : 'Will be asked'}</span>
              </li>
            ))}
          </ul>
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            Send for confirmation
          </button>
        </aside>
      </form>
    </div>
  );
}
