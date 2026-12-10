'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Team } from '@vbm/engine';
import type { Point, RallyTimeline } from '@vbm/match-view';
import type { MatchView, RosterEntry } from '@vbm/match-view/pixi';
import { ROLE_SHORT } from './labels';

/**
 * Terrain 2D (PixiJS). PixiJS est chargé en import dynamique : il ne part jamais côté serveur
 * et n'alourdit pas les autres pages.
 */
export function CourtView2D({
  home,
  away,
  timeline,
  speed,
  rest,
  flipped = false,
}: {
  home: Team;
  away: Team;
  /** Échange à rejouer ; une nouvelle valeur lance l'animation. */
  timeline: RallyTimeline | undefined;
  speed: number;
  /** Places entre deux échanges. */
  rest: Record<string, Point>;
  /** Côtés inversés : l'équipe à domicile joue à droite. */
  flipped?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<MatchView | null>(null);
  const [failed, setFailed] = useState(false);

  const roster = useMemo<RosterEntry[]>(
    () =>
      (['home', 'away'] as const).flatMap((side) => {
        const team = side === 'home' ? home : away;
        return team.players.map((p) => ({
          id: p.id,
          side,
          label: ROLE_SHORT[p.role],
          name: p.name,
          libero: p.id === team.tactic.libero,
        }));
      }),
    [home, away],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let created: MatchView | undefined;
    import('@vbm/match-view/pixi')
      .then(({ createMatchView }) => createMatchView(host, roster))
      .then((v) => {
        if (cancelled) v.destroy();
        else {
          created = v;
          setView(v);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      created?.destroy();
      setView(null);
    };
  }, [roster]);

  useEffect(() => {
    view?.setRest(rest);
  }, [view, rest]);
  useEffect(() => {
    view?.setFlipped(flipped);
  }, [view, flipped]);

  // Ne rejoue que lorsqu'un nouvel échange arrive, pas quand la vitesse change.
  const speedRef = useRef(speed);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);
  useEffect(() => {
    if (view && timeline) view.play(timeline, speedRef.current);
  }, [view, timeline]);

  return (
    <section aria-label="Terrain" className="flex flex-col gap-1">
      <div
        className={`flex justify-between text-xs text-zinc-500 ${flipped ? 'flex-row-reverse' : ''}`}
      >
        <span>
          <span className="mr-1 inline-block h-2 w-2 rounded-full bg-blue-600" />
          {home.name}
        </span>
        <span>
          <span className="mr-1 inline-block h-2 w-2 rounded-full bg-red-600" />
          {away.name}
        </span>
      </div>
      <div
        ref={hostRef}
        className="relative aspect-[24/12.2] w-full overflow-hidden rounded-lg bg-slate-700"
      >
        {failed && (
          <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-white">
            La vue 2D n’a pas pu démarrer sur ce navigateur. Le commentaire reste disponible.
          </p>
        )}
      </div>
    </section>
  );
}
