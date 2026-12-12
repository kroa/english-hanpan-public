// English Hanpan Worker: serves `/api/*`; everything else goes to Static Assets.
// The only runtime entry point. Workers runtime types (Request, Env, ...) stay here and in db/.

import { errorResponse, toResponse } from './http';
import { isApiPath, parseMethod, route } from './routes';

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (!isApiPath(pathname)) {
      // Static Assets normally answers these before the Worker runs; forward just in case.
      return env.ASSETS.fetch(request);
    }

    try {
      return toResponse(route(parseMethod(request.method), pathname));
    } catch {
      // Never leak internals; details belong in Worker logs only (none needed yet).
      return errorResponse('internal_error');
    }
  },
} satisfies ExportedHandler<Env>;
