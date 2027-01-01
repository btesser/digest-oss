import { phoneCookie, phoneId } from "./lib/phones.mts";
import { NextResponse, type NextRequest } from "next/server";
import { airAuthorized, browserAuthorized, foodMarbleAuthorized } from "./lib/vps-auth.mts";
import {
  browserCookieName,
  passkeyOrigin,
  passkeysEnabled,
  sessionAuthorized,
} from "./lib/browser-session.mts";
import { digestPath } from "./lib/digest-path";

export function proxy(request: NextRequest) {
  if (
    request.method === "POST" &&
    request.nextUrl.pathname === "/api/air" &&
    airAuthorized(request.headers.get("authorization"))
  )
    return NextResponse.next();
  if (
    request.method === "POST" &&
    request.nextUrl.pathname === "/api/foodmarble" &&
    foodMarbleAuthorized(request.headers.get("authorization"))
  )
    return NextResponse.next();
  if (request.method === "POST" && request.nextUrl.pathname === "/api/phones/pair")
    return NextResponse.next();
  const phone = request.cookies.get(phoneCookie)?.value;
  if (phoneId(phone)) return NextResponse.next();
  if (phone || request.headers.get("user-agent")?.includes("DigestMobile/")) {
    return NextResponse.json(
      { error: "Reconnect your phone in Digest." },
      {
        status: 401,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }
  if (passkeysEnabled()) {
    const { pathname, search } = request.nextUrl;
    if (
      [
        "/sign-in",
        "/api/passkeys",
        "/manifest.webmanifest",
        "/sw.js",
        "/icon-192.png",
        "/icon-512.png",
      ].includes(pathname)
    ) {
      return NextResponse.next();
    }
    if (sessionAuthorized(request.cookies.get(browserCookieName("session"))?.value))
      return NextResponse.next();
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Sign in to access your private journal." },
        {
          status: 401,
          headers: { "Cache-Control": "private, no-store" },
        },
      );
    }
    const signIn = new URL(digestPath("/sign-in"), passkeyOrigin());
    if (pathname !== "/" || search) signIn.searchParams.set("next", pathname + search);
    return NextResponse.redirect(signIn, { headers: { "Cache-Control": "private, no-store" } });
  }
  if (browserAuthorized(request.headers.get("authorization"))) return NextResponse.next();
  return new NextResponse("Digest sign-in required", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Private Digest", charset="UTF-8"',
      "Cache-Control": "private, no-store",
    },
  });
}

export const config = { matcher: ["/((?!mcp(?:/|$)|\\.well-known/|_next/static/|favicon\\.svg).*)"] };
