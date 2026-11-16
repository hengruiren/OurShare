import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import { Avatar } from './ui';

const NAV = [
  { to: '/', label: 'Home', icon: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', end: true },
  { to: '/records', label: 'Items & expenses', short: 'Records', icon: 'M4 5h16M4 12h16M4 19h10' },
  { to: '/add', label: 'Add purchase', short: 'Add', icon: 'M12 5v14M5 12h14', primary: true },
  { to: '/payments', label: 'Payments', icon: 'M3 7h18v10H3zM3 11h18M7 15h3' },
  { to: '/move-out', label: 'Move-out', icon: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10' },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export default function Layout() {
  const { state, me } = useStore();
  const navigate = useNavigate();

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">O</span>
          <span>OurShare</span>
        </div>
        <nav className="side-nav" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `side-link${isActive ? ' active' : ''}`}>
              <Icon d={n.icon} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <NavLink to="/household" className={({ isActive }) => `side-link household-link${isActive ? ' active' : ''}`}>
          <Icon d="M17 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M10 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8M21 20v-2a4 4 0 0 0-3-3.87" />
          Household · {state.household.name}
        </NavLink>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <button className="topbar-household" onClick={() => navigate('/household')}>
            <span className="brand-mark small">O</span>
            <span className="topbar-name">{state.household.name}</span>
          </button>
          {/* Prototype-only roommate switcher, disabled: one account is signed in at a time.
          <label className="acting-as" title="Prototype only: switch roommate to test confirmations">
            <span className="acting-label">Acting as</span>
            <Avatar member={me} size={24} />
            <select
              value={state.currentUserId ?? ''}
              onChange={(e) => dispatch({ type: 'switchUser', userId: e.target.value })}
              aria-label="Acting as roommate (prototype)"
            >
              {state.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          */}
          <NavLink to="/household" className="signed-in" title="Signed-in account">
            <Avatar member={me} size={26} />
            <span>{me?.name}</span>
          </NavLink>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `bottom-link${n.primary ? ' primary' : ''}${isActive ? ' active' : ''}`}>
            <Icon d={n.icon} />
            <span>{n.short ?? n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
