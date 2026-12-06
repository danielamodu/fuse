import type { Metadata } from 'next';
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import './globals.css';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-display',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Fuse — On-Chain Cryptographic Circuit Breaker for AI Agents',
  description:
    'Hardware-grade spend policies, CIS-8004/CIS-8 counterparty firewalling, transparent MCP wrapping, and a 1-click on-chain Kill Switch on Concordium.',
  icons: {
    icon: '/logo.png',
    apple: '/logo.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <link rel="preload" as="image" href="/art/hero-parthenon.webp" fetchPriority="high" />
        <link rel="preload" as="image" href="/art/console-arch.webp" />
      </head>
      <body className="min-h-screen bg-[#F3F1EC] font-sans text-[#1F1E1C] antialiased selection:bg-[#3A4FD1]/15 selection:text-[#1F1E1C]">
        {children}
      </body>
    </html>
  );
}
