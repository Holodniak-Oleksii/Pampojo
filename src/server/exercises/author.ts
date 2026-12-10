import 'server-only';
import {
  AVATAR_COLORS,
  AVATAR_EMOJI,
  type AvatarColor,
  type AvatarEmojiId,
} from '@/constants/avatar';
import type { ExerciseAuthor } from '@/shared/schemas/exercise';

export interface AuthorRow {
  owner_id: string | null;
  published_at: Date | string | null;
  display_name: string | null;
  avatar_emoji: string | null;
  avatar_color: number | null;
}

function isEmoji(value: string | null): value is AvatarEmojiId {
  return value !== null && Object.hasOwn(AVATAR_EMOJI, value);
}

function isColor(value: number | null): value is AvatarColor {
  return AVATAR_COLORS.some((color) => color === value);
}

/** Null for a system exercise and for the user's own one; `deleted` when the author has no profile. */
export function toAuthor(row: AuthorRow, userId: string): ExerciseAuthor | null {
  if (row.published_at === null || row.owner_id === userId) return null;
  if (
    row.owner_id === null ||
    row.display_name === null ||
    !isEmoji(row.avatar_emoji) ||
    !isColor(row.avatar_color)
  ) {
    return { deleted: true };
  }
  return {
    deleted: false,
    displayName: row.display_name,
    avatarEmoji: row.avatar_emoji,
    avatarColor: row.avatar_color,
  };
}
