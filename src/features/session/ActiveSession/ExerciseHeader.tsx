'use client';

import { ArrowLeftRight, ChevronRight, Info } from 'lucide-react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { ExerciseImage } from '@/features/exercises/ExerciseImage';
import { useLocale } from '@/i18n/client';
import type { LastPerformance, SessionExercise } from '@/shared/schemas/session';
import { distanceInKm } from '../utils';
import { formatField } from './fields';

export function useSetText() {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    entry: SessionExercise,
    set: {
      weightKg: number | null;
      reps: number | null;
      durationSec: number | null;
      distanceM: number | null;
    },
  ) => {
    const km = distanceInKm(entry);
    if (set.durationSec !== null) return t('{{value}} s', { value: set.durationSec });
    if (set.distanceM !== null) {
      const value = formatField('distanceM', set.distanceM, km, locale);
      return km ? t('{{value}} km', { value }) : t('{{value}} m', { value });
    }
    if (set.weightKg !== null && set.reps !== null) {
      return t('{{weight}} kg × {{reps}}', {
        weight: formatField('weightKg', set.weightKg, false, locale),
        reps: set.reps,
      });
    }
    return set.reps === null ? '' : t('× {{reps}}', { reps: set.reps });
  };
}

export function ExerciseHeader({
  entry,
  last,
  canSwap = false,
  onSwap,
}: {
  entry: SessionExercise;
  last: LastPerformance | null | undefined;
  /** True while the entry has no logged sets (spec 18). */
  canSwap?: boolean;
  onSwap?: () => void;
}) {
  const { t } = useTranslation();
  const setText = useSetText();
  const first = last?.sets[0];
  const lastText = first ? setText(entry, first) : '';
  return (
    <div className="flex flex-col gap-1">
      <Link
        href={`/library/exercises/${entry.exerciseId}`}
        aria-label={t('How to do {{name}}', { name: entry.exercise.name })}
        className="-mx-1.5 flex items-center gap-3.5 rounded-lg bg-card p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring lg:gap-[18px]"
      >
        <ExerciseImage
          src={entry.exercise.thumbnailUrl}
          name={entry.exercise.name}
          alt=""
          compact
          className="size-16 shrink-0 rounded-sm lg:size-20"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-lg leading-tight font-extrabold lg:text-3xl">
            {entry.exercise.name}
          </h1>
          {entry.substitutedFrom ? (
            <span className="text-sm text-muted-foreground">
              {t('instead of {{name}}', { name: entry.substitutedFrom.name })}
            </span>
          ) : null}
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Info aria-hidden="true" className="size-[15px]" />
            {t('How to do it')}
          </span>
        </div>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-planned" />
      </Link>
      {canSwap && onSwap ? (
        <button
          type="button"
          onClick={onSwap}
          className="mt-1.5 inline-flex h-11 items-center gap-2 self-start rounded-[4px] border border-border-strong pr-3 pl-2.5 text-[15px] font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeftRight aria-hidden="true" className="size-[18px]" />
          {t('Swap exercise')}
        </button>
      ) : null}
      {entry.exercise.laterality === 'unilateral' ? (
        <span className="text-sm text-muted-foreground">{t('per side')}</span>
      ) : null}
      {lastText ? (
        <span className="text-[15px] font-semibold text-muted-foreground tabular-nums">
          {t('Last time: {{value}}', { value: lastText })}
        </span>
      ) : entry.notes ? (
        <span className="text-sm text-muted-foreground">{entry.notes}</span>
      ) : null}
    </div>
  );
}
