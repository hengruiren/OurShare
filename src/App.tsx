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
  const { state } = useStore();

  if (!state.currentUserId) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/join" element={<Join />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="add" element={<AddRecord />} />
        <Route path="records" element={<Records />} />
        <Route path="records/:id" element={<RecordDetail />} />
        <Route path="records/:id/transfer" element={<Transfer />} />
        <Route path="payments" element={<Payments />} />
        <Route path="move-out" element={<MoveOut />} />
        <Route path="household" element={<Household />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
