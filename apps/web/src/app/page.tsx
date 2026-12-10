import Link from 'next/link';
import { ENGINE_VERSION } from '@vbm/engine';

export default function HomePage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">VolleyBall-Manager</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        Jeu de management de volley-ball en salle. Dirige un club dans toute la pyramide française,
        de la Départementale 2 à la Pro A.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link
          href="/carriere"
          className="rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700"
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
