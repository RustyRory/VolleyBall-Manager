'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

/** Événement non standard de Chromium : proposer l'installation au moment choisi. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const noSubscribe = () => () => {};
/** Valeur lue dans le navigateur, `false` au rendu serveur (pas d'écart à l'hydratation). */
const useClientValue = (read: () => boolean) =>
  useSyncExternalStore(noSubscribe, read, () => false);

/**
 * Bouton « Installer le jeu » quand le navigateur le permet (Chrome, Edge, Android). Sur iPhone,
 * l'installation passe par Partager → Sur l'écran d'accueil ; on l'indique.
 */
export function InstallButton() {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const standalone = useClientValue(() => window.matchMedia('(display-mode: standalone)').matches);
  const ios = useClientValue(() => /iPhone|iPad|iPod/.test(navigator.userAgent));

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed || standalone) return null;
  if (prompt) {
    return (
      <button
        type="button"
        className="self-start rounded border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700"
        onClick={async () => {
          await prompt.prompt();
          await prompt.userChoice;
          setPrompt(null);
        }}
      >
        Installer le jeu (fonctionne hors ligne)
      </button>
    );
  }
  if (ios) {
    return (
      <p className="text-sm text-zinc-500">
        Pour installer le jeu : Partager, puis « Sur l’écran d’accueil ». Il fonctionne ensuite hors
        ligne.
      </p>
    );
  }
  return null;
}
