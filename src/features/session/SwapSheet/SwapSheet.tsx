'use client';

import { Ban, Check, Search, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { SESSION_EXERCISES_MAX } from '@/constants/session';
import { SUBSTITUTION_REASON, type SubstitutionReason } from '@/constants/substitution';
import type { GymEquipment } from '@/constants/gym';
import { useCurrentUserId } from '@/features/auth/CurrentUser';
import { useGymEquipmentLabels } from '@/features/gym/hooks/useGymEquipmentLabels';
import { exerciseDetailPaths, warmPages } from '@/features/pwa';
import { ExercisePicker } from '@/features/workouts/ExercisePicker';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { cn } from '@/lib/utils';
import {
  prefetchLastPerformance,
  useLocalDb,
  useLocalSubstitutes,
  useSessionRepository,
  type LocalSession,
} from '@/services/local-db';
import type { ExerciseListItem } from '@/shared/schemas/exercise';
import type { SessionExercise } from '@/shared/schemas/session';
import { excludeChoices, prefilledExclusions } from '@/shared/substitution';
import { useReplaceInWorkout } from '../hooks/useReplaceInWorkout';
import { swappedEntry } from '../utils';
import { SwapActions } from './SwapActions';
import { SwapSuggestions } from './SwapSuggestions';

export interface SwapSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: LocalSession;
  /** The entry to swap; it has no logged sets. */
  entry: SessionExercise;
  onDone?: (next: SessionExercise) => void;
}

const chip =
  'inline-flex h-11 items-center gap-1.5 rounded-[4px] text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring';
const chipOff = 'border border-border-strong bg-transparent px-3.5 font-semibold';
const chipOn = 'border-[1.5px] border-accent bg-input-surface pr-3.5 pl-2.5 font-bold';

/** The swap sheet of spec 18: a bottom sheet on mobile, a 560px dialog on desktop. */
export function SwapSheet({ open, onOpenChange, session, entry, onDone }: SwapSheetProps) {
  const { t } = useTranslation();
  const desktop = useIsDesktop();
  const title = t('Swap {{name}}', { name: entry.exercise.name });
  // A new entry gets a fresh body, so the chips and the choice start empty.
  const body = (
    <SwapBody
      key={entry.id}
      session={session}
      entry={entry}
      desktop={desktop}
      title={title}
      onClose={() => onOpenChange(false)}
      onDone={onDone}
    />
  );
  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          className="flex h-[min(760px,calc(100dvh-140px))] max-w-[560px] flex-col gap-0 overflow-hidden rounded-md bg-card p-0 text-foreground sm:max-w-[560px]"
        >
          {open ? body : null}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        closeLabel={t('Close')}
        aria-describedby={undefined}
        className="h-[calc(100dvh-96px)] max-h-[calc(100dvh-96px)] gap-0 rounded-t-lg bg-card p-0 text-foreground [&>[data-slot=sheet-close]]:hidden"
      >
        {open ? body : null}
      </SheetContent>
    </Sheet>
  );
}

function SwapBody({
  session,
  entry,
  desktop,
  title,
  onClose,
  onDone,
}: {
  session: LocalSession;
  entry: SessionExercise;
  desktop: boolean;
  title: string;
  onClose: () => void;
  onDone?: (next: SessionExercise) => void;
}) {
  const { t, i18n } = useTranslation();
  const userId = useCurrentUserId();
  const db = useLocalDb(userId);
  const repository = useSessionRepository(userId);
  const replaceInWorkout = useReplaceInWorkout();
  const gymLabels = useGymEquipmentLabels();
  const [reason, setReason] = useState<SubstitutionReason | null>(null);
  const [excluded, setExcluded] = useState<GymEquipment[]>([]);
  const [selected, setSelected] = useState<ExerciseListItem | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  // A second swap ranks against the first plan, so "instead of" keeps one meaning.
  const plannedId = entry.substitutedFrom?.id ?? entry.exerciseId;
  const inSession = session.exercises.map((item) => item.exerciseId);
  const result = useLocalSubstitutes(
    userId,
    { plannedId, reason, excluded, skipIds: inSession },
    i18n.language,
  );
  const requirements = result?.planned?.gymEquipment ?? [];
  const choices = excludeChoices(requirements);
  const items = result?.items ?? [];

  function pickReason(next: SubstitutionReason) {
    const value = reason === next ? null : next;
    setReason(value);
    setExcluded(prefilledExclusions(requirements, value));
    setSelected(null);
  }

  function toggleExcluded(item: GymEquipment) {
    setExcluded((current) =>
      current.includes(item) ? current.filter((value) => value !== item) : [...current, item],
    );
    setSelected(null);
  }

  async function swap(item: ExerciseListItem, inWorkout: boolean) {
    const next = swappedEntry(entry, item);
    await repository.swapEntry(session.id, entry.id, next);
    void prefetchLastPerformance(db, [item.id]);
    void warmPages(exerciseDetailPaths([item.id]));
    setPickerOpen(false);
    onClose();
    onDone?.(next);
    if (inWorkout && session.workoutId) {
      void replaceInWorkout(session.workoutId, plannedId, item.id);
    }
  }

  const actions = (item: ExerciseListItem | null, framed = true) =>
    item ? (
      <SwapActions
        desktop={desktop}
        framed={framed}
        canReplaceInWorkout={session.workoutId !== null}
        // The picker lists the whole catalog, also exercises that are in the session already.
        disabled={inSession.includes(item.id)}
        onToday={() => void swap(item, false)}
        onInWorkout={() => void swap(item, true)}
      />
    ) : null;

  const pad = desktop ? 'px-6' : 'px-4';
  const reasons: { value: SubstitutionReason; label: string }[] = [
    { value: SUBSTITUTION_REASON.BUSY, label: t('Equipment busy') },
    { value: SUBSTITUTION_REASON.MISSING, label: t('No equipment') },
    { value: SUBSTITUTION_REASON.DISCOMFORT, label: t('Discomfort') },
  ];
  const Title = desktop ? DialogTitle : SheetTitle;

  return (
    <>
      {desktop ? null : (
        <div aria-hidden="true" className="flex justify-center pt-2">
          <div className="h-1 w-9 rounded-sm bg-border-strong" />
        </div>
      )}
      <div className={cn('flex items-start gap-3', desktop ? 'px-6 pt-6' : 'px-4 pt-3')}>
        <Title
          className={cn(
            'flex-1 leading-[26px] font-extrabold',
            desktop ? 'text-[22px] leading-7' : 'text-xl',
          )}
        >
          {title}
        </Title>
        <button
          type="button"
          aria-label={t('Close')}
          onClick={onClose}
          className="-mt-2 -mr-2.5 flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div
          role="group"
          aria-label={t('Reason')}
          className={cn('flex flex-wrap gap-2 pt-3.5', pad)}
        >
          {reasons.map(({ value, label }) => {
            const on = reason === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={on}
                onClick={() => pickReason(value)}
                className={cn(chip, on ? chipOn : chipOff)}
              >
                {on ? (
                  <Check aria-hidden="true" className="size-[18px] text-accent" strokeWidth={2.4} />
                ) : null}
                {label}
              </button>
            );
          })}
        </div>

        {choices.length > 0 ? (
          <div className={cn('pt-4', pad)}>
            <div
              id={`exclude-${entry.id}`}
              className="mb-2 text-sm font-semibold text-muted-foreground"
            >
              {t('Exclude equipment')}
            </div>
            <div
              role="group"
              aria-labelledby={`exclude-${entry.id}`}
              className="flex flex-wrap gap-2"
            >
              {choices.map((item) => {
                const on = excluded.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleExcluded(item)}
                    className={cn(chip, on ? chipOn : chipOff)}
                  >
                    {on ? (
                      <Ban
                        aria-hidden="true"
                        className="size-[18px] text-accent"
                        strokeWidth={2.2}
                      />
                    ) : null}
                    <span className={on ? 'line-through decoration-muted-foreground' : undefined}>
                      {gymLabels.item[item]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="pt-[18px]">
          {result === undefined ? null : items.length === 0 ? (
            <div className={cn('border-t border-border pt-8', pad)}>
              <h3 className="text-lg font-extrabold">{t('No fitting swap')}</h3>
              <p className="mt-1.5 max-w-[320px] text-[15px] leading-[22px] text-muted-foreground">
                {t(
                  'Your gym has no equipment for similar exercises. Remove an exclusion or choose an exercise yourself.',
                )}
              </p>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="mt-5 inline-flex h-12 items-center gap-2 rounded-[4px] border border-border-strong px-[18px] text-base font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Search aria-hidden="true" className="size-[18px]" />
                {t('Choose from catalog')}
              </button>
            </div>
          ) : (
            <SwapSuggestions
              items={items}
              selectedId={selected?.id ?? null}
              expanded={expanded}
              desktop={desktop}
              onSelect={setSelected}
              onExpand={() => setExpanded(true)}
            />
          )}
        </div>
      </div>

      {selected ? (
        actions(selected)
      ) : items.length > 0 ? (
        <p className="px-4 pt-3 pb-7 text-center text-sm text-muted-foreground">
          {t('Choose an exercise to swap in.')}
        </p>
      ) : null}

      <ExercisePicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        room={SESSION_EXERCISES_MAX}
        className="text-foreground"
        selection="single"
        title={t('Choose from catalog')}
        onAdd={() => {}}
        footer={(item) => actions(item, false)}
      />
    </>
  );
}
