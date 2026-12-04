export type FuseSessionMode = 'wallet' | 'sandbox';

export interface FuseSession {
  mode: FuseSessionMode;
  account?: string;
  startedAt: string;
}

const KEY = 'fuse.session';

export function readSession(): FuseSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FuseSession;
    return parsed.mode === 'wallet' || parsed.mode === 'sandbox' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSession(mode: FuseSessionMode, account?: string): void {
  window.sessionStorage.setItem(
    KEY,
    JSON.stringify({ mode, account, startedAt: new Date().toISOString() } satisfies FuseSession),
  );
}

export function clearSession(): void {
  window.sessionStorage.removeItem(KEY);
}
