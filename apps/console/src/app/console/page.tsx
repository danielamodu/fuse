import { AuthGate } from '@/components/AuthGate';
import { FuseConsole } from '@/components/FuseConsole';

export default function ConsolePage() {
  return (
    <AuthGate>
      <main className="min-h-screen bg-[#F3F1EC] text-[#1F1E1C]">
        <FuseConsole />
      </main>
    </AuthGate>
  );
}
