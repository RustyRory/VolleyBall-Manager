import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Le moteur est publié en sources TypeScript dans le monorepo.
  transpilePackages: ['@vbm/engine', '@vbm/game', '@vbm/match-view'],
};

export default nextConfig;
