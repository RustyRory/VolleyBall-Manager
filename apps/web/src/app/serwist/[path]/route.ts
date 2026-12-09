import { randomUUID } from 'node:crypto';
import { createSerwistRoute } from '@serwist/turbopack';

/** Révision des pages précachées : une par build, pour que chaque déploiement les rafraîchisse. */
const revision = process.env.SOURCE_COMMIT ?? process.env.GIT_COMMIT ?? randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute(
  {
    swSrc: 'src/app/sw.ts',
    useNativeEsbuild: true,
    // Toutes les pages sont statiques : on les précache pour jouer sans réseau dès la première visite.
    additionalPrecacheEntries: ['/', '/carriere', '/match', '/monde', '/~offline'].map((url) => ({
      url,
      revision,
    })),
  },
);
