import type { Metadata } from 'next';
import { DocsPage } from '@/components/DocsPage';

export const metadata: Metadata = {
  title: 'Docs — Fuse',
  description:
    'Learn how Fuse protects AI agents with spending caps, CIS-8004 scam checks, MCP wrapping, task enforcement, and an on-chain Concordium kill switch.',
};

export default function Page() {
  return <DocsPage />;
}
