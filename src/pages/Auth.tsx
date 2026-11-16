import { useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import { Avatar } from '../components/ui';

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="brand auth-brand">
          <span className="brand-mark">O</span>
          <span>OurShare</span>
        </div>
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
        {children}
      </div>
      <p className="auth-note">Prototype for heuristic evaluation · data is stored only in this browser</p>
    </div>
  );
}

export function Login() {
  const { state, dispatch } = useStore();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const m = state.members.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!m) return setError('No account uses this email. Check the spelling or create an account.');
    if (!password) return setError('Enter your password.');
    dispatch({ type: 'login', userId: m.id });
    navigate('/');
  }

  return (
    <AuthShell title="Sign in" subtitle="Keep track of what you and your roommates paid for and own together.">
      <form onSubmit={submit} className="form" noValidate>
        <label className="field">
          <span>Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
        </label>
        <label className="field">
          <span>Password</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" type="submit">
          Sign in
        </button>
      </form>
      <p className="center muted">
        New to OurShare? <Link to="/register">Create an account</Link>
      </p>
      <div className="demo-box">
        <p className="demo-title">Demo account (any password)</p>
        <div className="demo-list">
          {state.members.filter((m) => m.email === 'alex@example.com').map((m) => (
            <button
              key={m.id}
              className="demo-user"
              type="button"
              onClick={() => {
                dispatch({ type: 'login', userId: m.id });
                navigate('/');
              }}
            >
              <Avatar member={m} size={26} />
              <span>
                <strong>{m.name}</strong>
                <small>{m.email}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </AuthShell>
  );
}

export function Register() {
  const { state, dispatch } = useStore();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Enter your name.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errs.email = 'Enter a valid email address.';
    else if (state.members.some((m) => m.email.toLowerCase() === form.email.trim().toLowerCase()))
      errs.email = 'An account with this email already exists.';
    if (form.password.length < 8) errs.password = 'Use at least 8 characters.';
    if (form.confirm !== form.password) errs.confirm = 'Passwords do not match.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    dispatch({ type: 'startRegistration', name: form.name.trim(), email: form.email.trim() });
    navigate('/join');
  }

  const set = (k: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <AuthShell title="Create an account" subtitle="Step 1 of 2 · then join or create a household.">
      <form onSubmit={submit} className="form" noValidate>
        <label className="field">
          <span>Name</span>
          <input value={form.name} onChange={set('name')} aria-invalid={!!errors.name} />
          {errors.name && <em className="field-error">{errors.name}</em>}
        </label>
        <label className="field">
          <span>Email</span>
          <input type="email" value={form.email} onChange={set('email')} aria-invalid={!!errors.email} />
          {errors.email && <em className="field-error">{errors.email}</em>}
        </label>
        <label className="field">
          <span>Password</span>
          <input type="password" value={form.password} onChange={set('password')} aria-invalid={!!errors.password} />
          {errors.password ? <em className="field-error">{errors.password}</em> : <small className="hint">At least 8 characters.</small>}
        </label>
        <label className="field">
          <span>Confirm password</span>
          <input type="password" value={form.confirm} onChange={set('confirm')} aria-invalid={!!errors.confirm} />
          {errors.confirm && <em className="field-error">{errors.confirm}</em>}
        </label>
        <button className="btn btn-primary btn-block" type="submit">
          Continue
        </button>
      </form>
      <p className="center muted">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </AuthShell>
  );
}

export function Join() {
  const { state, dispatch } = useStore();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [householdName, setHouseholdName] = useState('');
  const [error, setError] = useState('');

  if (!state.pendingAccount) {
    return (
      <AuthShell title="Join a household" subtitle="Create an account first.">
        <Link className="btn btn-primary btn-block" to="/register">
          Create an account
        </Link>
      </AuthShell>
    );
  }

  function join(e: FormEvent) {
    e.preventDefault();
    if (code.trim().toUpperCase() !== state.household.inviteCode) {
      setError('This invite code does not match any household. Ask your roommate to check the code on their Household page.');
      return;
    }
    dispatch({ type: 'joinHousehold' });
    navigate('/');
  }

  function create(e: FormEvent) {
    e.preventDefault();
    if (!householdName.trim()) return;
    dispatch({ type: 'createHousehold', name: householdName.trim() });
    navigate('/household');
  }

  return (
    <AuthShell title={`Welcome, ${state.pendingAccount.name}`} subtitle="Step 2 of 2 · join your roommates or start a new household.">
      <form onSubmit={join} className="form option-card">
        <h2>Join with an invite code</h2>
        <label className="field">
          <span>Invite code</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. APT4B-7Q2" />
          <small className="hint">Demo code: {state.household.inviteCode}</small>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" type="submit">
          Join household
        </button>
      </form>
      <div className="divider">or</div>
      <form onSubmit={create} className="form option-card">
        <h2>Create a new household</h2>
        <label className="field">
          <span>Household name</span>
          <input value={householdName} onChange={(e) => setHouseholdName(e.target.value)} placeholder="e.g. Green St Apartment" />
        </label>
        <small className="hint warn">Creating a new household replaces the demo data in this browser.</small>
        <button className="btn btn-secondary btn-block" type="submit" disabled={!householdName.trim()}>
          Create household
        </button>
      </form>
    </AuthShell>
  );
}
