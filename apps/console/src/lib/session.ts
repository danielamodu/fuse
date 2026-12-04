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
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FuseSession;
    return parsed.mode === 'wallet' || parsed.mode === 'sandbox' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSession(mode: FuseSessionMode, account?: string): void {
  window.localStorage.setItem(
    KEY,
    JSON.stringify({ mode, account, startedAt: new Date().toISOString() } satisfies FuseSession),
  );
  document.cookie = 'fuse_logged_in=1; path=/; max-age=31536000; SameSite=Lax';
}

export function clearSession(): void {
  window.localStorage.removeItem(KEY);
  document.cookie = 'fuse_logged_in=; path=/; max-age=0; SameSite=Lax';
}
