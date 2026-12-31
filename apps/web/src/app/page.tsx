import Link from 'next/link';
import { ENGINE_VERSION } from '@vbm/engine';

export default function HomePage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">VolleyBall-Manager</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        Collectionne des cartes de volley, compose ton deck et fais jouer ton équipe.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link
          href="/decks"
          className="rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700"
        >
          Mes decks
        </Link>
        <Link
          href="/collection"
          className="rounded border border-zinc-300 px-4 py-2 font-medium dark:border-zinc-700"
        >
          Collection
        </Link>
      </div>
      <h2 className="mt-4 font-semibold">Ancienne version</h2>
      <div className="flex flex-wrap gap-3">
        <Link
          href="/carriere"
          className="rounded border border-zinc-300 px-4 py-2 font-medium dark:border-zinc-700"
        >
          Carrière
        </Link>
        <Link
          href="/match"
          className="rounded border border-zinc-300 px-4 py-2 font-medium dark:border-zinc-700"
        >
          Match amical
        </Link>
        <Link
          href="/monde"
          className="rounded border border-zinc-300 px-4 py-2 font-medium dark:border-zinc-700"
        >
          Explorer les championnats
        </Link>
        <Link
          href="/parametres"
          className="rounded border border-zinc-300 px-4 py-2 font-medium dark:border-zinc-700"
        >
          Paramètres
        </Link>
      </div>
      <p className="text-sm text-zinc-500">
        Moteur <code>@vbm/engine</code> v{ENGINE_VERSION}
      </p>
    </main>
  );
}
