import type { Role } from '@vbm/engine';

export const ROLE_LABEL: Record<Role, string> = {
  setter: 'Passeur',
  outside: 'Réceptionneur-attaquant',
  middle: 'Central',
  opposite: 'Pointu',
  libero: 'Libéro',
};

export const ROLE_SHORT: Record<Role, string> = {
  setter: 'PA',
  outside: 'RA',
  middle: 'CE',
  opposite: 'PO',
  libero: 'LI',
};
