/**
 * Same-origin address suggestions for the public website.
 *
 * The calculator used to call the API host directly from the browser. That
 * depends on the deployed domain being in the API's CORS allowlist and on
 * NEXT_PUBLIC_API_URL being correct at build time; when either is off, the
 * address boxes silently get no suggestions. This handler asks the API from
 * the server instead, so the browser only talks to its own origin.
 */
const DEFAULT_API = 'https://haptrans-production.up.railway.app/api';

function backendBase(): string {
  const raw = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || DEFAULT_API;
  return raw.replace(/\/+$/, '');
}

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  if (query.length < 3) {
    return Response.json([]);
  }

  try {
    const res = await fetch(
      `${backendBase()}/routing-public/autocomplete?q=${encodeURIComponent(query)}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) {
      // The browser falls back to calling the API host directly.
      return Response.json([], { status: 502 });
    }
    const data = await res.json();
    return Response.json(Array.isArray(data) ? data : [], {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return Response.json([], { status: 502 });
  }
}
