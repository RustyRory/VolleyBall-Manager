import type { Gender } from '@vbm/engine';
import { DEPARTMENTS } from './geography';
import { LEVELS, level as levelDef } from './pyramid';
import { leagueChain } from './world';
import type { LevelId } from './pyramid';

/**
 * Import d'une base de clubs (cadrage, section 2) : le jeu est livré avec un monde fictif, et le
 * joueur peut charger son propre fichier. Le jeu ne distribue aucune base réelle.
 *
 * Format CSV, une ligne par équipe, séparateur `;` (ou `,`), première ligne d'en-têtes :
 *
 *   nom;ville;departement;genre;niveau;note
 *   Union des Remparts;Ponval;44;F;N2;
 *
 * - `departement` : code (`44`, `2A`, `974`).
 * - `genre` : `M` ou `F` (`masculin`, `féminin` acceptés).
 * - `niveau` : D2, D1, R2, R1, PN, N3, N2, Élite, Pro B, Pro A.
 * - `ville` et `note` (niveau moyen de 1 à 20) sont facultatives.
 * Les poules nationales sont recalculées selon le département, pour que montées et relégations
 * suivent la géographie du jeu.
 */

export interface ImportedClub {
  name: string;
  city: string | undefined;
  department: string;
  gender: Gender;
  level: LevelId;
  rating: number | undefined;
  /** Ligne du fichier, pour les messages. */
  line: number;
}

export interface ImportError {
  line: number;
  message: string;
}

export interface ImportResult {
  clubs: ImportedClub[];
  errors: ImportError[];
}

export const CSV_HEADERS = ['nom', 'ville', 'departement', 'genre', 'niveau', 'note'] as const;

/** Retire accents, espaces et casse pour comparer les valeurs saisies à la main. */
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s_-]+/g, '')
    .toLowerCase();

const LEVEL_ALIASES = new Map<string, LevelId>();
for (const l of LEVELS) {
  for (const alias of [l.id, l.short, l.name]) LEVEL_ALIASES.set(normalize(alias), l.id);
}
for (const [alias, id] of [
  ['prenat', 'PN'],
  ['prenationale', 'PN'],
  ['nationale3', 'N3'],
  ['nationale2', 'N2'],
  ['elite', 'ELITE'],
  ['nationaleelite', 'ELITE'],
  ['ligueb', 'PROB'],
  ['liguea', 'PROA'],
  ['dep1', 'D1'],
  ['dep2', 'D2'],
  ['reg1', 'R1'],
  ['reg2', 'R2'],
] as const) {
  LEVEL_ALIASES.set(alias, id);
}

const GENDERS = new Map<string, Gender>([
  ['m', 'male'],
  ['masculin', 'male'],
  ['h', 'male'],
  ['homme', 'male'],
  ['hommes', 'male'],
  ['f', 'female'],
  ['feminin', 'female'],
  ['femme', 'female'],
  ['femmes', 'female'],
]);

const DEPARTMENT_CODES = new Set(DEPARTMENTS.map((d) => d.code));

function departmentCode(raw: string): string | undefined {
  const value = raw.trim().toUpperCase();
  if (DEPARTMENT_CODES.has(value)) return value;
  // Un tableur supprime souvent le zéro initial : « 1 » pour l'Ain.
  if (/^\d$/.test(value) && DEPARTMENT_CODES.has(`0${value}`)) return `0${value}`;
  return undefined;
}

/** Découpe une ligne CSV en tenant compte des guillemets. */
function splitLine(line: string, separator: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]!;
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === separator) {
      cells.push(cell);
      cell = '';
    } else cell += char;
  }
  cells.push(cell);
  return cells.map((c) => c.trim());
}

/** Lit un fichier CSV de clubs. Les lignes invalides sont écartées et listées dans `errors`. */
export function parseClubsCsv(text: string): ImportResult {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const headerLine = lines[0] ?? '';
  const separator = headerLine.split(';').length >= headerLine.split(',').length ? ';' : ',';
  const headers = splitLine(headerLine, separator).map(normalize);
  const column = (name: string) => headers.indexOf(normalize(name));
  const errors: ImportError[] = [];
  const clubs: ImportedClub[] = [];

  const missing = ['nom', 'departement', 'genre', 'niveau'].filter((h) => column(h) < 0);
  if (missing.length > 0) {
    return {
      clubs,
      errors: [{ line: 1, message: `Colonnes manquantes : ${missing.join(', ')}` }],
    };
  }

  lines.slice(1).forEach((raw, index) => {
    const line = index + 2;
    if (raw.trim() === '' || raw.trim().startsWith('#')) return;
    const cells = splitLine(raw, separator);
    const get = (name: string) => cells[column(name)] ?? '';
    const problems: string[] = [];

    const name = get('nom');
    if (!name) problems.push('nom vide');
    const department = departmentCode(get('departement'));
    if (!department) problems.push(`département inconnu « ${get('departement')} »`);
    const gender = GENDERS.get(normalize(get('genre')));
    if (!gender) problems.push(`genre inconnu « ${get('genre')} » (M ou F)`);
    const level = LEVEL_ALIASES.get(normalize(get('niveau')));
    if (!level) problems.push(`niveau inconnu « ${get('niveau')} »`);
    const ratingText = column('note') >= 0 ? get('note').replace(',', '.') : '';
    const rating = ratingText === '' ? undefined : Number(ratingText);
    if (rating !== undefined && !(rating >= 1 && rating <= 20)) {
      problems.push(`note hors de l'échelle 1-20 « ${ratingText} »`);
    }

    if (department && level && !leagueChain(department)[levelDef(level).rank - 1]) {
      problems.push(`${levelDef(level).name} impossible en Outre-mer (régional au plus haut)`);
    }

    if (problems.length > 0 || !department || !gender || !level) {
      errors.push({ line, message: problems.join(', ') });
      return;
    }
    const city = column('ville') >= 0 ? get('ville') : '';
    clubs.push({
      name,
      city: city || undefined,
      department,
      gender,
      level,
      rating,
      line,
    });
  });
  return { clubs, errors };
}

/** Modèle de fichier, avec des clubs fictifs en exemple. */
export const CSV_TEMPLATE = [
  CSV_HEADERS.join(';'),
  'Union des Remparts;Ponval;44;F;N2;',
  'Volley Club des Falaises;Clamont-sur-Mer;76;M;PN;8.5',
  'AS Bréville;Bréville;2A;M;R1;',
  'Entente du Val Clair 2;Valmont;69;F;D1;',
  '',
].join('\n');
