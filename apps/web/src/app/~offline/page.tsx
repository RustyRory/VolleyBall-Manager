import Link from 'next/link';

export const metadata = { title: 'Hors ligne · VolleyBall-Manager' };

export default function Offline() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 p-8">
      <h1 className="text-2xl font-semibold">Hors ligne</h1>
      <p>
        Cette page n’a pas encore été enregistrée sur l’appareil. Le jeu, lui, fonctionne sans
        réseau : tes carrières sont sauvegardées localement.
      </p>
      <Link href="/carriere" className="self-start underline">
        Reprendre une carrière
      </Link>
    </main>
  );
}
