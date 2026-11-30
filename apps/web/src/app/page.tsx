import { ENGINE_VERSION, createRng } from '@vbm/engine';

export default function HomePage() {
  // Vérifie que l'application consomme bien le paquet moteur.
  const rng = createRng(2026);
  const sample = Array.from({ length: 5 }, () => rng.int(1, 20));

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">VolleyBall-Manager</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        Jeu de management de volley-ball en salle. Phase 0 : fondations du projet.
      </p>
      <section className="rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800">
        <p>
          Moteur <code>@vbm/engine</code> v{ENGINE_VERSION}
        </p>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Tirage de démonstration (graine 2026) : {sample.join(', ')}
        </p>
      </section>
    </main>
  );
}
