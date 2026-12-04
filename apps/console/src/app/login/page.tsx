import type { Metadata } from 'next';
import { LoginPage } from '@/components/LoginPage';

export const metadata: Metadata = {
  title: 'Sign in — Fuse',
  description: 'Connect a Concordium wallet or try the Fuse sandbox.',
};

export default function Page() {
  return <LoginPage />;
}
