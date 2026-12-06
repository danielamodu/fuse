'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { readSession } from '@/lib/session';

/** Returning users (saved session) go straight in; first-timers are sent to /login. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    if (readSession()) {
      setAllowed(true);
    } else {
      const pair = new URLSearchParams(window.location.search).get('pair');
      window.location.replace(pair ? `/login?pair=${encodeURIComponent(pair)}` : '/login');
    }
  }, []);

  if (!allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F1EC]">
        <Loader2 className="h-5 w-5 animate-spin text-[#3A4FD1]" aria-label="Loading" />
      </div>
    );
  }

  return <>{children}</>;
}
