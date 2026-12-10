'use client';

import { Trash2, WifiOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import Link from 'next/link';
import { useDeleteExerciseMutation } from '@/api/exercises';
import { ApiError } from '@/api/http';
import { useSessionsQuery } from '@/api/sessions';
import { useWorkoutsQuery } from '@/api/workouts';
import { SESSION_STATUS } from '@/constants/session';
import { useLocale } from '@/i18n/client';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { OnlineOnly } from '@/features/offline/OnlineOnly';
import { useRequiresOnline } from '@/features/offline/hooks/useRequiresOnline';

export interface DeleteExerciseDialogProps {
  exerciseId: string;
  /** Other users have the exercise in a workout or a session, so it cannot be deleted (spec 30). */
  inUse?: boolean;
}

export function DeleteExerciseDialog({ exerciseId, inUse = false }: DeleteExerciseDialogProps) {
  const { t } = useTranslation();
  const { blocked } = useRequiresOnline();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const hintId = useId();
  const mutation = useDeleteExerciseMutation();
  const workouts = useWorkoutsQuery();
  const usedIn = (workouts.data?.items ?? []).filter((workout) =>
    workout.exerciseIds.includes(exerciseId),
  );
  const locale = useLocale();
  const sessions = useSessionsQuery(
    { status: SESSION_STATUS.COMPLETED, exerciseId },
    { enabled: open },
  );
  const history = sessions.data?.items ?? [];
  const thisYear = new Date().getFullYear();
  const sessionDate = (iso: string) => {
    const date = new Date(iso);
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      ...(date.getFullYear() === thisYear ? {} : { year: 'numeric' }),
    }).format(date);
  };

  async function confirm() {
    try {
      await mutation.mutateAsync(exerciseId);
      setOpen(false);
      toast(t('Exercise deleted'));
      router.push('/library/exercises');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'EXERCISE_IN_USE') {
        setOpen(false);
        toast(t('Other people use this exercise'));
        return;
      }
      toast(t('Something went wrong. Try again.'));
    }
  }

  if (inUse) {
    return (
      <div className="flex flex-col gap-1">
        <Button variant="secondary" disabled aria-describedby={hintId}>
          <Trash2 aria-hidden="true" />
          {t('Delete')}
        </Button>
        <p id={hintId} className="text-sm text-muted-foreground">
          {t('Other people use this exercise')}
        </p>
      </div>
    );
  }

  return (
    <>
      <OnlineOnly label={t('Delete')} kind="label">
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {blocked ? <WifiOff aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
          {t('Delete')}
        </Button>
      </OnlineOnly>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('Delete this exercise?')}
        description={t("It will be removed from your catalog. This can't be undone.")}
        cancelLabel={t('Cancel')}
        confirmLabel={t('Delete')}
        pending={mutation.isPending}
        onConfirm={() => void confirm()}
      >
        {usedIn.length > 0 ? (
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-muted-foreground">
              {t('It will also be removed from these workouts:')}
            </p>
            <ul className="flex flex-col gap-1">
              {usedIn.map((workout) => (
                <li key={workout.id}>
                  <Link
                    href={`/library/workouts/${workout.id}`}
                    className="font-semibold underline underline-offset-4"
                  >
                    {workout.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {history.length > 0 ? (
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-muted-foreground">
              {t('Its sets will be removed from these workouts:')}
            </p>
            <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto">
              {history.map((session) => (
                <li key={session.id} className="font-semibold">
                  {t('{{name}}, {{date}}', {
                    name: session.workoutName,
                    date: sessionDate(session.finishedAt ?? session.startedAt),
                  })}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
