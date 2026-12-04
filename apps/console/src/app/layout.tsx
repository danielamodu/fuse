import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FUSE // On-Chain Circuit Breaker & CIS-8004 Firewall',
  description:
    'On-chain cryptographic circuit breaker, spend-policy proxy, CIS-8004/CIS-8 counterparty firewall, and EU AI Act Art. 12/14 forensics for autonomous AI agents on Concordium.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#080b10] text-slate-200 antialiased selection:bg-cyan-500/30 selection:text-cyan-100">
        {children}
      </body>
    </html>
  );
}
