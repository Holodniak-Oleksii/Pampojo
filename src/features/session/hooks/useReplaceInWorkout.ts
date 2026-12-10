'use client';

import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { fetchWorkout, usePutWorkoutMutation } from '@/api/workouts';
import { workoutWithReplacement } from '../utils';

/**
 * "Replace in workout": changes the workout on the server after the session swap. A failure keeps
 * the session swap and only shows a toast, because the session must not wait for the network.
 */
export function useReplaceInWorkout() {
  const { t } = useTranslation();
  const mutation = usePutWorkoutMutation();
  return async (workoutId: string, plannedId: string, newExerciseId: string) => {
    try {
      const workout = await fetchWorkout(workoutId);
      const input = workout ? workoutWithReplacement(workout, plannedId, newExerciseId) : null;
      if (!input) throw new Error('The workout has no such exercise');
      await mutation.mutateAsync({ id: workoutId, input });
    } catch {
      toast(t("Couldn't update the workout."));
    }
  };
}
