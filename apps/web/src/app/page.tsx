import Link from 'next/link';
import { ENGINE_VERSION } from '@vbm/engine';

export default function HomePage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">VolleyBall-Manager</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        Jeu de management de volley-ball en salle. Phase 2 : prototype web, un match amical jouable
        point par point.
      </p>
      <Link
        href="/match"
        className="self-start rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700"
      >
        Jouer un match amical
      </Link>
      <p className="text-sm text-zinc-500">
        Moteur <code>@vbm/engine</code> v{ENGINE_VERSION}
      </p>
    </main>
  );
}
