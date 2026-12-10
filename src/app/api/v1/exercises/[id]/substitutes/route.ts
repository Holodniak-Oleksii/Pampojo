import { listSubstitutes } from '@/server/exercises/substitution-service';
import { withHandler } from '@/server/http/handler';
import { requestLocale } from '@/server/http/locale';
import { json } from '@/server/http/response';
import { exerciseIdParamsSchema } from '@/shared/schemas/exercise';
import { substitutesQuerySchema } from '@/shared/schemas/substitution';

export const GET = withHandler(
  { auth: 'required', params: exerciseIdParamsSchema, query: substitutesQuerySchema },
  async ({ userId, params, query, request }) =>
    json(await listSubstitutes(userId, requestLocale(request), params.id, query)),
);
