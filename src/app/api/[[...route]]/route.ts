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
  // Next.js hands over its own kind of request, which can't be copied. Vercel sends some without a length, and measuring
  // those needs a copy, so the API gets a plain one.
  const { method, headers, url } = req, body = method === 'GET' ? null : await req.arrayBuffer();
  return api.fetch(new Request(url, { method, headers, body: body?.byteLength ? body : null }));
}

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST, handle as PUT };
