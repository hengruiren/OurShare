import { Navigate, Route, Routes } from 'react-router-dom';
import { useStore } from './store';
import Layout from './components/Layout';
import { Join, Login, Register } from './pages/Auth';
import Dashboard from './pages/Dashboard';
import AddRecord from './pages/AddRecord';
import Records from './pages/Records';
import RecordDetail from './pages/RecordDetail';
import Transfer from './pages/Transfer';
import Payments from './pages/Payments';
import MoveOut from './pages/MoveOut';
import Household from './pages/Household';

export default function App() {
  const { state, loading, error, retry, busy } = useStore();
  if (loading) return <div className="auth"><div className="auth-card"><h1>Loading OurShare…</h1><p className="muted">Connecting to your household.</p></div></div>;
  const destination = state.pendingAccount ? '/join' : state.currentUserId ? '/' : '/login';

  return (
    <>
      {error && <div className="server-error" role="alert">{error} {state.currentUserId && <button className="btn btn-small btn-secondary" disabled={busy} onClick={() => void retry()}>Retry</button>}</div>}
      <Routes>
        <Route path="login" element={state.currentUserId || state.pendingAccount ? <Navigate to={destination} replace /> : <Login />} />
        <Route path="register" element={state.currentUserId || state.pendingAccount ? <Navigate to={destination} replace /> : <Register />} />
        <Route path="join" element={state.pendingAccount ? <Join /> : <Navigate to={state.currentUserId ? '/household' : '/register'} replace />} />
        <Route element={state.currentUserId ? <Layout /> : <Navigate to={destination} replace />}>
          <Route index element={<Dashboard />} />
          <Route path="add" element={<AddRecord />} />
          <Route path="records" element={<Records />} />
          <Route path="records/:id" element={<RecordDetail />} />
          <Route path="records/:id/transfer" element={<Transfer />} />
          <Route path="payments" element={<Payments />} />
          <Route path="move-out" element={<MoveOut />} />
          <Route path="household" element={<Household />} />
        </Route>
        <Route path="*" element={<Navigate to={destination} replace />} />
      </Routes>
    </>
  );
}
