'use client';

import { useState } from 'react';
import Link from 'next/link';
import { TEAM_TALKS, careerClub, matchContext } from '@vbm/game';
import type { Career, MatchContext, NextMatch, TeamTalk } from '@vbm/game';
import { FOLLOW_LABEL, useSettings } from '@/lib/settings/settings';

const CONTEXT_TEXT: Record<MatchContext, string> = {
  favourite: 'Ton équipe part favorite.',
  balanced: 'Le match s’annonce serré.',
  underdog: 'Ton équipe part outsider.',
};

/** Avant-match : l'adversaire, le contexte et le discours dans le vestiaire. */
export function PreMatch({
  career,
  next,
  onStart,
  onBack,
}: {
  career: Career;
  next: NextMatch;
  onStart: (talk: TeamTalk) => void;
  onBack: () => void;
}) {
  const settings = useSettings();
  const [talk, setTalk] = useState<TeamTalk>('focus');
  const club = careerClub(career);
  const opponent = career.world.clubs[next.opponent]!;
  const context = matchContext(club.rating, opponent.rating);
  const injured = career.team.players.filter((p) => p.injury);

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-1 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <p className="text-sm text-zinc-500">Journée {career.season.round} · avant-match</p>
        <h2 className="text-xl font-semibold">
          {next.side === 'home'
            ? `${club.name} reçoit ${opponent.name}`
            : `${club.name} chez ${opponent.name}`}
        </h2>
        <p className="text-sm">
          Niveau {club.rating.toFixed(1)} contre {opponent.rating.toFixed(1)}.{' '}
          {CONTEXT_TEXT[context]}
          {injured.length > 0 && ` Absents : ${injured.map((p) => p.name).join(', ')}.`}
        </p>
      </section>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium">Discours dans le vestiaire</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {TEAM_TALKS.map((t) => (
            <label
              key={t.id}
              className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm ${
                talk === t.id
                  ? 'border-orange-500 bg-orange-50 dark:bg-orange-950'
                  : 'border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                <input
                  type="radio"
                  name="talk"
                  checked={talk === t.id}
                  onChange={() => setTalk(t.id)}
                />
                {t.label}
              </span>
              <span className="text-zinc-600 dark:text-zinc-400">{t.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => onStart(talk)}
          className="rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700"
        >
          Entrer sur le terrain
        </button>
        <button type="button" onClick={onBack} className="text-sm underline">
          Retour au club
        </button>
        <span className="text-sm text-zinc-500">
          Suivi : {FOLLOW_LABEL[settings.follow].toLowerCase()} (
          <Link href="/parametres" className="underline">
            changer
          </Link>
          , ou pendant le match)
        </span>
      </div>
    </div>
  );
}
