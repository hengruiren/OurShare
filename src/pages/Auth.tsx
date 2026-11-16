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
      <p className="auth-note">Household records are saved to your account.</p>
    </div>
  );
}

export function Login() {
  const { dispatch, busy, demoEnabled } = useStore();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!email.trim()) return setError('Enter your email address.');
    if (!password) return setError('Enter your password.');
    const result = await dispatch({ type: 'login', email: email.trim(), password });
    if (result) navigate(result.state.pendingAccount ? '/join' : '/');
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
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
          Sign in
        </button>
      </form>
      <p className="center muted">
        New to OurShare? <Link to="/register">Create an account</Link>
      </p>
      {demoEnabled && <div className="demo-box">
        <p className="demo-title">Demo account · password: OurShareDemo2026!</p>
        <div className="demo-list">
          {[{ id: 'm1', name: 'Alex', email: 'alex@example.com', color: '#1f6f5c' }].map((m) => (
            <button
              key={m.id}
              className="demo-user"
              type="button"
              disabled={busy}
              onClick={async () => {
                const result = await dispatch({ type: 'login', email: m.email, password: 'OurShareDemo2026!' });
                if (result) navigate('/');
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
      </div>}
    </AuthShell>
  );
}

export function Register() {
  const { dispatch, busy } = useStore();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Enter your name.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errs.email = 'Enter a valid email address.';
    if (form.password.length < 8) errs.password = 'Use at least 8 characters.';
    if (form.confirm !== form.password) errs.confirm = 'Passwords do not match.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const result = await dispatch({ type: 'startRegistration', name: form.name.trim(), email: form.email.trim(), password: form.password });
    if (result) navigate('/join');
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
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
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
  const { state, dispatch, busy, demoEnabled } = useStore();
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

  async function join(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) return setError('Enter your invite code.');
    setError('');
    const result = await dispatch({ type: 'joinHousehold', code: code.trim() });
    if (result) navigate('/');
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!householdName.trim()) return;
    const result = await dispatch({ type: 'createHousehold', name: householdName.trim() });
    if (result) navigate('/household');
  }

  return (
    <AuthShell title={`Welcome, ${state.pendingAccount.name}`} subtitle="Step 2 of 2 · join your roommates or start a new household.">
      <form onSubmit={join} className="form option-card">
        <h2>Join with an invite code</h2>
        <label className="field">
          <span>Invite code</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. APT4B-7Q2" />
          {demoEnabled && <small className="hint">Demo code: APT4B-7Q2</small>}
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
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
        <small className="hint">Your new household will have its own records and invite code.</small>
        <button className="btn btn-secondary btn-block" type="submit" disabled={busy || !householdName.trim()}>
          Create household
        </button>
      </form>
      <button className="btn btn-ghost btn-block" disabled={busy} onClick={async () => { if (await dispatch({ type: 'logout' })) navigate('/login'); }}>Sign out</button>
    </AuthShell>
  );
}
