'use client';

import { WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { OnlineOnly } from '@/features/offline/OnlineOnly';
import { useIsOnline } from '@/hooks/useIsOnline';
import { cn } from '@/lib/utils';

export interface SwapActionsProps {
  /** False hides "Replace in workout": a session without a workout has nothing to change. */
  canReplaceInWorkout: boolean;
  disabled?: boolean;
  desktop: boolean;
  /** False inside the picker footer, which has its own divider and padding. */
  framed?: boolean;
  onToday: () => void;
  onInWorkout: () => void;
}

export function SwapActions({
  canReplaceInWorkout,
  disabled = false,
  desktop,
  framed = true,
  onToday,
  onInWorkout,
}: SwapActionsProps) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const today = (
    <Button
      size="md"
      disabled={disabled}
      onClick={onToday}
      className={cn('font-extrabold', desktop ? 'h-12 px-5' : 'h-[52px] w-full')}
    >
      {t('Today only')}
    </Button>
  );
  const inWorkout = canReplaceInWorkout ? (
    <OnlineOnly label={t('Replace in workout')} kind="label">
      <Button
        variant="secondary"
        size="md"
        disabled={disabled}
        onClick={onInWorkout}
        className={cn('bg-transparent font-bold', desktop ? 'h-12 px-[18px]' : 'h-[52px] w-full')}
      >
        {online ? null : <WifiOff aria-hidden="true" />}
        {t('Replace in workout')}
      </Button>
    </OnlineOnly>
  ) : null;
  return (
    <div
      className={cn(
        desktop ? 'flex justify-end gap-2' : 'flex flex-col gap-2',
        framed &&
          (desktop
            ? 'border-t border-border bg-card px-6 pt-4 pb-6'
            : 'border-t border-border bg-card px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]'),
      )}
    >
      {desktop ? (
        <>
          {inWorkout}
          {today}
        </>
      ) : (
        <>
          {today}
          {inWorkout}
        </>
      )}
    </div>
  );
}
