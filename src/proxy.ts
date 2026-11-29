import createIntlMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { routing } from "./i18n/routing";
import { AREA_HEADER } from "./lib/theme";
import { SESSION_COOKIE, verifySession } from "./lib/session";

const intl = createIntlMiddleware(routing);

// /ar/admin..., /en/admin... (but not the login page)
const ADMIN_PATH = /^\/(ar|en)\/admin(?!\/login)(\/.*)?$/;
// Any admin page, login included: the root layout never applies the storefront theme there.
const ADMIN_AREA = /^\/(ar|en)\/admin(\/|$)/;

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const match = pathname.match(ADMIN_PATH);

  // Optimistic check only — real authorization happens in layouts & server actions.
  if (match) {
    const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
    if (!session) {
      const url = new URL(`/${match[1]}/admin/login`, request.url);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
  }

  // Tell the root layout which area this is (reset on every request, so a client can't spoof it).
  // next-intl forwards the request headers it receives.
  const headers = new Headers(request.headers);
  headers.set(AREA_HEADER, ADMIN_AREA.test(pathname) ? "admin" : "store");
  return intl(new NextRequest(request, { headers }));
}

export const config = {
  // Everything except API routes, Next internals and static files.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
