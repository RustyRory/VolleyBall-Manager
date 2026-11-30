import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Le moteur est publié en sources TypeScript dans le monorepo.
  transpilePackages: ['@vbm/engine'],
};

export default nextConfig;
