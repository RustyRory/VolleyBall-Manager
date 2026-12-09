import { withSerwist } from '@serwist/turbopack';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Le moteur est publié en sources TypeScript dans le monorepo.
  transpilePackages: ['@vbm/engine', '@vbm/game', '@vbm/match-view'],
};

// Sert le service worker (PWA hors ligne) depuis la route /serwist/sw.js.
export default withSerwist(nextConfig);
