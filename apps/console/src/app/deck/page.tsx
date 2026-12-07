import type { Metadata } from 'next';
import { DeckPage } from '@/components/DeckPage';

export const metadata: Metadata = {
  title: 'Fuse — Pitch Deck',
  description:
    'Spending guardrails, verified seller checks, and an on-chain kill switch for AI agents on Concordium.',
};

export default function DeckRoute() {
  return <DeckPage />;
}
