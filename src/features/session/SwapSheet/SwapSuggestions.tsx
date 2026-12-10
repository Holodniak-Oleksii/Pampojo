'use client';

import { Check, ChevronDown } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { MuscleGroup } from '@/constants/exercise';
import { SUBSTITUTES_FIRST } from '@/constants/substitution';
import { ExerciseImage } from '@/features/exercises/ExerciseImage';
import { useExerciseLabels } from '@/features/exercises/hooks/useExerciseLabels';
import { useGymEquipmentLabels } from '@/features/gym/hooks/useGymEquipmentLabels';
import { formatRequirementGroup } from '@/features/gym/utils';
import { cn } from '@/lib/utils';
import type { ExerciseListItem } from '@/shared/schemas/exercise';

export interface Suggestion {
  item: ExerciseListItem;
  matchedPrimaryMuscles: MuscleGroup[];
}

export interface SwapSuggestionsProps {
  items: Suggestion[];
  selectedId: string | null;
  expanded: boolean;
  desktop: boolean;
  onSelect: (item: ExerciseListItem) => void;
  onExpand: () => void;
}

/** The ranked swap suggestions as a single-choice list (D18.1, D18.3, D18.13). */
export function SwapSuggestions({
  items,
  selectedId,
  expanded,
  desktop,
  onSelect,
  onExpand,
}: SwapSuggestionsProps) {
  const { t } = useTranslation();
  const labels = useExerciseLabels();
  const gym = useGymEquipmentLabels();
  const shown = expanded ? items : items.slice(0, SUBSTITUTES_FIRST);

  const needs = (item: ExerciseListItem) =>
    t('Needs: {{list}}', {
      list:
        item.gymEquipment.length === 0
          ? t('Nothing special')
          : item.gymEquipment
              .map((group) => formatRequirementGroup(group, gym.item, t('or')))
              .join(' · '),
    });

  function onKeyDown(event: KeyboardEvent, item: ExerciseListItem) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelect(item);
  }

  return (
    <>
      <ul role="listbox" aria-label={t('Suggestions')} className="border-t border-border">
        {shown.map(({ item, matchedPrimaryMuscles }) => {
          const selected = item.id === selectedId;
          const muscles = matchedPrimaryMuscles.map((muscle) => labels.muscle[muscle]).join(', ');
          return (
            <li
              key={item.id}
              role="option"
              aria-selected={selected}
              tabIndex={0}
              onClick={() => onSelect(item)}
              onKeyDown={(event) => onKeyDown(event, item)}
              className={cn(
                'flex min-h-[76px] cursor-pointer items-center gap-3 border-b border-border py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                desktop ? 'px-6' : 'px-4',
                selected && 'bg-input-surface',
              )}
            >
              <ExerciseImage
                src={item.thumbnailUrl}
                name={item.name}
                alt=""
                compact
                className="size-12 shrink-0 rounded-[3px]"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-base leading-[21px] font-bold">{item.name}</span>
                {desktop ? (
                  <span className="text-sm text-muted-foreground">
                    {muscles ? `${muscles} · ${needs(item)}` : needs(item)}
                  </span>
                ) : (
                  <>
                    {muscles ? (
                      <span className="mt-0.5 text-sm text-muted-foreground">{muscles}</span>
                    ) : null}
                    <span className="text-sm text-muted-foreground">{needs(item)}</span>
                  </>
                )}
              </span>
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center"
              >
                {selected ? (
                  <span className="flex size-[22px] rotate-45 items-center justify-center rounded-[2px] bg-foreground text-background">
                    <Check className="size-3.5 -rotate-45" strokeWidth={3} />
                  </span>
                ) : (
                  <span className="size-5 rotate-45 rounded-[2px] border-[1.5px] border-planned" />
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {!expanded && items.length > SUBSTITUTES_FIRST ? (
        <div className={desktop ? 'px-6 pt-1' : 'px-4 pt-1'}>
          <button
            type="button"
            onClick={onExpand}
            className="flex h-12 w-full items-center justify-center gap-1.5 rounded-md text-[15px] font-bold text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('Show more', { context: 'swap' })}
            <ChevronDown aria-hidden="true" className="size-[18px]" />
          </button>
        </div>
      ) : null}
    </>
  );
}
