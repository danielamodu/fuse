'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, FlaskConical, Loader2, Wallet } from 'lucide-react';
import { connectConcordiumWallet, shortenHash, signWithConcordiumWallet } from '@/lib/wallet';
import { readSession, writeSession } from '@/lib/session';
import { triggerHaptic } from '@/lib/ux';

const WALLET_INSTALL_URL = 'https://chromewebstore.google.com/search/concordium%20wallet';

export function LoginPage() {
  const router = useRouter();
  const [busy, setBusy] = useState<'wallet' | 'sandbox' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState<string | null>(null);
  const [homeHref, setHomeHref] = useState('/');

  useEffect(() => {
    if (window.location.hostname === 'app.fuse.rent') {
      setHomeHref('https://fuse.rent');
    } else if (window.location.hostname === 'app.fuse.rest') {
      setHomeHref('https://fuse.rest');
    }
    if (readSession()) router.replace('/console');
  }, [router]);

  async function handleWallet() {
    triggerHaptic('light');
    setError(null);
    setBusy('wallet');
    try {
      const { provider, accountAddress } = await connectConcordiumWallet();

      // Request cryptographic challenge & verify wallet signature so backend issues an HttpOnly fuse_session cookie
      const chRes = await fetch('/api/auth/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountAddress }),
      });
      if (chRes.ok) {
        const challenge = (await chRes.json()) as { nonce: string; message: string };
        const signature = await signWithConcordiumWallet(provider, accountAddress, challenge.message);
        const vrRes = await fetch('/api/auth/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nonce: challenge.nonce, accountAddress, signature }),
        });
        if (!vrRes.ok) {
          const errJson = (await vrRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error ?? 'Wallet signature verification failed');
        }
      }

      writeSession('wallet', accountAddress);
      setConnected(accountAddress);
      setTimeout(() => router.push('/console'), 650);
    } catch (err) {
      setBusy(null);
      const msg = err instanceof Error ? err.message : '';
      setError(
        msg.includes('No Concordium accounts')
          ? 'No account was shared. Open the wallet and allow access to an account.'
          : msg.includes('verification') || msg.includes('rejected') || msg.includes('denied')
            ? `Wallet sign-in cancelled or failed (${msg}). Try signing again or use Sandbox.`
            : "We couldn't find the Concordium Browser Wallet. Install it, or try the sandbox instead.",
      );
    }
  }

  function handleSandbox() {
    triggerHaptic('light');
    setBusy('sandbox');
    writeSession('sandbox');
    router.push('/console');
  }

  return (
    <div className="grid min-h-screen bg-[#F3F1EC] text-[#1F1E1C] lg:grid-cols-2">
      {/* Sign-in panel */}
      <div className="flex min-h-screen flex-col px-6 py-8 sm:px-12 lg:px-16">
        <Link
          href={homeHref}
          className="mono inline-flex w-fit items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-[#6B6F76] transition-colors hover:text-[#3A4FD1]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to home
        </Link>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
          <div className="animate-hero-rise flex items-center gap-2.5">
            <img src="/logo.png" alt="Fuse" className="h-8 w-8 object-cover" />
            <span className="font-display text-xl font-semibold tracking-[-0.03em]">Fuse</span>
          </div>

          <h1
            className="font-display animate-hero-rise mt-10 text-4xl leading-[1.08] font-medium tracking-[-0.035em] sm:text-5xl"
            style={{ animationDelay: '80ms' }}
          >
            Welcome to Fuse.
          </h1>
          <p
            className="animate-hero-rise mt-4 text-base leading-relaxed text-[#54524E]"
            style={{ animationDelay: '140ms' }}
          >
            Pick how you want to start. It takes about 10 seconds.
          </p>

          <div
            className="animate-hero-rise mt-10 space-y-4"
            style={{ animationDelay: '220ms' }}
          >
            {/* Wallet */}
            <button
              type="button"
              onClick={handleWallet}
              disabled={busy !== null}
              className="pressable group relative w-full border border-[#1F1E1C] bg-[#FFFFFF] p-5 text-left shadow-[3px_3px_0px_#3A4FD1] hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_#3A4FD1] disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:translate-y-0"
            >
              <span className="mono absolute top-0 right-0 bg-[#E4EBFE] px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-[#3A4FD1]">
                Recommended
              </span>
              <div className="flex items-start gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center bg-[#3A4FD1] text-white">
                  {connected ? (
                    <Check className="h-5 w-5" />
                  ) : busy === 'wallet' ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Wallet className="h-5 w-5" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-display block text-lg font-medium tracking-[-0.02em]">
                    {connected
                      ? `Connected ${shortenHash(connected)}`
                      : busy === 'wallet'
                        ? 'Check your wallet...'
                        : 'Continue with Concordium Wallet'}
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-[#6B6F76]">
                    Use your own account. You stay the only one who can stop your agent.
                  </span>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#1F1E1C] transition-transform duration-300 group-hover:translate-x-1" />
              </div>
            </button>

            {error && (
              <div
                role="alert"
                aria-live="polite"
                className="animate-panel-enter border border-[#C23B3B] bg-[#FFE4E1] p-4 text-sm leading-relaxed text-[#912727]"
              >
                {error}{' '}
                <a
                  href={WALLET_INSTALL_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline underline-offset-2"
                >
                  Get the wallet
                </a>
              </div>
            )}

            <div className="mono flex items-center gap-4 py-1 text-[10px] font-semibold uppercase tracking-widest text-[#6B6F76]">
              <span className="h-px flex-1 bg-[#DAD6CD]" />
              or
              <span className="h-px flex-1 bg-[#DAD6CD]" />
            </div>

            {/* Sandbox */}
            <button
              type="button"
              onClick={handleSandbox}
              disabled={busy !== null}
              className="pressable group w-full border border-[#DAD6CD] bg-[#FBF6ED] p-5 text-left hover:-translate-y-0.5 hover:border-[#1F1E1C] hover:bg-[#FFFFFF] disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:translate-y-0"
            >
              <div className="flex items-start gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center border border-[#1F1E1C] bg-[#FFE7C7] text-[#1F1E1C]">
                  {busy === 'sandbox' ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <FlaskConical className="h-5 w-5" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-display block text-lg font-medium tracking-[-0.02em]">
                    Try the sandbox
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-[#6B6F76]">
                    No wallet needed. Uses demo Testnet accounts so you can play safely.
                  </span>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#1F1E1C] transition-transform duration-300 group-hover:translate-x-1" />
              </div>
            </button>
          </div>

          <p
            className="animate-hero-rise mt-10 text-xs leading-relaxed text-[#6B6F76]"
            style={{ animationDelay: '300ms' }}
          >
            No email. No password. Fuse never sees your private keys.{' '}
            <Link href="/docs" className="font-semibold text-[#3A4FD1] hover:underline">
              How it works
            </Link>
          </p>
        </div>
      </div>

      {/* Artwork panel */}
      <div className="relative hidden overflow-hidden border-l border-[#1F1E1C] lg:block">
        <img
          src="/art/hero-temple-coast.webp"
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="sync"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#1F1E1C]/55 via-transparent to-transparent"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
