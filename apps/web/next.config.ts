import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Le moteur est publié en sources TypeScript dans le monorepo.
  transpilePackages: ['@vbm/cards', '@vbm/engine', '@vbm/game', '@vbm/match-view'],
  // Build autonome (serveur Node minimal + dépendances tracées) pour l'image Docker.
  output: 'standalone',
  // Racine du monorepo : nécessaire pour tracer les paquets du workspace.
  outputFileTracingRoot: path.join(process.cwd(), '../..'),
};

export default nextConfig;
