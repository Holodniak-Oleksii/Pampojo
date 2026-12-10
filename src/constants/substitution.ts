import type { ValueOf } from '@/types/utils';

export const SUBSTITUTION_REASON = {
  BUSY: 'busy',
  MISSING: 'missing',
  DISCOMFORT: 'discomfort',
} as const;

export type SubstitutionReason = ValueOf<typeof SUBSTITUTION_REASON>;

/** The most suggestions a swap returns; spec 22 re-ranks the same top 10. */
export const SUBSTITUTES_MAX = 10;

/** Suggestions the swap sheet shows before "Show more". */
export const SUBSTITUTES_FIRST = 3;
