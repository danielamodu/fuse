import type { Metadata } from 'next';
import { ChangelogPage } from '@/components/ChangelogPage';

export const metadata: Metadata = {
  title: 'Fuse — Changelog',
  description:
    'Product updates from the Fuse team: wallet sessions, task-level enforcement, the public verifier, account-bound API keys, and the breaker contract on Concordium.',
};

export default function ChangelogRoute() {
  return <ChangelogPage />;
}
