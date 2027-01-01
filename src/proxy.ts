import { type NextRequest, NextResponse } from 'next/server';

// Only our own scripts run: each page load gets a fresh password (nonce), and scripts without it are blocked.
export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID()), dev = process.env.NODE_ENV === 'development';
  const maps = 'https://tiles.openfreemap.org https://tile.openstreetmap.org';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${maps}`,
    `connect-src 'self' ${maps}${dev ? ' ws:' : ''}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', csp);
  // Without a login cookie, "/" is the front page.
  const visiting = req.nextUrl.pathname === '/' && !req.cookies.has('cc_session');
  const res = visiting ? NextResponse.rewrite(new URL('/welcome', req.url), { request: { headers } }) : NextResponse.next({ request: { headers } });
  res.headers.set('Content-Security-Policy', csp);
  return res;
}

export const config = { matcher: ['/((?!api|_next/static|_next/image|map/|.*\\.(?:svg|png|js|webmanifest|ico)$).*)'] };
