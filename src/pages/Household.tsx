import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import { Avatar, useToast } from '../components/ui';

export default function Household() {
  const { state, dispatch, me, busy } = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  async function invite(e: FormEvent) {
    e.preventDefault();
    const v = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(v)) return setError('Enter a valid email address.');
    if (state.members.some((m) => m.email.toLowerCase() === v.toLowerCase())) return setError('This person is already in the household.');
    setError('');
    if (!await dispatch({ type: 'invite', email: v })) return;
    setEmail('');
    toast(`Invitation recorded for ${v}`);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(state.household.inviteCode);
      toast('Invite code copied');
    } catch {
      toast(`Invite code: ${state.household.inviteCode}`);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{state.household.name}</h1>
          <p className="muted">Household members and invitations</p>
        </div>
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>Roommates</h2>
          <ul className="member-list">
            {state.members.map((m) => (
              <li key={m.id}>
                <Avatar member={m} size={34} />
                <span>
                  <strong>
                    {m.name}
                    {m.id === me?.id && <small className="muted"> (you)</small>}
                  </strong>
                  <small className="muted">{m.email}</small>
                </span>
              </li>
            ))}
          </ul>
          {state.household.invites.length > 0 && (
            <>
              <h3>Pending invitations</h3>
              <ul className="member-list">
                {state.household.invites.map((i) => (
                  <li key={i}>
                    <span className="avatar ghost">?</span>
                    <span>
                      <strong>{i}</strong>
                      <small className="muted">Invited · has not joined yet</small>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="card">
          <h2>Invite a roommate</h2>
          <p className="muted small">Share this code. New roommates enter it after creating an account.</p>
          <div className="code-box">
            <code>{state.household.inviteCode}</code>
            <button className="btn btn-small btn-secondary" onClick={copy}>
              Copy
            </button>
          </div>
          <form onSubmit={invite} className="form" noValidate>
            <label className="field">
              <span>Or record an invitation by email</span>
              <div className="inline-form">
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="roommate@example.com" />
                <button className="btn btn-primary" type="submit" disabled={busy}>
                  Invite
                </button>
              </div>
            </label>
            {error && <p className="error">{error}</p>}
            <small className="hint">Share the invite code with your roommate. This records the invitation without sending an email.</small>
          </form>
        </section>
      </div>

      <section className="card">
        <h2>Account</h2>
        <div className="row-actions wrap">
          <button
            className="btn btn-secondary"
            disabled={busy}
            onClick={async () => {
              if (await dispatch({ type: 'logout' })) navigate('/login');
            }}
          >
            Sign out
          </button>
          {state.household.isDemo && ['m1', 'm2', 'm3'].includes(me?.id ?? '') && (!confirmReset ? (
            <button className="btn btn-ghost" onClick={() => setConfirmReset(true)}>
              Reset demo data…
            </button>
          ) : (
            <span className="confirm-inline">
              Restore the original demo household? Changes to the shared demo records will be lost.
              <button className="btn btn-small btn-ghost" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button
                className="btn btn-small btn-danger"
                disabled={busy}
                onClick={async () => {
                  if (await dispatch({ type: 'reset' })) navigate('/login');
                }}
              >
                Reset
              </button>
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
