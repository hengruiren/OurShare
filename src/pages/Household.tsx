import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import { Avatar, useToast } from '../components/ui';

export default function Household() {
  const { state, dispatch, me, busy } = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirmReset, setConfirmReset] = useState(false);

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
          <p className="muted">Household members and invite code</p>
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
