import { AuthGate } from '@/components/AuthGate';
import { FuseConsole } from '@/components/FuseConsole';

export default function ConsolePage() {
  return (
    <AuthGate>
      <main className="min-h-screen bg-[#080b10] text-slate-200">
        <FuseConsole />
      </main>
    </AuthGate>
  );
}
