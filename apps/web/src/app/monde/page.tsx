import type { Metadata } from 'next';
import Link from 'next/link';
import { WorldScreen } from '@/components/world/WorldScreen';

export const metadata: Metadata = {
  title: 'Monde · VolleyBall-Manager',
};

export default function WorldPage() {
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Championnats de France</h1>
        <Link href="/" className="text-sm text-zinc-600 underline dark:text-zinc-400">
          Accueil
        </Link>
      </div>
      <WorldScreen />
    </main>
  );
}
