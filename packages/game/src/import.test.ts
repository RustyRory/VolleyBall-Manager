import { describe, expect, it } from 'vitest';
import { CSV_TEMPLATE, parseClubsCsv } from './import';
import { endSeason } from './promotion';
import { createSeason, playRound, seasonOver } from './season';
import { generateWorld, leagueChain } from './world';

describe('parseClubsCsv', () => {
  it('lit le modèle fourni sans erreur', () => {
    const { clubs, errors } = parseClubsCsv(CSV_TEMPLATE);
    expect(errors).toEqual([]);
    expect(clubs).toHaveLength(4);
    expect(clubs[1]).toMatchObject({ department: '76', gender: 'male', level: 'PN', rating: 8.5 });
    expect(clubs[2]!.department).toBe('2A');
  });

  it('accepte les saisies de tableur : virgules, BOM, accents, guillemets, zéro perdu', () => {
    const csv =
      '\uFEFFNom,Ville,Département,Genre,Niveau,Note\r\n' +
      '"Volley, Club ""Les Pins""",Arville,1,Féminin,Élite,"12,5"\r\n' +
      'AS Test,,974,masculin,Prénationale,\r\n' +
      '# commentaire\r\n\r\n' +
      'Club Pro,,75,M,pro a,\r\n';
    const { clubs, errors } = parseClubsCsv(csv);
    expect(errors).toEqual([]);
    expect(clubs.map((c) => [c.name, c.department, c.level])).toEqual([
      ['Volley, Club "Les Pins"', '01', 'ELITE'],
      ['AS Test', '974', 'PN'],
      ['Club Pro', '75', 'PROA'],
    ]);
    expect(clubs[0]!.rating).toBe(12.5);
  });

  it('écarte les lignes invalides avec un message par ligne', () => {
    const csv = [
      'nom;ville;departement;genre;niveau;note',
      ';X;44;M;N3;',
      'A;X;99;M;N3;',
      'B;X;44;X;N3;',
      'C;X;44;M;Ligue Z;',
      'D;X;44;M;N3;25',
      'E;X;974;M;N3;',
      'F;X;44;M;N3;',
    ].join('\n');
    const { clubs, errors } = parseClubsCsv(csv);
    expect(clubs.map((c) => c.name)).toEqual(['F']);
    expect(errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(errors[5]!.message).toMatch(/Outre-mer/);
  });

  it('signale les colonnes manquantes', () => {
    const { errors } = parseClubsCsv('nom;ville\nA;B');
    expect(errors[0]!.message).toMatch(/departement, genre, niveau/);
  });
});

describe('monde importé', () => {
  // 15 clubs en N3 Pays de la Loire : la poule (12) s'agrandit.
  const rows = Array.from({ length: 15 }, (_, i) => `Club ${i};;44;M;N3;`);
  const csv = ['nom;ville;departement;genre;niveau;note', ...rows, 'Club F;;44;F;N3;'].join('\n');
  const { clubs } = parseClubsCsv(csv);

  it('place les clubs dans la poule de leur département et complète le reste', () => {
    const world = generateWorld({ seed: 1, gender: 'male', clubs });
    const imported = Object.values(world.clubs).filter((c) => c.source === 'imported');
    expect(imported).toHaveLength(15);
    const pool = leagueChain('44')[5]!;
    expect(imported.every((c) => c.league === pool)).toBe(true);
    expect(world.leagues[pool]!.clubs).toHaveLength(15);
    expect(world.leagues[pool]!.size).toBe(15);
    expect(world.leagues.PROA!.clubs).toHaveLength(14);
    expect(Object.values(world.clubs).some((c) => c.name === 'Club F')).toBe(false);
  });

  it('peut se limiter aux clubs importés et jouer une saison', () => {
    const world = generateWorld({ seed: 1, gender: 'male', clubs, fillWithFictional: false });
    expect(Object.keys(world.clubs)).toHaveLength(15);
    let season = createSeason(world);
    while (!seasonOver(season)) season = playRound(world, season);
    const next = endSeason(world, season).world;
    const total = Object.values(next.leagues).reduce((n, l) => n + l.clubs.length, 0);
    expect(total).toBeGreaterThanOrEqual(15);
  });
});
