import { createApi } from '@/server/api';
import { services } from '@/server/services';

let api: ReturnType<typeof createApi> | undefined;
async function handle(req: Request) {
  try {
    api ??= createApi(await services());
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'CampusCruise can’t reach its database. Try again in a minute.' }, { status: 503 });
  }
  return api.fetch(req);
}

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST, handle as PUT };
