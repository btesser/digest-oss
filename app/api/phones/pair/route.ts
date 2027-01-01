import { NextResponse } from "next/server";
import { digestPath } from "@/lib/digest-path";
import { phoneCookie, phoneLifetime, pairingOrigin, pairPhone } from "@/lib/phones.mts";
import { json } from "@/lib/server";

// The native client posts a one-time secret directly. Never put it in a request URL.
export async function POST(request: Request) {
  const origin = pairingOrigin();
  if (
    !origin ||
    !process.env.DIGEST_OWNER_ID ||
    request.headers.has("origin") ||
    request.headers.get("content-type") !== "application/json" ||
    Number(request.headers.get("content-length") ?? Infinity) > 512
  ) {
    return json({ error: "Open the Digest app to connect." }, 403);
  }
  const body = await request.json().catch(() => null);
  const token =
    body?.server === origin + digestPath("/") &&
    typeof body.code === "string" &&
    (body.platform === "iPhone" || body.platform === "Android") &&
    pairPhone(body.code, body.platform);
  if (!token) return json({ error: "Request a new pairing code." }, 401);
  const response = NextResponse.json(
    { paired: true },
    { headers: { "Cache-Control": "private, no-store" } },
  );
  response.cookies.set(phoneCookie, token, {
    path: digestPath("/") || "/",
    secure: true,
    httpOnly: true,
    sameSite: "strict",
    maxAge: phoneLifetime,
  });
  return response;
}
