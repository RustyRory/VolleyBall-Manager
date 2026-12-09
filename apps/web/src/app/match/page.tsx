import type { Metadata } from 'next';
import Link from 'next/link';
import { MatchScreen } from '@/components/match/MatchScreen';

export const metadata: Metadata = {
  title: 'Match amical · VolleyBall-Manager',
};

export default function MatchPage() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Match amical</h1>
        <Link href="/" className="text-sm text-zinc-600 underline dark:text-zinc-400">
          Accueil
        </Link>
      </div>
      <MatchScreen />
    </main>
  );
}
