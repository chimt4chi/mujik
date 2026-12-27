import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE } from './config';

export type AuthUser = { id: string; email: string | null; phone: string | null };
type Auth = { token: string; user: AuthUser };

const KEY = 'mujik.auth';
let auth: Auth | null = null;
let ready = false;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** Modules holding the current user's data in memory register here so a different user never sees it. */
const resetters = new Set<() => void>();
export const onUserChange = (fn: () => void) => { resetters.add(fn); };
/** Called before sign-out clears the token, so unsent changes still reach the server. */
const flushers = new Set<() => Promise<void>>();
export const onBeforeSignOut = (fn: () => Promise<void>) => { flushers.add(fn); };

export function loadAuth(): Promise<void> {
  loading ??= AsyncStorage.getItem(KEY)
    .then((v) => { if (v) { try { const p = JSON.parse(v); if (p?.token && p?.user?.id) auth = p; } catch {} } })
    .catch(() => {})
    .then(() => { ready = true; emit(); });
  return loading;
}

export const getAuth = () => auth;
export const authHeaders = (): Record<string, string> => (auth ? { Authorization: `Bearer ${auth.token}` } : {});

/** The signed-in user (null when signed out); `ready` turns true once the saved sign-in has been read. */
export function useAuth(): { auth: Auth | null; ready: boolean } {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    subs.add(f);
    void loadAuth();
    return () => { subs.delete(f); };
  }, []);
  return { auth, ready };
}

/** Email address or phone number shown for a user. */
export const userLabel = (u: AuthUser | null | undefined) => u?.email || u?.phone || '';

/** What the sign-in page says about the password, and whether somebody new can sign in; the owner decides that on the server. */
export function useSignInInfo(): { note: string; signups: boolean } {
  const [info, setInfo] = useState({ note: '', signups: true });
  useEffect(() => {
    let on = true;
    fetch(`${API_BASE}/api/auth/info`).then((r) => r.json()).then((d) => { if (on && typeof d?.note === 'string') setInfo({ note: d.note, signups: d.signups !== false }); }).catch(() => {});
    return () => { on = false; };
  }, []);
  return info;
}

/** Signs in (creating the account the first time). Throws an Error whose message is meant for the listener. */
export async function signIn(identifier: string, password: string): Promise<void> {
  let r: Response;
  try {
    r = await fetch(`${API_BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier, password }) });
  } catch { throw new Error('Couldn’t reach the server. Check your connection and try again.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error || 'Couldn’t sign in. Try again.');
  resetters.forEach((f) => f());
  auth = { token: d.token, user: d.user };
  await AsyncStorage.setItem(KEY, JSON.stringify(auth)).catch(() => {});
  emit();
}

export async function signOut(): Promise<void> {
  await Promise.all([...flushers].map((f) => f().catch(() => {})));
  const token = auth?.token;
  if (token) fetch(`${API_BASE}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  resetters.forEach((f) => f());
  auth = null;
  await AsyncStorage.removeItem(KEY).catch(() => {});
  emit();
}

/** fetch() to the API with the session attached; a rejected session signs the listener out. */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(`${API_BASE}${path}`, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...authHeaders() } });
  if (r.status === 401 && auth) { resetters.forEach((f) => f()); auth = null; AsyncStorage.removeItem(KEY).catch(() => {}); emit(); }
  return r;
}