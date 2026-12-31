// @ts-check
import js from '@eslint/js';
import nextVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier/flat';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/coverage/**',
      '**/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,

  // Application Next.js
  ...nextVitals.map((config) => ({ ...config, files: ['apps/web/**/*.{js,jsx,ts,tsx,mjs}'] })),
  {
    files: ['apps/web/**'],
    settings: { next: { rootDir: 'apps/web' } },
  },

  // Le moteur et le monde de jeu restent purs : aucune dépendance à l'interface ni au navigateur.
  {
    files: ['packages/engine/**/*.ts', 'packages/game/**/*.ts', 'packages/cards/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'next', 'next/*'],
              message: "Le moteur ne doit pas dépendre de l'interface.",
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'Le moteur ne doit pas dépendre du navigateur.' },
        { name: 'document', message: 'Le moteur ne doit pas dépendre du navigateur.' },
        { name: 'localStorage', message: 'Le moteur ne doit pas dépendre du navigateur.' },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Utiliser le PRNG à graine (createRng) pour garder le moteur déterministe.',
        },
      ],
    },
  },

  // La vue 2D rejoue le moteur sans dépendre de React : elle reste réutilisable hors de Next.js.
  {
    files: ['packages/match-view/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'next', 'next/*'],
              message: 'La vue 2D ne dépend pas de React : elle est pilotée par l’application.',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'La vue rejoue le journal du moteur : aucun hasard propre.',
        },
      ],
    },
  },

  prettier,
);
