import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AppState, ID, Member, PurchaseRecord, Transfer } from './types';
import { ApiError, request, type ApiResult } from './api';

const SESSION_KEY = 'ourshare-auth-v1';

function emptyState(): AppState {
  return { household: { name: '', inviteCode: '' }, members: [], currentUserId: null, pendingAccount: null, records: [], obligations: [], transfers: [], activity: [] };
}

function storedToken(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export type Action =
  | { type: 'login'; email: string; password: string }
  | { type: 'logout' }
  | { type: 'startRegistration'; name: string; email: string; password: string }
  | { type: 'joinHousehold'; code: string }
  | { type: 'createHousehold'; name: string }
  | { type: 'addRecord'; record: PurchaseRecord }
  | { type: 'cancelItem'; id: ID }
  | { type: 'settleBalances'; mode: 'transfer' | 'request'; memberId: ID; expectedIds: ID[] }
  | { type: 'markSent'; id: ID }
  | { type: 'confirmReceived'; id: ID }
  | { type: 'rejectPayment'; id: ID }
  | { type: 'proposeTransfer'; transfer: Transfer }
  | { type: 'approveTransfer'; id: ID }
  | { type: 'declineTransfer'; id: ID }
  | { type: 'reset' };

interface StoreValue {
  state: AppState;
  dispatch: (action: Action) => Promise<ApiResult | null>;
  me: Member | undefined;
  memberById: (id: ID | undefined) => Member | undefined;
  loading: boolean;
  busy: boolean;
  error: string;
  demoEnabled: boolean;
  retry: () => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(emptyState);
  const [token, setToken] = useState<string | null>(storedToken);
  const tokenRef = useRef(token);
  const needsSessionFork = useRef(!!token);
  const revision = useRef(-1);
  const [loading, setLoading] = useState(!!token);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const refreshing = useRef(false);
  const networkError = useRef(false);
  const [error, setError] = useState('');
  const [demoEnabled, setDemoEnabled] = useState(false);

  const credentials = useCallback((value: string | null) => {
    needsSessionFork.current = false;
    tokenRef.current = value;
    revision.current = -1;
    setToken(value);
    try {
      if (value) sessionStorage.setItem(SESSION_KEY, value);
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {
      return;
    }
  }, []);

  const accept = useCallback((result: ApiResult, expectedToken: string | null) => {
    if (tokenRef.current !== expectedToken || result.revision < revision.current) return;
    revision.current = result.revision;
    setState(result.state);
  }, []);

  const refresh = useCallback(async () => {
    const currentToken = tokenRef.current;
    if (!currentToken || refreshing.current || busyRef.current) return;
    refreshing.current = true;
    try {
      const fork = needsSessionFork.current;
      const result = await request<ApiResult>(fork ? '/auth/session' : '/session', { token: currentToken, method: fork ? 'POST' : 'GET' });
      if (tokenRef.current === currentToken) {
        if (fork && result.token) credentials(result.token);
        accept(result, result.token || currentToken);
        setLoading(false);
        if (networkError.current) setError('');
        networkError.current = false;
      }
    } catch (failure) {
      if (tokenRef.current !== currentToken) return;
      networkError.current = true;
      setError(failure instanceof Error ? failure.message : 'Could not load your household.');
      if (failure instanceof ApiError && failure.status === 401) {
        credentials(null);
        setState(emptyState());
      }
    } finally {
      refreshing.current = false;
      if (tokenRef.current === currentToken || !tokenRef.current) setLoading(false);
    }
  }, [accept, credentials]);

  useEffect(() => {
    void request<{ demoEnabled: boolean }>('/config').then((config) => setDemoEnabled(config.demoEnabled)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    void refresh();
    const interval = window.setInterval(() => void refresh(), 2000);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [token, refresh]);

  const dispatch = useCallback(async (action: Action): Promise<ApiResult | null> => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    setError('');
    networkError.current = false;
    const currentToken = tokenRef.current;
    try {
      let result: ApiResult;
      const send = (path: string, method: string, body?: unknown) => request<ApiResult>(path, { method, body, token: currentToken });
      switch (action.type) {
        case 'login':
          result = await send('/auth/login', 'POST', { email: action.email, password: action.password });
          credentials(result.token!);
          accept(result, result.token!);
          return result;
        case 'startRegistration':
          result = await send('/auth/register', 'POST', { name: action.name, email: action.email, password: action.password });
          credentials(result.token!);
          accept(result, result.token!);
          return result;
        case 'logout':
          await send('/auth/session', 'DELETE');
          credentials(null);
          setState(emptyState());
          return { state: emptyState(), revision: 0 };
        case 'joinHousehold': result = await send('/household-memberships', 'POST', { inviteCode: action.code }); break;
        case 'createHousehold': result = await send('/households', 'POST', { name: action.name }); break;
        case 'addRecord': result = await send('/records', 'POST', action.record); break;
        case 'cancelItem': result = await send(`/records/${encodeURIComponent(action.id)}`, 'PATCH', { status: 'cancelled' }); break;
        case 'settleBalances': result = await send('/settlements', 'POST', { mode: action.mode, memberId: action.memberId, expectedIds: action.expectedIds }); break;
        case 'markSent': result = await send(`/payments/${encodeURIComponent(action.id)}`, 'PATCH', { status: 'sent' }); break;
        case 'confirmReceived': result = await send(`/payments/${encodeURIComponent(action.id)}`, 'PATCH', { status: 'confirmed' }); break;
        case 'rejectPayment': result = await send(`/payments/${encodeURIComponent(action.id)}`, 'PATCH', { status: 'unpaid' }); break;
        case 'proposeTransfer': result = await send('/transfers', 'POST', action.transfer); break;
        case 'approveTransfer': result = await send(`/transfers/${encodeURIComponent(action.id)}/approval`, 'PUT', { approved: true }); break;
        case 'declineTransfer': result = await send(`/transfers/${encodeURIComponent(action.id)}/approval`, 'PUT', { approved: false }); break;
        case 'reset':
          result = await send('/demo/reset', 'POST');
          await send('/auth/session', 'DELETE');
          credentials(null);
          setState(emptyState());
          return result;
      }
      accept(result, currentToken);
      return result;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The action could not be completed.');
      if (failure instanceof ApiError && failure.status === 401 && action.type !== 'login') {
        credentials(null);
        setState(emptyState());
      }
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [accept, credentials]);

  const memberById = (id: ID | undefined) => state.members.find((m) => m.id === id);
  return <StoreContext.Provider value={{ state, dispatch, me: memberById(state.currentUserId ?? undefined), memberById, loading, busy, error, demoEnabled, retry: refresh }}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside StoreProvider');
  return value;
}
